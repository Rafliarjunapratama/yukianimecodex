import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { ChatViewProvider } from './chatViewProvider';
import { AgentBackend, CodexRunner } from './codexRunner';
import { AgyQuotaItem, DashboardPanel, LlmProviderStatus } from './dashboardPanel';
import { ProfileManager } from './profileManager';
import { CodexProfile, RateLimitWindow, UsageSummary } from './types';
import { UsageTracker } from './usageTracker';

interface AccountQuickPickItem extends vscode.QuickPickItem {
  action: 'dashboard' | 'switch' | 'save' | 'freshLogin' | 'rename' | 'remove' | 'openFolder';
  profile?: CodexProfile;
}

function formatCompactTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function renderTextBar(leftPercent: number, width = 10): string {
  const clamped = Math.min(100, Math.max(0, leftPercent));
  const filled = Math.round((clamped / 100) * width);
  const empty = width - filled;
  return `\`${'█'.repeat(filled)}${'░'.repeat(empty)}\``;
}

function formatWindowShort(win: RateLimitWindow): string {
  const left = Math.max(0, Math.round((100 - win.usedPercent) * 10) / 10);
  const label =
    win.windowMinutes <= 360
      ? '5h'
      : win.windowMinutes <= 1440
        ? 'Daily'
        : win.windowMinutes <= 10080
          ? 'Weekly'
          : 'Monthly';
  return `${label}: ${renderTextBar(left)} **${left}% left**`;
}

function isProfileExhausted(profile: CodexProfile): boolean {
  const rl = profile.rateLimit;
  if (!rl) return false;
  if (rl.limitReached === true) return true;
  if (rl.primary && rl.primary.usedPercent >= 100) return true;
  if (rl.secondary && rl.secondary.usedPercent >= 100) return true;
  return false;
}

function getProfileRemainingScore(profile: CodexProfile): number {
  const rl = profile.rateLimit;
  if (!rl) return -1;
  const scores: number[] = [];
  if (rl.primary) scores.push(100 - rl.primary.usedPercent);
  if (rl.secondary) scores.push(100 - rl.secondary.usedPercent);
  return scores.length > 0 ? Math.min(...scores) : -1;
}

function buildHoverTooltip(
  profiles: CodexProfile[],
  active: CodexProfile | undefined,
  authValid: boolean,
  authHint: string | undefined,
  usage: UsageSummary
): vscode.MarkdownString {
  const md = new vscode.MarkdownString(undefined, true);
  md.isTrusted = true;

  md.appendMarkdown(`**LLMSwitcher** — Token & Account Monitor\n\n`);
  md.appendMarkdown(
    `Hari ini: **${formatCompactTokens(usage.today.totalTokens)}** tok • 7 Hari: **${formatCompactTokens(usage.weekly.totalTokens)}** tok\n\n`
  );
  md.appendMarkdown(`---\n\n`);

  if (profiles.length === 0) {
    md.appendMarkdown(
      authValid
        ? `Akun aktif: **${authHint ?? 'Unsaved'}** *(belum disimpan)*\n\n`
        : `Belum ada akun tersimpan.\n\n`
    );
  } else {
    for (const p of profiles) {
      const isActive = active?.id === p.id;
      const dot = isActive ? '$(pass-filled)' : '$(circle-outline)';
      const plan = p.planType ? ` \`${p.planType.toUpperCase()}\`` : '';
      const exhausted = isProfileExhausted(p);
      const rlParts: string[] = [];
      if (p.rateLimit?.primary) rlParts.push(formatWindowShort(p.rateLimit.primary));
      if (p.rateLimit?.secondary) rlParts.push(formatWindowShort(p.rateLimit.secondary));
      const quotaText = exhausted
        ? `$(warning) LIMIT REACHED${rlParts.length ? ` (${rlParts.join(' • ')})` : ''}`
        : rlParts.length > 0
          ? rlParts.join(' • ')
          : '*(menunggu data kuota)*';

      const switchArg = encodeURIComponent(JSON.stringify([p.id]));
      const actionLink = isActive
        ? `*(Aktif)*`
        : `[Switch](command:codexSwitcher.switchTo?${switchArg})`;

      md.appendMarkdown(`${dot} **${p.name}**${plan} ${actionLink}\n\n`);
      md.appendMarkdown(`&nbsp;&nbsp;&nbsp;&nbsp;${quotaText}\n\n`);
    }
  }

  md.appendMarkdown(`---\n\n`);
  md.appendMarkdown(`[$(graph) Open Dashboard](command:codexSwitcher.openDashboard)`);
  return md;
}

