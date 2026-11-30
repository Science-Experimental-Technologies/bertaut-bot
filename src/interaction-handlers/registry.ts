import { ids, type CustomId } from '../shared/ids';

const known = new Set<string>(Object.values(ids));

export function handlerFor(customId: string): CustomId | null {
  return known.has(customId) ? (customId as CustomId) : null;
}
