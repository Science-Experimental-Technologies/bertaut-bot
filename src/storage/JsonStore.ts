import fs from 'node:fs';
import path from 'node:path';

export class JsonStore<T> {
  constructor(
    private readonly filePath: string,
    private readonly createFallback: () => T,
  ) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }

  read(): T {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return JSON.parse(raw) as T;
    } catch {
      return this.createFallback();
    }
  }

  write(value: T): void {
    const temporaryPath = `${this.filePath}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');

    try {
      fs.renameSync(temporaryPath, this.filePath);
    } catch {
      fs.rmSync(this.filePath, { force: true });
      fs.renameSync(temporaryPath, this.filePath);
    }
  }
}
