/**
 * Whitelist Thread category against the REAL NeverSink and hub files (not the fixtures, which predate 3.30).
 * Needs a folder with: ns1.filter (NeverSink PoE1), ns2.filter (PoE2), p1.json / p2.json (hub prices); set THREAD_REAL_DIR to it.
 * Skipped when the variable is not set (the files are live data, not part of the repo).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WlModel, filterCore, wlEmbed } from "../src/index.ts";

const DIR = process.env.THREAD_REAL_DIR;
const ON = !!DIR && existsSync(path.join(DIR, "ns1.filter"));
const rd = (f: string): string => readFileSync(path.join(DIR!, f), "utf-8");
const trade = (g: string): Set<string> => new Set(JSON.parse(readFileSync(path.resolve(import.meta.dirname, `../../../apps/web/public/data/trade_names_${g}.json`), "utf-8")));
const quoted = (line: string): string[] => [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
const allNames = (text: string): Set<string> => new Set(text.split("\n").filter((l) => /^\s*BaseType\b/.test(l)).flatMap(quoted));
const hubNames = (hub: any): Set<string> => new Set([...(hub.currency ?? []), ...(hub.items ?? [])].map((i: any) => i.name));

describe.skipIf(!ON)("Thread category with the real NeverSink / hub files", () => {
  const setup = (game: string, fg: Record<string, any> = {}) => {
    const hub = JSON.parse(rd(game === "poe1" ? "p1.json" : "p2.json")), base = rd(game === "poe1" ? "ns1.filter" : "ns2.filter");
    const m = WlModel.fromConfig(structuredClone(fg), game);
    m.setData(hub, base, trade(game));
    return { hub, base, m };
  };
  const generate = async (game: string, m: WlModel, hub: any, base: string): Promise<string> => {
    const fg = { ...m.toConfig({}), whitelist_enabled: true };
    const r = await filterCore.buildFilterText(fg, game, { hubData: hub, baseText: base, extraNames: trade(game), appVersion: "t" });
    return r!.generated_section;
  };

  it("PoE1: set the Thread tier -> every BaseType name of the Thread block exists in NeverSink or the hub", async () => {
    const { hub, base, m } = setup("poe1");
    expect(m.categories().map(([c]) => c)).toContain("Thread");
    const names = m.rows("Thread").map((r) => r.key);
    expect(names.length).toBe(11);
    m.setCategory("Thread", "S");
    const text = await generate("poe1", m, hub, base);
    const i = text.indexOf("# tier S");
    const block = text.slice(i, text.indexOf("\n\n", i));
    const inBlock = quoted(block.split("\n").filter((l) => /BaseType/.test(l)).join(" "));
    for (const n of names) expect(inBlock).toContain(n);
    const known = new Set([...allNames(base), ...hubNames(hub)]);
    for (const n of inBlock) expect(known.has(n), n).toBe(true);
    expect(wlEmbed.extract(text)!.cfg.wl_cat_tier_poe1.Thread).toBe("S");
  });

  it("PoE1: an old config with a whole-category tier on Fragment / Currency: Threads get NeverSink's A, the other categories are as before", async () => {
    const fg = { wl_cat_tier_poe1: { Fragment: "D", Currency: "S" }, wl_lists_poe1: ["Currency", "Fragment", "Runegraft", "Vial", "Corpse", "Wombgift", "Relic"] };
    const { hub, base, m } = setup("poe1", fg);
    for (const r of m.rows("Thread")) expect(r.tier, r.key).toBe("A");
    const text = await generate("poe1", m, hub, base);
    const a = text.indexOf("# tier A");
    const aBlock = text.slice(a, text.indexOf("\n\n", a));
    for (const n of m.rows("Thread").map((r) => r.key)) expect(aBlock).toContain(`"${n}"`);
    // the old categories still follow their own tier: a Fragment name is hidden by D, a Currency name is S
    const frag = m.rows("Fragment").map((r) => r.key), cur = m.rows("Currency").map((r) => r.key);
    expect(frag.length).toBeGreaterThan(0);
    expect(new Set(m.rows("Fragment").map((r) => r.tier))).toEqual(new Set(["D"]));
    expect(new Set(m.rows("Currency").map((r) => r.tier))).toEqual(new Set(["S"]));
    expect(frag.some((n) => /Thread$/.test(n))).toBe(false);
    expect(cur.some((n) => /Thread$/.test(n))).toBe(false);
    // the same config without Thread in the data would be as before: no Thread name left in Fragment / Currency
    expect(m.rows("Thread").length).toBe(11);
  });

  it("PoE2: no Thread category, a Thread tier in an old config is ignored, Generate works", async () => {
    const { hub, base, m } = setup("poe2", { wl_cat_tier_poe2: { Thread: "S" } });
    expect(m.allCategories().map(([c]) => c)).not.toContain("Thread");
    expect(m.categories().map(([c]) => c)).not.toContain("Thread");
    const text = await generate("poe2", m, hub, base);
    expect(text).not.toMatch(/ Thread"/);
  });
});
