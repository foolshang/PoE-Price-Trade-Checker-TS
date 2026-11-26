/** The paths of the hub's prices files the filter page may ask for (the main league's file only: the item lists do not depend on the league). */
export const mainPath = (game: string): string => `${game}/prices/latest.json`;

/** A hub path from the index is fetched only when it is a prices file of this game (nothing else, no `..`). */
export function isPricesPath(game: string, path: unknown): path is string {
  return typeof path === "string" && path.startsWith(`${game}/prices/`) && path.endsWith(".json") && !path.includes("..") && /^[A-Za-z0-9_\-./]+$/.test(path);
}
