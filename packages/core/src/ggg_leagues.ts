/**
 * The leagues the Checker (F5 trade links) uses, from GGG's own list (trade(2)/data/leagues), cached on disk.
 * Replaces the hub's prices/index.json. GGG's list has no "main league" / "hardcore" / "event" flag, so the kind is read
 * from the name (see classifyLeague) and the main league is the first softcore challenge league in GGG's order.
 * Never invents a league: no answer and no cache = ok:false, the caller shows that the league could not be set.
 */
import { FsPort, HttpPort } from "./ports.ts";
import { Log, noopLog } from "./py.ts";

export const LEAGUE_URLS: Record<string, string> = {
  poe1: "https://www.pathofexile.com/api/trade/data/leagues",
  poe2: "https://www.pathofexile.com/api/trade2/data/leagues",
};
/** the realm the Checker's player is on: PoE1 "pc", PoE2 "poe2" (xbox / sony entries repeat the pc ones) */
export const LEAGUE_REALM: Record<string, string> = { poe1: "pc", poe2: "poe2" };
export const HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
};
/** a list fetched less than this long ago is used without asking GGG again (the Refresh button always asks) */
export const FRESH_MS = 10 * 60 * 1000;

export type LeagueKind = "standard" | "ruthless" | "challenge";
export interface LeagueInfo {
  id: string;
  kind: LeagueKind;
  hardcore: boolean;
  /** the name without the HC prefix: "HC Forbidden Rites" -> "Forbidden Rites" */
  base: string;
}

/**
 * Standard / Hardcore = the permanent leagues; any name with "Ruthless" = a Ruthless league (never picked on its own);
 * the rest = challenge leagues (the current one, and events running at the same time). A hardcore name starts with "HC " or "Hardcore ".
 */
export function classifyLeague(id: string): LeagueInfo {
  const m = /^(?:HC|Hardcore)\s+(.+)$/i.exec(id);
  const hardcore = m !== null || /^hardcore$/i.test(id);
  const base = m ? m[1] : id;
  const ruthless = /\bruthless\b/i.test(id);
  const standard = /^(?:standard|hardcore)$/i.test(id);
  return { id, hardcore, base, kind: ruthless ? "ruthless" : standard ? "standard" : "challenge" };
}

/** the ids of the player's realm, in GGG's order; null = the payload is not a league list */
export function leagueIdsFromPayload(data: unknown, game: string): string[] | null {
  const result = (data as any)?.result;
  if (!Array.isArray(result)) return null;
  const realm = LEAGUE_REALM[game] ?? "pc";
  const ids: string[] = [];
  for (const e of result) {
    if (!e || typeof e.id !== "string" || e.id === "") continue;
    if (typeof e.realm === "string" && e.realm !== realm) continue;
    if (!ids.includes(e.id)) ids.push(e.id);
  }
  return ids.length ? ids : null;
}

export interface LeagueChoice {
  ok: boolean;
  /** menu order: main, its HC, other challenge leagues (softcore, then HC), Standard, Hardcore, Ruthless ones */
  leagues: string[];
  /** the league the rule picks (the first softcore challenge league), "" when there is none */
  main: string;
  /** the league to use now */
  picked: string;
  /** [message, tag] lines for the Status */
  logs: [string, string][];
}

