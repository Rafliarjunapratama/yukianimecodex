import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export type AgentBackend = 'codex' | 'agy' | 'claude' | 'gemini';

export interface CodexStreamCallbacks {
  onThreadId: (threadId: string) => void;
  onMessage: (text: string) => void;
  onToolEvent: (summary: string) => void;
  onDone: (ok: boolean, error?: string) => void;
}

/**
 * Runs local `codex.exe exec --json` (and `exec resume` for follow-ups)
 * using the active ~/.codex/auth.json managed by LLMSwitcher.
 */
export class CodexRunner {
  private activeChild: ChildProcess | undefined;

  public resolveCodexBinary(): string {
    const localAppData = process.env.LOCALAPPDATA ?? '';
    const knownWinPath = path.join(
      localAppData,
      'Programs',
      'OpenAI',
      'Codex',
      'bin',
      'codex.exe'
    );
    if (localAppData && fs.existsSync(knownWinPath)) {
      return knownWinPath;
    }
    return process.platform === 'win32' ? 'codex.exe' : 'codex';
  }

  public resolveAgyBinary(): string {
    const home = os.homedir();
    const candidates = [
      path.join(home, '.gemini', 'bin', process.platform === 'win32' ? 'agy.exe' : 'agy'),
      path.join(home, '.antigravity', 'bin', process.platform === 'win32' ? 'agy.exe' : 'agy'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return process.platform === 'win32' ? 'agy.exe' : 'agy';
  }

  public resolveClaudeBinary(): string {
    const appData = process.env.APPDATA ?? '';
    const npmCmd = path.join(appData, 'npm', 'claude.cmd');
    if (process.platform === 'win32' && appData && fs.existsSync(npmCmd)) {
      return npmCmd;
    }
    return 'claude';
  }

  public resolveGeminiBinary(): string {
    const appData = process.env.APPDATA ?? '';
    const npmCmd = path.join(appData, 'npm', 'gemini.cmd');
    if (process.platform === 'win32' && appData && fs.existsSync(npmCmd)) {
      return npmCmd;
    }
    return 'gemini';
  }

  public isRunning(): boolean {
    return Boolean(this.activeChild);
  }

  public abort(): void {
    if (this.activeChild) {
      this.activeChild.kill();
      this.activeChild = undefined;
    }
  }

  public runPrompt(
    prompt: string,
    cwd: string | undefined,
    threadId: string | undefined,
    model: string | undefined,
    callbacks: CodexStreamCallbacks,
    imagePaths?: string[],
    agent: AgentBackend = 'codex'
  ): void {
    this.abort();

    const validImages = (imagePaths ?? []).filter((p) => Boolean(p) && fs.existsSync(p));
    let binary = this.resolveCodexBinary();
    let args: string[] = [];
    let stdinPayload: string | undefined;

    if (agent === 'agy') {
      binary = this.resolveAgyBinary();
      const promptWithImages = validImages.length
        ? `${prompt}\n\n[Attached screenshot/image file(s) to inspect with view_file]:\n${validImages.join('\n')}`
        : prompt;
      args = [
        '-p',
        promptWithImages,
        '--output-format',
        'stream-json',
        '--dangerously-skip-permissions',
        ...(threadId ? ['-r', threadId] : []),
        ...(model && model !== 'auto' ? ['--model', model] : []),
      ];
    } else if (agent === 'claude') {
      binary = this.resolveClaudeBinary();
      const promptWithImages = validImages.length
        ? `${prompt}\n\n[Attached image file(s)]:\n${validImages.join('\n')}`
        : prompt;
      args = [
        '-p',
        promptWithImages,
        '--output-format',
        'stream-json',
        '--verbose',
        '--dangerously-skip-permissions',
        ...(threadId ? ['--resume', threadId] : []),
        ...(model && model !== 'auto' ? ['--model', model] : []),
      ];
    } else if (agent === 'gemini') {
      binary = this.resolveGeminiBinary();
      const promptWithImages = validImages.length
        ? `${prompt}\n\n[Attached image file(s)]:\n${validImages.join('\n')}`
        : prompt;
      args = [
        '-p',
        promptWithImages,
        '--output-format',
        'stream-json',
        ...(threadId ? ['--resume', threadId] : []),
        ...(model && model !== 'auto' ? ['-m', model] : []),
      ];
    } else {
      const modelArgs = model && model !== 'auto' ? ['-m', model] : [];
      const imageArgs = validImages.flatMap((p) => ['-i', p]);
      args = threadId
        ? ['exec', 'resume', threadId, ...modelArgs, ...imageArgs, '--json', '--skip-git-repo-check', '-']
        : ['exec', ...modelArgs, ...imageArgs, '--json', '--skip-git-repo-check', '-'];
      stdinPayload = prompt;
    }

    const useShell = binary.toLowerCase().endsWith('.cmd') || binary.toLowerCase().endsWith('.bat');
    const child = spawn(binary, args, {
      cwd: cwd || process.cwd(),
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      shell: useShell
    });
    this.activeChild = child;
    if (stdinPayload !== undefined) {
      child.stdin?.end(stdinPayload);
    } else {
      child.stdin?.end();
    }

    let stdoutBuffer = '';
    let stderrBuffer = '';
    let lastJsonError = '';
    let receivedAnyMessage = false;

    const dispatchLine = (trimmed: string) => {
      this.handleAgentJsonLine(
        agent,
        trimmed,
        callbacks,
        () => {
          receivedAnyMessage = true;
        },
        (err) => {
          lastJsonError = err;
        }
      );
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        dispatchLine(trimmed);
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuffer += chunk.toString('utf8');
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (this.activeChild === child) {
        this.activeChild = undefined;
      }
      if (err.code === 'ENOENT') {
        callbacks.onDone(
          false,
          `CLI "${agent}" (${binary}) belum terinstall atau tidak ditemukan di PATH.`
        );
        return;
      }
      callbacks.onDone(false, err.message);
    });

    child.on('close', (code) => {
      if (stdoutBuffer.trim()) {
        dispatchLine(stdoutBuffer.trim());
      }
      if (this.activeChild === child) {
        this.activeChild = undefined;
      }
      if (code === 0) {
        callbacks.onDone(true);
      } else {
        const errMsg =
          lastJsonError ||
          stderrBuffer.trim() ||
          (receivedAnyMessage ? `${agent} exited with code ${code}` : `${agent} failed (exit ${code})`);
        callbacks.onDone(false, errMsg);
      }
    });
  }

  private handleAgentJsonLine(
    agent: AgentBackend,
    line: string,
    callbacks: CodexStreamCallbacks,
    markMessage: () => void,
    setLastError: (err: string) => void
  ): void {
    let evt: Record<string, unknown>;
    try {
      evt = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }

    if (agent === 'agy') {
      const evName = typeof evt.event === 'string' ? evt.event : '';
      if (evName === 'init' && typeof evt.conversation_id === 'string') {
        callbacks.onThreadId(evt.conversation_id);
        return;
      }
      if (evName === 'step_update') {
        const su = evt.step_update as Record<string, unknown> | undefined;
        const stepType = typeof su?.step_type === 'string' ? su.step_type : '';
        const state = typeof su?.state === 'string' ? su.state : '';
        if (stepType && stepType !== 'user_input' && stepType !== 'agent_response' && state === 'ACTIVE') {
          callbacks.onToolEvent(`Antigravity: ${stepType}`);
        }
        return;
      }
      if (evName === 'result') {
        const res = evt.result as Record<string, unknown> | undefined;
        if (typeof res?.conversation_id === 'string') {
          callbacks.onThreadId(res.conversation_id);
        }
        if (res?.status === 'SUCCESS' && typeof res.response === 'string') {
          markMessage();
          callbacks.onMessage(res.response.trim());
        } else if (typeof res?.error === 'string') {
          setLastError(res.error);
        }
      }
      return;
    }

    if (agent === 'claude') {
      if (typeof evt.session_id === 'string') {
        callbacks.onThreadId(evt.session_id);
      }
      if (evt.type === 'assistant') {
        const msg = evt.message as Record<string, unknown> | undefined;
        const content = Array.isArray(msg?.content) ? msg.content : [];
        const texts = content
          .map((c) => (c && typeof c === 'object' && (c as Record<string, unknown>).type === 'text' ? String((c as Record<string, unknown>).text || '') : ''))
          .filter(Boolean);
        if (texts.length > 0) {
          markMessage();
          callbacks.onMessage(texts.join('\n').trim());
        }
      } else if (evt.type === 'result' && typeof evt.result === 'string' && evt.is_error) {
        setLastError(evt.result);
      }
      return;
    }

    if (agent === 'gemini') {
      if (typeof evt.session_id === 'string') {
        callbacks.onThreadId(evt.session_id);
      }
      if (evt.type === 'message' && evt.role === 'assistant' && typeof evt.content === 'string') {
        markMessage();
        callbacks.onMessage(evt.content.trim());
      } else if (evt.type === 'error' && typeof evt.message === 'string') {
        setLastError(evt.message);
      }
      return;
    }

    this.handleCodexJsonLine(evt, callbacks, markMessage, setLastError);
  }

  private handleCodexJsonLine(
    evt: Record<string, unknown>,
    callbacks: CodexStreamCallbacks,
    markMessage: () => void,
    setLastError: (err: string) => void
  ): void {

    const type = typeof evt.type === 'string' ? evt.type : '';
    if (type === 'thread.started' && typeof evt.thread_id === 'string') {
      callbacks.onThreadId(evt.thread_id);
      return;
    }

    if (type === 'item.completed') {
      const item = evt.item as Record<string, unknown> | undefined;
      if (!item) return;
      const itemType = typeof item.type === 'string' ? item.type : '';

      if (itemType === 'agent_message' && typeof item.text === 'string') {
        markMessage();
        callbacks.onMessage(item.text);
      } else if (itemType === 'command_execution' && typeof item.command === 'string') {
        callbacks.onToolEvent(`Ran: ${item.command}`);
      } else if (itemType === 'file_change') {
        callbacks.onToolEvent('Updated workspace files');
      } else if (itemType === 'mcp_tool_call' && typeof item.tool === 'string') {
        callbacks.onToolEvent(`Tool: ${item.tool}`);
      }
      return;
    }

    if (type === 'turn.failed') {
      const errObj = evt.error as Record<string, unknown> | undefined;
      if (errObj && typeof errObj.message === 'string') {
        setLastError(errObj.message);
      }
      return;
    }

    if (type === 'error' && typeof evt.message === 'string') {
      setLastError(evt.message);
    }
  }

  /**
   * Runs a quick one-off read-only Codex check without disturbing the main chat thread.
   */
  public runQuickReadOnly(
    prompt: string,
    cwd: string | undefined,
    model: string | undefined
  ): Promise<string | undefined> {
    return new Promise((resolve) => {
      const binary = this.resolveCodexBinary();
      const modelArgs = model && model !== 'auto' ? ['-m', model] : [];
      const args = [
        'exec',
        '--sandbox',
        'read-only',
        ...modelArgs,
        '--json',
        '--skip-git-repo-check',
        '-'
      ];

      const child = spawn(binary, args, {
        cwd: cwd || process.cwd(),
        env: process.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true
      });
      child.stdin?.end(prompt);

      let buf = '';
      let lastText: string | undefined;
      const timer = setTimeout(() => {
        child.kill();
        resolve(lastText);
      }, 35000);

      child.stdout?.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          try {
            const evt = JSON.parse(line.trim()) as Record<string, unknown>;
            if (evt.type === 'item.completed') {
              const item = evt.item as Record<string, unknown> | undefined;
              if (item?.type === 'agent_message' && typeof item.text === 'string') {
                lastText = item.text.trim();
              }
            }
          } catch {
            // ignore non-json
          }
        }
      });

      child.on('error', () => {
        clearTimeout(timer);
        resolve(undefined);
      });

      child.on('close', () => {
        clearTimeout(timer);
        resolve(lastText);
      });
    });
  }
}
