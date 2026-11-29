import { spawn } from 'node:child_process';
import { CompletionRequest, RateLimitError } from './OpenAICompatibleClient';
import { ChatTurn } from './PokowiPrompt';

export interface OpenCodeCliClientOptions {
  bin: string;
  binArgs?: string[];
  proxyUrl?: string;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  agent?: string;
}

const DISABLED_MCP_SERVERS = ['instabox', 'open-computer-use'];

interface OpenCodeEvent {
  type?: string;
  sessionID?: string;
  part?: {
    type?: string;
    text?: string;
  };
  error?: {
    type?: string;
    message?: string;
    status?: number;
  };
}

export class OpenCodeCliClient {
  constructor(private readonly options: OpenCodeCliClientOptions) {}

  async complete(request: CompletionRequest): Promise<string> {
    const prompt = flattenMessages(request.messages);
    const args = [
      ...(this.options.binArgs ?? []),
      'run',
      '--format',
      'json',
      ...(this.options.agent ? ['--agent', this.options.agent] : []),
      '-m',
      request.model,
    ];

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...this.options.env,
      OPENCODE_DISABLE_AUTOUPDATE: '1',
    };

    for (const key of Object.keys(env)) {
      if (key.startsWith('DISCORD_') || key.startsWith('POKOWI_')) {
        delete env[key];
      }
    }

    env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
      mcp: Object.fromEntries(DISABLED_MCP_SERVERS.map((name) => [name, { enabled: false }])),
    });

    if (this.options.proxyUrl) {
      env.HTTPS_PROXY = this.options.proxyUrl;
      env.HTTP_PROXY = this.options.proxyUrl;
      env.ALL_PROXY = this.options.proxyUrl;
      delete env.NO_PROXY;
      delete env.no_proxy;
    }

    return await new Promise<string>((resolve, reject) => {
      const child = spawn(this.options.bin, args, {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      const texts: string[] = [];
      const sessionIds: string[] = [];
      let stderr = '';
      let buffered = '';
      let providerError: Error | null = null;
      let rateLimit: RateLimitError | null = null;
      let settled = false;

      const timer = setTimeout(() => {
        finish(() => {
          child.kill();
          this.pruneSessions(sessionIds, env);
          reject(new Error('OpenCode timeout'));
        });
      }, this.options.timeoutMs ?? 180_000);

      function finish(callback: () => void): void {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(timer);
        callback();
      }

      const handleLine = (line: string): void => {
        const trimmed = line.trim();

        if (!trimmed) {
          return;
        }

        let event: OpenCodeEvent;

        try {
          event = JSON.parse(trimmed) as OpenCodeEvent;
        } catch {
          return;
        }

        if (event.sessionID) {
          sessionIds.push(event.sessionID);
        }

        if (event.type === 'text' && event.part?.type === 'text' && event.part.text) {
          texts.push(event.part.text);
          return;
        }

        if (event.type !== 'error') {
          return;
        }

        const message = event.error?.message || 'OpenCode provider error';
        const type = event.error?.type ?? '';
        const status = event.error?.status;

        if (status === 429 || /free-limit|quota|rate.?limit/i.test(type)) {
          rateLimit = new RateLimitError(status ?? 429, message);
          return;
        }

        providerError = new Error(message);
      };

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        buffered += chunk;
        let index = buffered.indexOf('\n');

        while (index >= 0) {
          handleLine(buffered.slice(0, index));
          buffered = buffered.slice(index + 1);
          index = buffered.indexOf('\n');
        }
      });

      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => {
        stderr += chunk;
      });

      child.on('error', (error) => {
        finish(() => {
          this.pruneSessions(sessionIds, env);
          reject(
            new Error(`Gagal menjalankan OpenCode (${this.options.bin}): ${error.message}`),
          );
        });
      });

      child.on('close', (code) => {
        finish(() => {
          handleLine(buffered);
          buffered = '';
          this.pruneSessions(sessionIds, env);

          const answer = texts.join('').trim();

          if (answer) {
            resolve(answer);
            return;
          }

          if (rateLimit) {
            reject(rateLimit);
            return;
          }

          if (providerError) {
            reject(providerError);
            return;
          }

          if (code !== 0) {
            reject(
              new Error(
                `OpenCode exit ${code}: ${(stderr || 'tanpa output').slice(0, 500)}`,
              ),
            );
            return;
          }

          reject(new Error('OpenCode selesai tanpa teks balasan'));
        });
      });

      child.stdin.on('error', () => {});
      child.stdin.end(prompt);
    });
  }

  // Tiap `run` menyimpan sesi baru di opencode.db. Bot tidak memakai --continue,
  // jadi sesi dihapus lagi supaya data tidak menumpuk di disk VPS.
  private pruneSessions(sessionIds: string[], env: NodeJS.ProcessEnv): void {
    for (const sessionId of new Set(sessionIds)) {
      if (!/^ses_[A-Za-z0-9]+$/.test(sessionId)) {
        continue;
      }

      try {
        const child = spawn(
          this.options.bin,
          [...(this.options.binArgs ?? []), 'session', 'delete', sessionId],
          { env, stdio: 'ignore', windowsHide: true, detached: true },
        );
        child.on('error', () => {});
        child.unref();
      } catch {
        // best-effort: kegagalan hapus tidak boleh menggagalkan balasan
      }
    }
  }
}

function flattenMessages(messages: ChatTurn[]): string {
  const blocks = messages.map((message) => {
    if (message.role === 'system') {
      return `[System]\n${message.content}`;
    }

    if (message.role === 'assistant') {
      return `[Assistant]\n${message.content}`;
    }

    return `[User]\n${message.content}`;
  });

  blocks.push(
    '[Instruction]\nBalas sebagai Pokowi. Jangan memakai tool. Jangan menampilkan label [Assistant].',
  );

  return blocks.join('\n\n');
}
