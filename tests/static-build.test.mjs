import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { parse } from "parse5";
import { PNG } from "pngjs";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { assertArticleH1 } from "../src/integrations/check-links.mjs";
import { renderComment } from "../src/lib/comments.ts";
import { renderArticle, renderMarkdown } from "../src/lib/markdown.ts";
import { buildTagPages } from "../src/lib/tags.ts";

let dist;
const require = createRequire(import.meta.url);
const manifest = JSON.parse(readFileSync(join(process.env.CONTENT_DIR ?? "content", "manifest.json"), "utf8"));
const astroPackage = require.resolve("astro/package.json");
const astroCli = join(dirname(astroPackage), require(astroPackage).bin.astro);

function build(cwd, outDir) {
  return execFileSync(process.execPath, [astroCli, "build", "--outDir", outDir], {
    cwd,
    env: { ...process.env, CONTENT_DIR: resolve(process.env.CONTENT_DIR ?? "content"), PROJECT_METADATA: "offline", ASTRO_TELEMETRY_DISABLED: "1" },
  });
}

before(() => {
  dist = mkdtempSync(join(tmpdir(), "geo-build-test-"));
  build(process.cwd(), dist);
});

after(() => {
  if (dist) rmSync(dist, { recursive: true, force: true });
});

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

function attr(node, name) {
  return node.attrs.find((item) => item.name === name)?.value;
}

function documentAt(relativePath) {
  return parse(readFileSync(join(dist, relativePath), "utf8"));
}

function page(relativePath) {
  return [...elements(documentAt(relativePath))];
}

test("every generated article has exactly one page H1", () => {
  for (const { slug } of manifest.blog) {
    assertArticleH1(documentAt(`blog/${slug}/index.html`), slug);
  }
});

