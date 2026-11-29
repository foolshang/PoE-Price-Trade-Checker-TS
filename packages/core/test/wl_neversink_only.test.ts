/** Whitelist with NeverSink alone (no hub): the categories, the hidden empty ones, the uniques, old settings, and that every BaseType is NeverSink's */
import { describe, expect, it } from "vitest";
import { WlModel, filterGen, filterWhitelist as w } from "../src/index.ts";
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

describe("typed names and gem names are BASE names only (tested in the game 2026-11-28: a unique's name or a display text makes it refuse the file)", () => {
  // what GGG's list gives (tradeNames.baseNamesFromPayload: `type` fields) plus display texts, which are dropped again here even if a caller passes them
  const BASES = ["Heavy Belt", "Chain Belt", "Vaal Arc", "Arc", "Uncut Skill Gem", "Ruby Ring"];
  const JUNK = ["Auxium Chain Belt (Legacy)", "Vaal Arc (Arc of Oscillating)", "[DNT] Test Gem", "Uncut Skill Gem (Level 5)"];
  const extra = [...BASES, ...JUNK];
  const model = (game: string): WlModel => {
    const m = WlModel.fromConfig({}, game);
    m.setData(NS, data(game)[1], extra);
    return m;
  };

  it("a base name passes (any case, written as the list has it)", () => {
    const m = model("poe1");
    expect(m.checkName("Heavy Belt")).toEqual({ ok: true, name: "Heavy Belt" });
    expect(m.checkName("  heavy belt ")).toEqual({ ok: true, name: "Heavy Belt" });
    expect(m.checkName("Vaal Arc")).toEqual({ ok: true, name: "Vaal Arc" });
  });
  it("a unique's name + its base is refused and the base is suggested", () => {
    const c = model("poe1").checkName("Doryani's Invitation Heavy Belt");
    expect(c).toEqual({ ok: false, code: "unique-base", suggest: "Heavy Belt" });
    expect(w.nameMessage("Doryani's Invitation Heavy Belt", c as any)).toBe(`ใช้ "Heavy Belt" แทน "Doryani's Invitation Heavy Belt" — เกมรับเฉพาะชื่อฐาน ไม่รับชื่อ unique หรือ unique + ฐาน`);
  });
  it("a unique's name alone is refused: not in the list", () => {
    const c = model("poe1").checkName("Doryani's Invitation");
    expect(c).toEqual({ ok: false, code: "unknown" });
    expect(w.nameMessage("Doryani's Invitation", c as any)).toBe(`ไม่พบชื่อ "Doryani's Invitation" ในรายการที่เกมรับ ตรวจตัวสะกด`);
  });
  it("a display text is refused (and its base is suggested when it has one)", () => {
    const m = model("poe1");
    expect(m.checkName("Auxium Chain Belt (Legacy)")).toEqual({ ok: false, code: "display", suggest: "Chain Belt" });
    expect(m.checkName("Vaal Arc (Arc of Oscillating)")).toEqual({ ok: false, code: "display", suggest: "Vaal Arc" });
    expect(m.checkName("Uncut Skill Gem (Level 5)")).toEqual({ ok: false, code: "display", suggest: "Uncut Skill Gem" });
    expect(m.checkName("[DNT] Test Gem")).toMatchObject({ ok: false, code: "display" });
  });
  it("a typo of one letter is refused", () => {
    for (const t of ["Heavy Belr", "Havy Belt", "Heavy Belts", "Vaal Ar"]) expect(model("poe1").checkName(t), t).toEqual({ ok: false, code: "unknown" });
  });
  it("the typed-names box takes a PART of a base name (3+ letters, any case) and keeps it as typed", () => {
    const m = model("poe1");
    for (const t of ["Belt", "Heavy Belt", "heavy belt", "Bel", "Heavy", "Chain", "avy Be", "Ring"]) expect(m.checkPart(t), t).toEqual({ ok: true, name: t });
    expect(m.checkPart("  heavy belt ")).toEqual({ ok: true, name: "heavy belt" });
  });
  it("the typed-names box refuses: a unique + base (base suggested), a unique, a display text, a typo, a text under 3 letters", () => {
    const m = model("poe1");
    expect(m.checkPart("Doryani's Invitation Heavy Belt")).toEqual({ ok: false, code: "unique-base", suggest: "Heavy Belt" });
    expect(m.checkPart("Doryani's Invitation")).toEqual({ ok: false, code: "unknown" });
    expect(m.checkPart("Auxium Chain Belt (Legacy)")).toEqual({ ok: false, code: "display", suggest: "Chain Belt" });
    expect(m.checkPart("[DNT] Test Gem")).toMatchObject({ ok: false, code: "display" });
    for (const t of ["Heavy Belr", "Havy Belt", "Heavy Belts"]) expect(m.checkPart(t), t).toEqual({ ok: false, code: "unknown" });
    for (const t of ["Be", "B", "  ", ""]) expect(m.checkPart(t), JSON.stringify(t)).toEqual({ ok: false, code: "short" });
    expect(w.nameMessage("Be", { ok: false, code: "short" })).toBe('"Be" สั้นเกินไป — พิมพ์อย่างน้อย 3 ตัวอักษร');
  });
  it("a display text that is a part of a name NeverSink writes is still refused (the display rule goes first)", () => {
    expect(model("poe2").checkPart("Thaumaturgic Flux (Level 5)")).toMatchObject({ ok: false, code: "display" });
  });
  it("the gem box is not touched: a whole name only (a part such as 'Vaal' is refused)", () => {
    const m = model("poe1");
    expect(m.checkName("Vaal")).toEqual({ ok: false, code: "unknown" });
    expect(m.checkName("vaal arc")).toEqual({ ok: true, name: "Vaal Arc" });
  });
  it("a name NeverSink itself writes stays accepted even in the shape of a display text", () => {
    expect(model("poe2").checkName("Thaumaturgic Flux (Level 5)")).toEqual({ ok: true, name: "Thaumaturgic Flux (Level 5)" });
  });

  for (const game of ["poe1", "poe2"]) {
    it(`${game}: Generate writes the base names only, as contains (BaseType "x"), and reports the rest with the reason`, () => {
      const typed = ["Heavy Belt", "heavy belt", "Belt", "Be", "Doryani's Invitation Heavy Belt", "Doryani's Invitation", "Auxium Chain Belt (Legacy)", "Heavy Belr", "Chain Belt"];
      const cfg: any = { [`whitelist_custom_${game}`]: [...typed.map((n) => ({ name: n, rarities: ["Normal", "Magic"], tier: "B" })), "Ruby Ring"],
        [`whitelist_gem_names_${game}`]: ["Vaal Arc", "Vaal Arc (Arc of Oscillating)", "Arc", "Arcc", "Doryani's Invitation"] };
      const base = data(game)[1];
      const res = w.buildWhitelistFilter(game, cfg, base, NS, "", {}, extra);
      const lines = res.text.split("\n");
      const typedLines = lines.filter((l) => /^\s+BaseType "/.test(l) && !l.includes("=="));
      for (const n of ["Heavy Belt", "Chain Belt", "Ruby Ring"]) expect(typedLines.some((l) => l.includes(`"${n}"`)), n).toBe(true);
      for (const n of ["Doryani's Invitation", "Auxium Chain Belt (Legacy)", "Heavy Belr", "Vaal Arc (Arc of Oscillating)", "Arcc"]) expect(res.text, n).not.toContain(`"${n}"`);
      expect(typedLines.some((l) => l.includes('"heavy belt"') && l.includes('"Belt"')), "written as typed, contains").toBe(true);
      const why = Object.fromEntries(res.rejected.map((r) => [`${r.box}:${r.name}`, r.code + (r.suggest ? `>${r.suggest}` : "")]));
      expect(why["custom:Doryani's Invitation Heavy Belt"]).toBe("unique-base>Heavy Belt");
      expect(why["custom:Doryani's Invitation"]).toBe("unknown");
      expect(why["custom:Auxium Chain Belt (Legacy)"]).toBe("display>Chain Belt");
      expect(why["custom:Heavy Belr"]).toBe("unknown");
      expect(why["custom:Be"]).toBe("short");
      expect(res.text).not.toContain('"Be"');
      if (game === "poe1") {
        expect(why["gem:Vaal Arc (Arc of Oscillating)"]).toBe("display>Vaal Arc");
        expect(why["gem:Arcc"]).toBe("unknown");
        expect(res.text).toContain('"Vaal Arc"');
      }
      // no empty BaseType line; every name of the blocks THIS box writes is a base name (NeverSink's copied blocks are its own text, partial names included)
      expect(res.text).not.toMatch(/BaseType\s*(==)?\s*$/m);
      expect(res.text).not.toMatch(/BaseType\s*(==)?\s*""/);
      const ok = [...w.knownNames(base), ...BASES, ...filterGen.GOLD_BASETYPES, "Uncut Skill Gem", "Uncut Spirit Gem", "Uncut Support Gem"].map((x) => x.toLowerCase());
      let mine = false, seen = 0;
      for (const l of lines) {
        if (l.startsWith("#")) mine = l.startsWith("# typed names") || l === "# gems" || l.startsWith("# uncut gem");
        if (!mine || !/^\s+BaseType/.test(l)) continue;
        for (const m of l.matchAll(/"([^"]*)"/g)) { expect(ok.some((x) => x.includes(m[1].toLowerCase())), `${m[1]} is no part of a base name`).toBe(true); seen++; }
      }
      expect(seen).toBeGreaterThan(2);
    });
  }

  it("an old config whose typed names are all refused writes no typed-names block and does not crash", () => {
    const cfg: any = { whitelist_custom_poe1: [{ name: "Auxium Chain Belt (Legacy)", rarities: ["Normal"], tier: "B" }, "Doryani's Invitation", { rarities: [] }, 5, null] };
    const res = w.buildWhitelistFilter("poe1", cfg, data("poe1")[1], NS, "", {}, extra);
    expect(res.text).not.toContain("# typed names");
    expect(res.rejected.map((r) => r.name).sort()).toEqual(["Auxium Chain Belt (Legacy)", "Doryani's Invitation"]);
    expect(res.text).not.toMatch(/BaseType\s*(==)?\s*$/m);
  });

  it("the hub-era ports keep the original's behavior (a typed name is written as typed)", () => {
    const cfg: any = { whitelist_custom_poe1: ["anything at all"] };
    const res = w.buildWhitelistFilter("poe1", cfg, data("poe1")[1], null, "", {}, extra);
    expect(res.text).toContain('BaseType "anything at all"');
    expect(res.rejected).toEqual([]);
  });
});
