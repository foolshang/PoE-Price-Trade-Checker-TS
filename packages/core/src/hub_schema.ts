/**
 * The schema_version of the hub files this program reads (SPEC.md of the Poe_Hub project: 8.2 meta; the aliases check theirs where they are read).
 * A file whose schema_version is not the one expected - or has none - is NOT read as if it were: the caller treats it as a file that could not
 * be loaded.
 */
import { Log, noopLog } from "./py.ts";

export const META_SCHEMA_VERSION = 2; // {game}/meta/latest.json (SPEC 8.2)

/**
 * true when `data.schema_version` is `expected`. Otherwise warns (file, expected, found; "missing" when the field is absent) and returns false;
 * `then` says what the caller does instead (it ends the warning).
 */
export function checkSchema(data: unknown, expected: number, file: string, warn: Log = noopLog, then = "not used"): boolean {
  const got = data !== null && typeof data === "object" ? (data as Record<string, unknown>).schema_version : undefined;
  if (got === expected) return true;
  warn(`hub ${file}: schema_version ${got === undefined ? "missing" : JSON.stringify(got)} (expected ${expected}) - ${then}`, "warn");
  return false;
}
