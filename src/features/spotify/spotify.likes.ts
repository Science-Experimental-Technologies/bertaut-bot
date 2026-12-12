import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Daftar lagu yang di-like member, disimpan per URL.
 * File kecil dan jarang ditulis, jadi sinkron dan sederhana cukup.
 */
export class LikeStore {
  private readonly file: string;
  private readonly urls: Set<string>;

  constructor(file: string) {
    this.file = file;
    this.urls = new Set(this.load());
  }

  has(url: string): boolean {
    return this.urls.has(url);
  }

  toggle(url: string): boolean {
    if (this.urls.has(url)) {
      this.urls.delete(url);
    } else {
      this.urls.add(url);
    }

    this.save();

    return this.urls.has(url);
  }

  private load(): string[] {
    if (!existsSync(this.file)) {
      return [];
    }

    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as unknown;

      return Array.isArray(raw)
        ? raw.filter((item): item is string => typeof item === 'string')
        : [];
    } catch {
      return [];
    }
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify([...this.urls], null, 2));
  }
}
