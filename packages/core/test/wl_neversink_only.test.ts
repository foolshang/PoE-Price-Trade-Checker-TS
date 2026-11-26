/** Whitelist with NeverSink alone (no hub): the categories, the hidden empty ones, the uniques, old settings, and that every BaseType is NeverSink's */
import { describe, expect, it } from "vitest";
import { WlModel, filterWhitelist as w } from "../src/index.ts";
import { data, lint } from "./helpers.ts";

const STYLE = "\tSetFontSize 45\n\tSetTextColor 0 0 0 255\n\tSetBorderColor 0 0 0 255\n\tSetBackgroundColor 180 0 255 255\n\tPlayAlertSound 2 300\n\tPlayEffect Yellow\n";
const q = (names: string[]): string => names.map((n) => `"${n}"`).join(" ");

/** blocks of kinds the fixture may lack, put in front of the catch-all like the real file's */
function withBlocks(base: string, blocks: [type: string, cls: string, names: string[]][]): string {
  const add = blocks.map(([ty, cls, names]) => `Show # %H5 $type->${ty} $tier->t2 !x\n\tClass == "${cls}"\n\tBaseType == ${q(names)}\n${STYLE}\n`).join("");
  const i = base.indexOf("\nShow # ");
  return base.slice(0, i + 1) + add + base.slice(i + 1);
}
const NS = w.NEVERSINK_ONLY;
const build = (game: string, base: string, fg: Record<string, any> = {}): WlModel => {
  const m = WlModel.fromConfig(structuredClone(fg), game);
  m.setData(NS, base, data(game)[2]);
  return m;
};
const catOf = (m: WlModel, n: string): string | undefined => m._names.get(n);
const cats = (m: WlModel): string[] => m.categories().map(([c]) => c);

describe("categories from NeverSink's own types", () => {
  const p1 = withBlocks(data("poe1")[1], [
    ["currency->fossil", "Stackable Currency", ["Faceted Fossil", "Prime Chaotic Resonator"]],
    ["currency->oil", "Stackable Currency", ["Golden Oil"]],
    ["currency->deliriumorbs", "Stackable Currency", ["Fine Delirium Orb"]],
  ]);
  const p2 = withBlocks(data("poe2")[1], [
    ["currency->essence", "Stackable Currency", ["Greater Essence of Ruin"]],
    ["currency->catalysts", "Stackable Currency", ["Reaver Catalyst"]],
    ["currency->emotions", "Stackable Currency", ["Concentrated Liquid Fear"]],
    ["sockets->general", "Socketable", ["Soul Core of Jiquani", "Idol of Alira", "Fox Idol", "Greater Iron Rune"]],
  ]);

  it("PoE1: Fossil / Resonator / Oil / DeliriumOrb come from the type (and the Resonator from its name)", () => {
    const m = build("poe1", p1);
    expect([catOf(m, "Faceted Fossil"), catOf(m, "Prime Chaotic Resonator"), catOf(m, "Golden Oil"), catOf(m, "Fine Delirium Orb")])
      .toEqual(["Fossil", "Resonator", "Oil", "DeliriumOrb"]);
    expect(cats(m)).toEqual(expect.arrayContaining(["Fossil", "Resonator", "Oil", "DeliriumOrb"]));
  });
  it("PoE2: Essence / Catalyst / Delirium from the type, SoulCore / Idol from the name, the other sockets stay Rune", () => {
    const m = build("poe2", p2);
    expect([catOf(m, "Greater Essence of Ruin"), catOf(m, "Reaver Catalyst"), catOf(m, "Concentrated Liquid Fear"), catOf(m, "Soul Core of Jiquani"),
      catOf(m, "Idol of Alira"), catOf(m, "Fox Idol"), catOf(m, "Greater Iron Rune")]).toEqual(["Essence", "Catalyst", "Delirium", "SoulCore", "Idol", "Idol", "Rune"]);
  });
  it("without the marker (the parity ports: null or a real hub) none of this applies", () => {
    expect(w.universe("poe1", null, p1).get("Golden Oil")).toBe("Currency");
    expect(w.universe("poe1", NS, p1).get("Golden Oil")).toBe("Oil");
    expect(w.neverSinkOnly(null)).toBe(false);
    expect(w.neverSinkOnly(data("poe1")[0])).toBe(false);
  });
  it("a name sits in one category only", () => {
    for (const [g, base] of [["poe1", p1], ["poe2", p2]] as const) {
      const m = build(g, base);
      const seen = new Map<string, string>();
      for (const [c] of m.allCategories()) {
        if (c === "Unique" || c === "flaskcharm" || c === "equipclass") continue;
        for (const r of m.rows(c)) {
          expect(seen.has(r.key), `${r.key} in ${seen.get(r.key)} and ${c}`).toBe(false);
          seen.set(r.key, c);
        }
      }
    }
  });
});

