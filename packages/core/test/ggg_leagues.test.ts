/** The Checker's leagues from GGG's trade(2)/data/leagues: the rule that picks the main league, the HC prefix, Ruthless, the disk cache */
import { describe, expect, it } from "vitest";
import { FsPort, HttpPort, gggLeagues as g } from "../src/index.ts";

const memFs = (files: Record<string, string> = {}): FsPort & { files: Record<string, string> } => ({
  files,
  join: (...p: string[]) => p.join("/"), basename: (p: string) => p.split("/").pop()!,
  exists: async (p: string) => p in files, isFile: async (p: string) => p in files, isDir: async () => false,
  readText: async (p: string) => files[p], writeText: async (p: string, t: string) => { files[p] = t; }, mkdirp: async () => {},
  listDir: async () => [], mtimeSec: async () => 0, sha256: async () => "", copyFile: async () => {},
});
const http = (f: (url: string) => string | Error): HttpPort & { urls: string[] } => {
  const urls: string[] = [];
  return { urls, async getText(url: string) { urls.push(url); const r = f(url); if (r instanceof Error) throw r; return r; } };
};
const entries = (realm: string, ids: string[]) => ids.map((id) => ({ id, realm, text: id }));

// the answers of 2026-11-26 (kept as they came: pc / xbox / sony repeat the same names in PoE1)
const POE1 = ["Covens", "Hardcore Covens", "Ruthless Covens", "HC Ruthless Covens", "Standard", "Hardcore", "Ruthless", "Hardcore Ruthless"];
const POE1_PAYLOAD = { result: [...entries("pc", POE1), ...entries("xbox", POE1), ...entries("sony", POE1)] };
const POE2 = ["Forbidden Rites", "HC Forbidden Rites", "Runes of Aldur", "HC Runes of Aldur", "Standard", "Hardcore"];
const POE2_PAYLOAD = { result: entries("poe2", POE2) };

const auto = { autoPick: true, preferHc: false, current: "" };

describe("league ids of the player's realm", () => {
  it("PoE1: only the pc entries, in GGG's order", () => {
    expect(g.leagueIdsFromPayload(POE1_PAYLOAD, "poe1")).toEqual(POE1);
  });
  it("PoE2: the poe2 realm", () => {
    expect(g.leagueIdsFromPayload(POE2_PAYLOAD, "poe2")).toEqual(POE2);
  });
  it("not a league list = null", () => {
    expect(g.leagueIdsFromPayload({ nope: 1 }, "poe1")).toBeNull();
    expect(g.leagueIdsFromPayload({ result: [] }, "poe1")).toBeNull();
    expect(g.leagueIdsFromPayload(null, "poe2")).toBeNull();
  });
});

describe("classifyLeague", () => {
  it.each([
    ["Covens", "challenge", false], ["Hardcore Covens", "challenge", true], ["HC Forbidden Rites", "challenge", true],
    ["Standard", "standard", false], ["Hardcore", "standard", true],
    ["Ruthless", "ruthless", false], ["Ruthless Covens", "ruthless", false], ["HC Ruthless Covens", "ruthless", true], ["Hardcore Ruthless", "ruthless", true],
  ])("%s", (id, kind, hardcore) => {
    const c = g.classifyLeague(id);
    expect(c.kind).toBe(kind);
    expect(c.hardcore).toBe(hardcore);
  });
});

describe("chooseLeague", () => {
  it("PoE1 today: main = Covens, its HC next, Standard / Hardcore, Ruthless last; Ruthless is never picked", () => {
    const r = g.chooseLeague(POE1, auto);
    expect(r.picked).toBe("Covens");
    expect(r.leagues).toEqual(["Covens", "Hardcore Covens", "Standard", "Hardcore", "Ruthless Covens", "HC Ruthless Covens", "Ruthless", "Hardcore Ruthless"]);
  });
  it("PoE2 with two challenge leagues at once: the first in GGG's order is picked, both stay in the menu, the Status says which was picked", () => {
    const r = g.chooseLeague(POE2, auto);
    expect(r.picked).toBe("Forbidden Rites");
    expect(r.leagues.slice(0, 4)).toEqual(["Forbidden Rites", "HC Forbidden Rites", "Runes of Aldur", "HC Runes of Aldur"]);
    expect(r.logs.some(([m]) => m.includes("Runes of Aldur") && m.includes("Forbidden Rites"))).toBe(true);
  });
  it("the rule fails when GGG lists the older league first: it picks that one (the player changes it in the dropdown)", () => {
    expect(g.chooseLeague(["Runes of Aldur", "Forbidden Rites", "Standard"], auto).picked).toBe("Runes of Aldur");
  });
  it("preferHc: the HC of the main league; without one, main with a warning", () => {
    expect(g.chooseLeague(POE1, { ...auto, preferHc: true }).picked).toBe("Hardcore Covens");
    expect(g.chooseLeague(POE2, { ...auto, preferHc: true }).picked).toBe("HC Forbidden Rites");
    const r = g.chooseLeague(["Covens", "Standard"], { ...auto, preferHc: true });
    expect(r.picked).toBe("Covens");
    expect(r.logs.some(([, t]) => t === "warn")).toBe(true);
  });
  it("not auto: the current league is kept when listed (also Ruthless / Standard), else main with a note", () => {
    expect(g.chooseLeague(POE1, { autoPick: false, preferHc: false, current: "Ruthless Covens" }).picked).toBe("Ruthless Covens");
    expect(g.chooseLeague(POE1, { autoPick: false, preferHc: false, current: "Standard" }).picked).toBe("Standard");
    const r = g.chooseLeague(POE1, { autoPick: false, preferHc: false, current: "Mirage" });
    expect(r.picked).toBe("Covens");
    expect(r.logs.some(([m]) => m.includes("Mirage"))).toBe(true);
  });
  it("no challenge league (between leagues): nothing is picked on its own, the list is still offered", () => {
    const r = g.chooseLeague(["Standard", "Hardcore", "Ruthless"], auto);
    expect(r.picked).toBe("");
    expect(r.ok).toBe(true);
    expect(r.leagues).toEqual(["Standard", "Hardcore", "Ruthless"]);
  });
  it("a league of the old config that has ended is never kept silently", () => {
    expect(g.chooseLeague(POE2, { autoPick: false, preferHc: false, current: "Mirage" }).picked).not.toBe("Mirage");
  });
});

