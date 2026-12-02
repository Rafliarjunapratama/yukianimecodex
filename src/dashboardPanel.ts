import * as vscode from 'vscode';
import { AgentBackend } from './codexRunner';
import { CodexProfile, RateLimitSnapshot, RateLimitWindow, UsageSummary } from './types';

export interface AgyQuotaItem {
  label: string;
  leftPct: number;
  resetsAt?: string;
}

export interface LlmProviderStatus {
  id: AgentBackend;
  name: string;
  installed: boolean;
  accountHint?: string;
  quotas?: AgyQuotaItem[];
  installHint?: string;
}

export interface DashboardCallbacks {
  getState: () => {
    activeProfile?: CodexProfile;
    profiles: CodexProfile[];
    authHint?: string;
    planType?: string;
    activeRateLimit?: RateLimitSnapshot;
    authValid: boolean;
    usage: UsageSummary;
    activeAgent: AgentBackend;
    providers: LlmProviderStatus[];
  };
  onSwitch: (id: string) => Promise<void>;
  onSaveCurrent: () => Promise<void>;
  onFreshLogin: () => Promise<void>;
  onRename: (id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  onOpenFolder: () => Promise<void>;
  onRefreshLive: () => Promise<void>;
  onSelectAgent: (agent: AgentBackend) => Promise<void>;
  onProviderLogin: (agent: AgentBackend) => Promise<void>;
}

/**
 * Sleek Webview dashboard showing daily/weekly Codex token usage,
 * rate-limit quota bars, 7-day chart, and 1-click account switching.
 */
export class DashboardPanel {
  public static currentPanel: DashboardPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly callbacks: DashboardCallbacks;
  private disposables: vscode.Disposable[] = [];

  private constructor(panel: vscode.WebviewPanel, callbacks: DashboardCallbacks) {
    this.panel = panel;
    this.callbacks = callbacks;

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    this.panel.webview.onDidReceiveMessage(
      async (message: { type: string; id?: string }) => {
        switch (message.type) {
          case 'refresh':
            await this.callbacks.onRefreshLive();
            this.update();
            break;
          case 'switch':
            if (message.id) {
              await this.callbacks.onSwitch(message.id);
              this.update();
            }
            break;
          case 'saveCurrent':
            await this.callbacks.onSaveCurrent();
            this.update();
            break;
          case 'freshLogin':
            await this.callbacks.onFreshLogin();
            this.update();
            break;
          case 'rename':
            if (message.id) {
              await this.callbacks.onRename(message.id);
              this.update();
            }
            break;
          case 'remove':
            if (message.id) {
              await this.callbacks.onRemove(message.id);
              this.update();
            }
            break;
          case 'openFolder':
            await this.callbacks.onOpenFolder();
            break;
          case 'selectAgent':
            if (message.id) {
              await this.callbacks.onSelectAgent(message.id as AgentBackend);
              this.update();
            }
            break;
          case 'providerLogin':
            if (message.id) {
              await this.callbacks.onProviderLogin(message.id as AgentBackend);
            }
            break;
        }
      },
      null,
      this.disposables
    );

    this.update();
  }

  public static createOrShow(callbacks: DashboardCallbacks): void {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : vscode.ViewColumn.One;

    if (DashboardPanel.currentPanel) {
      DashboardPanel.currentPanel.panel.reveal(column);
      DashboardPanel.currentPanel.update();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'codexAccountDashboard',
      'LLMSwitcher',
      column ?? vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    DashboardPanel.currentPanel = new DashboardPanel(panel, callbacks);
  }

  public static refreshIfOpen(): void {
    DashboardPanel.currentPanel?.update();
  }

  public update(): void {
    this.panel.webview.html = this.getHtml();
  }

  public dispose(): void {
    DashboardPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      const d = this.disposables.pop();
      d?.dispose();
    }
  }

