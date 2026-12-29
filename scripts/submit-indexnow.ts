import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { origin } from "../src/lib/config.ts";

// Only parse the flat <urlset> emitted by src/pages/sitemap.xml.ts.
export function sitemapUrls(xml: string) {
  return Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => url.trim().replaceAll("&amp;", "&"));
}

export function prepareUrls(inputs: string[]) {
  const urls = new Set<string>();
  for (const input of inputs) {
    const url = new URL(input);
    if (url.origin !== origin || url.username || url.password || url.hash) {
      throw new Error(`Expected a page URL on ${origin} without credentials or a fragment: ${input}`);
    }
    urls.add(url.href);
  }
  if (!urls.size || urls.size > 10_000) throw new Error("Expected 1–10,000 distinct URLs");
  return [...urls];
}

export async function submit(urlList: string[], key: string, request = fetch) {
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) throw new Error("Missing or invalid INDEXNOW_KEY");
  const keyLocation = `${origin}/${key}.txt`;
  const options = { redirect: "error", signal: AbortSignal.timeout(15_000) } as const;
  const proof = await request(keyLocation, options);
  if (!proof.ok || (await proof.text()).trim() !== key) throw new Error("Check the published IndexNow key file");
  const response = await request("https://api.indexnow.org/indexnow", {
    ...options,
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(origin).host, key, keyLocation, urlList }),
  });
  if (!response.ok) throw new Error(`IndexNow returned HTTP ${response.status}`);
  return response.status;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    options: { submit: { type: "boolean" } },
    allowPositionals: true,
  });
  const urls = prepareUrls(positionals.length ? positionals : sitemapUrls(readFileSync("dist/sitemap.xml", "utf8")));
  if (values.submit) {
    const status = await submit(urls, process.env.INDEXNOW_KEY ?? "");
    console.log(`IndexNow HTTP ${status} for ${urls.length} URLs`);
  } else {
    console.log(`Preview only (${urls.length} URLs)\n${urls.join("\n")}`);
  }
}
