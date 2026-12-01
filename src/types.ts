export interface CodexProfile {
  id: string;
  name: string;
  accountHint?: string;
  planType?: string;
  rateLimit?: RateLimitSnapshot;
  updatedAt: string;
}

export interface ProfilesStore {
  activeProfileId: string | null;
  activatedAt?: string;
  profiles: CodexProfile[];
}

export interface AuthInspectResult {
  exists: boolean;
  valid: boolean;
  accountHint?: string;
  planType?: string;
  rawContent?: string;
}

export interface TokenBreakdown {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningOutputTokens: number;
  totalTokens: number;
}

export interface DailyTokenPoint extends TokenBreakdown {
  dateKey: string; // YYYY-MM-DD in local time
  label: string;   // e.g., "Sen", "28 Nov"
  sessionsCount: number;
}

export interface RateLimitWindow {
  usedPercent: number;
  windowMinutes: number;
  resetAfterSeconds?: number;
  resetsAt?: number; // unix seconds
}

export interface RateLimitSnapshot {
  planType?: string;
  primary?: RateLimitWindow;
  secondary?: RateLimitWindow;
  allowed?: boolean;
  limitReached?: boolean;
  creditsBalance?: string;
  source?: 'live' | 'local';
  capturedAt?: string;
}

export interface UsageSummary {
  today: TokenBreakdown;
  weekly: TokenBreakdown;
  dailySeries: DailyTokenPoint[]; // last 7 days oldest -> newest
  latestRateLimit?: RateLimitSnapshot;
  scannedFiles: number;
}