  private getHtml(): string {
    const state = this.callbacks.getState();
    const {
      activeProfile,
      profiles,
      authHint,
      planType,
      activeRateLimit,
      authValid,
      usage,
      activeAgent,
      providers
    } = state;
    const nonce = this.createNonce();

    const providersHtml = (providers ?? [])
      .map((prov) => {
        const isCurrent = prov.id === activeAgent;
        const statusBadge = isCurrent
          ? '<span class="badge badge-active">ACTIVE AGENT</span>'
          : prov.installed
            ? '<span class="badge badge-live">READY</span>'
            : '<span class="badge badge-plan">NOT INSTALLED</span>';
        const quotaBars = (prov.quotas ?? [])
          .map((q) => {
            const fillClass = q.leftPct <= 15 ? 'fill-high' : q.leftPct <= 40 ? 'fill-warn' : 'fill-ok';
            const resetTxt = q.resetsAt ? ` • Reset ${this.formatRelativeFuture(q.resetsAt)}` : '';
            return `
              <div class="quota-item" style="margin-top:8px;">
                <div class="quota-head">
                  <span><strong>${this.escapeHtml(q.label)}</strong>${this.escapeHtml(resetTxt)}</span>
                  <span><strong>${q.leftPct}% left</strong></span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${fillClass}" style="width:${Math.max(0, Math.min(100, q.leftPct))}%"></div>
                </div>
              </div>
            `;
          })
          .join('');
        return `
          <div class="profile-row ${isCurrent ? 'profile-active' : ''}" style="flex-direction:column;align-items:stretch;">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
              <div class="profile-info">
                <div class="profile-name">${this.escapeHtml(prov.name)} ${statusBadge}</div>
                <div class="profile-meta">${this.escapeHtml(prov.accountHint || prov.installHint || '')}</div>
              </div>
              <div class="profile-actions">
                ${
                  isCurrent
                    ? `<button class="btn btn-secondary" disabled>Dipakai</button>`
                    : `<button class="btn btn-primary" data-action="selectAgent" data-id="${this.escapeHtml(prov.id)}">Pakai Agent Ini</button>`
                }
                <button class="btn btn-ghost" data-action="providerLogin" data-id="${this.escapeHtml(prov.id)}">${prov.installed ? 'Terminal / Login' : 'Install / Login'}</button>
              </div>
            </div>
            ${quotaBars}
          </div>
        `;
      })
      .join('');

    const maxDailyTokens = Math.max(
      1,
      ...usage.dailySeries.map((d) => d.totalTokens)
    );

    const activeLabel = activeProfile
      ? activeProfile.name
      : authValid
        ? authHint ?? 'Unsaved Account'
        : 'Not Logged In';

    const effectivePlan = planType ?? activeProfile?.planType ?? activeRateLimit?.planType;
    const planBadge = effectivePlan
      ? `<span class="badge badge-plan">${this.escapeHtml(effectivePlan.toUpperCase())}</span>`
      : '';

    const rateLimitSection = this.renderRateLimits(activeRateLimit);

    const barsHtml = usage.dailySeries
      .map((day, idx) => {
        const isToday = idx === usage.dailySeries.length - 1;
        const heightPct = day.totalTokens > 0
          ? Math.max(6, Math.round((day.totalTokens / maxDailyTokens) * 100))
          : 2;
        const title = `${day.dateKey}: ${this.formatFull(day.totalTokens)} tokens (${day.sessionsCount} sessions)`;
        return `
          <div class="bar-col" title="${this.escapeHtml(title)}">
            <div class="bar-value">${day.totalTokens > 0 ? this.formatCompact(day.totalTokens) : '0'}</div>
            <div class="bar-track">
              <div class="bar-fill ${isToday ? 'bar-today' : ''}" style="height: ${heightPct}%"></div>
            </div>
            <div class="bar-label ${isToday ? 'label-today' : ''}">${this.escapeHtml(day.label)}</div>
          </div>
        `;
      })
      .join('');

    const otherAccountsHtml = (providers ?? [])
      .filter((p) => p.id !== 'codex')
      .map((prov) => {
        const badge = prov.quotas && prov.quotas.length > 0
          ? '<span class="badge badge-active">LOGGED IN</span>'
          : prov.installed
            ? '<span class="badge badge-live">READY</span>'
            : '<span class="badge badge-plan">NOT INSTALLED</span>';
        const quotaText = (prov.quotas ?? [])
          .map((q) => `${q.label}: ${q.leftPct}% left`)
          .join(' • ');
        const metaText = [prov.accountHint, quotaText].filter(Boolean).join(' • ') || prov.installHint || '';
        return `
          <div class="profile-row ${prov.id === activeAgent ? 'profile-active' : ''}">
            <div class="profile-info">
              <div class="profile-name">
                ${this.escapeHtml(prov.name)}
                ${badge}
              </div>
              <div class="profile-meta">${this.escapeHtml(metaText)}</div>
            </div>
            <div class="profile-actions">
              <button class="btn btn-primary" data-action="selectAgent" data-id="${this.escapeHtml(prov.id)}">${prov.id === activeAgent ? 'Dipakai' : 'Pakai'}</button>
              <button class="btn btn-ghost" data-action="providerLogin" data-id="${this.escapeHtml(prov.id)}">${prov.installed ? 'Login / Terminal' : 'Install'}</button>
            </div>
          </div>
        `;
      })
      .join('');

    const profilesHtml =
      profiles.length === 0
        ? `<div class="empty-state">Belum ada profil tersimpan. Klik <strong>Save Current</strong> untuk menyimpan akun yang sedang login.</div>`
        : profiles
            .map((p) => {
              const isActive = activeProfile?.id === p.id;
              const pPlan = p.planType ? `<span class="badge badge-plan">${this.escapeHtml(p.planType.toUpperCase())}</span>` : '';
              const pQuota = this.formatProfileQuotaSummary(p);
              return `
                <div class="profile-row ${isActive ? 'profile-active' : ''}">
                  <div class="profile-info">
                    <div class="profile-name">
                      ${this.escapeHtml(p.name)}
                      ${pPlan}
                      ${isActive ? '<span class="badge badge-active">ACTIVE</span>' : ''}
                    </div>
                    <div class="profile-meta">
                      ${p.accountHint ? this.escapeHtml(p.accountHint) + ' • ' : ''}${pQuota ? pQuota + ' • ' : ''}Updated ${this.formatRelative(p.updatedAt)}
                    </div>
                  </div>
                  <div class="profile-actions">
                    ${
                      isActive
                        ? `<button class="btn btn-secondary" disabled>Active</button>`
                        : `<button class="btn btn-primary" data-action="switch" data-id="${this.escapeHtml(p.id)}">Switch</button>`
                    }
                    <button class="btn btn-ghost" title="Rename" data-action="rename" data-id="${this.escapeHtml(p.id)}">Rename</button>
                    <button class="btn btn-danger-ghost" title="Remove" data-action="remove" data-id="${this.escapeHtml(p.id)}">Remove</button>
                  </div>
                </div>
              `;
            })
            .join('');

    const dailyCachePct =
      usage.today.inputTokens > 0
        ? Math.round((usage.today.cachedInputTokens / usage.today.inputTokens) * 100)
        : 0;
    const weeklyCachePct =
      usage.weekly.inputTokens > 0
        ? Math.round((usage.weekly.cachedInputTokens / usage.weekly.inputTokens) * 100)
        : 0;
    const weeklyAvg = Math.round(usage.weekly.totalTokens / 7);

    const dailyTotal = Math.max(1, usage.today.totalTokens);
    const dailyCachedW = Math.round((usage.today.cachedInputTokens / dailyTotal) * 100);
    const dailyOutputW = Math.round((usage.today.outputTokens / dailyTotal) * 100);
    const dailyUncachedW = Math.max(0, 100 - dailyCachedW - dailyOutputW);

    const weeklyTotal = Math.max(1, usage.weekly.totalTokens);
    const weeklyCachedW = Math.round((usage.weekly.cachedInputTokens / weeklyTotal) * 100);
    const weeklyOutputW = Math.round((usage.weekly.outputTokens / weeklyTotal) * 100);
    const weeklyUncachedW = Math.max(0, 100 - weeklyCachedW - weeklyOutputW);

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LLMSwitcher</title>
  <style>
    :root {
      --bg: var(--vscode-editor-background);
      --fg: var(--vscode-editor-foreground);
      --muted: var(--vscode-descriptionForeground);
      --card-bg: var(--vscode-sideBar-background, rgba(127, 127, 127, 0.08));
      --border: var(--vscode-panel-border, rgba(127, 127, 127, 0.22));
      --accent: var(--vscode-button-background, #0e639c);
      --accent-hover: var(--vscode-button-hoverBackground, #1177bb);
      --accent-fg: var(--vscode-button-foreground, #ffffff);
      --sec-bg: var(--vscode-button-secondaryBackground, rgba(127, 127, 127, 0.2));
      --sec-fg: var(--vscode-button-secondaryForeground, var(--fg));
      --ok: #2ea043;
      --warn: #d29922;
      --danger: #f85149;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px 24px 32px;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--vscode-font-family, system-ui, -apple-system, sans-serif);
      font-size: 13px;
      line-height: 1.5;
    }
    .container {
      max-width: 920px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }
    .title-wrap h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .subtitle {
      color: var(--muted);
      font-size: 12px;
      margin-top: 3px;
    }
    .header-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .btn {
      border: 1px solid transparent;
      border-radius: 6px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: opacity 0.15s ease, background 0.15s ease;
    }
    .btn:disabled { opacity: 0.55; cursor: default; }
    .btn-primary { background: var(--accent); color: var(--accent-fg); }
    .btn-primary:hover:not(:disabled) { background: var(--accent-hover); }
    .btn-secondary { background: var(--sec-bg); color: var(--sec-fg); }
    .btn-secondary:hover:not(:disabled) { opacity: 0.88; }
    .btn-ghost {
      background: transparent;
      color: var(--fg);
      border-color: var(--border);
    }
    .btn-ghost:hover:not(:disabled) { background: rgba(127, 127, 127, 0.12); }
    .btn-danger-ghost {
      background: transparent;
      color: var(--danger);
      border-color: rgba(248, 81, 73, 0.35);
    }
    .btn-danger-ghost:hover:not(:disabled) { background: rgba(248, 81, 73, 0.12); }

    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.4px;
      vertical-align: middle;
    }
    .badge-plan {
      background: rgba(56, 139, 253, 0.18);
      color: #58a6ff;
      border: 1px solid rgba(56, 139, 253, 0.35);
    }
    .badge-active {
      background: rgba(46, 160, 67, 0.18);
      color: #3fb950;
      border: 1px solid rgba(46, 160, 67, 0.35);
      margin-left: 6px;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 14px;
    }
    .card {
      background: var(--card-bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
    }
    .card-title {
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--muted);
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .big-number {
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.5px;
      margin-bottom: 10px;
    }
    .metric-row {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      padding: 3px 0;
      border-top: 1px dashed rgba(127, 127, 127, 0.15);
    }
    .metric-label { color: var(--muted); }
    .metric-val { font-weight: 600; font-variant-numeric: tabular-nums; }

    .quota-item { margin-top: 10px; }
    .quota-item:first-child { margin-top: 0; }
    .quota-head {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      margin-bottom: 6px;
    }
    .progress-track {
      height: 10px;
      border-radius: 999px;
      background: rgba(127, 127, 127, 0.18);
      overflow: hidden;
    }
    .progress-track-empty {
      border: 1px solid rgba(248, 81, 73, 0.45);
    }
    .mini-bar {
      height: 6px;
      border-radius: 999px;
      background: rgba(127, 127, 127, 0.16);
      overflow: hidden;
      margin-bottom: 10px;
      display: flex;
    }
    .mini-bar-cached {
      background: #3fb950;
      height: 100%;
    }
    .mini-bar-uncached {
      background: #58a6ff;
      height: 100%;
    }
    .mini-bar-output {
      background: #d29922;
      height: 100%;
    }
    .progress-fill {
      height: 100%;
      border-radius: 999px;
      transition: width 0.3s ease;
    }
    .fill-ok { background: linear-gradient(90deg, #2ea043, #3fb950); }
    .fill-warn { background: linear-gradient(90deg, #d29922, #e3b341); }
    .fill-high { background: linear-gradient(90deg, #da3633, #f85149); }

    .chart {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 10px;
      align-items: end;
      height: 165px;
      padding-top: 12px;
    }
    .bar-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      height: 100%;
      gap: 6px;
    }
    .bar-value {
      font-size: 11px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .bar-track {
      flex: 1;
      width: 100%;
      max-width: 44px;
      background: rgba(127, 127, 127, 0.12);
      border-radius: 6px;
      display: flex;
      align-items: flex-end;
      overflow: hidden;
    }
    .bar-fill {
      width: 100%;
      background: rgba(56, 139, 253, 0.65);
      border-radius: 6px 6px 0 0;
      transition: height 0.25s ease;
    }
    .bar-today {
      background: linear-gradient(180deg, #58a6ff, #1f6feb);
    }
    .bar-label {
      font-size: 11px;
      color: var(--muted);
    }
    .label-today {
      color: var(--fg);
      font-weight: 700;
    }

    .profiles-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .profile-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: rgba(127, 127, 127, 0.04);
    }
    .profile-active {
      border-color: rgba(46, 160, 67, 0.55);
      background: rgba(46, 160, 67, 0.07);
    }
    .profile-name {
      font-weight: 600;
      font-size: 13px;
    }
    .profile-meta {
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .profile-actions {
      display: flex;
      gap: 6px;
    }
    .empty-state {
      color: var(--muted);
      padding: 10px 0;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="title-wrap">
        <h1>LLMSwitcher ${planBadge}</h1>
        <div class="subtitle">Aktif: <strong>${this.escapeHtml(activeLabel)}</strong> • Data sesi lokal 7 hari (${usage.scannedFiles} file)</div>
      </div>
      <div class="header-actions">
        <button class="btn btn-ghost" data-action="refresh">Refresh</button>
        <button class="btn btn-secondary" data-action="saveCurrent">+ Save Current</button>
        <button class="btn btn-primary" data-action="freshLogin">+ Fresh Login</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Multi-LLM &amp; Agent Switcher (Yuki Chat)</span>
        <span>Aktif: ${this.escapeHtml(activeAgent.toUpperCase())}</span>
      </div>
      <div class="profiles-list">
        ${providersHtml}
      </div>
    </div>

    ${rateLimitSection}

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>Token Hari Ini (Harian)</span>
          <span>Cache ${dailyCachePct}%</span>
        </div>
        <div class="big-number" title="${this.formatFull(usage.today.totalTokens)} tokens">${this.formatCompact(usage.today.totalTokens)}</div>
        <div class="mini-bar" title="Cached ${dailyCachedW}% • Uncached ${dailyUncachedW}% • Output ${dailyOutputW}%">
          ${usage.today.totalTokens > 0 ? `<div class="mini-bar-cached" style="width:${dailyCachedW}%"></div><div class="mini-bar-uncached" style="width:${dailyUncachedW}%"></div><div class="mini-bar-output" style="width:${dailyOutputW}%"></div>` : ''}
        </div>
        <div class="metric-row"><span class="metric-label">Input Tokens</span><span class="metric-val">${this.formatFull(usage.today.inputTokens)}</span></div>
        <div class="metric-row"><span class="metric-label">Cached Input</span><span class="metric-val">${this.formatFull(usage.today.cachedInputTokens)}</span></div>
        <div class="metric-row"><span class="metric-label">Output Tokens</span><span class="metric-val">${this.formatFull(usage.today.outputTokens)}</span></div>
        <div class="metric-row"><span class="metric-label">Reasoning Output</span><span class="metric-val">${this.formatFull(usage.today.reasoningOutputTokens)}</span></div>
      </div>

      <div class="card">
        <div class="card-title">
          <span>Token 7 Hari (Mingguan)</span>
          <span>Rata-rata ${this.formatCompact(weeklyAvg)}/hari</span>
        </div>
        <div class="big-number" title="${this.formatFull(usage.weekly.totalTokens)} tokens">${this.formatCompact(usage.weekly.totalTokens)}</div>
        <div class="mini-bar" title="Cached ${weeklyCachedW}% • Uncached ${weeklyUncachedW}% • Output ${weeklyOutputW}%">
          ${usage.weekly.totalTokens > 0 ? `<div class="mini-bar-cached" style="width:${weeklyCachedW}%"></div><div class="mini-bar-uncached" style="width:${weeklyUncachedW}%"></div><div class="mini-bar-output" style="width:${weeklyOutputW}%"></div>` : ''}
        </div>
        <div class="metric-row"><span class="metric-label">Input Tokens</span><span class="metric-val">${this.formatFull(usage.weekly.inputTokens)}</span></div>
        <div class="metric-row"><span class="metric-label">Cached Input (${weeklyCachePct}%)</span><span class="metric-val">${this.formatFull(usage.weekly.cachedInputTokens)}</span></div>
        <div class="metric-row"><span class="metric-label">Output Tokens</span><span class="metric-val">${this.formatFull(usage.weekly.outputTokens)}</span></div>
        <div class="metric-row"><span class="metric-label">Reasoning Output</span><span class="metric-val">${this.formatFull(usage.weekly.reasoningOutputTokens)}</span></div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Pemakaian Harian (7 Hari Terakhir)</span>
        <span>Hover batang untuk detail</span>
      </div>
      <div class="chart">
        ${barsHtml}
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Akun Codex Tersimpan</span>
        <button class="btn btn-ghost" data-action="openFolder">Open Profiles Folder</button>
      </div>
      <div class="profiles-list">
        ${profilesHtml}
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Akun Login Provider Lain (Antigravity, Claude, Gemini)</span>
        <span>${(providers ?? []).filter((p) => p.id !== 'codex' && p.installed).length} / 3 CLI Siap</span>
      </div>
      <div class="profiles-list">
        ${otherAccountsHtml}
      </div>
    </div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      const action = target.getAttribute('data-action');
      const id = target.getAttribute('data-id');
      vscode.postMessage({ type: action, id: id || undefined });
    });
  </script>
</body>
</html>`;
  }

  private renderRateLimits(rl?: RateLimitSnapshot): string {
    if (!rl || (!rl.primary && !rl.secondary)) {
      return `
        <div class="card">
          <div class="card-title">
            <span>Usage & Billing Limits</span>
            <span>Menunggu sinkronisasi</span>
          </div>
          <div class="empty-state">Belum ada data kuota untuk akun aktif ini. Klik <strong>Refresh</strong> untuk mengambil data live dari server Codex.</div>
        </div>
      `;
    }

    const windows: string[] = [];
    if (rl.primary) {
      windows.push(this.renderQuotaBar(this.getWindowTitle(rl.primary.windowMinutes, true), rl.primary));
    }
    if (rl.secondary) {
      windows.push(this.renderQuotaBar(this.getWindowTitle(rl.secondary.windowMinutes, false), rl.secondary));
    }

    const sourceBadge =
      rl.source === 'live'
        ? '<span class="badge badge-active" style="margin-left:6px;">LIVE</span>'
        : '<span class="badge badge-plan" style="margin-left:6px;">LOCAL LOG</span>';
    const limitReachedBadge = rl.limitReached
      ? '<span class="badge" style="background:rgba(248,81,73,0.2);color:#f85149;border:1px solid rgba(248,81,73,0.4);margin-left:6px;">LIMIT REACHED</span>'
      : '';
    const creditsText =
      rl.creditsBalance !== undefined ? ` • Credits: ${this.escapeHtml(rl.creditsBalance)}` : '';

    return `
      <div class="card">
        <div class="card-title">
          <span>Usage &amp; Billing Limits ${sourceBadge}${limitReachedBadge}</span>
          <span>${rl.capturedAt ? 'Update ' + this.formatRelative(rl.capturedAt) : ''}${creditsText}</span>
        </div>
        ${windows.join('')}
      </div>
    `;
  }

  private getWindowTitle(mins: number, isPrimary: boolean): string {
    if (mins <= 360) {
      return '5-hour limit';
    }
    if (mins <= 1440) {
      return 'Daily limit';
    }
    if (mins <= 10080) {
      return 'Weekly limit';
    }
    if (mins > 10080) {
      return 'Monthly usage limit';
    }
    return isPrimary ? 'Primary limit' : 'Secondary limit';
  }

  private renderQuotaBar(title: string, win: RateLimitWindow): string {
    const usedPct = Math.min(100, Math.max(0, Math.round(win.usedPercent * 10) / 10));
    const leftPct = Math.max(0, Math.round((100 - usedPct) * 10) / 10);
    const fillClass = leftPct <= 15 ? 'fill-high' : leftPct <= 40 ? 'fill-warn' : 'fill-ok';
    const resetIn = this.formatResetCountdown(win);

    return `
      <div class="quota-item">
        <div class="quota-head">
          <span><strong>${this.escapeHtml(title)}</strong>${resetIn ? ' • ' + this.escapeHtml(resetIn) : ''}</span>
          <span><strong>${leftPct}% left</strong> (${usedPct}% used)</span>
        </div>
        <div class="progress-track ${leftPct === 0 ? 'progress-track-empty' : ''}">
          <div class="progress-fill ${fillClass}" style="width: ${leftPct}%"></div>
        </div>
      </div>
    `;
  }

  private formatResetCountdown(win: RateLimitWindow): string {
    let secs = win.resetAfterSeconds;
    if (secs === undefined && win.resetsAt !== undefined) {
      secs = Math.max(0, Math.floor(win.resetsAt - Date.now() / 1000));
    }
    if (secs === undefined) {
      return '';
    }
    const days = Math.floor(secs / 86400);
    const hours = Math.floor((secs % 86400) / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    if (days > 0) {
      return `Resets in ${days}d ${hours}h`;
    }
    if (hours > 0) {
      return `Resets in ${hours}h ${mins}m`;
    }
    return `Resets in ${mins}m`;
  }

  private formatProfileQuotaSummary(p: CodexProfile): string {
    const rl = p.rateLimit;
    if (!rl) return '';
    const parts: string[] = [];
    if (rl.primary) {
      const left = Math.max(0, Math.round((100 - rl.primary.usedPercent) * 10) / 10);
      parts.push(`${this.getWindowTitle(rl.primary.windowMinutes, true)}: ${left}% left`);
    }
    if (rl.secondary) {
      const left = Math.max(0, Math.round((100 - rl.secondary.usedPercent) * 10) / 10);
      parts.push(`${this.getWindowTitle(rl.secondary.windowMinutes, false)}: ${left}% left`);
    }
    return this.escapeHtml(parts.join(' • '));
  }

  private formatWindowMinutes(mins: number): string {
    if (mins >= 1440) {
      const days = Math.round(mins / 1440);
      return `${days} hari`;
    }
    if (mins >= 60) {
      const hours = Math.round(mins / 60);
      return `${hours} jam`;
    }
    return `${mins} menit`;
  }

  private formatCompact(n: number): string {
    if (n >= 1_000_000_000) {
      return `${(n / 1_000_000_000).toFixed(2)}B`;
    }
    if (n >= 1_000_000) {
      return `${(n / 1_000_000).toFixed(2)}M`;
    }
    if (n >= 1_000) {
      return `${(n / 1_000).toFixed(1)}K`;
    }
    return String(n);
  }

  private formatFull(n: number): string {
    return n.toLocaleString('en-US');
  }

  private formatRelative(iso: string): string {
    const ms = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(ms) || ms < 0) {
      return iso;
    }
    const mins = Math.floor(ms / 60000);
    if (mins < 1) return 'baru saja';
    if (mins < 60) return `${mins}m lalu`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}j lalu`;
    const days = Math.floor(hours / 24);
    return `${days}h lalu`;
  }

  private formatRelativeFuture(iso: string): string {
    const ms = new Date(iso).getTime() - Date.now();
    if (Number.isNaN(ms) || ms <= 0) return 'sebentar lagi';
    const mins = Math.floor(ms / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    if (days > 0) return `in ${days}d ${hours % 24}h`;
    if (hours > 0) return `in ${hours}h ${mins % 60}m`;
    return `in ${mins}m`;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private createNonce(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let out = '';
    for (let i = 0; i < 24; i += 1) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }
}
