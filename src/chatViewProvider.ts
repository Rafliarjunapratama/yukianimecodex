import { execFile } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { AgentBackend, CodexRunner } from './codexRunner';
import { HermesSkill, HermesSkillManager } from './hermesSkillManager';
import { ProfileManager } from './profileManager';

export type YukiMood =
  | 'smile'
  | 'happy'
  | 'curious'
  | 'thoughtful'
  | 'surprised'
  | 'wink';

export interface ChatMessageItem {
  role: 'user' | 'assistant' | 'tool' | 'error';
  text: string;
}

export interface ChatSession {
  id: string;
  title: string;
  threadId?: string;
  agent?: AgentBackend;
  updatedAt: string;
  messages: ChatMessageItem[];
}

/**
 * Provides the interactive 2D VTuber (Yuki Suou) + Codex Chat sidebar view.
 * Users can drag this view to the right Secondary Side Bar of VS Code.
 */
export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'llmSwitcher.yukiChatView';

  private view?: vscode.WebviewView;
  private threadId?: string;
  private activeSessionId?: string;
  private isAuditingProject = false;
  private lastProjectAuditAt = 0;
  private readonly runner = new CodexRunner();
  private readonly skillManager: HermesSkillManager;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly manager: ProfileManager,
    private readonly onOpenDashboard: () => void,
    private readonly onAfterTurn: () => void
  ) {
    this.skillManager = new HermesSkillManager(this.context.extensionUri.fsPath);
  }

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;

    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const customBgPath = this.context.globalState.get<string>('yukiCustomBgPath');
    const workspaceRoots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri);
    const localResourceRoots: vscode.Uri[] = [
      mediaRoot,
      vscode.Uri.file(os.tmpdir()),
      ...workspaceRoots
    ];
    if (customBgPath) {
      localResourceRoots.push(vscode.Uri.file(path.dirname(customBgPath)));
    }

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots
    };

    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(
      async (msg: {
        type: string;
        text?: string;
        theme?: string;
        mood?: YukiMood;
        model?: string;
        enabled?: boolean;
        sessionId?: string;
        fileName?: string;
        skillId?: string;
        autoTest?: boolean;
        imagePath?: string;
        imageDataUrl?: string;
        agent?: AgentBackend;
      }) => {
        switch (msg.type) {
          case 'sendPrompt':
            if (msg.text && msg.text.trim()) {
              await this.handlePrompt(
                msg.text.trim(),
                msg.model,
                msg.skillId,
                msg.autoTest,
                msg.imagePath,
                msg.agent
              );
            }
            break;
          case 'stopPrompt':
            this.runner.abort();
            this.postMessage({ type: 'status', running: false, mood: 'smile' });
            break;
          case 'newChat':
            this.runner.abort();
            await this.startNewSession();
            break;
          case 'loadSession':
            if (msg.sessionId) {
              this.runner.abort();
              await this.loadSessionById(msg.sessionId);
            }
            break;
          case 'deleteSession':
            if (msg.sessionId) {
              await this.deleteSessionById(msg.sessionId);
            }
            break;
          case 'getHistory':
            this.sendHistoryState();
            break;
          case 'requestProactiveInsight':
            await this.handleProactiveInsight(msg.fileName);
            break;
          case 'openDashboard':
            this.onOpenDashboard();
            break;
          case 'toggleSidebarSide': {
            const cmds = new Set(await vscode.commands.getCommands(true));
            if (cmds.has('workbench.action.toggleAuxiliaryBar')) {
              await vscode.commands.executeCommand('workbench.action.toggleAuxiliaryBar');
            }
            void vscode.window.showInformationMessage(
              'Tips: Drag ikon Yuki ke panel kanan (Secondary Side Bar) agar Explorer tetap di kiri dan Yuki Chat di kanan.'
            );
            break;
          }
          case 'saveTheme':
            if (msg.theme) {
              await this.context.globalState.update('yukiBgTheme', msg.theme);
            }
            break;
          case 'saveModel':
            if (msg.model) {
              await this.context.globalState.update('yukiSelectedModel', msg.model);
            }
            break;
          case 'saveAgent':
            if (msg.agent) {
              const prev = this.context.globalState.get<AgentBackend>('yukiSelectedAgent', 'codex');
              await this.context.globalState.update('yukiSelectedAgent', msg.agent);
              if (prev !== msg.agent) {
                this.threadId = undefined;
              }
            }
            break;
          case 'saveVoice':
            if (typeof msg.enabled === 'boolean') {
              await this.context.globalState.update('yukiVoiceEnabled', msg.enabled);
            }
            break;
          case 'saveProactive':
            if (typeof msg.enabled === 'boolean') {
              await this.context.globalState.update('yukiProactiveEnabled', msg.enabled);
            }
            break;
          case 'saveAutoAudit':
            if (typeof msg.enabled === 'boolean') {
              await this.context.globalState.update('yukiAutoAuditEnabled', msg.enabled);
            }
            break;
          case 'saveHermesSkill':
            if (typeof msg.skillId === 'string') {
              await this.context.globalState.update('yukiHermesSkill', msg.skillId);
            }
            break;
          case 'saveHermesAutoTest':
            if (typeof msg.enabled === 'boolean') {
              await this.context.globalState.update('yukiHermesAutoTest', msg.enabled);
            }
            break;
          case 'saveSleepMode':
            if (typeof msg.enabled === 'boolean') {
              await this.context.globalState.update('yukiSleepMode', msg.enabled);
            }
            break;
          case 'refreshSkills':
            const refreshedSkills = this.skillManager.discoverSkills();
            this.postMessage({
              type: 'skillsList',
              skills: refreshedSkills.map((skill) => ({
                ...skill,
                shortDescription: this.getSkillShortDescription(skill.name, skill.category)
              })),
            });
            break;
          case 'captureWebScreen':
            await this.handleCaptureWebScreen();
            break;
          case 'pickAttachImage':
            await this.handlePickAttachImage();
            break;
          case 'pasteImage':
            if (msg.imageDataUrl) {
              await this.handlePastedImage(msg.imageDataUrl);
            }
            break;
          case 'requestCustomTts':
            if (msg.text) {
              await this.handleCustomTtsRequest(msg.text);
            }
            break;
          case 'playNativeWav':
            this.playTempWavNatively();
            break;
          case 'pickCustomBg':
            await this.pickCustomBackground();
            break;
        }
      }
    );

    this.ensureSessionInitialized();
    this.syncAccountBanner();
    this.sendActiveSessionMessages();
    this.sendHistoryState();
  }

  public syncAccountBanner(): void {
    const active = this.manager.getActiveProfile();
    const auth = this.manager.inspectCurrentAuth();
    const label = active?.name ?? auth.accountHint ?? 'Not Logged In';
    this.postMessage({ type: 'accountInfo', label });
  }

  public setActiveAgent(agent: AgentBackend): void {
    this.threadId = undefined;
    this.postMessage({ type: 'setAgent', agent });
  }

  public notifyEditorActivity(
    kind: 'typing' | 'cursor',
    lineRatio?: number,
    fileName?: string
  ): void {
    if (this.context.globalState.get<boolean>('yukiSleepMode', false)) return;
    this.postMessage({
      type: 'editorActivity',
      kind,
      lineRatio: typeof lineRatio === 'number' ? lineRatio : 0.5,
      fileName
    });
  }

  private async pickCustomBackground(): Promise<void> {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { Images: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
      title: 'Pilih Gambar Background Panel Chat Yuki'
    });
    if (!picked || picked.length === 0 || !this.view) {
      return;
    }

    const fileUri = picked[0];
    await this.context.globalState.update('yukiCustomBgPath', fileUri.fsPath);
    await this.context.globalState.update('yukiBgTheme', 'custom');

    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const dirUri = vscode.Uri.file(require('path').dirname(fileUri.fsPath));
    this.view.webview.options = {
      enableScripts: true,
      localResourceRoots: [mediaRoot, dirUri]
    };
    this.view.webview.html = this.getHtml(this.view.webview);
  }

  private getAvailableModels(): string[] {
    const models = new Set<string>(['auto']);
    try {
      const cachePath = path.join(os.homedir(), '.codex', 'models_cache.json');
      if (fs.existsSync(cachePath)) {
        const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as {
          models?: Array<{ slug?: string }>;
        };
        if (Array.isArray(parsed.models)) {
          for (const m of parsed.models) {
            if (typeof m.slug === 'string' && m.slug.trim()) {
              models.add(m.slug.trim());
            }
          }
        }
      }
    } catch {
      // ignore cache read error
    }
    for (const fallback of [
      'gpt-6.2-astra',
      'gpt-6.2-sol',
      'gpt-6.1-sol',
      'gpt-6-astra',
      'gpt-5.6-luna',
      'gpt-5.3-codex',
      'gpt-5.2-codex',
      'gpt-5.1-codex-mini',
      'o3'
    ]) {
      models.add(fallback);
    }
    return Array.from(models);
  }

  private getModelDisplayName(model: string): string {
    const names: Record<string, string> = {
      auto: 'Model: Auto',
      'gpt-6.2-astra': 'GPT-6.2 Astra · Coding kompleks',
      'gpt-6.2-sol': 'GPT-6.2 Sol · Serbaguna',
      'gpt-6.1-sol': 'GPT-6.1 Sol',
      'gpt-6-astra': 'GPT-6 Astra',
      'gpt-5.6-luna': 'GPT-5.6 Luna · Cepat',
      'gpt-5.3-codex': 'GPT-5.3 Codex',
      'gpt-5.2-codex': 'GPT-5.2 Codex',
      'gpt-5.1-codex-mini': 'GPT-5.1 Codex Mini',
      o3: 'o3'
    };
    return names[model] ?? model;
  }

  private getSkillShortDescription(name: string, category: string): string {
    const descriptions: Record<string, string> = {
      'code-generator': 'Buat kode baru',
      'code-refactor': 'Rapikan kode',
      'codebase-mapper': 'Petakan proyek',
      'dependency-manager': 'Kelola dependensi',
      'feature-planner': 'Rencanakan fitur',
      'legacy-code-modernizer': 'Perbarui kode lama',
      'project-analyzer': 'Analisis proyek',
      'software-architect': 'Rancang struktur aplikasi',
      'aceternity-ui': 'Buat komponen UI interaktif',
      heroui: 'Rancang komponen antarmuka',
      'magic-ui': 'Tambahkan efek visual',
      'react-bits': 'Buat komponen React',
      'twentyfirst-dev': 'Terapkan pola UI modern',
      'gsap-animation': 'Buat animasi GSAP',
      'lottie-animation': 'Gunakan animasi Lottie',
      'lucide-icons': 'Pilih ikon antarmuka',
      'motion-animation': 'Buat animasi antarmuka',
      'react-flow': 'Buat diagram alur',
      'recharts-dashboard': 'Buat grafik dashboard',
      'threejs-visualization': 'Buat visualisasi 3D',
      'drizzle-orm': 'Kelola skema dan query',
      'laravel-backend': 'Bangun backend Laravel',
      'prisma-orm': 'Kelola model data',
      'react-hook-form': 'Buat form React',
      'swagger-openapi': 'Dokumentasikan API',
      'tanstack-query': 'Kelola data server',
      'zod-validation': 'Validasi data',
      'api-security-auditor': 'Audit keamanan API',
      'authentication-security': 'Amankan proses login',
      'authorization-rbac': 'Atur hak akses',
      'csrf-protection': 'Cegah serangan CSRF',
      'file-upload-security': 'Amankan unggahan berkas',
      'idor-access-control': 'Cegah akses data ilegal',
      'laravel-security': 'Audit keamanan Laravel',
      'php-security': 'Audit keamanan PHP',
      'security-code-review': 'Tinjau keamanan kode',
      'security-report-generator': 'Susun laporan keamanan',
      'sql-injection-auditor': 'Cegah injeksi SQL',
      'xss-security': 'Cegah serangan XSS'
    };
    if (descriptions[name]) return descriptions[name];
    const categoryDescriptions: Record<string, string> = {
      '1-core': 'Bantu pengerjaan kode',
      '2-ui-ux': 'Bantu desain antarmuka',
      '3-animation-visual': 'Bantu visual dan animasi',
      '4-backend-api': 'Bantu backend dan API',
      'cyber-security': 'Bantu keamanan aplikasi',
      workspace: 'Panduan khusus proyek'
    };
    return categoryDescriptions[category] || 'Panduan tugas khusus';
  }

  private async synthesizeEdgeFemaleTts(text: string): Promise<string | null> {
    const tts = new MsEdgeTTS();
    try {
      const isJa = /[\u3040-\u30ff\u4e00-\u9faf]/.test(text);
      const voice = isJa ? 'ja-JP-NanamiNeural' : 'id-ID-GadisNeural';
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(text, { pitch: '+8Hz', rate: '+4%' });
      const chunks: Buffer[] = [];
      for await (const chunk of audioStream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const buf = Buffer.concat(chunks);
      if (buf.length === 0) return null;
      return `data:audio/mp3;base64,${buf.toString('base64')}`;
    } catch {
      return null;
    } finally {
      try {
        tts.close();
      } catch {
        // ignore close error
      }
    }
  }

  private async handleCustomTtsRequest(text: string): Promise<void> {
    if (
      this.context.globalState.get<boolean>('yukiSleepMode', false) ||
      !this.context.globalState.get<boolean>('yukiVoiceEnabled', true)
    ) {
      this.postMessage({ type: 'ttsNativeDone' });
      return;
    }

    const ttsUrlTemplate = vscode.workspace
      .getConfiguration('codexSwitcher')
      .get<string>('yukiTtsUrl', '')
      .trim();

    if (ttsUrlTemplate) {
      try {
        const url = ttsUrlTemplate.replace('{text}', encodeURIComponent(text));
        const res = await fetch(url, { signal: AbortSignal.timeout(25000) });
        if (res.ok) {
          const rawType = res.headers.get('content-type') || 'audio/wav';
          const contentType = rawType.startsWith('audio/') ? rawType : 'audio/wav';
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 0) {
            const dataUri = `data:${contentType};base64,${buf.toString('base64')}`;
            const tempWav = path.join(os.tmpdir(), 'llmswitcher_yuki.wav');
            try {
              fs.writeFileSync(tempWav, buf);
            } catch {
              // ignore temp write error
            }
            if (!this.context.globalState.get<boolean>('yukiVoiceEnabled', true)) {
              this.postMessage({ type: 'ttsNativeDone' });
              return;
            }
            this.postMessage({ type: 'playTtsAudio', dataUri, hasLocalWav: true });
            return;
          }
        }
      } catch {
        // Fall through to Edge Female Neural TTS
      }
    }

    const edgeDataUri = await this.synthesizeEdgeFemaleTts(text);
    if (edgeDataUri && this.context.globalState.get<boolean>('yukiVoiceEnabled', true)) {
      this.postMessage({ type: 'playTtsAudio', dataUri: edgeDataUri, hasLocalWav: false });
      return;
    }
    this.postMessage({ type: 'ttsNativeDone' });
  }

  private playTempWavNatively(): void {
    if (process.platform !== 'win32') return;
    const tempWav = path.join(os.tmpdir(), 'llmswitcher_yuki.wav');
    if (!fs.existsSync(tempWav)) return;
    execFile(
      'powershell',
      ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${tempWav.replace(/'/g, "''")}').PlaySync()`],
      { windowsHide: true },
      () => {
        this.postMessage({ type: 'ttsNativeDone' });
      }
    );
  }

  private loadSessions(): ChatSession[] {
    const raw = this.context.globalState.get<ChatSession[]>('yukiChatSessions');
    return Array.isArray(raw) ? raw : [];
  }

  private async saveSessions(sessions: ChatSession[]): Promise<void> {
    await this.context.globalState.update('yukiChatSessions', sessions.slice(0, 40));
  }

  private ensureSessionInitialized(): void {
    const sessions = this.loadSessions();
    const savedActiveId = this.context.globalState.get<string>('yukiActiveSessionId');
    const found = sessions.find((s) => s.id === savedActiveId) ?? sessions[0];
    if (found) {
      this.activeSessionId = found.id;
      this.threadId = found.threadId;
    } else {
      const id = `chat-${Date.now()}`;
      const fresh: ChatSession = {
        id,
        title: 'Percakapan Baru',
        updatedAt: new Date().toISOString(),
        messages: []
      };
      this.activeSessionId = id;
      this.threadId = undefined;
      void this.saveSessions([fresh]);
      void this.context.globalState.update('yukiActiveSessionId', id);
    }
  }

  private async startNewSession(): Promise<void> {
    const sessions = this.loadSessions();
    const id = `chat-${Date.now()}`;
    const fresh: ChatSession = {
      id,
      title: 'Percakapan Baru',
      updatedAt: new Date().toISOString(),
      messages: []
    };
    this.activeSessionId = id;
    this.threadId = undefined;
    await this.saveSessions([fresh, ...sessions]);
    await this.context.globalState.update('yukiActiveSessionId', id);
    this.postMessage({ type: 'resetChat' });
    this.sendHistoryState();
  }

  private async loadSessionById(sessionId: string): Promise<void> {
    const sessions = this.loadSessions();
    const target = sessions.find((s) => s.id === sessionId);
    if (!target) return;
    this.activeSessionId = target.id;
    this.threadId = target.threadId;
    await this.context.globalState.update('yukiActiveSessionId', target.id);
    this.sendActiveSessionMessages();
    this.sendHistoryState();
  }

  private async deleteSessionById(sessionId: string): Promise<void> {
    const sessions = this.loadSessions().filter((s) => s.id !== sessionId);
    await this.saveSessions(sessions);
    if (this.activeSessionId === sessionId) {
      if (sessions.length > 0) {
        this.activeSessionId = sessions[0].id;
        this.threadId = sessions[0].threadId;
        await this.context.globalState.update('yukiActiveSessionId', sessions[0].id);
        this.sendActiveSessionMessages();
      } else {
        await this.startNewSession();
        return;
      }
    }
    this.sendHistoryState();
  }

  private async appendMessageToSession(item: ChatMessageItem, newThreadId?: string): Promise<void> {
    if (!this.activeSessionId) {
      this.ensureSessionInitialized();
    }
    const sessions = this.loadSessions();
    const idx = sessions.findIndex((s) => s.id === this.activeSessionId);
    if (idx === -1) return;

    const sess = sessions[idx];
    sess.messages.push(item);
    if (newThreadId) sess.threadId = newThreadId;
    if (item.role === 'user' && (sess.title === 'Percakapan Baru' || !sess.title)) {
      sess.title = item.text.replace(/\s+/g, ' ').trim().slice(0, 42) || 'Percakapan';
    }
    sess.updatedAt = new Date().toISOString();

    // Move active session to top
    sessions.splice(idx, 1);
    sessions.unshift(sess);
    await this.saveSessions(sessions);
    this.sendHistoryState();
  }

  private sendActiveSessionMessages(): void {
    const sessions = this.loadSessions();
    const active = sessions.find((s) => s.id === this.activeSessionId);
    this.postMessage({
      type: 'loadMessages',
      messages: active?.messages ?? []
    });
  }

  private sendHistoryState(): void {
    const sessions = this.loadSessions().map((s) => ({
      id: s.id,
      title: s.title,
      updatedAt: s.updatedAt,
      count: s.messages.length,
      active: s.id === this.activeSessionId
    }));
    this.postMessage({ type: 'historyList', sessions });
  }

  private async handleProactiveInsight(fileName?: string): Promise<void> {
    if (this.context.globalState.get<boolean>('yukiSleepMode', false)) return;
    if (!this.context.globalState.get<boolean>('yukiAutoAuditEnabled', false)) return;
    if (this.runner.isRunning() || this.isAuditingProject) return;
    const now = Date.now();
    if (now - this.lastProjectAuditAt < 120_000) return;

    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!cwd && !fileName) return;

    this.isAuditingProject = true;
    this.lastProjectAuditAt = now;
    this.postMessage({ type: 'proactiveThinking' });

    const sessions = this.loadSessions();
    const active = sessions.find((s) => s.id === this.activeSessionId);
    const recentUser = active?.messages
      .filter((m) => m.role === 'user')
      .slice(-2)
      .map((m) => m.text.slice(0, 120))
      .join(' | ');

    const activeEditorFile = vscode.window.activeTextEditor?.document.fileName;
    const targetHint = activeEditorFile || fileName || 'project ini';
    const topicHint = recentUser ? `Topik obrolan terakhir: "${recentUser}". ` : '';

    const auditPrompt =
      `Kamu adalah Yuki Suou (asisten coding anime yang ramah, cerdas, sedikit jail). ` +
      `${topicHint}Periksa singkat file atau project di "${targetHint}" secara read-only tanpa mengubah file apa pun. ` +
      `Temukan SATU kekurangan nyata yang spesifik (misalnya potensi bug, validasi yang kurang, celah keamanan, error handling, atau kode yang bisa dirapikan) ` +
      `lalu tanyakan langsung ke user dalam 1-2 kalimat singkat bahasa Indonesia yang natural agar dia tertarik memperbaikinya.`;

    const model = this.context.globalState.get<string>('yukiSelectedModel', 'auto');
    try {
      const finding = await this.runner.runQuickReadOnly(auditPrompt, cwd, model);
      if (finding && !this.runner.isRunning()) {
        await this.appendMessageToSession({ role: 'assistant', text: finding });
        this.postMessage({ type: 'proactiveMessage', text: finding, mood: 'smug' });
      }
    } finally {
      this.isAuditingProject = false;
    }
  }

  private async handleCaptureWebScreen(): Promise<void> {
    const lastUrl = this.context.globalState.get<string>(
      'yukiLastWebUrl',
      'http://localhost/'
    );
    const url = await vscode.window.showInputBox({
      title: 'Share Screen Web ke Yuki / Codex',
      prompt: 'Alamat sama: langsung review. Ganti seluruh alamat jika ingin membuka halaman lain.',
      value: lastUrl,
      placeHolder: 'http://localhost:3000'
    });
    if (!url || !url.trim()) return;

    const inputUrl = url.trim();
    const normalizedUrl = /^[a-z][a-z0-9+.-]*:\/\//i.test(inputUrl)
      ? inputUrl
      : `http://${inputUrl}`;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(normalizedUrl);
    } catch {
      void vscode.window.showWarningMessage('Alamat website tidak valid. Contoh: http://localhost:3000');
      return;
    }
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
      void vscode.window.showWarningMessage('Gunakan alamat HTTP/HTTPS tanpa username atau password.');
      return;
    }
    const cleanUrl = parsedUrl.toString();
    await this.context.globalState.update('yukiLastWebUrl', cleanUrl);

    const lastOpenedUrl = this.context.globalState.get<string>('yukiOpenedWebUrl', '');
    const isSamePage = lastOpenedUrl === cleanUrl;
    if (!isSamePage) {
      try {
        await vscode.commands.executeCommand('simpleBrowser.show', cleanUrl);
        await this.context.globalState.update('yukiOpenedWebUrl', cleanUrl);
      } catch {
        // Screenshot and review can still run if Simple Browser is unavailable.
      }
    }

    const outPng = path.join(os.tmpdir(), `llmswitcher_web_${Date.now()}.png`);
    const browserCandidates =
      process.platform === 'win32'
        ? [
            'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
          ]
        : process.platform === 'darwin'
          ? [
              '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
              '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
            ]
          : [
              '/usr/bin/google-chrome',
              '/usr/bin/chromium',
              '/usr/bin/chromium-browser',
              '/usr/bin/microsoft-edge'
            ];
    const browserExe = browserCandidates.find((p) => fs.existsSync(p));
    if (!browserExe) {
      void vscode.window.showWarningMessage(
        'Edge/Chrome tidak ditemukan untuk screenshot otomatis. Gunakan tombol 📎 Foto untuk melampirkan screenshot manual.'
      );
      return;
    }

    this.postMessage({ type: 'webCaptureLoading', loading: true, url: cleanUrl });
    execFile(
      browserExe,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--window-size=1280,800',
        `--screenshot=${outPng}`,
        cleanUrl
      ],
      { timeout: 20000, windowsHide: true },
      (err) => {
        this.postMessage({ type: 'webCaptureLoading', loading: false });
        if (err || !fs.existsSync(outPng) || !this.view) {
          void vscode.window.showErrorMessage(
            `Gagal capture screenshot dari ${cleanUrl}. Pastikan server lokalnya berjalan.`
          );
          return;
        }
        void this.handlePrompt(
          `Tinjau website ${cleanUrl} berdasarkan screenshot yang dilampirkan. Lakukan review visual langsung dengan fokus pada keterbacaan, hierarki informasi, navigasi, kontras, konsistensi komponen, dan kemungkinan masalah tampilan pada ukuran layar yang terlihat. Berikan temuan konkret beserta lokasi/elemen yang tampak dan saran perbaikan ringkas. Ini hanya review; jangan mengubah kode. Jika ada hal yang tidak bisa dipastikan dari screenshot, sebutkan batasannya.`,
          this.context.globalState.get<string>('yukiSelectedModel', 'auto'),
          'review',
          false,
          outPng
        ).catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          void vscode.window.showErrorMessage(`Gagal memulai review website: ${message}`);
        });
      }
    );
  }

  private async handlePickAttachImage(): Promise<void> {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { Images: ['png', 'jpg', 'jpeg', 'webp'] },
      title: 'Pilih Screenshot / Gambar untuk Dicek Yuki & Codex'
    });
    if (!picked || picked.length === 0 || !this.view) return;
    const fileUri = picked[0];
    const dirUri = vscode.Uri.file(path.dirname(fileUri.fsPath));
    const currentRoots = this.view.webview.options.localResourceRoots ?? [];
    this.view.webview.options = {
      enableScripts: true,
      localResourceRoots: [...currentRoots, dirUri]
    };
    const previewUri = this.view.webview.asWebviewUri(fileUri).toString();
    this.postMessage({
      type: 'attachedImage',
      path: fileUri.fsPath,
      previewUri,
      label: path.basename(fileUri.fsPath)
    });
  }

  private async handlePastedImage(dataUrl: string): Promise<void> {
    if (!this.view) return;

    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
    if (!match) {
      void vscode.window.showWarningMessage('Format gambar clipboard tidak didukung. Gunakan PNG, JPG, atau WebP.');
      return;
    }

    const mimeType = match[1];
    const imageBuffer = Buffer.from(match[2], 'base64');
    const maxImageBytes = 8 * 1024 * 1024;
    if (imageBuffer.length === 0 || imageBuffer.length > maxImageBytes) {
      void vscode.window.showWarningMessage('Ukuran gambar maksimal 8 MB.');
      return;
    }

    const hasValidSignature = mimeType === 'image/png'
      ? imageBuffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : mimeType === 'image/jpeg'
        ? imageBuffer[0] === 0xff && imageBuffer[1] === 0xd8 && imageBuffer[2] === 0xff
        : imageBuffer.toString('ascii', 0, 4) === 'RIFF' && imageBuffer.toString('ascii', 8, 12) === 'WEBP';
    if (!hasValidSignature) {
      void vscode.window.showWarningMessage('Isi clipboard bukan gambar PNG, JPG, atau WebP yang valid.');
      return;
    }

    const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType.slice('image/'.length);
    const imagePath = path.join(os.tmpdir(), `llmswitcher-paste-${crypto.randomUUID()}.${extension}`);
    await fs.promises.writeFile(imagePath, imageBuffer, { flag: 'wx' });
    const previewUri = this.view.webview.asWebviewUri(vscode.Uri.file(imagePath)).toString();
    this.postMessage({
      type: 'attachedImage',
      path: imagePath,
      previewUri,
      label: 'Gambar dari clipboard'
    });
  }

  private buildHermesPrompt(
    userPrompt: string,
    skillId: string,
    autoTest: boolean,
    sleepMode: boolean
  ): { effectivePrompt: string; banner?: string } {
    const wantsVisualChoices =
      skillId === 'review' ||
      /(desain|design|tampilan|layout|pilihan|opsi|warna|tema|mockup|ui|ux|slide|bandingkan)/i.test(
        userPrompt
      );
    const choiceRule =
      `[ATURAN PREVIEW & PILIHAN INTERAKTIF]\n` +
      `Jika kamu memberikan beberapa pilihan (mis. desain, layout, warna, atau opsi solusi), sertakan blok JSON di akhir jawaban dengan format persis:\n` +
      '```yuki-choices\n' +
      `[{"title":"Nama Opsi","description":"Penjelasan singkat","previewSvg":"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 280 120'>...</svg>","prompt":"Saya pilih Nama Opsi, silakan implementasikan."}]\n` +
      '```\n' +
      `Isi previewSvg dengan mockup SVG visual (280x120) yang menggambarkan tampilannya (atau pakai "imageUrl" jika ada file gambar), agar user bisa melihat preview dan klik pilih langsung.`;

    if (!skillId) {
      const parts: string[] = [];
      if (wantsVisualChoices) parts.push(choiceRule);
      if (sleepMode) {
        parts.push(
          `[MODE TIDUR AKTIF]: Jawab permintaan user secara langsung, ringkas, dan jelas tanpa saran proaktif atau basa-basi tambahan.`
        );
      }
      if (parts.length === 0) {
        return { effectivePrompt: userPrompt };
      }
      parts.push(`[TUGAS USER]\n${userPrompt}`);
      return { effectivePrompt: parts.join('\n\n') };
    }

    const skills = this.skillManager.discoverSkills();
    const sections: string[] = [];
    let banner = '';

    if (skillId === 'auto') {
      const catalog = skills
        .slice(0, 35)
        .map((s) => `- ${s.id}`)
        .join(', ');
      sections.push(
        `[MODE BUILD + AUTO-TEST]\n` +
          `Bangun/ubah fitur sesuai permintaan user. Skill tersedia di .agents/plugins: ${catalog}.`
      );
      banner = `🛠️ Mode Build (Auto-Skill: ${skills.length})${autoTest ? ' + 🧪 Auto-Test' : ''}`;
    } else if (skillId === 'review') {
      sections.push(
        `[MODE CARI BUG & SARAN TAMPILAN (UI/UX)]\n` +
          `Periksa kode dan tampilan/UI terkait permintaan user:\n` +
          `1. Temukan potensi bug, logic error, celah keamanan, atau edge case nyata.\n` +
          `2. Berikan saran perbaikan tampilan/UI/UX/responsivitas yang konkret dan mudah diterapkan.\n` +
          `3. Jika user meminta langsung diperbaiki, perbaiki dengan rapi.`
      );
      banner = `🐛 Mode Cari Bug & Saran Tampilan${autoTest ? ' + 🧪 Auto-Test' : ''}`;
    } else {
      const target: HermesSkill | undefined = skills.find((s) => s.id === skillId);
      if (target) {
        const body = this.skillManager.readSkillContent(target);
        sections.push(
          `[SKILL AKTIF: ${target.name} (${target.category})]\n` +
            `Sumber: ${target.filePath}\n` +
            `Ikuti instruksi skill berikut secara ketat:\n${body}`
        );
        banner = `🛠️ Skill: ${target.name} (${target.category})${autoTest ? ' + 🧪 Auto-Test' : ''}`;
      } else {
        banner = `🛠️ Mode Build Aktif${autoTest ? ' + 🧪 Auto-Test' : ''}`;
      }
    }

    if (autoTest) {
      sections.push(
        `[AUTO-TEST & VERIFIKASI WAJIB]\n` +
          `Setelah selesai membuat atau mengubah kode:\n` +
          `1. Jalankan test/verifikasi nyata sesuai stack projek (mis. php -l, phpunit, npm test, tsc, atau script uji).\n` +
          `2. Laporkan hasil pass/fail yang sebenarnya beserta ringkasan output command.`
      );
    }

    if (sleepMode) {
      sections.push(
        `[MODE TIDUR AKTIF]: Jawab langsung hasil kerja/test tanpa basa-basi atau saran proaktif di luar tugas.`
      );
    }

    if (wantsVisualChoices) {
      sections.push(choiceRule);
    }
    sections.push(`[TUGAS USER]\n${userPrompt}`);
    return {
      effectivePrompt: sections.join('\n\n'),
      banner,
    };
  }

  private async handlePrompt(
    prompt: string,
    selectedModel?: string,
    selectedSkillId?: string,
    selectedAutoTest?: boolean,
    imagePath?: string,
    selectedAgent?: AgentBackend
  ): Promise<void> {
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const agent: AgentBackend =
      selectedAgent ||
      this.context.globalState.get<AgentBackend>('yukiSelectedAgent', 'codex');
    const model =
      selectedModel ||
      this.context.globalState.get<string>('yukiSelectedModel', 'auto');
    const skillId =
      typeof selectedSkillId === 'string'
        ? selectedSkillId
        : this.context.globalState.get<string>('yukiHermesSkill', '');
    const autoTest =
      typeof selectedAutoTest === 'boolean'
        ? selectedAutoTest
        : this.context.globalState.get<boolean>('yukiHermesAutoTest', true);
    const sleepMode = this.context.globalState.get<boolean>('yukiSleepMode', false);

    const userDisplay = imagePath
      ? `${prompt}\n📎 Lampiran: ${path.basename(imagePath)}`
      : prompt;
    await this.appendMessageToSession({ role: 'user', text: userDisplay });
    this.postMessage({ type: 'status', running: true, mood: 'thoughtful' });

    const { effectivePrompt, banner } = this.buildHermesPrompt(
      prompt,
      skillId,
      autoTest,
      sleepMode
    );
    if (banner) {
      await this.appendMessageToSession({ role: 'tool', text: banner });
      this.postMessage({ type: 'toolEvent', summary: banner, mood: 'curious' });
    }

    const imagePaths = imagePath && fs.existsSync(imagePath) ? [imagePath] : undefined;
    const activeSession = this.loadSessions().find((s) => s.id === this.activeSessionId);
    const resumeThreadId =
      activeSession?.agent && activeSession.agent !== agent ? undefined : this.threadId;
    this.runner.runPrompt(
      effectivePrompt,
      cwd,
      resumeThreadId,
      model,
      {
      onThreadId: (id) => {
        this.threadId = id;
        const sessions = this.loadSessions();
        const idx = sessions.findIndex((s) => s.id === this.activeSessionId);
        if (idx !== -1) {
          sessions[idx].threadId = id;
          sessions[idx].agent = agent;
          void this.saveSessions(sessions);
        }
      },
      onMessage: (text) => {
        const resolved = this.resolveWorkspaceMediaInText(text, cwd);
        void this.appendMessageToSession({ role: 'assistant', text: resolved });
        this.postMessage({ type: 'assistantMessage', text: resolved, mood: 'happy' });
      },
      onToolEvent: (summary) => {
        void this.appendMessageToSession({ role: 'tool', text: summary });
        this.postMessage({ type: 'toolEvent', summary, mood: 'curious' });
      },
      onDone: (ok, error) => {
        let friendlyError = error;
        if (error && error.includes('not supported when using Codex with a ChatGPT account')) {
          friendlyError = `${error}\n💡 Tip: Coba pilih GPT-6.2 Sol atau GPT-5.6 Luna di dropdown kanan bawah.`;
        }
        if (friendlyError) {
          void this.appendMessageToSession({ role: 'error', text: friendlyError });
        }
        this.postMessage({
          type: 'status',
          running: false,
          mood: ok ? 'wink' : 'surprised',
          error: friendlyError
        });
        this.onAfterTurn();
      }
    }, imagePaths, agent);
  }

  private resolveWorkspaceMediaInText(text: string, cwd?: string): string {
    if (!this.view || !cwd) return text;
    const webview = this.view.webview;
    const toWebviewSrc = (rawPath: string): string => {
      const trimmed = rawPath.trim();
      if (
        !trimmed ||
        trimmed.startsWith('http://') ||
        trimmed.startsWith('https://') ||
        trimmed.startsWith('data:') ||
        trimmed.startsWith('vscode-webview://')
      ) {
        return trimmed;
      }
      const abs = path.isAbsolute(trimmed) ? trimmed : path.resolve(cwd, trimmed);
      if (fs.existsSync(abs)) {
        return webview.asWebviewUri(vscode.Uri.file(abs)).toString();
      }
      return trimmed;
    };

    let out = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, url) => {
      return `![${alt}](${toWebviewSrc(url)})`;
    });

    out = out.replace(/```yuki-choices\s*([\s\S]*?)```/g, (full, jsonStr) => {
      try {
        const parsed = JSON.parse(jsonStr.trim());
        if (!Array.isArray(parsed)) return full;
        const updated = parsed.map((item) => {
          if (item && typeof item === 'object' && typeof item.imageUrl === 'string') {
            return { ...item, imageUrl: toWebviewSrc(item.imageUrl) };
          }
          return item;
        });
        return '```yuki-choices\n' + JSON.stringify(updated) + '\n```';
      } catch {
        return full;
      }
    });
    return out;
  }

  private postMessage(payload: Record<string, unknown>): void {
    void this.view?.webview.postMessage(payload);
  }

  private getHtml(webview: vscode.Webview): string {
    const yukiDir = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'yuki');
    const v2Dir = vscode.Uri.joinPath(yukiDir, 'v2');
    const v3Dir = vscode.Uri.joinPath(yukiDir, 'v3');
    const v3Names = [
      'smile',
      'excited',
      'thinking',
      'wave',
      'shy',
      'smug',
      'angry',
      'surprised',
      'pout',
      'laugh',
      'cry',
      'sleepy',
      'peace',
      'panic',
      'comfy',
      'touch-hair'
    ];
    const rigUris: Record<string, string> = {
      'full-closed': webview.asWebviewUri(vscode.Uri.joinPath(v2Dir, 'full-closed.png')).toString()
    };
    for (const name of v3Names) {
      rigUris[name] = webview.asWebviewUri(vscode.Uri.joinPath(v3Dir, `${name}.png`)).toString();
    }

    const exprUris: Record<YukiMood, string> = {
      smile: webview.asWebviewUri(vscode.Uri.joinPath(yukiDir, 'expr-smile.png')).toString(),
      happy: webview.asWebviewUri(vscode.Uri.joinPath(yukiDir, 'expr-happy.png')).toString(),
      curious: webview.asWebviewUri(vscode.Uri.joinPath(yukiDir, 'expr-curious.png')).toString(),
      thoughtful: webview.asWebviewUri(vscode.Uri.joinPath(yukiDir, 'expr-thoughtful.png')).toString(),
      surprised: webview.asWebviewUri(vscode.Uri.joinPath(yukiDir, 'expr-surprised.png')).toString(),
      wink: webview.asWebviewUri(vscode.Uri.joinPath(yukiDir, 'expr-wink.png')).toString()
    };

    const bgDir = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'bg');
    const bgUris: Record<string, string> = {
      cafeteria: webview.asWebviewUri(vscode.Uri.joinPath(bgDir, 'cafeteria.jpg')).toString(),
      station: webview.asWebviewUri(vscode.Uri.joinPath(bgDir, 'station.jpg')).toString(),
      ocean: webview.asWebviewUri(vscode.Uri.joinPath(bgDir, 'ocean.jpg')).toString()
    };

    const savedTheme = this.context.globalState.get<string>('yukiBgTheme', 'cafeteria');
    const customBgPath = this.context.globalState.get<string>('yukiCustomBgPath');
    const customBgUri = customBgPath
      ? webview.asWebviewUri(vscode.Uri.file(customBgPath)).toString()
      : '';
    const activeBgUri =
      savedTheme === 'custom' && customBgUri
        ? customBgUri
        : bgUris[savedTheme] ?? '';

    const active = this.manager.getActiveProfile();
    const auth = this.manager.inspectCurrentAuth();
    const activeLabel = active?.name ?? auth.accountHint ?? 'Not Logged In';
    const availableModels = this.getAvailableModels();
    const savedAgent = this.context.globalState.get<AgentBackend>('yukiSelectedAgent', 'codex');
    const savedModel = this.context.globalState.get<string>('yukiSelectedModel', 'auto');
    const agentModelsMap: Record<AgentBackend, string[]> = {
      codex: availableModels,
      agy: [
        'auto',
        'gemini-4-hydrogen-high',
        'gemini-4-hydrogen-xhigh',
        'gemini-4-hydrogen-medium',
        'gemini-4-hydrogen-low'
      ],
      claude: ['auto', 'sonnet', 'opus', 'haiku'],
      gemini: ['auto', 'gemini-2.5-pro', 'gemini-2.5-flash']
    };
    const initialModels = agentModelsMap[savedAgent] ?? availableModels;
    const voiceEnabled = this.context.globalState.get<boolean>('yukiVoiceEnabled', true);
    const proactiveEnabled = this.context.globalState.get<boolean>('yukiProactiveEnabled', true);
    const autoAuditEnabled = this.context.globalState.get<boolean>('yukiAutoAuditEnabled', false);
    const savedHermesSkill = this.context.globalState.get<string>('yukiHermesSkill', '');
    const hermesAutoTest = this.context.globalState.get<boolean>('yukiHermesAutoTest', true);
    const sleepMode = this.context.globalState.get<boolean>('yukiSleepMode', false);
    const discoveredSkills = this.skillManager.discoverSkills();
    const skillOptionsHtml = discoveredSkills
      .map((skill) => {
        const summary = this.getSkillShortDescription(skill.name, skill.category);
        return `<option value="${this.escapeHtml(skill.id)}" title="${this.escapeHtml(summary)}" data-summary="${this.escapeHtml(summary)}" ${skill.id === savedHermesSkill ? 'selected' : ''}>${this.escapeHtml(skill.name)} · ${this.escapeHtml(summary)}</option>`;
      })
      .join('');
    const modelOptionsHtml = initialModels
      .map(
        (m) =>
          `<option value="${this.escapeHtml(m)}" ${m === savedModel ? 'selected' : ''}>${this.escapeHtml(this.getModelDisplayName(m))}</option>`
      )
      .join('');

    const nonce = this.createNonce();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data: https:; media-src data: blob:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Yuki Suou Chat</title>
  <style>
    :root {
      --bg: var(--vscode-sideBar-background, #14141c);
      --fg: var(--vscode-editor-foreground, #e6edf3);
      --muted: var(--vscode-descriptionForeground, #8b949e);
      --border: var(--vscode-panel-border, rgba(255,255,255,0.12));
      --accent: var(--vscode-button-background, #7c3aed);
      --accent-fg: var(--vscode-button-foreground, #ffffff);
      --input-bg: var(--vscode-input-background, rgba(255,255,255,0.06));
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      height: 100%;
      overflow: hidden;
      background: var(--bg);
      color: var(--fg);
      font-family: var(--vscode-font-family, system-ui, sans-serif);
      font-size: 12.5px;
    }
    .app {
      display: flex;
      flex-direction: column;
      height: 100vh;
    }

    /* === VTUBER STAGE === */
    .stage {
      position: relative;
      height: 230px;
      min-height: 200px;
      overflow: hidden;
      border-bottom: 1px solid var(--border);
      user-select: none;
      flex-shrink: 0;
    }
    .stage-bg {
      position: absolute;
      inset: -14px;
      background-size: cover;
      background-position: center;
      transition: transform 0.15s ease-out;
    }
    .theme-sakura {
      background: radial-gradient(circle at 50% 25%, #3b1f47 0%, #1a1026 60%, #0e0b16 100%);
    }
    .theme-cyber {
      background:
        linear-gradient(rgba(56, 189, 248, 0.12) 1px, transparent 1px) 0 0 / 22px 22px,
        linear-gradient(90deg, rgba(56, 189, 248, 0.12) 1px, transparent 1px) 0 0 / 22px 22px,
        radial-gradient(circle at 50% 20%, #172554 0%, #090d16 80%);
    }
    .theme-study {
      background: radial-gradient(circle at 50% 20%, #3f2a1d 0%, #1c1410 65%, #110c0a 100%);
    }
    .theme-midnight {
      background: linear-gradient(160deg, #0f172a 0%, #1e1b4b 50%, #09090b 100%);
    }
    .theme-custom, .theme-cafeteria, .theme-station, .theme-ocean {
      filter: brightness(0.84);
    }

    #fxCanvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }

    .stage-top {
      position: relative;
      z-index: 4;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      padding: 6px 8px;
      gap: 4px 6px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      background: rgba(15, 15, 25, 0.68);
      backdrop-filter: blur(6px);
      border: 1px solid rgba(255,255,255,0.14);
      color: #f3f4f6;
      cursor: pointer;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex-shrink: 1;
    }
    .pill:hover { background: rgba(30, 30, 48, 0.85); }
    .dot-live {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #3fb950;
      box-shadow: 0 0 6px #3fb950;
      flex-shrink: 0;
    }
    .stage-controls {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 3px;
      align-items: center;
      max-width: 100%;
    }
    select.theme-select {
      background: rgba(15, 15, 25, 0.72);
      color: #f3f4f6;
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 6px;
      padding: 2px 4px;
      font-size: 10px;
      max-width: 82px;
      outline: none;
      cursor: pointer;
    }
    .icon-btn {
      background: rgba(15, 15, 25, 0.72);
      color: #f3f4f6;
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 6px;
      padding: 2px 6px;
      font-size: 10px;
      cursor: pointer;
      flex-shrink: 0;
    }
    .icon-btn.off { opacity: 0.45; }
    .icon-btn:hover { background: rgba(255,255,255,0.16); }

    .avatar-wrap {
      position: absolute;
      left: 50%;
      bottom: -10px;
      transform: translateX(-50%);
      width: 210px;
      height: 215px;
      display: flex;
      justify-content: center;
      align-items: flex-end;
      pointer-events: none;
      z-index: 2;
      perspective: 650px;
    }
    .avatar-rig {
      position: relative;
      height: 100%;
      width: 100%;
      display: flex;
      justify-content: center;
      align-items: flex-end;
      transform-origin: 50% 85%;
      will-change: transform;
    }
    #yukiCanvas {
      height: 100%;
      width: auto;
      filter: drop-shadow(0 8px 18px rgba(0,0,0,0.55));
    }
    .reaction-bubble {
      position: absolute;
      left: 50%;
      top: 38px;
      margin-left: 52px;
      z-index: 5;
      font-size: 16px;
      opacity: 0;
      transform: translateY(6px) scale(0.8);
      transition: opacity 0.2s ease, transform 0.2s ease;
      pointer-events: none;
      filter: drop-shadow(0 2px 6px rgba(0,0,0,0.5));
    }
    .reaction-bubble.show {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    .expr-bar {
      position: absolute;
      left: 8px;
      bottom: 34px;
      z-index: 4;
      display: flex;
      gap: 3px;
      opacity: 0.78;
      transition: opacity 0.15s ease;
    }
    .expr-bar:hover { opacity: 1; }
    .expr-btn {
      background: rgba(15, 15, 25, 0.72);
      border: 1px solid rgba(255,255,255,0.16);
      color: #e5e7eb;
      border-radius: 5px;
      padding: 1px 5px;
      font-size: 9.5px;
      cursor: pointer;
    }
    .expr-btn.active {
      background: var(--accent);
      border-color: rgba(255,255,255,0.35);
      color: #fff;
    }

    .expr-card {
      position: absolute;
      right: 10px;
      bottom: 10px;
      z-index: 4;
      width: 58px;
      background: rgba(15, 15, 25, 0.74);
      backdrop-filter: blur(8px);
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 10px;
      padding: 4px;
      text-align: center;
      box-shadow: 0 4px 14px rgba(0,0,0,0.4);
      transition: transform 0.2s ease;
    }
    .expr-card img {
      width: 48px;
      height: 48px;
      border-radius: 7px;
      object-fit: cover;
      display: block;
      margin: 0 auto;
    }
    .expr-label {
      font-size: 9.5px;
      color: #e5e7eb;
      margin-top: 2px;
      font-weight: 600;
    }
    .mood-pill {
      position: absolute;
      left: 10px;
      bottom: 10px;
      z-index: 4;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 10px;
      background: rgba(15, 15, 25, 0.72);
      border: 1px solid rgba(255,255,255,0.14);
      color: #e9d5ff;
      backdrop-filter: blur(6px);
    }

    /* === CHAT AREA === */
    .chat-list {
      flex: 1;
      overflow-y: auto;
      padding: 12px 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .msg {
      max-width: 92%;
      padding: 8px 11px;
      border-radius: 10px;
      line-height: 1.48;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .msg-user {
      align-self: flex-end;
      background: var(--accent);
      color: var(--accent-fg);
      border-bottom-right-radius: 3px;
    }
    .msg-assistant {
      align-self: flex-start;
      background: rgba(127, 127, 127, 0.14);
      border: 1px solid var(--border);
      border-bottom-left-radius: 3px;
    }
    .msg-tool {
      align-self: flex-start;
      font-size: 11px;
      color: var(--muted);
      padding: 3px 8px;
      border-radius: 6px;
      background: rgba(127, 127, 127, 0.08);
      border: 1px dashed var(--border);
    }
    .msg-error {
      align-self: flex-start;
      font-size: 11.5px;
      color: #fca5a5;
      background: rgba(248, 81, 73, 0.14);
      border: 1px solid rgba(248, 81, 73, 0.35);
      padding: 7px 10px;
      border-radius: 8px;
    }
    .msg code {
      font-family: var(--vscode-editor-font-family, monospace);
      background: rgba(0,0,0,0.28);
      padding: 1px 4px;
      border-radius: 4px;
      font-size: 11.5px;
    }
    .msg-loading {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: rgba(124, 58, 237, 0.14);
      border: 1px solid rgba(167, 139, 250, 0.35);
      color: #e9d5ff;
      font-size: 11.5px;
      padding: 7px 11px;
    }
    .yuki-spinner {
      width: 13px;
      height: 13px;
      border-radius: 50%;
      border: 2px solid rgba(196, 181, 253, 0.3);
      border-top-color: #c4b5fd;
      animation: yukiSpin 0.75s linear infinite;
      flex-shrink: 0;
    }
    @keyframes yukiSpin {
      to { transform: rotate(360deg); }
    }
    .msg-rich {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .msg-text {
      white-space: pre-wrap;
      word-break: break-word;
    }
    .msg-inline-img {
      max-width: 100%;
      border-radius: 8px;
      border: 1px solid var(--border);
      display: block;
      margin-top: 4px;
    }
    .choices-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 8px;
      margin-top: 4px;
    }
    .choice-card {
      background: rgba(15, 15, 25, 0.72);
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 9px;
      padding: 7px;
      display: flex;
      flex-direction: column;
      gap: 5px;
      transition: border-color 0.15s, transform 0.12s;
    }
    .choice-card:hover {
      border-color: var(--accent);
      transform: translateY(-1px);
    }
    .choice-card.selected {
      border-color: #3fb950;
      background: rgba(63, 185, 80, 0.14);
    }
    .choice-preview {
      width: 100%;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.1);
      background: #0d1117;
      object-fit: cover;
      max-height: 110px;
      display: block;
    }
    .choice-title {
      font-weight: 600;
      font-size: 11.5px;
      color: #f3f4f6;
    }
    .choice-desc {
      font-size: 10.5px;
      color: var(--muted);
      line-height: 1.3;
    }
    .choice-btn {
      margin-top: auto;
      border: none;
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 11px;
      font-weight: 600;
      background: var(--accent);
      color: var(--accent-fg);
      cursor: pointer;
    }
    .choice-btn:disabled {
      opacity: 0.6;
      cursor: default;
    }
    .mode-hint {
      flex: 0 1 112px;
      min-width: 0;
      overflow: hidden;
      color: var(--muted);
      font-size: 9px;
      line-height: 1.2;
      padding-left: 6px;
      border-left: 1px solid var(--border);
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .mode-hint:empty { display: none; }
    .attach-bar {
      display: none;
      align-items: center;
      gap: 7px;
      padding: 5px 7px;
      border-radius: 7px;
      background: rgba(124, 58, 237, 0.12);
      border: 1px solid rgba(167, 139, 250, 0.35);
      font-size: 10.5px;
    }
    .attach-bar.show { display: flex; }
    .attach-thumb {
      width: 38px;
      height: 26px;
      object-fit: cover;
      border-radius: 4px;
      border: 1px solid rgba(255,255,255,0.2);
      flex-shrink: 0;
    }
    .attach-label {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #e9d5ff;
    }
    .md-h {
      font-weight: 700;
      font-size: 12.5px;
      color: #f3f4f6;
      margin: 4px 0 2px;
    }
    .md-pre {
      background: rgba(0, 0, 0, 0.38);
      border: 1px solid rgba(255,255,255,0.12);
      border-radius: 6px;
      padding: 7px 9px;
      overflow-x: auto;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
      margin: 4px 0;
      white-space: pre;
    }
    .md-code {
      background: rgba(255,255,255,0.1);
      border-radius: 4px;
      padding: 1px 4px;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: 11px;
    }
    .md-hr {
      border: none;
      border-top: 1px solid rgba(255,255,255,0.14);
      margin: 6px 0;
    }

    .composer {
      border-top: 1px solid var(--border);
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--bg);
    }
    textarea {
      width: 100%;
      min-height: 52px;
      max-height: 130px;
      resize: vertical;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--input-bg);
      color: var(--fg);
      padding: 7px 9px;
      font-family: inherit;
      font-size: 12.5px;
      outline: none;
    }
    textarea:focus {
      border-color: var(--accent);
    }
    .composer-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
    }
    .hermes-bar {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }
    .hermes-select {
      flex: 1;
      min-width: 110px;
      max-width: 100% !important;
      font-size: 10.5px !important;
      padding: 3px 6px !important;
    }
    .hint {
      font-size: 10.5px;
      color: var(--muted);
    }
    .btn {
      border: none;
      border-radius: 6px;
      padding: 5px 12px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-send { background: var(--accent); color: var(--accent-fg); }
    .btn-stop { background: #dc2626; color: #fff; }

    /* === HISTORY DRAWER === */
    .chat-wrap {
      position: relative;
      flex: 1;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .history-drawer {
      position: absolute;
      inset: 0;
      z-index: 10;
      background: var(--bg);
      display: none;
      flex-direction: column;
      padding: 10px;
      gap: 8px;
    }
    .history-drawer.open { display: flex; }
    .history-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--border);
      font-weight: 600;
    }
    .history-items {
      flex: 1;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .hist-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 7px 9px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: rgba(127, 127, 127, 0.08);
      cursor: pointer;
    }
    .hist-item:hover { background: rgba(127, 127, 127, 0.16); }
    .hist-item.active {
      border-color: var(--accent);
      background: rgba(124, 58, 237, 0.14);
    }
    .hist-info {
      flex: 1;
      min-width: 0;
    }
    .hist-title {
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .hist-meta {
      font-size: 10.5px;
      color: var(--muted);
    }
    .hist-del {
      background: transparent;
      border: none;
      color: #f87171;
      cursor: pointer;
      padding: 3px 6px;
      border-radius: 5px;
      font-size: 12px;
    }
    .hist-del:hover { background: rgba(248, 81, 73, 0.16); }
  </style>
</head>
<body>
  <div class="app">
    <div class="stage" id="stage">
      <div class="stage-bg theme-${this.escapeHtml(savedTheme)}" id="stageBg" ${
        activeBgUri
          ? `style="background-image: url('${activeBgUri}')"`
          : ''
      }></div>
      <canvas id="fxCanvas"></canvas>

      <div class="stage-top">
        <button class="pill" id="accountBtn" title="Buka LLMSwitcher Dashboard">
          <span class="dot-live"></span>
          <span id="accountLabel">${this.escapeHtml(activeLabel)}</span>
        </button>
        <div class="stage-controls">
          <select class="theme-select" id="themeSelect" title="Pilih Background">
            <option value="cafeteria" ${savedTheme === 'cafeteria' ? 'selected' : ''}>Cafeteria</option>
            <option value="station" ${savedTheme === 'station' ? 'selected' : ''}>Station</option>
            <option value="ocean" ${savedTheme === 'ocean' ? 'selected' : ''}>Ocean</option>
            <option value="sakura" ${savedTheme === 'sakura' ? 'selected' : ''}>Sakura</option>
            <option value="cyber" ${savedTheme === 'cyber' ? 'selected' : ''}>Cyber</option>
            <option value="study" ${savedTheme === 'study' ? 'selected' : ''}>Study</option>
            <option value="midnight" ${savedTheme === 'midnight' ? 'selected' : ''}>Midnight</option>
            ${customBgUri ? `<option value="custom" ${savedTheme === 'custom' ? 'selected' : ''}>Custom</option>` : ''}
          </select>
          <button class="icon-btn ${sleepMode ? '' : 'off'}" id="sleepToggleBtn" title="Mode Tidur Yuki (Hanya balas chat, tidak aktif/beri saran): ${sleepMode ? 'ON' : 'OFF'}">😴</button>
          <button class="icon-btn" id="voiceToggleBtn" title="Suara Yuki On/Off">${voiceEnabled ? '🔊' : '🔇'}</button>
          <button class="icon-btn" id="proactiveToggleBtn" title="Yuki Sapa / Tanya Duluan On/Off">${proactiveEnabled ? '💬' : '💤'}</button>
          <button class="icon-btn ${autoAuditEnabled ? '' : 'off'}" id="autoAuditToggleBtn" title="Auto Cari Problem Codex (Pakai Kredit): ${autoAuditEnabled ? 'ON' : 'OFF (Hemat Kredit)'}">🔍</button>
          <button class="icon-btn" id="testVoiceBtn" title="Tes Suara Yuki">♪</button>
          <button class="icon-btn" id="pickBgBtn" title="Pilih Gambar Background">Img</button>
          <button class="icon-btn" id="historyBtn" title="Riwayat Percakapan">📜</button>
          <button class="icon-btn" id="newChatBtn" title="Percakapan Baru">New</button>
          <button class="icon-btn" id="moveSideBtn" title="Pindah Sidebar Kiri / Kanan">⇄</button>
        </div>
      </div>

      <div class="avatar-wrap">
        <div class="avatar-rig" id="avatarRig">
          <canvas id="yukiCanvas" width="320" height="360"></canvas>
        </div>
      </div>
      <div class="reaction-bubble" id="reactionBubble">✨</div>

      <div class="expr-bar" id="exprBar">
        <button class="expr-btn active" data-mood="smile" title="Smile">😊</button>
        <button class="expr-btn" data-mood="peace" title="Peace Wink">✌️</button>
        <button class="expr-btn" data-mood="laugh" title="Laugh">😆</button>
        <button class="expr-btn" data-mood="smug" title="Smug">😏</button>
        <button class="expr-btn" data-mood="pout" title="Pout">😤</button>
        <button class="expr-btn" data-mood="shy" title="Shy">😳</button>
        <button class="expr-btn" data-mood="sleepy" title="Sleepy">🥱</button>
        <button class="expr-btn" data-mood="cry" title="Cry">🥺</button>
      </div>
      <div class="mood-pill" id="moodPill">Yuki • Idle</div>
      <div class="expr-card" id="exprCard" title="Ekspresi Yuki Suou">
        <img id="exprImg" src="${exprUris.smile}" alt="Expression" />
        <div class="expr-label" id="exprLabel">Smile</div>
      </div>
    </div>

    <div class="chat-wrap">
      <div class="history-drawer" id="historyDrawer">
        <div class="history-head">
          <span>Riwayat Percakapan</span>
          <div style="display:flex;gap:6px;">
            <button class="icon-btn" id="drawerNewBtn">+ Baru</button>
            <button class="icon-btn" id="drawerCloseBtn">Tutup</button>
          </div>
        </div>
        <div class="history-items" id="historyItems"></div>
      </div>

      <div class="chat-list" id="chatList">
        <div class="msg msg-assistant">Halo! Aku Yuki. Ketik prompt di bawah untuk mulai ngobrol dengan Codex pakai akun aktif di LLMSwitcher.</div>
      </div>
    </div>

    <div class="composer">
      <div class="hermes-bar">
        <select class="theme-select hermes-select" id="skillSelect" title="Pilih Mode & Skill (.agents/plugins)">
          <option value="" ${savedHermesSkill === '' ? 'selected' : ''}>💬 Chat Biasa — Tanya jawab cepat</option>
          <option value="auto" ${savedHermesSkill === 'auto' ? 'selected' : ''}>🛠️ Build + Auto-Test — Buat fitur &amp; tes (${discoveredSkills.length} Skill)</option>
          <option value="review" ${savedHermesSkill === 'review' ? 'selected' : ''}>🐛 Cari Bug &amp; Saran UI — Audit kode &amp; tampilan</option>
          ${skillOptionsHtml}
        </select>
        <span class="mode-hint" id="modeHint" aria-live="polite"></span>
        <button class="icon-btn ${hermesAutoTest ? '' : 'off'}" id="autoTestBtn" title="Auto-Test setelah edit kode: ${hermesAutoTest ? 'ON' : 'OFF'}">🧪 Test</button>
        <button class="icon-btn" id="refreshSkillsBtn" title="Scan ulang folder skills">↻</button>
      </div>
      <div class="attach-bar" id="attachBar">
        <img class="attach-thumb" id="attachThumb" alt="Preview" />
        <span class="attach-label" id="attachLabel"></span>
        <button class="icon-btn" id="clearAttachBtn" title="Hapus lampiran">✕</button>
      </div>
      <textarea id="promptInput" placeholder="Tulis pesan atau tempel gambar (Ctrl+V)..."></textarea>
      <div class="composer-bar">
        <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;">
          <select class="theme-select" id="agentSelect" title="Pilih Agent CLI (Codex, Antigravity, Claude, Gemini)">
            <option value="codex" ${savedAgent === 'codex' ? 'selected' : ''}>⚡ Codex</option>
            <option value="agy" ${savedAgent === 'agy' ? 'selected' : ''}>🚀 Antigravity</option>
            <option value="claude" ${savedAgent === 'claude' ? 'selected' : ''}>🟣 Claude</option>
            <option value="gemini" ${savedAgent === 'gemini' ? 'selected' : ''}>🔵 Gemini CLI</option>
          </select>
          <select class="theme-select" id="modelSelect" title="Pilih Model">
            ${modelOptionsHtml}
          </select>
          <button class="icon-btn" id="captureWebBtn" title="Share Screen / Cek Tampilan Web di VS Code">🌐 Web</button>
          <button class="icon-btn" id="attachImageBtn" title="Lampirkan Screenshot / Gambar">📎 Foto</button>
        </div>
        <button class="btn btn-send" id="sendBtn">Kirim</button>
      </div>
    </div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const BG_URIS = ${JSON.stringify(bgUris)};
    const RIG_URIS = ${JSON.stringify(rigUris)};
    const EXPR_URIS = ${JSON.stringify(exprUris)};
    const AGENT_MODELS = ${JSON.stringify(agentModelsMap)};
    const EXPR_LABELS = {
      smile: 'Smile',
      happy: 'Excited',
      curious: 'Curious',
      thoughtful: 'Thinking',
      surprised: 'Surprised',
      wink: 'Peace!',
      peace: 'Peace!',
      laugh: 'Laugh!',
      smug: 'Smug~',
      pout: 'Hmph!',
      shy: 'Shy...',
      sleepy: 'Sleepy~',
      cry: 'Tears',
      angry: 'Tsundere!',
      panic: 'Panic!',
      comfy: 'Comfy~',
      wave: 'Hello!',
      excited: 'Yay!'
    };

    const stage = document.getElementById('stage');
    const stageBg = document.getElementById('stageBg');
    const avatarRig = document.getElementById('avatarRig');
    const yukiCanvas = document.getElementById('yukiCanvas');
    const yctx = yukiCanvas.getContext('2d');
    const reactionBubble = document.getElementById('reactionBubble');
    const exprImg = document.getElementById('exprImg');
    const exprLabel = document.getElementById('exprLabel');
    const moodPill = document.getElementById('moodPill');
    const chatList = document.getElementById('chatList');
    const historyDrawer = document.getElementById('historyDrawer');
    const historyItems = document.getElementById('historyItems');
    const promptInput = document.getElementById('promptInput');
    const sendBtn = document.getElementById('sendBtn');
    const accountLabel = document.getElementById('accountLabel');
    const themeSelect = document.getElementById('themeSelect');
    const agentSelect = document.getElementById('agentSelect');
    const modelSelect = document.getElementById('modelSelect');
    const skillSelect = document.getElementById('skillSelect');
    const modeHint = document.getElementById('modeHint');
    const attachBar = document.getElementById('attachBar');
    const attachThumb = document.getElementById('attachThumb');
    const attachLabel = document.getElementById('attachLabel');
    const clearAttachBtn = document.getElementById('clearAttachBtn');
    const captureWebBtn = document.getElementById('captureWebBtn');
    const attachImageBtn = document.getElementById('attachImageBtn');
    const autoTestBtn = document.getElementById('autoTestBtn');
    const refreshSkillsBtn = document.getElementById('refreshSkillsBtn');
    const voiceToggleBtn = document.getElementById('voiceToggleBtn');
    const sleepToggleBtn = document.getElementById('sleepToggleBtn');
    const proactiveToggleBtn = document.getElementById('proactiveToggleBtn');
    const autoAuditToggleBtn = document.getElementById('autoAuditToggleBtn');
    const testVoiceBtn = document.getElementById('testVoiceBtn');
    const fxCanvas = document.getElementById('fxCanvas');
    const ctx = fxCanvas.getContext('2d');

    let voiceEnabled = ${voiceEnabled ? 'true' : 'false'};
    let proactiveEnabled = ${proactiveEnabled ? 'true' : 'false'};
    let autoAuditEnabled = ${autoAuditEnabled ? 'true' : 'false'};
    let hermesAutoTest = ${hermesAutoTest ? 'true' : 'false'};
    let sleepMode = ${sleepMode ? 'true' : 'false'};
    let pendingImagePath = '';
    let lastActiveFile = '';
    let recentTypingBursts = 0;
    let lastProactiveText = '';
    let lastUserInteractionAt = Date.now();
    let lastProactiveAt = Date.now();
    let isSpeakingAudio = false;
    let activeAudio = null;

    function cleanTextForSpeech(raw) {
      return raw
        .replace(/\`\`\`yuki-choices[\\s\\S]*?\`\`\`/gi, ' silakan pilih opsinya. ')
        .replace(/\`\`\`[\\s\\S]*?\`\`\`/g, ' kode sudah aku siapkan. ')
        .replace(/\`([^\`]+)\`/g, '$1')
        .replace(/[*_#>~]/g, '')
        .replace(/\\s+/g, ' ')
        .trim()
        .slice(0, 260);
    }

    function speakWithWebSpeech(text) {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const cleaned = cleanTextForSpeech(text);
      if (!cleaned) return;

      const utter = new SpeechSynthesisUtterance(cleaned);
      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => /nanami|haruka|ayumi|sayaka|ja-jp/i.test(v.name + v.lang)) ||
        voices.find((v) => /gadis|id-id/i.test(v.name + v.lang)) ||
        voices.find((v) => /aria|zira|jenny|female/i.test(v.name));
      if (preferred) utter.voice = preferred;
      utter.pitch = 1.26;
      utter.rate = 1.06;

      utter.onstart = () => {
        isSpeakingAudio = true;
        talkEnergy = 1.0;
      };
      utter.onend = () => {
        isSpeakingAudio = false;
      };
      utter.onerror = () => {
        isSpeakingAudio = false;
      };
      window.speechSynthesis.speak(utter);
    }

    function speakYuki(text) {
      if (!voiceEnabled || sleepMode || !text) return;
      moodPill.textContent = 'Yuki • Memuat suara...';
      vscode.postMessage({ type: 'requestCustomTts', text: cleanTextForSpeech(text) });
    }

    const rigImgs = {};
    for (const [key, uri] of Object.entries(RIG_URIS)) {
      const img = new Image();
      img.src = uri;
      rigImgs[key] = img;
    }

    let isRunning = false;
    let currentMood = 'smile';
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let typingEnergy = 0;
    let talkEnergy = 0;
    let blinkProgress = 0;
    let nextBlinkAt = performance.now() + 2600;
    let nextTouchHairAt = performance.now() + 5000;
    let touchHairPhase = 0;
    let activePoseName = 'smile';
    let prevPoseName = 'smile';
    let poseBlend = 1;
    let moodResetTimer = null;

    const REACTIONS = {
      smile: '',
      happy: '✨',
      excited: '✨',
      wink: '✌️',
      peace: '✌️',
      laugh: '🎵',
      smug: '😏',
      pout: '💢',
      angry: '💢',
      shy: '💕',
      sleepy: '💤',
      cry: '💧',
      curious: '❓',
      thoughtful: '💭',
      surprised: '❗',
      panic: '💦',
      comfy: '🌸',
      wave: '👋'
    };

    function setMood(mood, labelText, autoResetMs) {
      currentMood = mood || 'smile';
      const iconKey = EXPR_URIS[currentMood]
        ? currentMood
        : (currentMood === 'peace' || currentMood === 'smug') ? 'wink'
        : (currentMood === 'laugh' || currentMood === 'excited' || currentMood === 'wave') ? 'happy'
        : (currentMood === 'panic' || currentMood === 'pout' || currentMood === 'angry') ? 'surprised'
        : 'smile';
      exprImg.src = EXPR_URIS[iconKey];
      exprLabel.textContent = EXPR_LABELS[currentMood] || 'Smile';
      if (labelText) moodPill.textContent = labelText;

      document.querySelectorAll('.expr-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-mood') === currentMood);
      });

      const icon = REACTIONS[currentMood] || '';
      if (icon) {
        reactionBubble.textContent = icon;
        reactionBubble.classList.add('show');
      } else {
        reactionBubble.classList.remove('show');
      }

      if (moodResetTimer) clearTimeout(moodResetTimer);
      if (autoResetMs && !isRunning) {
        moodResetTimer = setTimeout(() => {
          setMood(sleepMode ? 'sleepy' : 'smile', sleepMode ? 'Yuki • Mode Tidur 😴' : 'Yuki • Idle');
        }, autoResetMs);
      }
    }

    document.getElementById('exprBar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mood]');
      if (!btn) return;
      const m = btn.getAttribute('data-mood');
      typingEnergy = 0.65;
      setMood(m, 'Yuki • ' + (EXPR_LABELS[m] || m), 4000);
    });

    function drawImageContain(img, alpha, yOffset) {
      if (!img || !img.complete || img.naturalWidth === 0 || alpha <= 0.01) return;
      const cw = yukiCanvas.width;
      const ch = yukiCanvas.height;
      const scale = Math.min(cw / img.naturalWidth, ch / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      const dx = (cw - dw) / 2;
      const dy = ch - dh + (yOffset || 0);
      yctx.save();
      yctx.globalAlpha = alpha;
      yctx.drawImage(img, dx, dy, dw, dh);
      yctx.restore();
    }

    function drawYukiRig(now, t, breathY, talkAmt) {
      yctx.clearRect(0, 0, yukiCanvas.width, yukiCanvas.height);

      // Auto-blink
      if (now >= nextBlinkAt && blinkProgress === 0) blinkProgress = 0.01;
      let isBlinking = false;
      if (blinkProgress > 0) {
        blinkProgress += 0.16;
        if (blinkProgress >= 2) {
          blinkProgress = 0;
          nextBlinkAt = now + 2600 + Math.random() * 2400;
        } else {
          isBlinking = true;
        }
      }

      // Periodic idle touch-hair gesture
      if (currentMood === 'smile' && !isRunning && now >= nextTouchHairAt && touchHairPhase === 0) {
        touchHairPhase = 0.01;
      }
      let touchActive = false;
      if (touchHairPhase > 0) {
        touchHairPhase += 0.018;
        if (touchHairPhase >= Math.PI) {
          touchHairPhase = 0;
          nextTouchHairAt = now + 7000 + Math.random() * 4500;
        } else {
          touchActive = true;
        }
      }

      // Pick natural high-res pose from 16 v3 poses
      let desired = 'smile';
      if (RIG_URIS[currentMood]) {
        desired = currentMood;
      } else if (currentMood === 'thoughtful') {
        desired = 'thinking';
      } else if (currentMood === 'curious') {
        desired = 'touch-hair';
      } else if (currentMood === 'happy') {
        desired = talkAmt > 0.35 ? 'laugh' : 'excited';
      } else if (currentMood === 'wink') {
        desired = 'peace';
      }

      if (currentMood === 'smile') {
        if (touchActive) {
          desired = 'touch-hair';
        } else if (talkAmt > 0.35) {
          desired = 'laugh';
        } else if (isBlinking) {
          desired = 'comfy';
        }
      } else if (isSpeakingAudio && talkAmt > 0.45 && (desired === 'peace' || desired === 'wave')) {
        desired = 'laugh';
      }

      if (desired !== activePoseName) {
        prevPoseName = activePoseName;
        activePoseName = desired;
        poseBlend = 0;
      }
      if (poseBlend < 1) {
        poseBlend = Math.min(1, poseBlend + 0.18);
      }

      if (poseBlend < 1 && prevPoseName !== activePoseName) {
        drawImageContain(rigImgs[prevPoseName], 1 - poseBlend, breathY);
      }
      drawImageContain(rigImgs[activePoseName], poseBlend, breathY);
    }

    // Mouse tracking over panel
    window.addEventListener('mousemove', (e) => {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      targetX = Math.max(-1, Math.min(1, nx));
      targetY = Math.max(-1, Math.min(1, ny));
    });

    // Local typing in chat textarea also excites Yuki
    promptInput.addEventListener('input', () => {
      typingEnergy = Math.min(1, typingEnergy + 0.55);
      if (!isRunning) {
        setMood('curious', 'Yuki • Mendengarkan...', 1400);
      }
    });

    // Sakura / ambient particles on canvas
    const petals = Array.from({ length: 18 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 2 + Math.random() * 3,
      sp: 0.001 + Math.random() * 0.0022,
      sway: Math.random() * Math.PI * 2
    }));

    function resizeCanvas() {
      fxCanvas.width = stage.clientWidth;
      fxCanvas.height = stage.clientHeight;
    }
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    let t = 0;
    function animate(now) {
      t += 0.036;
      curX += (targetX - curX) * 0.1;
      curY += (targetY - curY) * 0.1;
      typingEnergy *= 0.91;
      talkEnergy *= 0.93;

      const breathY = Math.sin(t * 1.5) * 3.0;
      const bounceY = Math.abs(Math.sin(t * 9)) * typingEnergy * -7;
      const rotY = curX * 12;
      const rotX = -curY * 7;
      const tiltZ = curX * 3.0 + Math.sin(t * 7) * typingEnergy * 2.5;

      avatarRig.style.transform =
        'translate3d(' + (curX * 10).toFixed(2) + 'px,' + bounceY.toFixed(2) + 'px,0) ' +
        'rotateY(' + rotY.toFixed(2) + 'deg) rotateX(' + rotX.toFixed(2) + 'deg) rotateZ(' + tiltZ.toFixed(2) + 'deg)';

      stageBg.style.transform =
        'translate3d(' + (-curX * 10).toFixed(2) + 'px,' + (-curY * 5).toFixed(2) + 'px,0)';

      const talkAmt = isSpeakingAudio
        ? 0.45 + Math.abs(Math.sin(t * 15)) * 0.55
        : talkEnergy > 0.05
          ? (0.35 + Math.abs(Math.sin(t * 14)) * 0.65) * talkEnergy
          : 0;
      drawYukiRig(now, t, breathY, talkAmt);

      // Draw soft sakura/ambient particles
      ctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      const isSakura = themeSelect.value === 'sakura';
      ctx.fillStyle = isSakura ? 'rgba(244, 180, 212, 0.55)' : 'rgba(147, 197, 253, 0.35)';
      for (const p of petals) {
        p.y += p.sp * (1 + typingEnergy * 1.5);
        p.sway += 0.025;
        p.x += Math.sin(p.sway) * 0.0008;
        if (p.y > 1.05) { p.y = -0.05; p.x = Math.random(); }
        ctx.beginPath();
        ctx.arc(p.x * fxCanvas.width, p.y * fxCanvas.height, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      requestAnimationFrame(animate);
    }
    requestAnimationFrame(animate);

    function showLoadingIndicator(label) {
      let el = document.getElementById('chatLoading');
      if (!el) {
        el = document.createElement('div');
        el.id = 'chatLoading';
        el.className = 'msg msg-loading';
        el.innerHTML = '<span class="yuki-spinner"></span><span class="loading-text"></span>';
        chatList.appendChild(el);
      }
      const txt = el.querySelector('.loading-text');
      if (txt) txt.textContent = label || 'Yuki sedang memproses...';
      chatList.appendChild(el);
      chatList.scrollTop = chatList.scrollHeight;
    }

    function hideLoadingIndicator() {
      const el = document.getElementById('chatLoading');
      if (el) el.remove();
    }

    function renderMarkdownSafe(raw) {
      const esc = (s) =>
        String(s)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const blocks = [];
      let txt = esc(raw).replace(/\`\`\`([a-zA-Z0-9_-]*)\\n?([\\s\\S]*?)\`\`\`/g, (_m, _lang, code) => {
        const idx = blocks.length;
        blocks.push('<pre class="md-pre"><code>' + code.trim() + '</code></pre>');
        return '@@CODEBLOCK_' + idx + '@@';
      });
      txt = txt
        .replace(/\`([^\`\\n]+)\`/g, '<code class="md-code">$1</code>')
        .replace(/^\\s*(?:---+|\\*\\*\\*+)\\s*$/gm, '<hr class="md-hr" />')
        .replace(/^#{1,4}\\s+(.+)$/gm, '<div class="md-h">$1</div>')
        .replace(/\\*\\*([^\\n*]+?)\\*\\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\\*([^\\n*]+?)\\*(?!\\*)/g, '$1<em>$2</em>')
        .replace(/^\\s*[-*]\\s+/gm, '• ');
      txt = txt.replace(/@@CODEBLOCK_(\\d+)@@/g, (_m, idx) => blocks[Number(idx)] || '');
      return txt;
    }

    function renderAssistantRichContent(container, rawText) {
      let text = String(rawText || '');
      let choices = [];

      const choiceRegex = /\`\`\`yuki-choices\\s*([\\s\\S]*?)\`\`\`/i;
      const match = text.match(choiceRegex);
      if (match) {
        try {
          const parsed = JSON.parse(match[1].trim());
          if (Array.isArray(parsed)) choices = parsed;
        } catch {
          // ignore malformed choice json
        }
        text = text.replace(choiceRegex, '').trim();
      }

      // Parse markdown images ![alt](src)
      const imgRegex = /!\\[([^\\]]*)\\]\\(([^)]+)\\)/g;
      const inlineImages = [];
      text = text.replace(imgRegex, (_m, alt, src) => {
        inlineImages.push({ alt: alt || 'Preview', src: src.trim() });
        return '';
      }).trim();

      const textEl = document.createElement('div');
      textEl.className = 'msg-text';
      if (text) {
        textEl.innerHTML = renderMarkdownSafe(text);
        container.appendChild(textEl);
      }

      for (const imgInfo of inlineImages) {
        const img = document.createElement('img');
        img.className = 'msg-inline-img';
        img.alt = imgInfo.alt;
        img.src = imgInfo.src;
        container.appendChild(img);
      }

      if (choices.length > 0) {
        const grid = document.createElement('div');
        grid.className = 'choices-grid';
        const buttons = [];

        for (const item of choices) {
          if (!item || !item.title) continue;
          const card = document.createElement('div');
          card.className = 'choice-card';

          const previewSrc = item.imageUrl
            ? item.imageUrl
            : item.previewSvg
              ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(item.previewSvg)
              : '';
          if (previewSrc) {
            const img = document.createElement('img');
            img.className = 'choice-preview';
            img.alt = item.title;
            img.src = previewSrc;
            card.appendChild(img);
          }

          const titleEl = document.createElement('div');
          titleEl.className = 'choice-title';
          titleEl.textContent = item.title;
          card.appendChild(titleEl);

          if (item.description) {
            const descEl = document.createElement('div');
            descEl.className = 'choice-desc';
            descEl.textContent = item.description;
            card.appendChild(descEl);
          }

          const btn = document.createElement('button');
          btn.className = 'choice-btn';
          btn.textContent = 'Pilih Ini';
          buttons.push({ btn, card });

          btn.addEventListener('click', () => {
            if (isRunning) return;
            for (const pair of buttons) {
              pair.btn.disabled = true;
            }
            card.classList.add('selected');
            btn.textContent = '✓ Dipilih';
            const replyText = item.prompt || ('Saya pilih: ' + item.title);
            lastUserInteractionAt = Date.now();
            appendMessage('msg-user', replyText);
            vscode.postMessage({
              type: 'sendPrompt',
              text: replyText,
              agent: agentSelect.value,
              model: modelSelect.value,
              skillId: skillSelect.value,
              autoTest: hermesAutoTest
            });
          });

          card.appendChild(btn);
          grid.appendChild(card);
        }

        if (grid.children.length > 0) {
          container.appendChild(grid);
        }
      }
    }

    function appendMessage(cls, text) {
      const div = document.createElement('div');
      div.className = 'msg ' + cls + (cls === 'msg-assistant' ? ' msg-rich' : '');
      if (cls === 'msg-assistant') {
        renderAssistantRichContent(div, text);
      } else {
        div.textContent = text;
      }
      const loadingEl = document.getElementById('chatLoading');
      if (loadingEl && loadingEl.parentNode === chatList) {
        chatList.insertBefore(div, loadingEl);
      } else {
        chatList.appendChild(div);
      }
      chatList.scrollTop = chatList.scrollHeight;
    }

    function sendCurrentPrompt() {
      if (isRunning) {
        vscode.postMessage({ type: 'stopPrompt' });
        return;
      }
      const text = promptInput.value.trim();
      const promptText = text || (pendingImagePath ? 'Tolong analisis gambar yang terlampir.' : '');
      if (!promptText) return;
      lastUserInteractionAt = Date.now();
      promptInput.value = '';
      const imagePath = pendingImagePath || undefined;
      const userLabel = imagePath
        ? (text || 'Tolong analisis gambar yang terlampir.') + '\\n📎 Lampiran: ' + attachLabel.textContent
        : promptText;
      pendingImagePath = '';
      attachBar.classList.remove('show');
      appendMessage('msg-user', userLabel);
      vscode.postMessage({
        type: 'sendPrompt',
        text: promptText,
        agent: agentSelect.value,
        model: modelSelect.value,
        skillId: skillSelect.value,
        autoTest: hermesAutoTest,
        imagePath
      });
    }

    // Spontaneous random expressions every 16-28s when idle
    function scheduleSpontaneousMood() {
      const delay = 16000 + Math.random() * 12000;
      setTimeout(() => {
        if (!sleepMode && !isRunning && !isSpeakingAudio && currentMood === 'smile') {
          const choices = [
            { mood: 'peace', label: 'Yuki • Semangat ngoding! ✌️' },
            { mood: 'touch-hair', label: 'Yuki • Merapikan rambut~' },
            { mood: 'smug', label: 'Yuki • Hehe, lancar nih~ 😏' },
            { mood: 'pout', label: 'Yuki • Jangan lupa istirahat! 😤' },
            { mood: 'shy', label: 'Yuki • Ehehe... 😳' },
            { mood: 'sleepy', label: 'Yuki • Hoamm... ngantuk~ 🥱' },
            { mood: 'comfy', label: 'Yuki • Nyaman banget~ 🌸' },
            { mood: 'wave', label: 'Yuki • Haii! 👋' }
          ];
          const pick = choices[Math.floor(Math.random() * choices.length)];
          typingEnergy = 0.55;
          setMood(pick.mood, pick.label, 3800);
        }
        scheduleSpontaneousMood();
      }, delay);
    }
    scheduleSpontaneousMood();

    // Proactive check-in / Yuki initiates chat based on time, background, and coding activity
    function buildContextualPrompts() {
      const hour = new Date().getHours();
      const bg = themeSelect.value;
      const pool = [];

      // Time-of-day mood
      if (hour >= 5 && hour < 11) {
        pool.push({ mood: 'wave', label: 'Yuki • Selamat Pagi! 👋', text: 'Ohayou! Udah sarapan atau minum kopi belum? Aku siap temenin kamu ngoding pagi ini!' });
      } else if (hour >= 11 && hour < 15) {
        pool.push({ mood: 'comfy', label: 'Yuki • Santai Siang 🌸', text: 'Siang-siang gini enaknya ngoding santai~ Jangan lupa makan siang ya biar nggak lemes!' });
      } else if (hour >= 15 && hour < 18) {
        pool.push({ mood: 'touch-hair', label: 'Yuki • Sore Hari ✨', text: 'Udah sore aja nih, progresnya gimana? Ada bagian yang bikin nyangkut nggak?' });
      } else if (hour >= 18 && hour < 23) {
        pool.push({ mood: 'shy', label: 'Yuki • Malam Tenang 💕', text: 'Malam~ suasananya tenang banget buat fokus. Lagi ngeberesin fitur apa nih?' });
      } else {
        pool.push({ mood: 'pout', label: 'Yuki • Jangan Begadang! 💢', text: 'Hmph! Udah larut malam masih melek aja... jangan dipaksain kalau udah ngantuk ya!' });
        pool.push({ mood: 'sleepy', label: 'Yuki • Hoamm... 💤', text: 'Hoamm... aku udah mulai ngantuk nih, tapi aku tetap temenin kamu kok!' });
      }

      // Stage background mood
      if (bg === 'cafeteria') {
        pool.push({ mood: 'excited', label: 'Yuki • Di Kantin ✨', text: 'Kantin sekolah lagi sepi nih~ Sambil istirahat, mau aku bantu cek kode kamu?' });
      } else if (bg === 'station') {
        pool.push({ mood: 'touch-hair', label: 'Yuki • Di Stasiun ✨', text: 'Menunggu kereta di stasiun sambil lihatin kamu ngoding~ Lagi ngerjain proyek apa?' });
      } else if (bg === 'ocean') {
        pool.push({ mood: 'laugh', label: 'Yuki • Angin Laut 🎵', text: 'Lihat laut biru gini bikin adem ya! Pikiran langsung fresh buat nemuin solusi bug!' });
      } else if (bg === 'cyber') {
        pool.push({ mood: 'smug', label: 'Yuki • Cyber Mode 😏', text: 'Mode cyber aktif! Ada API atau bug tersembunyi yang mau kita bedah bareng?' });
      }

      // Coding activity & file context
      if (recentTypingBursts >= 6) {
        pool.push({ mood: 'excited', label: 'Yuki • Kagum! ✨', text: 'Wih, barusan kamu ngetik cepet banget! Lagi nulis logika baru ya? Mau aku bantu review?' });
      }
      if (lastActiveFile) {
        if (/db|database|sql|model/i.test(lastActiveFile)) {
          pool.push({ mood: 'thinking', label: 'Yuki • Cek Database 💭', text: 'Lagi ngutak-atik ' + lastActiveFile + ' nih~ Hati-hati query-nya ya, perlu aku cekin?' });
        } else {
          pool.push({ mood: 'smug', label: 'Yuki • Ngintip Kode 😏', text: 'Aku lihat kamu lagi buka ' + lastActiveFile + ' dari tadi... ada error yang nyebelin atau mau nambah fitur?' });
        }
      }

      // Playful Yuki Suou personality lines
      pool.push(
        { mood: 'peace', label: 'Yuki • Semangat! ✌️', text: 'Hehe, kalau ada bug yang bikin pusing, lempar ke aku aja ya! Aku siap bantu!' },
        { mood: 'shy', label: 'Yuki • Ehehe... 💕', text: 'A-aku nggak ganggu kan? Kalau butuh teman ngobrol atau tanya kode, panggil aku aja ya~' },
        { mood: 'pout', label: 'Yuki • Hmph! 💢', text: 'Dari tadi fokus ke layar terus, sekali-kali lirik aku dong! Lagi ngerjain bagian mana sih?' }
      );

      return pool;
    }

    let proactiveTick = 0;
    function scheduleProactiveChat() {
      const delay = 50000 + Math.random() * 35000;
      setTimeout(() => {
        const now = Date.now();
        const idleEnough = now - lastUserInteractionAt > 40000;
        const cooledDown = now - lastProactiveAt > 50000;
        if (!sleepMode && proactiveEnabled && !isRunning && !isSpeakingAudio && idleEnough && cooledDown) {
          lastProactiveAt = now;
          proactiveTick += 1;
          // Every 2nd proactive tick, ask Codex (read-only) ONLY if autoAuditEnabled is ON!
          if (proactiveTick % 2 === 0 && autoAuditEnabled) {
            vscode.postMessage({ type: 'requestProactiveInsight', fileName: lastActiveFile });
          } else {
            const candidates = buildContextualPrompts().filter((p) => p.text !== lastProactiveText);
            const pick = candidates[Math.floor(Math.random() * candidates.length)] || buildContextualPrompts()[0];
            lastProactiveText = pick.text;
            recentTypingBursts = 0;
            typingEnergy = 0.75;
            setMood(pick.mood, pick.label, 4800);
            appendMessage('msg-assistant', pick.text);
            speakYuki(pick.text);
          }
        }
        scheduleProactiveChat();
      }, delay);
    }
    scheduleProactiveChat();

    sendBtn.addEventListener('click', sendCurrentPrompt);
    promptInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendCurrentPrompt();
      }
    });

    agentSelect.addEventListener('change', () => {
      const ag = agentSelect.value;
      const list = AGENT_MODELS[ag] || ['auto'];
      modelSelect.innerHTML = list
        .map((m) => '<option value="' + m + '">' + (m === 'auto' ? 'Model: Auto' : m) + '</option>')
        .join('');
      modelSelect.value = 'auto';
      vscode.postMessage({ type: 'saveAgent', agent: ag });
      vscode.postMessage({ type: 'saveModel', model: 'auto' });
      const label = agentSelect.options[agentSelect.selectedIndex]?.text || ag;
      setMood('wink', 'Yuki • Agent: ' + label, 2000);
    });

    modelSelect.addEventListener('change', () => {
      vscode.postMessage({ type: 'saveModel', model: modelSelect.value });
    });

    function updateModeHint() {
      const val = skillSelect.value;
      const opt = skillSelect.options[skillSelect.selectedIndex];
      if (!val) {
        modeHint.textContent = 'Tanya jawab cepat';
      } else if (val === 'auto') {
        modeHint.textContent = 'Buat fitur dan jalankan tes';
      } else if (val === 'review') {
        modeHint.textContent = 'Periksa bug dan tampilan';
      } else {
        modeHint.textContent = opt?.dataset.summary || 'Panduan tugas khusus';
      }
      modeHint.title = modeHint.textContent;
    }
    updateModeHint();

    skillSelect.addEventListener('change', () => {
      updateModeHint();
      vscode.postMessage({ type: 'saveHermesSkill', skillId: skillSelect.value });
      if (skillSelect.value) {
        const label = skillSelect.options[skillSelect.selectedIndex]?.text || skillSelect.value;
        setMood('curious', '🛠️ ' + label, 2200);
      }
    });

    captureWebBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'captureWebScreen' });
    });

    attachImageBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'pickAttachImage' });
    });

    promptInput.addEventListener('paste', (event) => {
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      const imageItem = Array.from(clipboard.items).find((item) =>
        ['image/png', 'image/jpeg', 'image/webp'].includes(item.type)
      );
      if (!imageItem) return;

      const imageFile = imageItem.getAsFile();
      if (!imageFile) return;
      event.preventDefault();

      const pastedText = clipboard.getData('text/plain');
      if (pastedText) {
        promptInput.setRangeText(pastedText, promptInput.selectionStart, promptInput.selectionEnd, 'end');
      }
      if (imageFile.size > 8 * 1024 * 1024) {
        setMood('surprised', 'Gambar terlalu besar (maksimal 8 MB).', 3000);
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        vscode.postMessage({ type: 'pasteImage', imageDataUrl: reader.result });
        setMood('curious', 'Menyiapkan gambar dari clipboard...', 2500);
      };
      reader.onerror = () => setMood('surprised', 'Gambar clipboard gagal dibaca.', 3000);
      reader.readAsDataURL(imageFile);
    });

    clearAttachBtn.addEventListener('click', () => {
      pendingImagePath = '';
      attachBar.classList.remove('show');
    });

    autoTestBtn.addEventListener('click', () => {
      hermesAutoTest = !hermesAutoTest;
      autoTestBtn.classList.toggle('off', !hermesAutoTest);
      autoTestBtn.title = 'Hermes Auto-Test setelah edit kode: ' + (hermesAutoTest ? 'ON' : 'OFF');
      setMood(hermesAutoTest ? 'wink' : 'smile', '⚡ Hermes Auto-Test: ' + (hermesAutoTest ? 'ON' : 'OFF'), 1800);
      vscode.postMessage({ type: 'saveHermesAutoTest', enabled: hermesAutoTest });
    });

    refreshSkillsBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'refreshSkills' });
    });

    sleepToggleBtn.addEventListener('click', () => {
      sleepMode = !sleepMode;
      sleepToggleBtn.classList.toggle('off', !sleepMode);
      sleepToggleBtn.title = 'Mode Tidur Yuki (Hanya balas chat, tidak aktif/beri saran): ' + (sleepMode ? 'ON' : 'OFF');
      if (sleepMode) {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        if (activeAudio) { activeAudio.pause(); activeAudio = null; }
        isSpeakingAudio = false;
        setMood('sleepy', 'Yuki • Mode Tidur 😴');
      } else {
        setMood('wink', 'Yuki • Bangun! Siap bantu ✨', 2000);
      }
      vscode.postMessage({ type: 'saveSleepMode', enabled: sleepMode });
    });

    if (sleepMode) {
      setMood('sleepy', 'Yuki • Mode Tidur 😴');
    }

    voiceToggleBtn.addEventListener('click', () => {
      voiceEnabled = !voiceEnabled;
      voiceToggleBtn.textContent = voiceEnabled ? '🔊' : '🔇';
      if (!voiceEnabled) {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        if (activeAudio) { activeAudio.pause(); activeAudio = null; }
        isSpeakingAudio = false;
        setMood('smile', 'Yuki • Suara Dimatikan', 1200);
      }
      vscode.postMessage({ type: 'saveVoice', enabled: voiceEnabled });
    });

    proactiveToggleBtn.addEventListener('click', () => {
      proactiveEnabled = !proactiveEnabled;
      proactiveToggleBtn.textContent = proactiveEnabled ? '💬' : '💤';
      setMood(proactiveEnabled ? 'wink' : 'smile', proactiveEnabled ? 'Yuki • Mode Sapa Aktif!' : 'Yuki • Mode Tenang', 2000);
      vscode.postMessage({ type: 'saveProactive', enabled: proactiveEnabled });
    });

    autoAuditToggleBtn.addEventListener('click', () => {
      autoAuditEnabled = !autoAuditEnabled;
      autoAuditToggleBtn.classList.toggle('off', !autoAuditEnabled);
      autoAuditToggleBtn.title = 'Auto Cari Problem Codex (Pakai Kredit): ' + (autoAuditEnabled ? 'ON' : 'OFF (Hemat Kredit)');
      setMood(autoAuditEnabled ? 'curious' : 'smile', autoAuditEnabled ? 'Yuki • Auto Cari Problem: ON' : 'Yuki • Auto Cari Problem: OFF (Hemat Kredit)', 2200);
      vscode.postMessage({ type: 'saveAutoAudit', enabled: autoAuditEnabled });
    });

    testVoiceBtn.addEventListener('click', () => {
      setMood('wink', 'Yuki • Berbicara ♪', 2500);
      speakYuki('Ohayou! Aku Yuki Suou, siap membantu kamu ngoding hari ini!');
    });

    document.getElementById('accountBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'openDashboard' });
    });

    document.getElementById('moveSideBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'toggleSidebarSide' });
    });
    document.getElementById('newChatBtn').addEventListener('click', () => {
      historyDrawer.classList.remove('open');
      vscode.postMessage({ type: 'newChat' });
    });
    document.getElementById('historyBtn').addEventListener('click', () => {
      historyDrawer.classList.toggle('open');
      if (historyDrawer.classList.contains('open')) {
        vscode.postMessage({ type: 'getHistory' });
      }
    });
    document.getElementById('drawerCloseBtn').addEventListener('click', () => {
      historyDrawer.classList.remove('open');
    });
    document.getElementById('drawerNewBtn').addEventListener('click', () => {
      historyDrawer.classList.remove('open');
      vscode.postMessage({ type: 'newChat' });
    });

    function renderHistoryList(sessions) {
      historyItems.innerHTML = '';
      if (!sessions || sessions.length === 0) {
        historyItems.innerHTML = '<div class="hint">Belum ada riwayat percakapan.</div>';
        return;
      }
      for (const s of sessions) {
        const row = document.createElement('div');
        row.className = 'hist-item' + (s.active ? ' active' : '');

        const info = document.createElement('div');
        info.className = 'hist-info';
        const title = document.createElement('div');
        title.className = 'hist-title';
        title.textContent = s.title || 'Percakapan';
        const meta = document.createElement('div');
        meta.className = 'hist-meta';
        meta.textContent = s.count + ' pesan • ' + new Date(s.updatedAt).toLocaleString();
        info.appendChild(title);
        info.appendChild(meta);
        info.addEventListener('click', () => {
          historyDrawer.classList.remove('open');
          vscode.postMessage({ type: 'loadSession', sessionId: s.id });
        });

        const del = document.createElement('button');
        del.className = 'hist-del';
        del.title = 'Hapus percakapan';
        del.textContent = '✕';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          vscode.postMessage({ type: 'deleteSession', sessionId: s.id });
        });

        row.appendChild(info);
        row.appendChild(del);
        historyItems.appendChild(row);
      }
    }
    document.getElementById('pickBgBtn').addEventListener('click', () => {
      vscode.postMessage({ type: 'pickCustomBg' });
    });
    themeSelect.addEventListener('change', () => {
      const val = themeSelect.value;
      stageBg.className = 'stage-bg theme-' + val;
      if (BG_URIS[val]) {
        stageBg.style.backgroundImage = "url('" + BG_URIS[val] + "')";
      } else if (val !== 'custom') {
        stageBg.style.backgroundImage = '';
      }
      vscode.postMessage({ type: 'saveTheme', theme: val });
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || !msg.type) return;

      if (msg.type === 'accountInfo') {
        accountLabel.textContent = msg.label;
      } else if (msg.type === 'setAgent') {
        const ag = msg.agent || 'codex';
        agentSelect.value = ag;
        const list = AGENT_MODELS[ag] || ['auto'];
        modelSelect.innerHTML = list
          .map((m) => '<option value="' + m + '">' + (m === 'auto' ? 'Model: Auto' : m) + '</option>')
          .join('');
        modelSelect.value = 'auto';
        setMood('wink', 'Yuki • Agent: ' + (agentSelect.options[agentSelect.selectedIndex]?.text || ag), 2000);
      } else if (msg.type === 'editorActivity') {
        if (sleepMode) return;
        if (msg.fileName) lastActiveFile = msg.fileName;
        if (msg.kind === 'typing') recentTypingBursts += 1;
        typingEnergy = Math.min(1, typingEnergy + (msg.kind === 'typing' ? 0.65 : 0.3));
        targetY = (msg.lineRatio - 0.5) * 0.8;
        targetX = msg.kind === 'typing' ? Math.sin(Date.now() * 0.01) * 0.35 : 0.2;
        if (!isRunning && msg.kind === 'typing') {
          setMood('curious', 'Yuki • Melihat kamu ngoding ✨', 1500);
        }
      } else if (msg.type === 'status') {
        isRunning = Boolean(msg.running);
        sendBtn.textContent = isRunning ? 'Stop' : 'Kirim';
        sendBtn.className = 'btn ' + (isRunning ? 'btn-stop' : 'btn-send');
        if (isRunning) {
          setMood('thoughtful', 'Yuki • Codex sedang berpikir...');
          showLoadingIndicator('Yuki sedang memproses...');
        } else {
          hideLoadingIndicator();
          setMood(msg.mood || 'wink', msg.error ? 'Yuki • Ada kendala' : 'Yuki • Selesai!', 2500);
          if (msg.error) {
            appendMessage('msg-error', msg.error);
          }
        }
      } else if (msg.type === 'assistantMessage') {
        typingEnergy = 0.8;
        talkEnergy = 1.0;
        setMood('happy', 'Yuki • Menjawab...');
        appendMessage('msg-assistant', msg.text);
        speakYuki(msg.text);
      } else if (msg.type === 'playTtsAudio') {
        if (!voiceEnabled) return;
        if (activeAudio) { activeAudio.pause(); activeAudio = null; }
        activeAudio = new Audio(msg.dataUri);
        activeAudio.onplay = () => {
          isSpeakingAudio = true;
          setMood('happy', 'Yuki • Berbicara ♪');
        };
        activeAudio.onended = () => {
          isSpeakingAudio = false;
          setMood('wink', 'Yuki • Idle', 1500);
        };
        activeAudio.onerror = () => {
          isSpeakingAudio = false;
          if (msg.hasLocalWav) {
            isSpeakingAudio = true;
            setMood('happy', 'Yuki • Berbicara ♪');
            vscode.postMessage({ type: 'playNativeWav' });
          }
        };
        void activeAudio.play().catch(() => {
          if (msg.hasLocalWav) {
            isSpeakingAudio = true;
            setMood('happy', 'Yuki • Berbicara ♪');
            vscode.postMessage({ type: 'playNativeWav' });
          } else {
            isSpeakingAudio = false;
          }
        });
      } else if (msg.type === 'ttsNativeDone') {
        isSpeakingAudio = false;
        setMood('wink', 'Yuki • Idle', 1500);
      } else if (msg.type === 'ttsFallback') {
        if (!voiceEnabled) return;
        speakWithWebSpeech(msg.text);
      } else if (msg.type === 'toolEvent') {
        typingEnergy = 0.5;
        setMood('curious', 'Yuki • Menjalankan aksi...');
        appendMessage('msg-tool', msg.summary);
        if (isRunning) {
          showLoadingIndicator(msg.summary || 'Yuki sedang menjalankan aksi...');
        }
      } else if (msg.type === 'resetChat') {
        hideLoadingIndicator();
        chatList.innerHTML = '';
        appendMessage('msg-assistant', 'Percakapan baru dimulai! Mau ngoding apa sekarang?');
        setMood('smile', 'Yuki • Idle');
      } else if (msg.type === 'loadMessages') {
        hideLoadingIndicator();
        chatList.innerHTML = '';
        if (!msg.messages || msg.messages.length === 0) {
          appendMessage('msg-assistant', 'Halo! Aku Yuki. Ketik prompt di bawah untuk mulai ngobrol dengan Codex pakai akun aktif di LLMSwitcher.');
        } else {
          for (const m of msg.messages) {
            const cls =
              m.role === 'user' ? 'msg-user'
              : m.role === 'tool' ? 'msg-tool'
              : m.role === 'error' ? 'msg-error'
              : 'msg-assistant';
            appendMessage(cls, m.text);
          }
        }
      } else if (msg.type === 'historyList') {
        renderHistoryList(msg.sessions);
      } else if (msg.type === 'skillsList') {
        const current = skillSelect.value;
        const list = Array.isArray(msg.skills) ? msg.skills : [];
        const addSkillOption = (value, label, description = '', summary = '') => {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = label;
          if (description) option.title = description;
          if (summary) option.dataset.summary = summary;
          skillSelect.appendChild(option);
        };
        skillSelect.replaceChildren();
        addSkillOption('', '💬 Chat Biasa — Tanya jawab cepat');
        addSkillOption('auto', '🛠️ Build + Auto-Test — Buat fitur & tes (' + list.length + ' Skill)');
        addSkillOption('review', '🐛 Cari Bug & Saran UI — Audit kode & tampilan');
        list.forEach((skill) => {
          const summary = skill.shortDescription || 'Panduan tugas khusus';
          addSkillOption(skill.id, skill.name + ' · ' + summary, summary, summary);
        });
        if (current) skillSelect.value = current;
        updateModeHint();
        setMood('wink', '🛠️ ' + list.length + ' skill dimuat!', 2000);
      } else if (msg.type === 'webCaptureLoading') {
        if (msg.loading) {
          setMood('curious', '🌐 Mengambil tampilan ' + (msg.url || 'web') + '...');
        } else {
          setMood(sleepMode ? 'sleepy' : 'smile', sleepMode ? 'Yuki • Mode Tidur 😴' : 'Yuki • Idle');
        }
      } else if (msg.type === 'attachedImage') {
        pendingImagePath = msg.path || '';
        attachThumb.src = msg.previewUri || '';
        attachLabel.textContent = msg.label || 'Screenshot terlampir';
        attachBar.classList.add('show');
        setMood('wink', '📸 Tampilan siap dicek Yuki!', 2200);
      } else if (msg.type === 'proactiveThinking') {
        setMood('thinking', 'Yuki • Mengamati proyekmu... 💭', 15000);
        showLoadingIndicator('Yuki sedang memeriksa proyekmu...');
      } else if (msg.type === 'proactiveMessage') {
        hideLoadingIndicator();
        typingEnergy = 0.85;
        setMood(msg.mood || 'smug', 'Yuki • Menemukan sesuatu! 😏', 5000);
        appendMessage('msg-assistant', msg.text);
        speakYuki(msg.text);
      }
    });
  </script>
</body>
</html>`;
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
