import assert from "node:assert/strict";
import test from "node:test";
import { prepareUrls, sitemapUrls, submit } from "../scripts/submit-indexnow.ts";

const home = "https://geoqiao.me/";
const key = "example-key";

test("IndexNow reads the local sitemap and accepts only distinct canonical site URLs", () => {
  const xml = `<urlset><url><loc>${home}</loc></url><url><loc>${home}?a=1&amp;b=2</loc></url></urlset>`;
  assert.deepEqual(prepareUrls([...sitemapUrls(xml), home]), [home, home + "?a=1&b=2"]);
  for (const input of [[], ["https://example.com/"], [home + "#person"], ["https://user@geoqiao.me/"]]) {
    assert.throws(() => prepareUrls(input));
  }
});

test("IndexNow checks the live proof before sending a batch", async () => {
  const keyLocation = home + key + ".txt";
  const calls = [];
  const status = await submit([home], key, async (url, options) => {
    calls.push(url);
    if (url === keyLocation) return new Response(key + "\n");
    assert.equal(options.method, "POST");
    assert.deepEqual(JSON.parse(options.body), { host: "geoqiao.me", key, keyLocation, urlList: [home] });
    return new Response(null, { status: 202 });
  });
  assert.deepEqual(calls, [keyLocation, "https://api.indexnow.org/indexnow"]);
  assert.equal(status, 202);
  await assert.rejects(submit([home], "", () => assert.fail()), /INDEXNOW_KEY/);
  await assert.rejects(submit([home], key, async (url) => {
    assert.equal(url, keyLocation);
    return new Response("wrong");
  }), /key file/);
  await assert.rejects(submit([home], key, async (url) =>
    url === keyLocation ? new Response(key) : new Response(null, { status: 429 })), /429/);
});
