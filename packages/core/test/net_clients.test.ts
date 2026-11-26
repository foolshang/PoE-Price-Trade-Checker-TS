/** hub_client (meta) and the NeverSink release tag (test_neversink_source.py; the base filter fetch is tested in packages/ui/test) */
import { describe, expect, it } from "vitest";
import { HttpError, HttpPort, hubClient, neversinkSource } from "../src/index.ts";


/** HttpPort whose answers come from a function of the url */
const http = (f: (url: string) => string | Error): HttpPort & { urls: string[] } => {
  const urls: string[] = [];
  return {
    urls,
    async getText(url: string): Promise<string> {
      urls.push(url);
      const r = f(url);
      if (r instanceof Error) throw r;
      return r;
    },
  };
};
const DOWN = http(() => new Error("network down"));

// ------------------------------------------------------------------------------------------------ hub_client

describe("hub_client", () => {
  it("get_meta fetches the exact path, and says what failed (a hub HTTP error, a machine that is offline) without throwing", async () => {
    const h = http(() => JSON.stringify({ schema_version: 2, league: "Mirage" }));
    const data = await new hubClient.HubClient(h).getMeta("poe1");
    expect(h.urls).toEqual(["https://storage.googleapis.com/poe-data-hub/poe1/meta/latest.json"]);
    expect(data.league).toBe("Mirage");
    const warns: string[] = [];
    expect(await new hubClient.HubClient(http((u) => new HttpError(404, u)), (m) => warns.push(m)).getMeta("poe2")).toBeNull();
    expect(warns.join(" ")).toContain("hub HTTP 404");
    expect(await new hubClient.HubClient(DOWN).getMeta("poe1")).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ neversink_source

describe("neversink_source", () => {
  // the base filter fetch and its cache are tested where they live: packages/ui/test/neversink_fetch.test.ts
  it("get_latest_tag parses tag_name", async () => {
    expect(await neversinkSource.getLatestTag("poe2", { http: http(() => JSON.stringify({ tag_name: "0.10.3", assets: [] })) })).toBe("0.10.3");
  });

  it("get_latest_tag of an unknown game is null", async () => expect(await neversinkSource.getLatestTag("poe3", { http: DOWN })).toBeNull());
  it("get_latest_tag on a network failure is null", async () => expect(await neversinkSource.getLatestTag("poe1", { http: DOWN })).toBeNull());
});
