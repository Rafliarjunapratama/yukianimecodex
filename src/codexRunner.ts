import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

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
    imagePaths?: string[]
  ): void {
    this.abort();

    const binary = this.resolveCodexBinary();
    const modelArgs = model && model !== 'auto' ? ['-m', model] : [];
    const imageArgs = (imagePaths ?? [])
      .filter((p) => Boolean(p) && fs.existsSync(p))
      .flatMap((p) => ['-i', p]);
    const args = threadId
      ? ['exec', 'resume', threadId, ...modelArgs, ...imageArgs, '--json', '--skip-git-repo-check', '-']
      : ['exec', ...modelArgs, ...imageArgs, '--json', '--skip-git-repo-check', '-'];

    const child = spawn(binary, args, {
      cwd: cwd || process.cwd(),
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });
    this.activeChild = child;
    child.stdin?.end(prompt);

    let stdoutBuffer = '';
    let stderrBuffer = '';
    let lastJsonError = '';
    let receivedAnyMessage = false;

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        this.handleJsonLine(
          trimmed,
          callbacks,
          () => {
            receivedAnyMessage = true;
          },
          (err) => {
            lastJsonError = err;
          }
        );
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBuffer += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (this.activeChild === child) {
        this.activeChild = undefined;
      }
      callbacks.onDone(false, err.message);
    });

    child.on('close', (code) => {
      if (stdoutBuffer.trim()) {
        this.handleJsonLine(
          stdoutBuffer.trim(),
          callbacks,
          () => {
            receivedAnyMessage = true;
          },
          (err) => {
            lastJsonError = err;
          }
        );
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
          (receivedAnyMessage ? `Codex exited with code ${code}` : `Codex failed (exit ${code})`);
        callbacks.onDone(false, errMsg);
      }
    });
  }

  private handleJsonLine(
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
