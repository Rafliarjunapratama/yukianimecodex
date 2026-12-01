import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  DailyTokenPoint,
  RateLimitSnapshot,
  RateLimitWindow,
  TokenBreakdown,
  UsageSummary
} from './types';

function emptyBreakdown(): TokenBreakdown {
  return {
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    reasoningOutputTokens: 0,
    totalTokens: 0
  };
}

function addToBreakdown(target: TokenBreakdown, delta: Partial<TokenBreakdown>): void {
  target.inputTokens += delta.inputTokens ?? 0;
  target.cachedInputTokens += delta.cachedInputTokens ?? 0;
  target.outputTokens += delta.outputTokens ?? 0;
  target.reasoningOutputTokens += delta.reasoningOutputTokens ?? 0;
  target.totalTokens += delta.totalTokens ?? 0;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDayLabel(date: Date): string {
  const days = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  return `${days[date.getDay()]} ${date.getDate()}`;
}

/**
 * Reads local Codex rollout JSONL files under ~/.codex/sessions
 * to aggregate daily, weekly (7-day), and rate-limit usage.
 */
export class UsageTracker {
  private readonly sessionsDir: string;

  constructor(customCodexDir?: string) {
    const codexDir = customCodexDir ?? path.join(os.homedir(), '.codex');
    this.sessionsDir = path.join(codexDir, 'sessions');
  }

  public getUsageSummary(days = 7): UsageSummary {
    const now = new Date();
    const todayKey = toLocalDateKey(now);

    // Build ordered map for last `days` local calendar days
    const dailyMap = new Map<string, DailyTokenPoint>();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = toLocalDateKey(d);
      dailyMap.set(key, {
        dateKey: key,
        label: formatDayLabel(d),
        sessionsCount: 0,
        ...emptyBreakdown()
      });
    }

    const weekly = emptyBreakdown();
    let latestRateLimit: RateLimitSnapshot | undefined;
    let latestRateLimitTime = 0;
    let scannedFiles = 0;

    if (!fs.existsSync(this.sessionsDir)) {
      return {
        today: emptyBreakdown(),
        weekly,
        dailySeries: Array.from(dailyMap.values()),
        scannedFiles
      };
    }

    // Collect JSONL files from the date folders (plus 1 extra day buffer for UTC/local boundary)
    const candidateFiles = this.collectRecentSessionFiles(days + 1);

    for (const filePath of candidateFiles) {
      scannedFiles += 1;
      const seenDaysInFile = new Set<string>();
      let lastCumulativeTotal = -1;

      let content = '';
      try {
        content = fs.readFileSync(filePath, 'utf8');
      } catch {
        continue;
      }

      const lines = content.split(/\r?\n/);
      for (const line of lines) {
        if (!line || (!line.includes('"token_count"') && !line.includes('"rate_limits"'))) {
          continue;
        }

        let record: Record<string, unknown>;
        try {
          record = JSON.parse(line) as Record<string, unknown>;
        } catch {
          continue;
        }

        if (record.type !== 'event_msg') {
          continue;
        }
        const payload = record.payload as Record<string, unknown> | undefined;
        if (!payload || payload.type !== 'token_count') {
          continue;
        }

        const tsStr = typeof record.timestamp === 'string' ? record.timestamp : undefined;
        const tsDate = tsStr ? new Date(tsStr) : undefined;
        const tsMs = tsDate && !Number.isNaN(tsDate.getTime()) ? tsDate.getTime() : 0;

        // Track latest rate limit snapshot
        const rateLimits = payload.rate_limits as Record<string, unknown> | undefined;
        if (rateLimits && tsMs >= latestRateLimitTime) {
          latestRateLimitTime = tsMs;
          latestRateLimit = this.parseRateLimits(rateLimits, tsStr);
        }

        if (!tsDate || Number.isNaN(tsDate.getTime())) {
          continue;
        }

        const localKey = toLocalDateKey(tsDate);
        const dayBucket = dailyMap.get(localKey);
        if (!dayBucket) {
          continue;
        }

        const info = payload.info as Record<string, unknown> | undefined;
        if (!info) {
          continue;
        }

        const totalUsage = info.total_token_usage as Record<string, unknown> | undefined;
        const lastUsage = info.last_token_usage as Record<string, unknown> | undefined;
        if (!lastUsage) {
          continue;
        }

        const cumulativeTotal =
          typeof totalUsage?.total_tokens === 'number' ? totalUsage.total_tokens : -1;
        if (cumulativeTotal !== -1 && cumulativeTotal === lastCumulativeTotal) {
          // Deduplicate repeated token_count events for the same turn
          continue;
        }
        if (cumulativeTotal !== -1) {
          lastCumulativeTotal = cumulativeTotal;
        }

        const delta: TokenBreakdown = {
          inputTokens: this.num(lastUsage.input_tokens),
          cachedInputTokens: this.num(lastUsage.cached_input_tokens),
          outputTokens: this.num(lastUsage.output_tokens),
          reasoningOutputTokens: this.num(lastUsage.reasoning_output_tokens),
          totalTokens: this.num(lastUsage.total_tokens)
        };

        addToBreakdown(dayBucket, delta);
        addToBreakdown(weekly, delta);

        if (!seenDaysInFile.has(localKey)) {
          seenDaysInFile.add(localKey);
          dayBucket.sessionsCount += 1;
        }
      }
    }

    const dailySeries = Array.from(dailyMap.values());
    const todayPoint = dailyMap.get(todayKey);
    const today: TokenBreakdown = todayPoint
      ? {
          inputTokens: todayPoint.inputTokens,
          cachedInputTokens: todayPoint.cachedInputTokens,
          outputTokens: todayPoint.outputTokens,
          reasoningOutputTokens: todayPoint.reasoningOutputTokens,
          totalTokens: todayPoint.totalTokens
        }
      : emptyBreakdown();

    return {
      today,
      weekly,
      dailySeries,
      latestRateLimit,
      scannedFiles
    };
  }

  /**
   * Fetches live quota & rate-limit status from ChatGPT's wham/usage endpoint
   * using the OAuth access_token in the given auth.json file.
   */
  public async fetchLiveUsageForAuthFile(
    authFilePath: string
  ): Promise<RateLimitSnapshot | undefined> {
    if (!fs.existsSync(authFilePath)) {
      return undefined;
    }

    let accessToken: string | undefined;
    let accountId: string | undefined;
    try {
      const parsed = JSON.parse(fs.readFileSync(authFilePath, 'utf8')) as Record<string, unknown>;
      const tokens = parsed.tokens as Record<string, unknown> | undefined;
      if (tokens && typeof tokens.access_token === 'string') {
        accessToken = tokens.access_token;
      }
      if (tokens && typeof tokens.account_id === 'string') {
        accountId = tokens.account_id;
      }
    } catch {
      return undefined;
    }

    if (!accessToken) {
      return undefined;
    }

    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json'
      };
      if (accountId) {
        headers['ChatGPT-Account-Id'] = accountId;
      }

      const res = await fetch('https://chatgpt.com/backend-api/wham/usage', {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(6000)
      });

      if (!res.ok) {
        return undefined;
      }

      const data = (await res.json()) as Record<string, unknown>;
      const rateLimit = data.rate_limit as Record<string, unknown> | undefined;
      const credits = data.credits as Record<string, unknown> | undefined;

      return {
        planType: typeof data.plan_type === 'string' ? data.plan_type : undefined,
        primary: this.parseWhamWindow(rateLimit?.primary_window),
        secondary: this.parseWhamWindow(rateLimit?.secondary_window),
        allowed: typeof rateLimit?.allowed === 'boolean' ? rateLimit.allowed : undefined,
        limitReached:
          typeof rateLimit?.limit_reached === 'boolean' ? rateLimit.limit_reached : undefined,
        creditsBalance:
          credits && credits.balance !== undefined && credits.balance !== null
            ? String(credits.balance)
            : undefined,
        source: 'live',
        capturedAt: new Date().toISOString()
      };
    } catch {
      return undefined;
    }
  }

  private parseWhamWindow(raw: unknown): RateLimitWindow | undefined {
    if (!raw || typeof raw !== 'object') {
      return undefined;
    }
    const obj = raw as Record<string, unknown>;
    if (typeof obj.used_percent !== 'number' || typeof obj.limit_window_seconds !== 'number') {
      return undefined;
    }
    return {
      usedPercent: obj.used_percent,
      windowMinutes: Math.round(obj.limit_window_seconds / 60),
      resetAfterSeconds:
        typeof obj.reset_after_seconds === 'number' ? obj.reset_after_seconds : undefined,
      resetsAt: typeof obj.reset_at === 'number' ? obj.reset_at : undefined
    };
  }

  private collectRecentSessionFiles(lookbackDays: number): string[] {
    const files: string[] = [];
    const now = new Date();
    const checkedDirs = new Set<string>();

    for (let i = 0; i <= lookbackDays; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const y = String(d.getFullYear());
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const dayDir = path.join(this.sessionsDir, y, m, day);

      if (checkedDirs.has(dayDir) || !fs.existsSync(dayDir)) {
        continue;
      }
      checkedDirs.add(dayDir);

      try {
        for (const entry of fs.readdirSync(dayDir, { withFileTypes: true })) {
          if (entry.isFile() && entry.name.endsWith('.jsonl')) {
            files.push(path.join(dayDir, entry.name));
          }
        }
      } catch {
        // ignore unreadable directories
      }
    }

    return files;
  }

  private parseRateLimits(
    raw: Record<string, unknown>,
    capturedAt?: string
  ): RateLimitSnapshot {
    return {
      planType: typeof raw.plan_type === 'string' ? raw.plan_type : undefined,
      primary: this.parseWindow(raw.primary),
      secondary: this.parseWindow(raw.secondary),
      capturedAt
    };
  }

  private parseWindow(raw: unknown): RateLimitWindow | undefined {
    if (!raw || typeof raw !== 'object') {
      return undefined;
    }
    const obj = raw as Record<string, unknown>;
    if (typeof obj.used_percent !== 'number' || typeof obj.window_minutes !== 'number') {
      return undefined;
    }
    return {
      usedPercent: obj.used_percent,
      windowMinutes: obj.window_minutes,
      resetsAt: typeof obj.resets_at === 'number' ? obj.resets_at : undefined
    };
  }

  private num(val: unknown): number {
    return typeof val === 'number' && Number.isFinite(val) ? val : 0;
  }
}