/** auto_pick: main (or its HC variant when `preferHc`); otherwise the current league if GGG still lists it, else main. */
export function chooseLeague(ids: string[], opts: { autoPick: boolean; preferHc: boolean; current: string }): LeagueChoice {
  const logs: [string, string][] = [];
  const infos = ids.map(classifyLeague);
  const challenge = infos.filter((i) => i.kind === "challenge");
  const mainInfo = challenge.find((i) => !i.hardcore);
  if (!mainInfo) {
    logs.push(["✗ รายชื่อ league ของ GGG ไม่มี challenge league ให้เลือกอัตโนมัติ — เลือก league เองจากรายการ", "err"]);
    return { ok: ids.length > 0, leagues: ids, main: "", picked: ids.includes(opts.current) ? opts.current : "", logs };
  }
  const mainHc = challenge.find((i) => i.hardcore && i.base === mainInfo.base);
  const rest = (pred: (i: LeagueInfo) => boolean): string[] => infos.filter((i) => pred(i) && i.id !== mainInfo.id && i.id !== mainHc?.id).map((i) => i.id);
  const leagues = [mainInfo.id, ...(mainHc ? [mainHc.id] : []),
    ...rest((i) => i.kind === "challenge" && !i.hardcore), ...rest((i) => i.kind === "challenge" && i.hardcore),
    ...rest((i) => i.kind === "standard"), ...rest((i) => i.kind === "ruthless")];
  let picked: string;
  if (opts.autoPick) {
    if (opts.preferHc && mainHc) picked = mainHc.id;
    else {
      if (opts.preferHc) logs.push(["⚠ ไม่มี Hardcore league ให้ใช้ตอนนี้ — ใช้ main league แทน", "warn"]);
      picked = mainInfo.id;
    }
  } else if (leagues.includes(opts.current)) picked = opts.current;
  else {
    picked = mainInfo.id;
    if (opts.current) logs.push([`⚠ league "${opts.current}" ไม่อยู่ในรายชื่อของ GGG แล้ว — ใช้ ${picked} แทน`, "warn"]);
  }
  const events = challenge.filter((i) => !i.hardcore && i.id !== mainInfo.id);
  if (events.length) logs.push([`ℹ มี challenge league มากกว่าหนึ่งอัน (${[mainInfo.id, ...events.map((e) => e.id)].join(", ")}) — เลือกอัตโนมัติ ${mainInfo.id} (อันแรกในรายชื่อของ GGG) เปลี่ยนได้ที่ dropdown`, "info"]);
  logs.push([`✓ พบ ${leagues.length} leagues`, "ok"]);
  return { ok: true, leagues, main: mainInfo.id, picked, logs };
}

export interface LeaguesEnv {
  fs: FsPort;
  http: HttpPort;
  nowMs: () => number;
  warn?: Log;
}
export interface LeagueList {
  /** null = nothing: GGG did not answer and there is no cache */
  ids: string[] | null;
  source: "network" | "cache" | "stale-cache" | "none";
  /** the age of the cache in ms (cache / stale-cache) */
  ageMs: number | null;
  /** why the network was not used (stale-cache / none) */
  error: string | null;
}

/**
 * The league ids of `game`: GGG when it answers (cached on disk), the cache when it does not (any age, flagged "stale-cache"),
 * nothing when neither. `force` (the Refresh button) skips the "fetched a few minutes ago" shortcut.
 */
export async function getLeagueIds(game: string, cacheDir: string | null, env: LeaguesEnv, force = false): Promise<LeagueList> {
  const warn = env.warn ?? noopLog;
  const path = cacheDir ? env.fs.join(cacheDir, `leagues_${game}.json`) : null;
  let cached: { ids: string[]; at: number } | null = null;
  try {
    if (path && (await env.fs.exists(path))) {
      const raw = JSON.parse(await env.fs.readText(path));
      const at = Date.parse(String(raw?.fetched_at));
      if (Array.isArray(raw?.ids) && raw.ids.every((x: unknown) => typeof x === "string") && raw.ids.length && !Number.isNaN(at)) cached = { ids: raw.ids, at };
    }
  } catch (e) {
    warn(`leagues cache read failed: ${(e as Error).message}`, "warn");
  }
  if (cached && !force && env.nowMs() - cached.at >= 0 && env.nowMs() - cached.at < FRESH_MS) {
    return { ids: cached.ids, source: "cache", ageMs: env.nowMs() - cached.at, error: null };
  }
  let error: string;
  try {
    const ids = leagueIdsFromPayload(JSON.parse(await env.http.getText(LEAGUE_URLS[game], HEADERS)), game);
    if (ids) {
      if (path) {
        try {
          await env.fs.mkdirp(cacheDir!);
          await env.fs.writeText(path, JSON.stringify({ fetched_at: new Date(env.nowMs()).toISOString(), ids }));
        } catch (e) {
          warn(`leagues cache write failed: ${(e as Error).message}`, "warn");
        }
      }
      return { ids, source: "network", ageMs: 0, error: null };
    }
    error = "ข้อมูลที่ได้ไม่ใช่รายชื่อ league";
  } catch (e) {
    error = (e as Error).message;
  }
  warn(`leagues fetch failed (${game}): ${error}`, "warn");
  if (cached) return { ids: cached.ids, source: "stale-cache", ageMs: env.nowMs() - cached.at, error };
  return { ids: null, source: "none", ageMs: null, error };
}