describe("getLeagueIds (network, disk cache)", () => {
  const NOW = Date.parse("2026-11-26T10:00:00Z");
  const cacheFile = (game: string) => `/c/leagues_${game}.json`;
  const cached = (game: string, ids: string[], at: string) => ({ [cacheFile(game)]: JSON.stringify({ fetched_at: at, ids }) });

  it("normal: asks GGG (the right url per game), writes the cache", async () => {
    const fs = memFs(), h = http(() => JSON.stringify(POE2_PAYLOAD));
    const r = await g.getLeagueIds("poe2", "/c", { fs, http: h, nowMs: () => NOW });
    expect(r).toMatchObject({ ids: POE2, source: "network", error: null });
    expect(h.urls).toEqual(["https://www.pathofexile.com/api/trade2/data/leagues"]);
    expect(JSON.parse(fs.files[cacheFile("poe2")]).ids).toEqual(POE2);
    const h1 = http(() => JSON.stringify(POE1_PAYLOAD));
    await g.getLeagueIds("poe1", "/c", { fs, http: h1, nowMs: () => NOW });
    expect(h1.urls).toEqual(["https://www.pathofexile.com/api/trade/data/leagues"]);
  });
  it("GGG down + a cache (any age): the cache is used and flagged stale, with its age", async () => {
    const fs = memFs(cached("poe1", POE1, "2026-10-01T10:00:00Z"));
    const r = await g.getLeagueIds("poe1", "/c", { fs, http: http(() => new Error("offline")), nowMs: () => NOW });
    expect(r.source).toBe("stale-cache");
    expect(r.ids).toEqual(POE1);
    expect(r.ageMs).toBeGreaterThan(30 * 86400_000);
    expect(r.error).toContain("offline");
  });
  it("GGG down + no cache: nothing (no league is made up)", async () => {
    const r = await g.getLeagueIds("poe2", "/c", { fs: memFs(), http: http(() => new Error("offline")), nowMs: () => NOW });
    expect(r).toMatchObject({ ids: null, source: "none" });
  });
  it("GGG sends garbage + a cache: the cache; garbage never overwrites the cache", async () => {
    const fs = memFs(cached("poe2", POE2, "2026-11-01T00:00:00Z"));
    const r = await g.getLeagueIds("poe2", "/c", { fs, http: http(() => "<html>blocked</html>"), nowMs: () => NOW });
    expect(r.source).toBe("stale-cache");
    expect(JSON.parse(fs.files[cacheFile("poe2")]).ids).toEqual(POE2);
  });
  it("a list fetched minutes ago is not asked for again; Refresh (force) asks", async () => {
    const fs = memFs(cached("poe2", POE2, "2026-11-26T09:55:00Z"));
    const h = http(() => JSON.stringify(POE2_PAYLOAD));
    expect((await g.getLeagueIds("poe2", "/c", { fs, http: h, nowMs: () => NOW })).source).toBe("cache");
    expect(h.urls).toHaveLength(0);
    expect((await g.getLeagueIds("poe2", "/c", { fs, http: h, nowMs: () => NOW }, true)).source).toBe("network");
    expect(h.urls).toHaveLength(1);
  });
  it("a damaged cache file is ignored", async () => {
    const fs = memFs({ [cacheFile("poe1")]: "{not json" });
    const r = await g.getLeagueIds("poe1", "/c", { fs, http: http(() => JSON.stringify(POE1_PAYLOAD)), nowMs: () => NOW });
    expect(r.source).toBe("network");
  });
});
