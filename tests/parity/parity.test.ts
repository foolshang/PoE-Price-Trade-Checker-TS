/**
 * Parity with the ORIGINAL Python program: the same cases (tests/parity/cases) run through the TypeScript core must give
 * exactly what the original gave (tests/parity/golden, made by tools/parity/gen_golden.py). Texts are compared by sha256
 * (every byte); a difference prints the first differing line of the text when the full golden text is at hand.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { Case, ROOT, Sink, plain, runCase } from "./runner.ts";

/**
 * The cases whose answer CHANGED ON PURPOSE when the fuzzy stat-id guessing was removed (mod -> stat id: packages/core/src/stat_match.ts).
 * Only the groups that depend on a stat id may have such cases; every other case must still match the original byte for byte.
 * The list is made by `RETIRE_WRITE=1 npx vitest run tests/parity/parity.test.ts` and checked by stat_retired.test.ts (each entry is explained there).
 */
const RETIRED_FILE = path.join(ROOT, "tests", "parity", "retired_stat_cases.json");
const RETIRED: Record<string, string[]> = existsSync(RETIRED_FILE) ? JSON.parse(readFileSync(RETIRED_FILE, "utf-8")) : {};
const WRITE = process.env.RETIRE_WRITE === "1";
const NEW_RETIRED: Record<string, string[]> = {};
afterAll(() => {
  if (WRITE) writeFileSync(RETIRED_FILE, JSON.stringify(NEW_RETIRED, null, 1) + String.fromCharCode(10), "utf-8");
});

/**
 * The Thread list (poe1, packages/core/src/filter_whitelist.ts NAME_RULE_CATEGORIES) is new in the TypeScript program: the original has
 * no such list, so its golden never mentions one. The fixtures' NeverSink predates 3.30 and holds no Thread name, so the list is always
 * empty here and is only ADDED to what the tab offers / records (a list id, a [id, label] pair, a per-list report entry). Taking exactly
 * those additions out of the result must give the original's answer again; any other difference still fails. The golden is checked to
 * hold no such addition itself (see the "golden has no Thread list" test) so this cannot hide a real one.
 */
const THREAD = "Thread";
function dropThreadList(v: any): any {
  if (Array.isArray(v)) {
    return v.filter((x) => x !== THREAD && !(Array.isArray(x) && x[0] === THREAD && x[1] === THREAD)).map(dropThreadList);
  }
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v).filter(([k]) => k !== THREAD).map(([k, x]) => [k, dropThreadList(x)]));
  }
  return v;
}

const CASES = path.join(ROOT, "tests", "parity", "cases");
const GOLDEN = path.join(ROOT, "tests", "parity", "golden");
const CACHE = path.join(ROOT, ".parity-cache", "texts");

function goldenText(key: string): string | null {
  const f = key.replaceAll("/", "__") + ".txt";
  if (existsSync(path.join(CACHE, f))) return readFileSync(path.join(CACHE, f), "utf-8");
  if (existsSync(path.join(GOLDEN, "texts", f + ".gz"))) return gunzipSync(readFileSync(path.join(GOLDEN, "texts", f + ".gz"))).toString("utf-8");
  return null;
}

/** every {$text} in `a` that differs from `b`, as "<path>" */
function textDiffs(a: any, b: any, at = ""): string[] {
  if (a && typeof a === "object" && "$text" in a) return !b || b.$text !== a.$text ? [at] : [];
  if (Array.isArray(a) && Array.isArray(b)) return a.flatMap((x, i) => textDiffs(x, b[i], `${at}[${i}]`));
  if (a && typeof a === "object" && b && typeof b === "object") return Object.keys(a).flatMap((k) => textDiffs(a[k], b[k], `${at}.${k}`));
  return [];
}

function firstDiff(want: string, got: string): string {
  const a = want.split("\n"), b = got.split("\n");
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return `line ${i + 1}:\n  original: ${JSON.stringify(a[i])}\n  new:      ${JSON.stringify(b[i])}`;
  }
  return "same lines (differs in line endings or trailing bytes)";
}

/**
 * Groups of the original's cases that this program no longer has the code for (the original's goldens stay as they are): the F4 skill
 * reference (the feature was removed, history.md 2026-11-26) and the hub's league index (the Checker takes its leagues from GGG, ggg_leagues.ts).
 */
const GONE_GROUPS = ["item-skill", "item-league"];

for (const file of readdirSync(CASES).filter((f) => f.endsWith(".json")).sort()) {
  const group = file.replace(/\.json$/, "");
  if (GONE_GROUPS.includes(group)) continue;
  const cases: Case[] = JSON.parse(readFileSync(path.join(CASES, file), "utf-8"));
  const golden: Record<string, any> = JSON.parse(readFileSync(path.join(GOLDEN, file), "utf-8"));
  describe(`parity ${group}`, () => {
    it("golden has no Thread list (the original has none: see dropThreadList)", () => {
      expect(JSON.stringify(golden)).not.toMatch(/"Thread"/);
    });
    it("has a golden for every case", () => {
      expect(cases.map((c) => c.id).sort()).toEqual(Object.keys(golden).sort());
    });
    it.each(cases.map((c) => [c.id, c] as const))("%s", async (_id, c) => {
      Sink.texts = new Map();
      const out = dropThreadList(plain(await runCase(c)));
      const want = golden[c.id];
      try {
        expect(out).toEqual(want);
      } catch (e) {
        if (WRITE && group.startsWith("item-")) {
          (NEW_RETIRED[group] ??= []).push(c.id);
          return;
        }
        if ((RETIRED[group] ?? []).includes(c.id)) return; // changed on purpose, see RETIRED_FILE
        const diffs = textDiffs(out, want);
        let hint = "";
        for (const d of diffs.slice(0, 3)) {
          const m = /^(?:\.[\w$]+|\[\d+\])*$/.test(d) ? d : d;
          hint += `\ntext at ${m || "(root)"} differs`;
          const key = [...Sink.texts.keys()].find((k) => k.startsWith(c.id + "."));
          const orig = key ? goldenText(key) : null;
          if (key && orig !== null) hint += `\n${key}: ${firstDiff(orig, Sink.texts.get(key)!)}`;
        }
        if (hint) (e as Error).message += `\n${hint}`;
        throw e;
      }
    });
  });
}
