import fs from 'node:fs';
import path from 'node:path';

export interface PanelState {
  channelId: string;
  messageId: string;
}

export interface PanelStateLogger {
  error(message: unknown): void;
}

export class PanelStateStore {
  constructor(
    private readonly filePath: string,
    private readonly logger?: PanelStateLogger,
  ) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }

  get(): PanelState | null {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PanelState> | null;

      if (!parsed || typeof parsed.channelId !== 'string' || typeof parsed.messageId !== 'string') {
        this.logger?.error(`Panel state ${this.filePath} tidak valid, mulai kosong`);
        return null;
      }

      return { channelId: parsed.channelId, messageId: parsed.messageId };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;

      if (code !== 'ENOENT') {
        this.logger?.error(`Gagal membaca panel state ${this.filePath}: ${String(error)}`);
      }

      return null;
    }
  }

  set(state: PanelState): void {
    const temporaryPath = `${this.filePath}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');

    try {
      fs.renameSync(temporaryPath, this.filePath);
    } catch {
      fs.rmSync(this.filePath, { force: true });
      fs.renameSync(temporaryPath, this.filePath);
    }
  }
}
