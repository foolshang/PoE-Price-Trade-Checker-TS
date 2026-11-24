/** Whitelist: the Thread category (poe1 3.30) - the names are picked by name out of NeverSink's fragment / currency blocks */
import { describe, expect, it } from "vitest";
import { WlModel, filterWhitelist as w } from "../src/index.ts";
import { data, lint } from "./helpers.ts";
import * as sim from "./neversink_sim.ts";

const THREADS = ["Abyss Thread", "Bestiary Thread", "Betrayal Thread", "Blight Thread", "Breach Thread", "Expedition Thread", "Incursion Thread",
  "Legion Thread", "Ritual Thread", "Ultimatum Thread"];
const STYLE = "\tSetFontSize 45\n\tSetTextColor 0 0 0 255\n\tSetBorderColor 0 0 0 255\n\tSetBackgroundColor 180 0 255 255\n\tPlayAlertSound 2 300\n\tPlayEffect Yellow\n";
const q = (names: string[]): string => names.map((n) => `"${n}"`).join(" ");

/** NeverSink 8.21.1's Thread blocks (the repo's fixture predates 3.30), put in front of the catch-all so they are read like the real file */
function withThreads(base: string, frayed = true): string {
  const frag = `Show # %DS3 $type->fragments $tier->t3stackedex !fragments_b\n\tStackSize >= 3\n\tClass == "Map Fragments" "Misc Map Items"\n\tBaseType == ${q(THREADS)}\n${STYLE}\n`
    + `Show # %HS5 $type->fragments $tier->t3 !fragments_b\n\tClass == "Map Fragments" "Misc Map Items"\n\tBaseType == ${q(THREADS)}\n${STYLE}\n`;
  const cur = frayed ? `Show # %H7 $type->currency $tier->t3annul !currency_b\n\tClass == "Stackable Currency"\n\tBaseType == "Frayed Thread" "Orb of Annulment"\n${STYLE}\n` : "";
  const i = base.indexOf("\nShow # ");
  return base.slice(0, i + 1) + frag + cur + base.slice(i + 1);
}
const build = (game: string, base: string, fg: Record<string, any> = {}): WlModel => {
  const [hub, , names] = data(game);
  const m = WlModel.fromConfig(structuredClone(fg), game);
  m.setData(hub, base, names);
  return m;
};
const cats = (m: WlModel): string[] => m.categories().map(([c]) => c);

