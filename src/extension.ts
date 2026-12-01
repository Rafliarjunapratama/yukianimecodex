import * as path from 'path';
import * as vscode from 'vscode';
import { ChatViewProvider } from './chatViewProvider';
import { DashboardPanel } from './dashboardPanel';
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
        return {
          activeProfile: matchesActive ? active : undefined,
          profiles: store.profiles,
          authHint: auth.accountHint,
          planType: auth.planType ?? (matchesActive ? active?.planType : undefined),
          activeRateLimit: matchesActive ? active?.rateLimit : undefined,
          authValid: auth.exists && auth.valid,
          usage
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
      onRefreshLive: refreshLiveUsage
    });

    void refreshLiveUsage();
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
