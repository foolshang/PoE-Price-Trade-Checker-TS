/**
 * Fetch data from poe-data-hub (the mod badges' meta file; the rendering aliases are read by mod_db). Port of poe_price_trade/hub_client.py,
 * which also read prices, the league index and skills: the program uses none of those any more. The HTTP client is injected.
 */
import { META_SCHEMA_VERSION, checkSchema } from "./hub_schema.ts";
import { HttpError, HttpPort } from "./ports.ts";
import { Log, noopLog } from "./py.ts";

/** The ONE place the hub's address is written. */
export const HUB_BASE_URL = "https://storage.googleapis.com/poe-data-hub";

/**
* Where the hub publishes the rendering aliases (RePoE wordings -> GGG stat, plus the stat groups): the public contract of SPEC.md 8.12.
* ONE place; the schema_version inside is checked by the loader (ModDatabase.loadAliases).
*/
export const renderingAliasesPath = (game: string): string => `${game}/aliases/latest.json`;


export const HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "application/json",
};

export class HubClient {
  constructor(private http: HttpPort, private warn: Log = noopLog) {}

  private async get(path: string): Promise<any> {
    const url = `${HUB_BASE_URL}/${path}`;
    try {
      return JSON.parse(await this.http.getText(url, HEADERS));
    } catch (e) {
      if (e instanceof HttpError) throw new Error(`hub HTTP ${e.status}: ${url}`);
      throw new Error(`hub fetch failed (${url}): ${(e as Error).message}`);
    }
  }

  private async soft(path: string, what: string, game: string, schema?: number): Promise<any | null> {
    try {
      const data = await this.get(path);
      if (schema !== undefined && !checkSchema(data, schema, path, this.warn, "treated as not loaded")) return null;
      return data;
    } catch (e) {
      this.warn(`hub ${what} fetch failed (${game}): ${(e as Error).message}`, "warn");
      return null;
    }
  }

  /** {game}/meta/latest.json - null on any failure (SPEC 8.2). */
  getMeta(game: string): Promise<any | null> {
    return this.soft(`${game}/meta/latest.json`, "meta", game, META_SCHEMA_VERSION);
  }
}
