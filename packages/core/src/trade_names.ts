/**
 * Real item names from GGG's trade data (trade(2)/data/items), cached on disk. Port of poe_price_trade/trade_names.py.
 * Used by the whitelist filter as a second opinion on BASE names NeverSink's base filter does not use (typed names, gem names). Never throws - no data
 * = empty set.
 */
import { FsPort, HttpPort } from "./ports.ts";
import { notBaseName } from "./filter_whitelist.ts";
import { Log, dumps, noopLog, sortedStr, truthy } from "./py.ts";

export const URLS: Record<string, string> = {
  poe1: "https://www.pathofexile.com/api/trade/data/items",
  poe2: "https://www.pathofexile.com/api/trade2/data/items",
};
export const HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
};
export const TTL_SECONDS = 7 * 86400;

export function namesFromPayload(data: any): Set<string> {
  const out = new Set<string>();
  const result = data && truthy(data.result) ? data.result : [];
  for (const grp of result) {
    for (const e of truthy(grp.entries) ? grp.entries : []) {
      for (const k of ["name", "type", "text"]) if (truthy(e[k])) out.add(String(e[k]));
    }
  }
  return out;
}

/**
 * The groups of GGG's list whose `type` is the BaseType of an item a player picks up. The others are left out on purpose: `currency`
 * (its types include ids, "Curio of Absorption Primordial Fragment"-like texts and names the game does not load), `map` (ids, Waystone
 * (Tier N)), `monster`, `chart`, `leaguestone`, `graft`, `heistmission` and the rest hold names of things that are not filter BaseTypes or that
 * nothing could confirm. Checked against the live lists of both games 2026-11-29 (see history.md).
 */
export const BASE_NAME_GROUPS: ReadonlySet<string> = new Set(["accessory", "armour", "weapon", "flask", "jewel", "tincture", "gem", "card"]);

/** PoE2 trade-only variants ("Runemastered Heavy Belt"): nothing confirms the game has such a BaseType, so they are not accepted. */
const UNCONFIRMED_BASE = /^Runemastered /;

/**
 * The BASE names of GGG's list: only the `type` field (never `name` = a unique's name, never `text` = the display text), only the groups
 * above, never a display text ("... (Legacy)", "Uncut Skill Gem (Level 5)"), [DNT] or INCOMPLETE entry. The set the typed-names and gem boxes
 * of the filter pages are checked against, besides NeverSink's own BaseTypes.
 */
export function baseNamesFromPayload(data: any): Set<string> {
  const out = new Set<string>();
  const result = data && truthy(data.result) ? data.result : [];
  for (const grp of result) {
    if (!BASE_NAME_GROUPS.has(String(grp?.id))) continue;
    for (const e of truthy(grp.entries) ? grp.entries : []) {
      const t = e && truthy(e.type) ? String(e.type) : "";
      if (t && !notBaseName(t) && !UNCONFIRMED_BASE.test(t)) out.add(t);
    }
  }
  return out;
}

/**
 * The names of a names file: the bare list of names (what 1.0.0 wrote and the page ships), or the "format 2" object
 * `{format: 2, groups: {<group>: [names]}}` an earlier 1.0.1 build wrote into the cache (read, never written again). null = neither.
 */
export function parseNameList(raw: unknown): Set<string> | null {
  let list: unknown[] | null = null;
  if (Array.isArray(raw)) list = raw;
  else if (raw && typeof raw === "object" && (raw as any).format === 2 && (raw as any).groups && typeof (raw as any).groups === "object") {
    list = Object.values((raw as any).groups).flatMap((g) => (Array.isArray(g) ? g : []));
  }
  if (!list) return null;
  const out = new Set(list.filter((n): n is string => typeof n === "string" && n !== ""));
  return out.size ? out : null;
}

export interface NamesEnv {
  fs: FsPort;
  http: HttpPort;
  /** seconds since the epoch */
  now: () => number;
  warn?: Log;
}

export async function getNames(game: string, cacheDir: string | null, env: NamesEnv): Promise<Set<string>> {
  const warn = env.warn ?? noopLog;
  const path = cacheDir ? env.fs.join(cacheDir, `trade_base_names_${game}.json`) : null;
  let cached: string[] | null = null;
  try {
    if (path && (await env.fs.exists(path))) {
      const list = parseNameList(JSON.parse(await env.fs.readText(path)));
      cached = list ? [...list] : null;
      if (list && env.now() - (await env.fs.mtimeSec(path)) < TTL_SECONDS) return list;
    }
  } catch (e) {
    warn(`trade names cache read failed: ${(e as Error).message}`, "warn");
  }
  try {
    const names = baseNamesFromPayload(JSON.parse(await env.http.getText(URLS[game], HEADERS)));
    if (names.size && path) {
      await env.fs.mkdirp(cacheDir!);
      await env.fs.writeText(path, dumps(sortedStr(names), { ensureAscii: false }));
    }
    if (names.size) return names;
  } catch (e) {
    warn(`trade names fetch failed: ${(e as Error).message}`, "warn");
  }
  return new Set(cached ?? []);
}