test("both URL forms of published articles win over configured external redirects", () => {
  const fixture = mkdtempSync(join(tmpdir(), "geo-redirect-test-"));
  try {
    for (const path of ["astro.config.mjs", "package.json", "tsconfig.json", "src", "public", "data"]) {
      cpSync(path, join(fixture, path), { recursive: true });
    }
    symlinkSync(resolve("node_modules"), join(fixture, "node_modules"), "dir");
    symlinkSync(resolve("assets"), join(fixture, "assets"), "dir");
    const config = parseYaml(readFileSync("config.yaml", "utf8"));
    const posts = manifest.blog.slice(0, 20);
    assert.ok(posts.length >= 2);
    const destination = "https://example.test/migrated/";
    const migrated = "/blog/redirect-test-migrated-article/";
    config.redirects[migrated] = destination;
    for (const [index, { slug }] of posts.entries()) {
      config.redirects[`/blog/${slug}${index % 2 === 0 ? "/" : ""}`] = destination;
    }
    const aliases = ["/blog/*", "/blog/:slug/", `/blog/old/../${posts[0].slug}/`];
    for (const path of aliases) config.redirects[path] = destination;
    writeFileSync(join(fixture, "config.yaml"), stringifyYaml(config));
    build(fixture, "dist");

    const rules = readFileSync(join(fixture, "dist/_redirects"), "utf8").trim().split("\n").map((line) => line.split(/\s+/));
    const rulesFor = (path) => rules.filter(([from]) => from === path);
    for (const { slug } of posts) {
      const bare = `/blog/${slug}`;
      assert.deepEqual(rulesFor(`${bare}/`), []);
      assert.deepEqual(rulesFor(bare), [[bare, `${bare}/`, "301"]]);
      assertArticleH1(parse(readFileSync(join(fixture, `dist${bare}/index.html`), "utf8")), slug);
    }
    for (const path of [migrated, migrated.slice(0, -1)]) {
      assert.deepEqual(rulesFor(path), [[path, destination, "301"]]);
    }
    assert.deepEqual(rules.filter(([, to]) => to === destination).map(([from]) => from), [migrated, migrated.slice(0, -1)]);
    for (const rule of readFileSync(join(dist, "_redirects"), "utf8").trim().split("\n")) {
      assert.ok(rules.some((fields) => fields.join(" ") === rule), rule);
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("the article H1 gate rejects missing titles and rendered ATX, Setext or HTML body H1s", async () => {
  const title = "<h1>Issue title</h1>";
  const slug = "new-post";
  assert.throws(() => assertArticleH1(parse("<h2>Only an H2</h2>"), slug), /found 0/);
  for (const markdown of ["Ordinary prose\n\n## Section", "```sh\n# 标题\n```"]) {
    const { html } = await renderArticle(markdown);
    assertArticleH1(parse(title + html), slug);
  }
  for (const markdown of ["# ATX", "Setext\n======", "<H1>HTML</H1>"]) {
    const { html } = await renderArticle(markdown);
    assert.throws(() => assertArticleH1(parse(title + html), slug), /new-post.*found 2/);
  }
  assert.throws(
    () => assertArticleH1(parse(title.repeat(3)), slug),
    /found 3/,
  );
});

function meta(nodes) {
  return new Map(nodes.filter((node) => node.tagName === "meta")
    .map((node) => [attr(node, "property") ?? attr(node, "name"), attr(node, "content")]));
}

function schema(nodes) {
  const scripts = nodes.filter((node) => node.tagName === "script" && attr(node, "type") === "application/ld+json");
  assert.equal(scripts.length, 1);
  return JSON.parse(textOf(scripts[0]));
}

const origin = "https://geoqiao.me";
const author = {
  "@id": `${origin}/#person`,
  "@type": "Person",
  name: "Geo Qiao",
  alternateName: "geoqiao",
  knowsAbout: ["AI agent workflows", "Risk analytics", "Open-source developer tools"],
  url: `${origin}/about/`,
};

test("home and About share one person identity and declare their primary language", () => {
  const home = page("index.html");
  const about = page("about/index.html");
  assert.doesNotMatch(readFileSync(join(dist, "index.html"), "utf8"), /贷后|催收|post-loan|work in finance|collections agents/i);
  const intro = home.find((node) => attr(node, "class") === "home-intro");
  assert.match(textOf(intro), /@geoqiao/);
  assert.match(textOf(intro), /By day, I build LLM workflows that orchestrate voice and chat agents in production\./);
  assert.deepEqual([...elements(intro)].filter((node) => node.tagName === "a").map((node) => attr(node, "href")), [
    "/projects/", "/blog/", "/about/",
  ]);
  const homeTitle = textOf(home.find((node) => node.tagName === "title"));
  assert.equal(homeTitle, "Geo Qiao (@geoqiao)");
  assert.equal(meta(home).get("og:title"), "Geo Qiao (@geoqiao)");
  assert.equal(meta(home).get("twitter:title"), "Geo Qiao (@geoqiao)");
  assert.equal(textOf(page("blog/index.html").find((node) => node.tagName === "title")), "Blog · Geo Qiao");
  for (const href of ["https://github.com/geoqiao", "https://x.com/geoqiao"]) {
    const link = home.find((node) => node.tagName === "a" && attr(node, "href") === href);
    assert.ok(link, href);
    assert.equal(attr(link, "rel"), "me noopener noreferrer", href);
  }
  for (const nodes of [home, about]) {
    const dialog = nodes.find((node) => node.tagName === "dialog" && attr(node, "id") === "site-search");
    assert.ok(dialog);
    assert.notEqual(attr(dialog, "data-nosnippet"), undefined);
    const searchTitle = nodes.find((node) => attr(node, "id") === "search-title");
    assert.equal(searchTitle?.tagName, "p");
    const icon = nodes.find((node) => node.tagName === "link" && attr(node, "rel") === "icon");
    const apple = nodes.find((node) => node.tagName === "link" && attr(node, "rel") === "apple-touch-icon");
    assert.equal(attr(icon, "href"), "/assets/images/avatar.png");
    assert.equal(attr(apple, "href"), "/assets/images/avatar.png");
  }
  const [person, website] = schema(home)["@graph"];
  const [profilePage, profilePerson] = schema(about)["@graph"];
  const reference = { "@id": author["@id"] };
  assert.deepEqual(person, {
    ...author,
    image: `${origin}/assets/images/avatar.png`,
    sameAs: [
      "https://github.com/geoqiao", "https://x.com/geoqiao", "https://www.npmjs.com/~geoqiao",
      "https://md2xarticle.com", "https://boji-club.geoqiao.me", "https://pixelstand.geoqiao.me",
    ],
  });
  assert.deepEqual(profilePerson, person);
  assert.equal(website["@type"], "WebSite");
  assert.deepEqual(website.author, reference);
  assert.deepEqual(website.publisher, reference);
  assert.equal(profilePage["@type"], "ProfilePage");
  assert.deepEqual(profilePage.mainEntity, reference);
  for (const [nodes, language, locale] of [[home, "zh-CN", "zh_CN"], [about, "en", "en_US"]]) {
    assert.equal(attr(nodes.find((node) => node.tagName === "html"), "lang"), language);
    assert.equal(meta(nodes).get("og:locale"), locale);
  }
});

test("all articles connect their byline, social card, canonical URL and breadcrumbs", () => {
  for (const { slug } of manifest.blog) {
    const nodes = page(`blog/${slug}/index.html`);
    const tags = meta(nodes);
    const url = `${origin}/blog/${slug}/`;
    const [article, breadcrumbs] = schema(nodes)["@graph"];
    assert.equal(article["@type"], "BlogPosting", slug);
    assert.equal(article.image, tags.get("og:image"), slug);
    assert.deepEqual(article.author, author, slug);
    assert.equal(article.inLanguage, "zh-CN", slug);
    assert.deepEqual(article.mainEntityOfPage, { "@type": "WebPage", "@id": url }, slug);
    assert.equal(breadcrumbs["@type"], "BreadcrumbList", slug);
    assert.deepEqual(breadcrumbs.itemListElement, [
      { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
      { "@type": "ListItem", position: 2, name: "Blog", item: `${origin}/blog/` },
      { "@type": "ListItem", position: 3, name: tags.get("og:title"), item: url },
    ], slug);
    const byline = nodes.find((node) => attr(node, "class") === "article-author");
    assert.equal(byline.tagName, "a", slug);
    assert.equal(attr(byline, "href"), "/about/", slug);
    assert.equal(textOf(byline), author.name, slug);
  }
});

test("projects share direct links, and only the catalog remains in the site and sitemap", () => {
  const { projects } = parseYaml(readFileSync("config.yaml", "utf8"));
  const rules = readFileSync(join(dist, "_redirects"), "utf8").trim().split("\n");
  const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
  const search = JSON.parse(readFileSync(join(dist, "search.json"), "utf8"));
  assert.deepEqual(readdirSync(join(dist, "projects")), ["index.html"]);
  assert.ok(!readdirSync(join(dist, "assets")).includes("landing"));
  assert.ok(sitemap.includes(`<loc>${origin}/projects/</loc>`));
  assert.doesNotMatch(sitemap, /<loc>[^<]+\/projects\/[^<]/);
  const catalog = page("projects/index.html");
  const home = page("index.html");
  const about = page("about/index.html");
  for (const { slug, title, image, website, repository } of projects) {
    const url = website ?? `https://github.com/${repository}`;
    const destination = website ?? `/projects/#${slug}`;
    assert.equal(catalog.filter(node => attr(node, "id") === slug).length, 1);
    for (const path of [`/projects/${slug}`, `/projects/${slug}/`]) {
      assert.deepEqual(rules.filter(rule => rule.startsWith(path + " ")), [`${path} ${destination} 301`]);
    }
    assert.equal(search.items.find(item => item.type === "Project" && item.title === title)?.url, url);
    for (const nodes of [home, catalog, about]) {
      const cards = nodes.filter(node => node.tagName === "a" && [...elements(node)].some(
        child => child.tagName === "img" && attr(child, "src") === image));
      assert.equal(cards.length, 1, slug);
      const pill = [...elements(cards[0])].find(node => attr(node, "class") === "project-destination");
      assert.equal(pill?.childNodes[0].value, website ? "Website" : "GitHub", slug);
      assert.equal(attr(cards[0], "href"), url);
      assert.equal(attr(cards[0], "target"), "_blank");
      assert.equal(attr(cards[0], "rel"), "noopener noreferrer");
    }
  }
});

test("articles and feeds resolve legacy project links without editing the export", async () => {
  const source = "[Pi](/projects/pi-tools?source=blog#usage) [Paseo](https://geoqiao.me/projects/paseo-stuff/) [Site](/projects/pixelstand/#install) [Other](https://example.org/projects/pi-tools/)";
  for (const html of [(await renderArticle(source)).html, await renderMarkdown(source, { feed: true })]) {
    assert.ok(html.includes('href="https://geoqiao.me/projects/?source=blog#pi-tools"'));
    assert.ok(html.includes('href="https://geoqiao.me/projects/#paseo-stuff"'));
    assert.ok(html.includes('href="https://pixelstand.geoqiao.me/#install"'));
    assert.ok(html.includes('href="https://example.org/projects/pi-tools/"'));
  }
});

test("one deterministic tag survives duplicate multi-article sets, while singletons stay noindex", () => {
  const post = (slug, ...keys) => ({ slug, tags: keys.map((key) => ({ key, name: key })) });
  const tags = buildTagPages([
    post("three", "zeta", "alpha", "overlap", "solo", "solo"),
    post("two", "alpha", "zeta"),
    post("one", "overlap", "other-singleton"),
  ]);
  assert.deepEqual(tags.map(({ key, indexable }) => [key, indexable]), [
    ["alpha", true], ["other-singleton", false], ["overlap", true], ["solo", false], ["zeta", false],
  ]);
  assert.equal(tags.find(({ key }) => key === "solo").posts.length, 1);
});

test("sitemap uses editorial article dates and matches each tag page's robots directive", () => {
  const xml = readFileSync(join(dist, "sitemap.xml"), "utf8");
  assert.equal(existsSync(join(dist, "links", "index.html")), false);
  assert.ok(!xml.includes(`<loc>${origin}/links/</loc>`));
  const entries = [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)];
  const urls = new Map(entries.map(([, url, date]) => [decodeURI(url), date]));
  assert.equal(urls.size, entries.length);
  assert.equal(entries.filter(([, , date]) => date).length, manifest.blog.length);
  const posts = manifest.blog.map(({ path, slug }) => {
    const frontmatter = readFileSync(join(process.env.CONTENT_DIR ?? "content", path), "utf8").split("---\n")[1];
    const data = parseYaml(frontmatter);
    assert.equal(urls.get(`${origin}/blog/${slug}/`), data.update_date ?? data.created_date, slug);
    return { slug, tags: data.tags ?? [] };
  });
  for (const tag of buildTagPages(posts)) {
    const nodes = page(`tags/${tag.key}/index.html`);
    assert.equal(meta(nodes).get("robots"), tag.indexable ? undefined : "noindex, follow", tag.key);
    assert.equal(urls.has(`${origin}${tag.path}`), tag.indexable, tag.key);
  }
});

test("each published article has a readable 1200×630 PNG and matching social metadata", () => {
  const files = manifest.blog.map(({ slug }) => `${slug}.png`);
  assert.deepEqual(readdirSync(join(dist, "og")).sort(), files.sort());
  const titlesByImage = new Map();
  for (const { slug } of manifest.blog) {
    const png = PNG.sync.read(readFileSync(join(dist, "og", `${slug}.png`)));
    assert.deepEqual([png.width, png.height], [1200, 630], slug);
    const pixel = (x, y) => png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 4);
    assert.deepEqual([...pixel(600, 420)], [255, 255, 255, 255], slug);
    for (const [x, y] of [[16, 315], [1184, 315], [600, 16], [600, 614]]) {
      assert.notDeepEqual(pixel(x, y), pixel(600, 420), `The gradient border is clipped: ${slug}`);
    }
    const tags = meta(page(`blog/${slug}/index.html`));
    const title = tags.get("og:title");
    assert.ok(title, slug);
    assert.equal(tags.get("twitter:card"), "summary_large_image", slug);
    assert.equal(tags.get("og:image"), `https://geoqiao.me/og/${slug}.png`, slug);
    assert.equal(tags.get("twitter:image"), tags.get("og:image"), slug);
    assert.equal(tags.get("og:image:width"), "1200", slug);
    assert.equal(tags.get("og:image:height"), "630", slug);
    assert.equal(tags.get("og:image:alt"), title, slug);
    assert.equal(tags.get("twitter:image:alt"), title, slug);
    const hash = createHash("sha256").update(png.data).digest("hex");
    assert.equal(titlesByImage.get(hash) ?? title, title, `Different titles share the same pixels: ${slug}`);
    titlesByImage.set(hash, title);
  }
  for (const relPath of ["index.html", "about/index.html", "blog/index.html", "projects/index.html"]) {
    const tags = meta(page(relPath));
    assert.equal(tags.get("twitter:card"), "summary_large_image", relPath);
    assert.equal(tags.get("og:image"), `${origin}/assets/images/og-card.png`, relPath);
    assert.equal(tags.get("twitter:image"), tags.get("og:image"), relPath);
    assert.equal(tags.get("og:image:width"), "1200", relPath);
    assert.equal(tags.get("og:image:height"), "630", relPath);
  }
  const cover = PNG.sync.read(readFileSync(join(dist, "assets/images/og-card.png")));
  assert.deepEqual([cover.width, cover.height], [1200, 630]);
  const coverPixel = (x, y) => [...cover.data.subarray((y * cover.width + x) * 4, (y * cover.width + x) * 4 + 4)];
  assert.deepEqual(coverPixel(600, 120), [255, 255, 255, 255]);
  assert.notDeepEqual(coverPixel(20, 120), [255, 255, 255, 255]);
  assert.notDeepEqual(coverPixel(1180, 120), [255, 255, 255, 255]);
});

test("the generated article has both static TOCs and keyboard-focusable heading targets", () => {
  let checkedHeadings = 0;
  for (const { slug } of manifest.blog) {
    const nodes = page(`blog/${slug}/index.html`);
    const body = nodes.find((node) => attr(node, "class") === "post-content");
    const headings = [...elements(body)].filter((node) => /^h[1-3]$/.test(node.tagName));
    const lists = nodes.filter((node) => attr(node, "data-toc") !== undefined);
    assert.equal(lists.length, headings.length ? 2 : 0, slug);
    const ids = headings.map((heading) => attr(heading, "id"));
    assert.equal(new Set(ids).size, ids.length, slug);
    const fragments = ids.map((id) => `#${encodeURIComponent(id)}`);
    for (const list of lists) {
      const links = [...elements(list)].filter((node) => node.tagName === "a");
      assert.deepEqual(links.map((node) => attr(node, "href")), fragments, slug);
      const groups = [...elements(list)].filter(node => attr(node, "class") === "toc-group");
      assert.ok(groups.length, slug);
      for (const group of groups) {
        const members = [...elements(group)];
        const levels = members.filter(node => node.tagName === "a").map(node => attr(node, "data-level"));
        assert.equal(members.filter(node => node.tagName === "button").length, levels.length > 1 ? 1 : 0, slug);
        if (levels.length > 1) assert.equal(levels[0], "2", slug);
        assert.ok(levels.slice(1).every(level => level === "3"), slug);
      }
    }
    headings.forEach((heading, index) => {
      assert.ok(ids[index], slug);
      assert.equal(nodes.filter((node) => attr(node, "id") === ids[index]).length, 1, slug);
      assert.equal(attr(heading, "tabindex"), "-1", slug);
      if (heading.tagName === "h1") return;
      const anchor = [...elements(heading)].find((node) => attr(node, "class") === "heading-anchor");
      assert.ok(anchor, slug);
      assert.equal(attr(anchor, "href"), fragments[index], slug);
      assert.ok(attr(anchor, "aria-label"), slug);
      checkedHeadings++;
    });
  }
  assert.ok(checkedHeadings > 0);
});

test("Atom keeps article headings free of generated permalink controls", () => {
  const xml = readFileSync(join(dist, "atom.xml"), "utf8");
  assert.match(xml, /&lt;h[23]&gt;/);
  assert.doesNotMatch(xml, /heading-anchor|&lt;h[1-3][^&]* tabindex=/);
});


function textOf(node) {
  return node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(textOf).join("");
}

function assertThreadLink(nodes, url) {
  const link = nodes.find(node => attr(node, "class") === "comments-action");
  assert.equal(attr(link, "href"), url);
  assert.equal(textOf(link).trim(), "GitHub");
  assert.ok(link.childNodes.every(child => child.nodeName === "#text"));
}

function assertComposer(nodes, label) {
  const hints = nodes.filter(node => attr(node, "rel") === "preconnect" && attr(node, "href") === "https://giscus.app");
  assert.equal(hints.length, 1);
  assert.equal(attr(hints[0], "crossorigin"), "anonymous");
  const card = nodes.find(node => attr(node, "class") === "comment-composer");
  assert.equal(attr(card, "aria-label"), label);
  assert.equal(attr(card, "hidden"), undefined);
  assert.equal(attr(card, "href"), attr(nodes.find(node => attr(node, "class") === "comments-action"), "href"));
}

test("Pages without discussions do not preconnect to Giscus", () => {
  for (const path of ["index.html", "blog/index.html"]) {
    assert.ok(!page(path).some(node => attr(node, "href") === "https://giscus.app"));
  }
});

test("About links to the English Pages guestbook only for verified Discussion exports", () => {
  const nodes = page("about/index.html");
  const hosts = nodes.filter(node => attr(node, "class") === "giscus");
  if (manifest.export_version === 1) return assert.equal(hosts.length, 0);
  const config = parseYaml(readFileSync("config.yaml", "utf8"));
  assert.equal(hosts.length, 1);
  assert.ok(nodes.some(node => attr(node, "href") === "#comments-title" && textOf(node).includes("Guestbook")));
  assertThreadLink(nodes, manifest.about.discussion_url);
  assertComposer(nodes, "Write a comment");
  assert.ok(nodes.some(node => attr(node, "data-discussion-id") === manifest.about.discussion_id));
  assert.ok(nodes.some(node => attr(node, "src") === "/assets/js/giscus.js"));
  assert.equal(attr(hosts[0], "data-term"), String(config.about.discussion_number));
  assert.equal(attr(hosts[0], "data-lang"), "en");
  assert.equal(attr(hosts[0], "data-mapping"), "number");
  assert.equal(attr(hosts[0], "data-category"), "Pages");
  assert.equal(attr(hosts[0], "data-category-id"), config.comments.pages_category_id);
  assert.notEqual(config.comments.pages_category_id, config.comments.category_id);
  assert.ok(!nodes.some(node => node.tagName === "iframe"));
});

test("one category row filters the full archive and every original tag has a direct route", () => {
  const blog = page("blog/index.html");
  const directory = page("tags/index.html");
  const entries = blog.filter(node => attr(node, "class") === "entry");
  const keys = ["all", "ai", "code-data", "tools", "life"];
  const buttons = blog.filter(node => attr(node, "data-group"));
  assert.deepEqual(buttons.map(node => attr(node, "data-group")), keys);
  assert.equal(blog.filter(node => attr(node, "class") === "filter-row").length, 1);
  assert.ok(!blog.some(node => attr(node, "data-tag") || attr(node, "class") === "match-count"));
  assert.equal(entries.length, manifest.blog.length);
  const groups = directory.filter(node => attr(node, "class") === "category-row");
  for (const [i, key] of keys.entries()) {
    const members = entries.filter(node => key === "all" || attr(node, "data-category") === key);
    assert.equal(Number(textOf(buttons[i]).trim().match(/\d+$/)[0]), members.length);
    if (i === 0) continue;
    const links = [...elements(groups[i - 1])].map(node => attr(node, "href")).filter(Boolean);
    assert.equal(links.shift(), "/blog/#category=" + key);
    const tags = members.flatMap(node => [...elements(node)].map(item => attr(item, "href"))
      .filter(url => url?.startsWith("/tags/")));
    assert.deepEqual(links.sort(), [...new Set(tags)].sort());
  }
  const topics = nodes => [...elements(nodes.find(node => attr(node, "class") === "post-topics") ?? {})]
    .map(node => attr(node, "href")).filter(Boolean);
  const original = new Set();
  for (const [i, { path, slug }] of manifest.blog.entries()) {
    const data = parseYaml(readFileSync(join(process.env.CONTENT_DIR ?? "content", path), "utf8").split("---\n")[1]);
    const links = (data.tags ?? []).map(tag => "/tags/" + tag.key + "/");
    for (const url of links) original.add(url);
    const key = attr(entries[i], "data-category");
    if (key) links.unshift("/blog/#category=" + key);
    assert.deepEqual(topics([...elements(entries[i])]), links, slug);
    assert.deepEqual(topics(page("blog/" + slug + "/index.html")), links, slug);
  }
  const index = directory.map(node => attr(node, "href")).filter(url => url?.startsWith("/tags/") && url !== "/tags/");
  assert.deepEqual(new Set(index), original);
  assert.deepEqual(readdirSync(join(dist, "tags")).sort(), ["index.html", ...[...original].map(url => url.split("/")[2])].sort());
});

test("articles link to their original thread without an eager iframe", async () => {
  const discussions = manifest.export_version === 2
    ? JSON.parse(readFileSync(join(process.env.CONTENT_DIR ?? "content", "comments.json"), "utf8")).discussions : {};
  const issues = manifest.export_version === 1
    ? JSON.parse(readFileSync("data/issue-comments/index.json", "utf8")).issues : {};
  for (const { issue_number: issue, discussion_number: number, discussion_url: url, slug } of manifest.blog) {
    const file = `blog/${slug}/index.html`;
    const html = readFileSync(join(dist, file), "utf8");
    const nodes = page(file);
    for (const node of nodes.filter(node => node.tagName === "script")) {
      assert.doesNotMatch(attr(node, "src") ?? "", /utteranc\.es|comments\.js/i, slug);
    }
    const section = nodes.find((node) => attr(node, "class") === "comments-section");
    assert.ok(section, slug);
    assert.ok(nodes.some((node) => attr(node, "href") === "#comments-title"), slug);
    const descendants = [...elements(section)];
    if (manifest.export_version === 2) {
      const host = descendants.find((node) => attr(node, "class") === "giscus");
      const rows = discussions[attr(descendants.find(node => attr(node, "class") === "discussion"), "data-discussion-id")];
      assert.ok(Array.isArray(rows), slug);
      const messages = rows.flatMap(row => [row, ...row.replies]);
      const bodies = descendants.filter(node => attr(node, "class") === "comment-body");
      assert.equal(bodies.length, messages.length, slug);
      for (const [index, message] of messages.entries()) {
        assert.equal(textOf(bodies[index]), textOf(parse(await renderComment(message.body))), slug);
        assert.ok(descendants.some(node => attr(node, "href") === url + "#discussioncomment-" + message.id));
      }
      assert.equal(attr(host, "data-lang"), "zh-CN");
      assert.equal(attr(host, "data-category"), "Blog");
      assert.equal(attr(host, "data-mapping"), "number");
      assert.equal(attr(host, "data-term"), String(number));
      assertThreadLink(descendants, url);
      assertComposer(nodes, "写评论");
      assert.match(html, /<noscript>[\s\S]*?<a href="https:\/\/github.com\/[^"]+\/discussions\/\d+"/);
      assert.ok(!descendants.some(({ tagName }) => tagName === "iframe"));
      continue;
    }
    const issueUrl = `https://github.com/${manifest.repository}/issues/${issue}`;
    assertThreadLink(descendants, issueUrl);
    assert.ok(!descendants.some(({ tagName }) => ["iframe", "img", "script"].includes(tagName)), slug);
    const bodies = descendants.filter((node) => attr(node, "class") === "comment-body");
    const expected = issues[issue];
    assert.equal(bodies.length, expected?.length ?? 0, slug);
    if (!expected?.length) {
      const empty = descendants.find((node) => attr(node, "class") === "comments-empty");
      assert.equal(textOf(empty), expected ? "No comments yet." : "See the discussion on GitHub.");
      continue;
    }
    const permalinks = descendants.filter((node) => attr(node, "class") === "comment-date");
    assert.deepEqual(permalinks.map((link) => attr(link, "href")), expected.map(({ url }) => url));
    for (const [index, comment] of expected.entries()) {
      const expectedHtml = await renderComment(comment.body);
      assert.equal(textOf(bodies[index]), textOf(parse(expectedHtml)), comment.url);
      assert.ok(html.includes(expectedHtml), comment.url);
    }
  }
  const atom = readFileSync(join(dist, "atom.xml"), "utf8");
  assert.doesNotMatch(atom, /comments-section|comment-entry|giscus\.js|utteranc\.es|comments\.js/i);
});