describe("empty categories are hidden when NeverSink is the only source", () => {
  it("a category with no name is not offered (judged from NeverSink's text), its saved tier is kept", () => {
    const base = data("poe1")[1];
    const m = build("poe1", base, { wl_cat_tier_poe1: { Fossil: "D", Artifact: "A" } });
    const hidden = m.hiddenCategories();
    expect(hidden).toEqual(expect.arrayContaining(["Artifact", "Unique"]));
    for (const c of hidden) expect(cats(m)).not.toContain(c);
    expect(m.toConfig({}).wl_cat_tier_poe1).toMatchObject({ Artifact: "A" });
    expect(m.allCategories().map(([c]) => c)).toContain("Unique");
  });
  it("nothing is judged when NeverSink's text is missing", () => {
    const m = new WlModel("poe1");
    m.setData(NS, "");
    expect(m.hiddenCategories()).toEqual([]);
  });
  it("the Unique list (it needs names a hub gives) is not offered, in both games", () => {
    for (const g of ["poe1", "poe2"]) {
      const m = build(g, data(g)[1]);
      expect(cats(m)).not.toContain("Unique");
      expect(m.rows("Unique")).toEqual([]);
    }
  });
});

describe("the filter of a whitelist without a hub", () => {
  for (const g of ["poe1", "poe2"]) {
    const [, base] = data(g);
    it(`${g}: every BaseType is a name the NeverSink file has, no empty BaseType line, and the lint is clean`, () => {
      const text = build(g, base).build().text;
      expect(lint(text, base)).toEqual([]);
      const known = new Set<string>();
      for (const x of base.matchAll(/"([^"\n]+)"/g)) known.add(x[1]);
      for (const line of text.split("\n")) {
        if (!/^\s*BaseType\b/.test(line)) continue;
        expect(line, line).not.toMatch(/BaseType\s*(==)?\s*$/);
        for (const x of line.matchAll(/"([^"\n]+)"/g)) expect(known.has(x[1]), x[1]).toBe(true);
      }
    });
    it(`${g}: no unique is hidden for lack of a list: NeverSink's own unique bases keep their tier, every other unique is shown at B`, () => {
      const text = build(g, base).build().text;
      expect(text).toContain("# uniques - all others, tier B\nShow\n    Rarity Unique");
      expect(text.indexOf("# uniques - all others")).toBeLessThan(text.indexOf("# hide everything else"));
    });
    it(`${g}: the Unique tier of an old config (whole category) is used for the rest; D hides them on purpose`, () => {
      const t = (tier: string): string => build(g, base, { wl_cat_tier_poe1: { Unique: tier }, wl_cat_tier_poe2: { Unique: tier } }).build().text;
      expect(t("S")).toContain("# uniques - all others, tier S\nShow\n    Rarity Unique");
      expect(t("D")).toContain("# uniques - all others (hidden by the player)\nHide\n    Rarity Unique");
      expect(t("D")).not.toContain("tier B\nShow\n    Rarity Unique");
    });
    it(`${g}: an old config (tiers of uniques by name, of categories that are gone or empty) opens, builds, and is saved as it was`, () => {
      const fg: Record<string, any> = { wl_unique_tier_poe1: { Headhunter: "S" }, wl_unique_tier_poe2: { "Some Unique": "S" },
        wl_cat_tier_poe1: { Fossil: "D", Artifact: "S", Unique: "A" }, wl_cat_tier_poe2: { LineageGem: "D", Verisium: "A", Unique: "A" },
        wl_item_tier_poe1: { "Gone Name": "A" }, wl_item_tier_poe2: { "Gone Name": "A" } };
      const m = build(g, base, fg);
      expect(() => m.build()).not.toThrow();
      const text = m.build().text;
      expect(text).not.toContain("Gone Name");
      for (const line of text.split("\n")) expect(line).not.toMatch(/^\s*BaseType\s*(==)?\s*$/);
      const out = m.toConfig({});
      expect(out[`wl_unique_tier_${g}`]).toEqual(fg[`wl_unique_tier_${g}`]);
      expect(out[`wl_cat_tier_${g}`]).toMatchObject(fg[`wl_cat_tier_${g}`]);
    });
  }
});

describe("gem names the player types", () => {
  const GOOD = ["Vaal Arc", "Arc", "Uncut Skill Gem", "Brutality Support", "Vaal Summon Skeletons"];
  const DISPLAY = ["Vaal Arc (Arc of Oscillating)", "Vaal Righteous Fire (Righteous Fire of Arcane Devotion)", "Uncut Skill Gem (Level 5)", "Uncut Spirit Gem (Level 20)"];

  it("the rule: display text / uncut level is refused, a real gem name is not", () => {
    for (const n of GOOD) expect(w.gemDisplayText(n), n).toBe(false);
    for (const n of DISPLAY) expect(w.gemDisplayText(n), n).toBe(true);
  });

  for (const game of ["poe1", "poe2"]) {
    it(`${game}: a display-text name never reaches a BaseType line, and the file has no empty BaseType`, () => {
      const base = data(game)[1];
      const extra = [...GOOD, ...DISPLAY]; // GGG's list has them all, so only the rule can keep them out
      const res = w.buildWhitelistFilter(game, { whitelist_gem_names_poe1: [...GOOD, ...DISPLAY], whitelist_gem_names_poe2: [...GOOD, ...DISPLAY] }, base, NS, "", {}, extra);
      for (const n of DISPLAY) expect(res.text, n).not.toContain(n);
      const rejected = res.bad_names.filter(([, where]) => where === w.GEM_DISPLAY_WHERE).map(([n]) => n).sort();
      if (game === "poe1") {
        expect(rejected).toEqual([...DISPLAY].sort());
        expect(res.text).toContain('"Vaal Arc"');
      }
      expect(res.text).not.toMatch(/BaseType\s*(==)?\s*$/m);
      expect(res.text).not.toMatch(/BaseType\s*(==)?\s*""\s*$/m);
    });
  }
});
