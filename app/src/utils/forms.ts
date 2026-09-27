/**
 * Whether a form's state differs from what it started from (or from what it
 * was reset to after "ajouter une autre"). Form states are flat records of
 * strings, numbers and nulls, so a field-by-field comparison is enough.
 */
export function hasUnsavedChanges<T extends object>(baseline: T, current: T): boolean {
  const keys = new Set([...Object.keys(baseline), ...Object.keys(current)]) as Set<keyof T>;
  return [...keys].some((key) => baseline[key] !== current[key]);
}