describe("Thread category (poe1)", () => {
  it("is offered when NeverSink lists Threads, and holds every Thread name, Frayed Thread included", () => {
    const m = build("poe1", withThreads(data("poe1")[1]));
    expect(cats(m)).toContain("Thread");
    expect(m.rows("Thread").map((r) => r.key).sort()).toEqual([...THREADS, "Frayed Thread"].sort());
  });

  it("is not offered when no Thread name exists (hidden like any empty name category); the fixture predates 3.30", () => {
    const m = build("poe1", data("poe1")[1]);
    expect(m.hiddenCategories()).toContain("Thread");
    expect(cats(m)).not.toContain("Thread");
    expect(m.allCategories().map(([c]) => c)).toContain("Thread");
  });

  it("is not offered in PoE2 at all, even when its NeverSink text names a Thread", () => {
    const m = build("poe2", withThreads(data("poe2")[1]));
    expect(m.allCategories().map(([c]) => c)).not.toContain("Thread");
    expect(cats(m)).not.toContain("Thread");
    expect(w.nameRuleIds("poe2")).toEqual([]);
    expect([...m._names.values()]).not.toContain("Thread");
  });

  it("a name sits in one category only: Threads leave Fragment / Currency, nothing else moves", () => {
    const [, base] = data("poe1");
    const before = build("poe1", base), after = build("poe1", withThreads(base));
    const inThread = new Set([...after._names].filter(([, c]) => c === "Thread").map(([n]) => n));
    expect(inThread.size).toBe(THREADS.length + 1);
    for (const [n, c] of after._names) if (!inThread.has(n)) expect(before._names.get(n)).toBe(c);
    for (const n of inThread) expect(["Thread"]).toEqual([after._names.get(n)]);
    // the rows of the other categories are the same names as before, minus nothing (the old fixture has no Thread at all)
    for (const c of cats(before)) expect(after.rows(c).map((r) => r.key)).toEqual(before.rows(c).map((r) => r.key));
    // the related items the task leaves alone stay where they were
    for (const n of ["Threaded Delirium Orb", "Maven's Chisel of Threads", "Cryptic Astrolabe"]) {
      expect(after._names.get(n)).toBe(before._names.get(n));
      expect(after._names.get(n)).not.toBe("Thread");
    }
  });

  it("the starting tier is NeverSink's: the stacked fragment Threads and Frayed Thread keep their ladder tier", () => {
    const m = build("poe1", withThreads(data("poe1")[1]));
    const t = Object.fromEntries(m.rows("Thread").map((r) => [r.key, r.tier]));
    expect(new Set(THREADS.map((n) => t[n])).size).toBe(1);
    expect(t["Frayed Thread"]).toBe(m.defaultOf("Frayed Thread"));
    expect(t["Abyss Thread"]).toBe(m.defaultOf("Abyss Thread"));
    expect(t["Abyss Thread"]).not.toBe("D");
  });

  it("an untouched tab equals NeverSink's own filter (the new list changes nothing by default)", () => {
    const [, base] = data("poe1");
    const m = build("poe1", withThreads(base));
    const text = m.build().text;
    for (const n of [...THREADS, "Frayed Thread"]) expect(text).toContain(`"${n}"`);
    expect(lint(text, base)).toEqual([]);
  });

  it("setting the tier of the whole category sets the BaseType of every Thread", () => {
    const [, base] = data("poe1");
    const m = build("poe1", withThreads(base));
    m.setCategory("Thread", "S");
    const text = m.build().text;
    const i = text.indexOf("# tier S");
    const sBlock = text.slice(i, text.indexOf("\n\n", i));
    for (const n of [...THREADS, "Frayed Thread"]) expect(sBlock).toContain(`"${n}"`);
    m.setCategory("Thread", "D");
    const hidden = m.build().text;
    for (const n of [...THREADS, "Frayed Thread"]) expect(sim.shown(hidden, n, n === "Frayed Thread" ? "Stackable Currency" : "Misc Map Items")).toBe(false);
    expect(hidden).toContain('"Orb of Annulment"'); // a neighbour in the same NeverSink block is not touched
    expect(lint(hidden, base)).toEqual([]);
  });

  it("a category tier of Fragment / Currency no longer reaches the Threads (the move), and a tier of a single Thread still does", () => {
    const [, base] = data("poe1");
    const b = withThreads(base);
    const whole = build("poe1", b, { wl_cat_tier_poe1: { Fragment: "D", Currency: "D" } });
    expect(whole.rows("Thread").every((r) => r.tier === whole.defaultOf(r.key))).toBe(true);
    const own = build("poe1", b, { wl_item_tier_poe1: { "Abyss Thread": "S" }, wl_cat_tier_poe1: { Fragment: "D" } });
    expect(own.rows("Thread").find((r) => r.key === "Abyss Thread")!.tier).toBe("S");
  });

  it("an old config without the category (wl_lists_poe1 from before) opens without a crash and keeps the player's own Thread rows", () => {
    const [, base] = data("poe1");
    const fg = { wl_lists_poe1: ["Currency", "Fragment", "Runegraft", "Vial", "Corpse", "Wombgift", "Relic"], wl_item_tier_poe1: { "Legion Thread": "A" }, wl_cat_tier_poe1: { Fragment: "A" } };
    const m = build("poe1", withThreads(base), fg);
    expect(m.rows("Thread").find((r) => r.key === "Legion Thread")!.tier).toBe("A");
    expect(m.takeNotes().join("\n")).not.toContain("Thread");
    expect(() => m.build()).not.toThrow();
    expect(m.toConfig({}).wl_lists_poe1).toContain("Thread");
    const none = build("poe1", withThreads(base), {}); // no record at all
    expect(() => none.build()).not.toThrow();
  });

  it("a config that carries wl_cat_tier for Thread in PoE2 is ignored without a crash", () => {
    const m = build("poe2", data("poe2")[1], { wl_cat_tier_poe2: { Thread: "D" } });
    expect(() => m.build()).not.toThrow();
  });
});