export function activate(context: vscode.ExtensionContext): void {
  const manager = new ProfileManager();
  const usageTracker = new UsageTracker();
  let isAutoSwitching = false;
  let warnedAllExhausted = false;

  let chatProvider: ChatViewProvider | undefined;

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'codexSwitcher.openDashboard';
  context.subscriptions.push(statusBar);

  const refreshStatusBar = (): void => {
    const auth = manager.inspectCurrentAuth();
    const usage = usageTracker.getUsageSummary(7);
    const active = manager.syncActiveProfileRateLimit(usage.latestRateLimit);
    const store = manager.loadStore();

    const todayTok = formatCompactTokens(usage.today.totalTokens);
    const pct = active?.rateLimit?.primary?.usedPercent;
    const quotaSuffix = typeof pct === 'number' ? ` • ${Math.round(100 - pct)}% left` : '';
    const tokenSuffix = ` • ${todayTok} tok${quotaSuffix}`;

    const matchesActiveProfile =
      active &&
      (!auth.accountHint || !active.accountHint || auth.accountHint === active.accountHint);

    const effectiveActive = matchesActiveProfile ? active : undefined;

    if (effectiveActive) {
      statusBar.text = `$(account) LLMSwitcher: ${effectiveActive.name}${tokenSuffix}`;
    } else if (auth.exists && auth.valid) {
      statusBar.text = auth.accountHint
        ? `$(account) LLMSwitcher: ${auth.accountHint} (Unsaved)${tokenSuffix}`
        : `$(account) LLMSwitcher: Unsaved${tokenSuffix}`;
    } else {
      statusBar.text = `$(account) LLMSwitcher: Not Logged In${tokenSuffix}`;
    }

    statusBar.tooltip = buildHoverTooltip(
      store.profiles,
      effectiveActive,
      auth.exists && auth.valid,
      auth.accountHint,
      usage
    );

    statusBar.show();
    DashboardPanel.refreshIfOpen();
    chatProvider?.syncAccountBanner();
  };

  const handleSaveCurrent = async (): Promise<void> => {
    const auth = manager.inspectCurrentAuth();
    if (!auth.exists || !auth.valid) {
      vscode.window.showErrorMessage(
        `No valid auth.json found at ${manager.authFilePath}. Please log in to Codex first.`
      );
      return;
    }

    const active = manager.getActiveProfile();
    const isSameAccountAsActive =
      active &&
      (!auth.accountHint || !active.accountHint || auth.accountHint === active.accountHint);

    const defaultValue = isSameAccountAsActive
      ? active.name
      : (auth.accountHint ?? '');

    const promptText = auth.accountHint
      ? `Detected account: ${auth.accountHint}. Enter a profile name:`
      : 'Enter a profile name for the currently logged-in Codex account:';

    const name = await vscode.window.showInputBox({
      title: 'Save Current Codex Account',
      prompt: promptText,
      placeHolder: 'e.g., Personal, Work, Akun 2',
      value: defaultValue
    });

    if (!name) {
      return;
    }

    try {
      const saved = manager.saveCurrentAccount(name);
      refreshStatusBar();
      vscode.window.showInformationMessage(`Saved Codex profile "${saved.name}".`);
    } catch (err) {
      vscode.window.showErrorMessage(
        `Failed to save Codex account: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleSwitch = async (profileId: string): Promise<void> => {
    try {
      const switched = manager.switchAccount(profileId);
      refreshStatusBar();

      const behavior = vscode.workspace
        .getConfiguration('codexSwitcher')
        .get<string>('afterSwitchBehavior', 'restartExtensionHost');

      if (behavior === 'restartExtensionHost') {
        vscode.window.setStatusBarMessage(
          `$(sync~spin) LLMSwitcher: Switched to "${switched.name}", refreshing Codex...`,
          3000
        );
        await vscode.commands.executeCommand('workbench.action.restartExtensionHost');
      } else if (behavior === 'reloadWindow') {
        const choice = await vscode.window.showInformationMessage(
          `Switched Codex account to "${switched.name}". Reload window to apply?`,
          'Reload Window',
          'Later'
        );
        if (choice === 'Reload Window') {
          await vscode.commands.executeCommand('workbench.action.reloadWindow');
        }
      } else {
        vscode.window.showInformationMessage(`Switched Codex account to "${switched.name}".`);
      }
    } catch (err) {
      vscode.window.showErrorMessage(
        `Failed to switch Codex account: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleFreshLogin = async (): Promise<void> => {
    const active = manager.getActiveProfile();
    const auth = manager.inspectCurrentAuth();

    if (auth.exists && auth.valid && !active) {
      const saveFirst = await vscode.window.showWarningMessage(
        'Your current Codex account is not saved yet. Save it before preparing a fresh login?',
        { modal: true },
        'Save First',
        'Continue Without Saving'
      );
      if (!saveFirst) {
        return;
      }
      if (saveFirst === 'Save First') {
        await handleSaveCurrent();
      }
    }

    try {
      manager.prepareFreshLogin();
      refreshStatusBar();
      const choice = await vscode.window.showInformationMessage(
        'Ready for fresh login (previous account token preserved). Reload window to sign in with another Codex account.',
        'Reload Window',
        'Later'
      );
      if (choice === 'Reload Window') {
        await vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    } catch (err) {
      vscode.window.showErrorMessage(
        `Failed to prepare fresh login: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleRename = async (targetId?: string): Promise<void> => {
    const store = manager.loadStore();
    if (store.profiles.length === 0) {
      vscode.window.showInformationMessage('No saved Codex profiles to rename.');
      return;
    }

    let profile = targetId ? store.profiles.find((p) => p.id === targetId) : undefined;
    if (!profile) {
      const picked = await vscode.window.showQuickPick(
        store.profiles.map((p) => ({
          label: p.name,
          description: p.accountHint,
          profile: p
        })),
        { placeHolder: 'Select a Codex profile to rename' }
      );
      profile = picked?.profile;
    }

    if (!profile) {
      return;
    }

    const newName = await vscode.window.showInputBox({
      title: 'Rename Codex Profile',
      prompt: `Enter a new name for "${profile.name}"`,
      value: profile.name
    });

    if (!newName) {
      return;
    }

    try {
      const updated = manager.renameAccount(profile.id, newName);
      refreshStatusBar();
      vscode.window.showInformationMessage(`Renamed profile to "${updated.name}".`);
    } catch (err) {
      vscode.window.showErrorMessage(
        `Failed to rename profile: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleRemove = async (targetId?: string): Promise<void> => {
    const store = manager.loadStore();
    if (store.profiles.length === 0) {
      vscode.window.showInformationMessage('No saved Codex profiles to remove.');
      return;
    }

    let profile = targetId ? store.profiles.find((p) => p.id === targetId) : undefined;
    if (!profile) {
      const picked = await vscode.window.showQuickPick(
        store.profiles.map((p) => ({
          label: p.name,
          description: p.accountHint,
          profile: p
        })),
        { placeHolder: 'Select a Codex profile to remove' }
      );
      profile = picked?.profile;
    }

    if (!profile) {
      return;
    }

    const confirm = await vscode.window.showWarningMessage(
      `Remove saved Codex profile "${profile.name}"? (This only deletes the saved copy, not your active auth.json.)`,
      { modal: true },
      'Remove'
    );

    if (confirm !== 'Remove') {
      return;
    }

    try {
      manager.removeAccount(profile.id);
      refreshStatusBar();
      vscode.window.showInformationMessage(`Removed Codex profile "${profile.name}".`);
    } catch (err) {
      vscode.window.showErrorMessage(
        `Failed to remove profile: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const refreshLiveUsage = async (): Promise<void> => {
    const store = manager.loadStore();
    const activeAuthLive = await usageTracker.fetchLiveUsageForAuthFile(manager.authFilePath);
    if (activeAuthLive && store.activeProfileId) {
      manager.saveProfileRateLimit(store.activeProfileId, activeAuthLive);
    }

    // Fetch live usage for all saved profiles in parallel
    await Promise.all(
      store.profiles.map(async (p) => {
        if (p.id === store.activeProfileId && activeAuthLive) {
          return;
        }
        const live = await usageTracker.fetchLiveUsageForAuthFile(
          manager.getProfileFilePathForId(p.id)
        );
        if (live) {
          manager.saveProfileRateLimit(p.id, live);
        }
      })
    );

    refreshStatusBar();

    // Auto-switch to another available account when active account hits its limit
    const autoSwitch = vscode.workspace
      .getConfiguration('codexSwitcher')
      .get<boolean>('autoSwitchOnLimitReached', true);

    if (autoSwitch && !isAutoSwitching) {
      const updatedStore = manager.loadStore();
      const activeProfile = updatedStore.profiles.find(
        (p) => p.id === updatedStore.activeProfileId
      );
      if (activeProfile && isProfileExhausted(activeProfile)) {
        const candidates = updatedStore.profiles
          .filter((p) => p.id !== activeProfile.id && !isProfileExhausted(p))
          .sort((a, b) => getProfileRemainingScore(b) - getProfileRemainingScore(a));

        if (candidates.length > 0) {
          warnedAllExhausted = false;
          isAutoSwitching = true;
          try {
            const next = candidates[0];
            vscode.window.showInformationMessage(
              `LLMSwitcher: Kuota "${activeProfile.name}" habis. Otomatis pindah ke "${next.name}".`
            );
            await handleSwitch(next.id);
          } finally {
            isAutoSwitching = false;
          }
        } else if (!warnedAllExhausted && updatedStore.profiles.length > 1) {
          warnedAllExhausted = true;
          vscode.window.showWarningMessage(
            'LLMSwitcher: Semua akun Codex tersimpan sedang mencapai batas kuota.'
          );
        }
      } else {
        warnedAllExhausted = false;
      }
    }
  };

  const runnerHelper = new CodexRunner();
  let cachedAgyQuotas: AgyQuotaItem[] = [];

  const isBinaryAvailable = (resolvedPath: string): boolean => {
    if (path.isAbsolute(resolvedPath)) {
      return fs.existsSync(resolvedPath);
    }
    const envPath = process.env.PATH ?? '';
    const dirs = envPath.split(path.delimiter).filter(Boolean);
    const exts = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];
    for (const dir of dirs) {
      for (const ext of exts) {
        if (fs.existsSync(path.join(dir, resolvedPath + ext))) {
          return true;
        }
      }
    }
    return false;
  };

  const refreshAgyQuota = async (): Promise<void> => {
    const agyBin = runnerHelper.resolveAgyBinary();
    if (!isBinaryAvailable(agyBin)) return;
    await new Promise<void>((resolve) => {
      execFile(agyBin, ['usage'], { timeout: 8000, windowsHide: true }, (err, stdout) => {
        if (!err && stdout) {
          const parsed: AgyQuotaItem[] = [];
          for (const line of stdout.split(/\r?\n/)) {
            const parts = line.split('\t').map((s) => s.trim());
            if (parts.length >= 3 && parts[2].endsWith('%')) {
              const pct = parseFloat(parts[2].replace('%', ''));
              if (!Number.isNaN(pct)) {
                parsed.push({
                  label: `${parts[0]} • ${parts[1]}`,
                  leftPct: pct,
                  resetsAt: parts[3] || undefined
                });
              }
            }
          }
          if (parsed.length > 0) {
            cachedAgyQuotas = parsed;
            DashboardPanel.refreshIfOpen();
          }
        }
        resolve();
      });
    });
  };

  const getProviderStatuses = (authHint?: string, authValid?: boolean): LlmProviderStatus[] => {
    const home = os.homedir();
    const codexBin = runnerHelper.resolveCodexBinary();
    const agyBin = runnerHelper.resolveAgyBinary();
    const claudeBin = runnerHelper.resolveClaudeBinary();
    const geminiBin = runnerHelper.resolveGeminiBinary();

    const agyInstalled = isBinaryAvailable(agyBin);
    const claudeInstalled = isBinaryAvailable(claudeBin);
    const geminiInstalled = isBinaryAvailable(geminiBin);

    const geminiAuthed = fs.existsSync(path.join(home, '.gemini', 'oauth_creds.json'));
    let geminiEmail = '';
    try {
      const gaPath = path.join(home, '.gemini', 'google_accounts.json');
      if (fs.existsSync(gaPath)) {
        const ga = JSON.parse(fs.readFileSync(gaPath, 'utf8')) as Record<string, unknown>;
        if (typeof ga.active === 'string') geminiEmail = ga.active;
      }
    } catch {
      // ignore
    }

    let claudeEmail = '';
    try {
      const cjPath = path.join(home, '.claude.json');
      if (fs.existsSync(cjPath)) {
        const cj = JSON.parse(fs.readFileSync(cjPath, 'utf8')) as Record<string, unknown>;
        const oa = cj.oauthAccount as Record<string, unknown> | undefined;
        if (typeof oa?.emailAddress === 'string') claudeEmail = oa.emailAddress;
      }
    } catch {
      // ignore
    }
    const claudeAuthed =
      Boolean(claudeEmail) ||
      fs.existsSync(path.join(home, '.claude', '.credentials.json'));

    return [
      {
        id: 'codex',
        name: '⚡ OpenAI Codex CLI',
        installed: isBinaryAvailable(codexBin),
        accountHint: authValid ? `Login: ${authHint || 'Active'}` : 'Belum login Codex (~/.codex/auth.json)',
        installHint: 'npm install -g @openai/codex'
      },
      {
        id: 'agy',
        name: '🚀 Google Antigravity (agy)',
        installed: agyInstalled,
        accountHint: agyInstalled
          ? cachedAgyQuotas.length > 0
            ? 'Login Aktif (~/.gemini/bin/agy.exe) • Kuota live terdeteksi'
            : 'Terpasang (~/.gemini/bin/agy.exe)'
          : 'agy CLI belum terdeteksi',
        quotas: cachedAgyQuotas,
        installHint: 'Install Antigravity CLI (agy)'
      },
      {
        id: 'claude',
        name: '🟣 Claude Code CLI',
        installed: claudeInstalled,
        accountHint: claudeInstalled
          ? claudeEmail
            ? `Login: ${claudeEmail}`
            : claudeAuthed
              ? 'CLI terpasang & sesi terdeteksi'
              : 'CLI terpasang — belum login'
          : 'Belum terinstall — npm install -g @anthropic-ai/claude-code',
        installHint: 'npm install -g @anthropic-ai/claude-code'
      },
      {
        id: 'gemini',
        name: '🔵 Gemini CLI',
        installed: geminiInstalled,
        accountHint: geminiInstalled
          ? geminiEmail
            ? `Login: ${geminiEmail}`
            : geminiAuthed
              ? 'Terhubung (~/.gemini/oauth_creds.json)'
              : 'CLI terpasang — belum login'
          : 'Belum terinstall — npm install -g @google/gemini-cli',
        installHint: 'npm install -g @google/gemini-cli'
      }
    ];
  };

  const openDashboard = (): void => {
    DashboardPanel.createOrShow({
      getState: () => {
        const usage = usageTracker.getUsageSummary(7);
        const active = manager.syncActiveProfileRateLimit(usage.latestRateLimit);
        const store = manager.loadStore();
        const auth = manager.inspectCurrentAuth();
        const matchesActive =
          active &&
          (!auth.accountHint || !active.accountHint || auth.accountHint === active.accountHint);
        const activeAgent = context.globalState.get<AgentBackend>('yukiSelectedAgent', 'codex');
        return {
          activeProfile: matchesActive ? active : undefined,
          profiles: store.profiles,
          authHint: auth.accountHint,
          planType: auth.planType ?? (matchesActive ? active?.planType : undefined),
          activeRateLimit: matchesActive ? active?.rateLimit : undefined,
          authValid: auth.exists && auth.valid,
          usage,
          activeAgent,
          providers: getProviderStatuses(auth.accountHint, auth.exists && auth.valid)
        };
      },
      onSwitch: async (id) => {
        await handleSwitch(id);
        await refreshLiveUsage();
      },
      onSaveCurrent: handleSaveCurrent,
      onFreshLogin: handleFreshLogin,
      onRename: (id) => handleRename(id),
      onRemove: (id) => handleRemove(id),
      onOpenFolder: async () => {
        manager.ensureProfilesDir();
        await vscode.env.openExternal(vscode.Uri.file(manager.profilesDir));
      },
      onRefreshLive: async () => {
        await Promise.all([refreshLiveUsage(), refreshAgyQuota()]);
      },
      onSelectAgent: async (agent) => {
        await context.globalState.update('yukiSelectedAgent', agent);
        chatProvider?.setActiveAgent(agent);
        vscode.window.showInformationMessage(`Agent aktif Yuki Chat diganti ke: ${agent.toUpperCase()}`);
      },
      onProviderLogin: async (agent) => {
        if (agent === 'codex') {
          await handleFreshLogin();
          return;
        }
        const term = vscode.window.createTerminal(`LLMSwitcher: ${agent}`);
        term.show(true);
        if (agent === 'agy') {
          const bin = runnerHelper.resolveAgyBinary();
          term.sendText(bin.includes(' ') ? `& "${bin}"` : bin);
        } else if (agent === 'claude') {
          term.sendText(isBinaryAvailable(runnerHelper.resolveClaudeBinary()) ? 'claude' : 'npm install -g @anthropic-ai/claude-code && claude');
        } else if (agent === 'gemini') {
          term.sendText(isBinaryAvailable(runnerHelper.resolveGeminiBinary()) ? 'gemini' : 'npm install -g @google/gemini-cli && gemini');
        }
      }
    });

    void refreshLiveUsage();
    void refreshAgyQuota();
  };

  const refreshInterval = setInterval(() => {
    void refreshLiveUsage();
  }, 60_000);
  context.subscriptions.push({ dispose: () => clearInterval(refreshInterval) });

  setTimeout(() => {
    void refreshLiveUsage();
  }, 1500);

  chatProvider = new ChatViewProvider(
    context,
    manager,
    openDashboard,
    () => {
      void refreshLiveUsage();
    }
  );

  let lastActivitySent = 0;
  const sendEditorActivity = (kind: 'typing' | 'cursor', editor?: vscode.TextEditor): void => {
    const now = Date.now();
    if (now - lastActivitySent < 110) return;
    lastActivitySent = now;

    const ed = editor ?? vscode.window.activeTextEditor;
    let lineRatio = 0.5;
    let fileName: string | undefined;
    if (ed && ed.document.lineCount > 0) {
      lineRatio = ed.selection.active.line / Math.max(1, ed.document.lineCount);
      fileName = path.basename(ed.document.fileName);
    }
    chatProvider?.notifyEditorActivity(kind, lineRatio, fileName);
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ChatViewProvider.viewType, chatProvider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.contentChanges.length > 0) {
        sendEditorActivity('typing');
      }
    }),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      sendEditorActivity('cursor', e.textEditor);
    }),
    vscode.commands.registerCommand('codexSwitcher.openYukiChat', async () => {
      await vscode.commands.executeCommand('llmSwitcher.yukiChatView.focus');
    }),
    vscode.commands.registerCommand('codexSwitcher.openDashboard', openDashboard),
    vscode.commands.registerCommand('codexSwitcher.switchTo', async (profileId?: string) => {
      if (profileId) {
        await handleSwitch(profileId);
      }
    }),
    vscode.commands.registerCommand('codexSwitcher.switchAccount', async () => {
      const store = manager.loadStore();
      const items: AccountQuickPickItem[] = store.profiles.map((profile) => {
        const isActive = profile.id === store.activeProfileId;
        return {
          label: `${isActive ? '$(check) ' : ''}${profile.name}`,
          description: isActive ? 'Active' : profile.accountHint,
          detail: isActive && profile.accountHint ? profile.accountHint : undefined,
          action: 'switch',
          profile
        };
      });

      if (items.length > 0) {
        items.push({
          label: '',
          kind: vscode.QuickPickItemKind.Separator,
          action: 'save'
        });
      }

      items.push({
        label: '$(add) Save Current Account...',
        description: 'Save active ~/.codex/auth.json as a profile',
        action: 'save'
      });

      items.push({
        label: '$(person-add) Add Another Account (Fresh Login)...',
        description: 'Clear local auth.json without revoking current account token',
        action: 'freshLogin'
      });

      if (store.profiles.length > 0) {
        items.push({
          label: '$(edit) Rename Account...',
          action: 'rename'
        });
        items.push({
          label: '$(trash) Remove Account...',
          action: 'remove'
        });
      }

      items.push({
        label: '$(folder-opened) Open Profiles Folder',
        description: manager.profilesDir,
        action: 'openFolder'
      });

      const selection = await vscode.window.showQuickPick(items, {
        title: 'Codex Account Switcher',
        placeHolder: 'Select an account to switch to, or manage saved profiles'
      });

      if (!selection) {
        return;
      }

      switch (selection.action) {
        case 'switch':
          if (selection.profile) {
            await handleSwitch(selection.profile.id);
          }
          break;
        case 'save':
          await handleSaveCurrent();
          break;
        case 'freshLogin':
          await handleFreshLogin();
          break;
        case 'rename':
          await handleRename();
          break;
        case 'remove':
          await handleRemove();
          break;
        case 'openFolder':
          manager.ensureProfilesDir();
          await vscode.env.openExternal(vscode.Uri.file(manager.profilesDir));
          break;
      }
    }),

    vscode.commands.registerCommand('codexSwitcher.saveCurrentAccount', handleSaveCurrent),
    vscode.commands.registerCommand('codexSwitcher.prepareFreshLogin', handleFreshLogin),
    vscode.commands.registerCommand('codexSwitcher.renameAccount', handleRename),
    vscode.commands.registerCommand('codexSwitcher.removeAccount', handleRemove),
    vscode.commands.registerCommand('codexSwitcher.openProfilesFolder', async () => {
      manager.ensureProfilesDir();
      await vscode.env.openExternal(vscode.Uri.file(manager.profilesDir));
    })
  );

  refreshStatusBar();
}

export function deactivate(): void {}
