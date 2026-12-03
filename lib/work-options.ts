/** Shared display and filter values for editable work fields. */
export const optionKey = (value: string) => value.trim().toLocaleLowerCase();
export const sameOption = (a: string, b: string) => optionKey(a) === optionKey(b);

export function uniqueOptions(values: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of values) {
    const value = raw.trim();
    if (value && !byKey.has(optionKey(value))) byKey.set(optionKey(value), value);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "th"));
}

export function splitOwners(value: string): string[] {
  return uniqueOptions(value.split(/[,;\n]/));
}

export function namedOwner(owners: string, person: { name: string; username: string }): boolean {
  return splitOwners(owners).some(name => sameOption(name, person.name) || sameOption(name, person.username));
}

export function personalWork<T extends { id: number; parentId: number | null; owners: string }>(logs: T[], person: { name: string; username: string }): T[] {
  const parents = new Map(logs.map(log => [log.id, log]));
  return logs.filter(log => {
    if (log.owners.trim()) return namedOwner(log.owners, person);
    const parent = log.parentId != null ? parents.get(log.parentId) : undefined;
    return !!parent && namedOwner(parent.owners, person);
  });
}
