import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { markdownHash, migrationIndex } from "../src/lib/discussions.ts";
import { categories, categoryOf } from "../src/lib/categories.ts";

test("each migrated Blog has one fallback and exact cat labels take priority", () => {
  const numbers = categories.flatMap(group => group.numbers);
  assert.equal(new Set(numbers).size, 51);
  assert.deepEqual(categories.map(group => group.numbers.length), [19, 14, 9, 9]);
  assert.equal(categoryOf(176, ["tag:ai-agent"]).key, "tools");
  assert.equal(categoryOf(144).key, "ai");
  assert.equal(categoryOf(176, ["tag:ai", "cat:code-data"]).key, "code-data");
  assert.equal(categoryOf(999, ["CAT:life"]).key, "life");
  assert.equal(categoryOf(999, ["tag:ai"]), undefined);
  assert.throws(() => categoryOf(144, ["cat:ai", "cat:tools"]), /Invalid category/);
  assert.throws(() => categoryOf(144, ["cat:ai-agent"]), /Invalid category/);
});

const old = {
  slug: "original", issue_number: 14, discussion_number: 81, discussion_id: "D_81",
  published_at: "2020-01-01T00:00:00Z", updated_at: "2022-01-01T00:00:00Z",
  markdown_sha256: markdownHash("article"),
};
const current = { slug: old.slug, discussion_id: old.discussion_id, discussion_number: old.discussion_number,
  published_at: "2025-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };

test("migration preserves sitemap order and feed dates until the body changes, including after a slug correction", () => {
  const dates = migrationIndex([old]);
  assert.deepEqual(dates(current, "article"), { sitemapOrder: 14, publishedAt: old.published_at, updatedAt: old.updated_at });
  assert.deepEqual(dates({ ...current, slug: "corrected" }, "revision"),
    { sitemapOrder: 14, publishedAt: old.published_at, updatedAt: current.updated_at });
  assert.deepEqual(dates({ ...current, slug: "new", discussion_id: "D_82", discussion_number: 82 }, "article"),
    { sitemapOrder: Number.MAX_SAFE_INTEGER, publishedAt: current.published_at, updatedAt: current.updated_at });
  assert.throws(() => dates({ ...current, discussion_id: "D_82" }, "article"), /mapping changed/);
  assert.throws(() => dates({ ...current, discussion_number: 82 }, "article"), /mapping changed/);
  assert.throws(() => migrationIndex([old, old]), /duplicate/);
});

test("Giscus is limited to the canonical site and loopback previews", () => {
  const { origins, originsRegex } = JSON.parse(readFileSync("giscus.json", "utf8"));
  assert.deepEqual(origins, ["https://geoqiao.me"]);
  const allowed = (origin) => originsRegex.some((pattern) => new RegExp(pattern).test(origin));
  assert.ok(allowed("http://127.0.0.1:4321") && allowed("http://localhost:8080"));
  for (const url of ["https://example.com", "http://localhost:80.evil", "http://127x0x0x1:80"]) assert.ok(!allowed(url));
});

test("the v2 reader rejects invalid numbers, mismatched metadata and duplicate bindings", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "geo-v2-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const repository = "geoqiao/geoqiao.github.io";
  const article = {
    path: "article.md", slug: "article", type: "blog", category: "Blog",
    discussion_id: "D_81", discussion_number: 81, discussion_url: `https://github.com/${repository}/discussions/81`,
  };
  function read(entry, overrides = {}, duplicate = false) {
    const blog = [entry];
    if (duplicate) blog.push({ ...entry, slug: "second", path: "second.md" });
    writeFileSync(join(dir, "manifest.json"), JSON.stringify({
      export_version: 2, source: "discussions", repository, blog, about: null, ideas: [], skipped_discussions: [],
    }));
    for (const post of blog) {
      writeFileSync(join(dir, post.path), `---\n${JSON.stringify({ ...post, ...overrides })}\n---\nBody`);
    }
    return spawnSync("bun", ["-e", 'import { posts } from "./src/lib/content.ts"; console.log(posts.length)'],
      { env: { ...process.env, CONTENT_DIR: dir }, encoding: "utf8" });
  }
  assert.equal(read(article).stdout.trim(), "1");
  writeFileSync(join(dir, "categories.json"), JSON.stringify({ D_81: ["cat:life"] }));
  const labeled = spawnSync("bun", ["-e",
    'import { posts } from "./src/lib/content.ts"; console.log(posts[0].group.key, posts[0].tags.length)'],
    { env: { ...process.env, CONTENT_DIR: dir }, encoding: "utf8" });
  assert.equal(labeled.stdout.trim(), "life 0");
  for (const result of [
    read({ ...article, discussion_number: 0, discussion_url: `https://github.com/${repository}/discussions/0` }),
    read({ ...article, discussion_url: "https://example.org/discussions/81" }),
    read({ ...article, category: "Pages" }), read(article, { discussion_id: "D_wrong" }),
    read(article, { discussion_number: 14 }), read(article, {}, true),
  ]) {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid Discussion/);
  }
});

test("Giscus foregrounds meet AA on both Geo surfaces", () => {
  function luminance(hex) {
    const channels = hex.match(/../g).map((pair) => parseInt(pair, 16) / 255)
      .map((x) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }
  for (const theme of ["light", "dark"]) {
    const css = readFileSync(`public/assets/css/giscus-apple-${theme}.css`, "utf8");
    assert.doesNotMatch(css, /@import/);
    const colors = Object.fromEntries([...css.matchAll(/--([a-z-]+): #([a-f0-9]{6});/g)]
      .map(([, key, hex]) => [key, luminance(hex)]));
    for (const background of ["canvas", "surface", "accent"]) {
      for (const foreground of background === "accent" ? ["color-btn-primary-text"] : ["ink", "body-ink", "muted", "accent-text", "danger"]) {
        const [low, high] = [colors[background], colors[foreground]].sort((a, b) => a - b);
        assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `${theme} ${foreground} on ${background}`);
      }
    }
  }
});
