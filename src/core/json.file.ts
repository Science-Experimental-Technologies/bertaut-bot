import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type JsonReadResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

export async function readJsonFile<T>(file: string): Promise<JsonReadResult<T>> {
  let raw: string;

  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    return { ok: false, error };
  }

  try {
    return { ok: true, value: JSON.parse(raw) as T };
  } catch (error) {
    return { ok: false, error };
  }
}

export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });

  const tmp = `${file}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');

  try {
    await rename(tmp, file);
  } catch {
    await rm(file, { force: true });
    await rename(tmp, file);
  }
}
