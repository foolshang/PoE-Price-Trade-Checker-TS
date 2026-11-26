/** The hub's prices file the filter page reads (data.ts getHub): the answer, the cache, the schema guard, the paths it refuses. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hubClient } from "@poe/core";
import { getHub } from "../src/data.ts";
import { HttpResult, setPlatform } from "../src/platform.ts";

// ------------------------------------------------------------------------------------------------ the hub's answers
type Answer = (url: string) => string | Error;
let urls: string[] = [];
const hub = (answer: Answer): void => {
  urls = [];
  setPlatform({
    kind: "web",
    async getText(url: string): Promise<HttpResult> {
      urls.push(url.replace(hubClient.HUB_BASE_URL, ""));
      const a = answer(url);
      if (a instanceof Error) throw a;
      return { ok: true, status: 200, text: a };
    },
  });
};
const prices = (league: string): string => JSON.stringify({ schema_version: 2, league, items: [{ name: league }] });

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

describe("getHub (a league's file)", () => {
  let t = Date.parse("2031-01-01T00:00:00Z");
  const at = (): void => { t += 3600_000; vi.setSystemTime(t); };
  const byPath = (u: string): string => prices(u.endsWith("events/other.json") ? "other" : u.includes("/events/") ? "event" : "main");

  it("each league's file is its own: main and events", async () => {
    at();
    hub(byPath);
    expect((await getHub("poe2")).league).toBe("main");
    expect((await getHub("poe2", "poe2/prices/events/other.json")).league).toBe("other");
    expect((await getHub("poe2", "poe2/prices/events/runes.json")).league).toBe("event");
    expect(urls).toEqual(["/poe2/prices/latest.json", "/poe2/prices/events/other.json", "/poe2/prices/events/runes.json"]);
  });
  it("the cache is by path: switching back and forth never returns another league's data", async () => {
    at();
    hub(byPath);
    for (const p of ["poe2/prices/latest.json", "poe2/prices/events/other.json", "poe2/prices/latest.json", "poe2/prices/events/other.json"]) {
      expect((await getHub("poe2", p)).league).toBe(p.includes("other") ? "other" : "main");
    }
    expect(urls).toEqual(["/poe2/prices/latest.json", "/poe2/prices/events/other.json"]); // one request per file; the other two from the cache
  });
  it("is kept 5 minutes, then asked again", async () => {
    at();
    hub(byPath);
    await getHub("poe2", "poe2/prices/events/five.json");
    t += 4 * 60_000; vi.setSystemTime(t);
    await getHub("poe2", "poe2/prices/events/five.json");
    expect(urls).toHaveLength(1);
    t += 2 * 60_000; vi.setSystemTime(t);
    await getHub("poe2", "poe2/prices/events/five.json");
    expect(urls).toHaveLength(2);
  });
  it("a file that cannot be had throws (no list); it is not answered with another league's", async () => {
    at();
    hub((u) => (u.includes("events/other") ? new Error("HTTP 404") : prices("main")));
    await expect(getHub("poe2", "poe2/prices/events/other.json")).rejects.toThrow("hub fetch failed");
    expect((await getHub("poe2")).league).toBe("main");
  });
  it("the schema guard covers every league's file", async () => {
    at();
    hub(() => JSON.stringify({ schema_version: 3, league: "x", items: [] }));
    for (const p of ["poe2/prices/latest.json", "poe2/prices/hardcore/latest.json", "poe2/prices/events/runes-old.json"]) {
      await expect(getHub("poe2", p)).rejects.toThrow("hub schema mismatch");
    }
    hub(() => JSON.stringify({ league: "x", items: [] }));
    await expect(getHub("poe2", "poe2/prices/events/no-schema.json")).rejects.toThrow("hub schema mismatch");
  });
  it("a path that is not a prices file of the game is refused before any request", async () => {
    at();
    hub(() => prices("x"));
    for (const p of ["poe1/prices/latest.json", "poe2/meta/latest.json", "poe2/prices/../meta/latest.json", "https://evil.example/x.json"]) {
      await expect(getHub("poe2", p)).rejects.toThrow("hub path not allowed");
    }
    expect(urls).toEqual([]);
  });
});
