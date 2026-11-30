import type { Logger } from '@sapphire/framework';
import type { z } from 'zod';
import { readJsonFile, writeJsonAtomic } from './json.file';

export interface Repository<T> {
  getAll(): Promise<T[]>;
  get(id: string): Promise<T | null>;
  save(id: string, value: T): Promise<void>;
  delete(id: string): Promise<void>;
}

export class JsonRepository<T> implements Repository<T> {
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly schema: z.ZodType<T>,
    private readonly logger: Pick<Logger, 'error'>,
  ) {}

  async getAll(): Promise<T[]> {
    return this.runExclusive(async () => Object.values(await this.load()));
  }

  async get(id: string): Promise<T | null> {
    return this.runExclusive(async () => (await this.load())[id] ?? null);
  }

  async save(id: string, value: T): Promise<void> {
    await this.runExclusive(async () => {
      const entries = await this.load();
      entries[id] = value;
      await writeJsonAtomic(this.filePath, entries);
    });
  }

  async delete(id: string): Promise<void> {
    await this.runExclusive(async () => {
      const entries = await this.load();
      delete entries[id];
      await writeJsonAtomic(this.filePath, entries);
    });
  }

  /**
   * Beberapa operasi ticket bisa selesai hampir bersamaan; tanpa antrean,
   * pola read-modify-write bisa saling menimpa.
   */
  private runExclusive<V>(operation: () => Promise<V>): Promise<V> {
    const result = this.queue.then(operation, operation);

    this.queue = result.then(
      () => undefined,
      () => undefined,
    );

    return result;
  }

  private async load(): Promise<Record<string, T>> {
    const result = await readJsonFile<Record<string, unknown>>(this.filePath);

    if (!result.ok) {
      if (!isMissingFile(result.error)) {
        this.logger.error(`[repository] gagal membaca ${this.filePath}: ${describe(result.error)}`);
      }

      return {};
    }

    if (!isRecord(result.value)) {
      this.logger.error(`[repository] bentuk file ${this.filePath} tidak valid`);
      return {};
    }

    const entries: Record<string, T> = {};
    let invalid = 0;

    for (const [id, raw] of Object.entries(result.value)) {
      const parsed = this.schema.safeParse(raw);

      if (parsed.success) {
        entries[id] = parsed.data;
      } else {
        invalid += 1;
      }
    }

    if (invalid > 0) {
      this.logger.error(
        `[repository] ${invalid} entri di ${this.filePath} dilewati karena tidak valid`,
      );
    }

    return entries;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingFile(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
