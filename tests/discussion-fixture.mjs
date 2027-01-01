// Build a real v2 article for browser tests without publishing Discussions or changing the checkout.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse, stringify } from "yaml";

const cwd = process.argv[2];
for (const path of ["astro.config.mjs", "package.json", "tsconfig.json", "src", "public"]) {
  cpSync(path, join(cwd, path), { recursive: true });
}
for (const path of ["node_modules", "assets"]) symlinkSync(resolve(path), join(cwd, path), "dir");

const config = parse(readFileSync("config.yaml", "utf8"));
config.github = { repo: "example/posts", source: "discussions", categories: ["Blog", "Pages"] };
config.comments = { enabled: true, repo_id: "R_fixture", category_id: "DIC_fixture", pages_category_id: "DIC_pages" };
config.about = { discussion_number: 8 };
config.projects = [];
config.redirects = {};
writeFileSync(join(cwd, "config.yaml"), stringify(config));

const content = join(cwd, "content");
mkdirSync(join(content, "blog"), { recursive: true });
function entry(type, number, category, path, extra, body) {
  const data = {
    discussion_id: `D_fixture_${number}`, discussion_number: number,
    discussion_url: `https://github.com/example/posts/discussions/${number}`,
    category, type, title: "Fixture", description: "Browser test", ...extra,
  };
  writeFileSync(join(content, path), `---\n${stringify(data)}---\n\n${body}`);
  return { ...data, path };
}
const blog = entry("blog", 7, "Blog", "blog/sample.md", {
  slug: "sample", created_date: "2026-01-01", update_date: "2026-01-01",
  published_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", tags: [],
}, "## Heading\n\n" + "Long article.\n\n".repeat(100));
const about = entry("about", 8, "Pages", "about.md", {}, "About");
writeFileSync(join(content, "manifest.json"), JSON.stringify({
  export_version: 2, source: "discussions", repository: config.github.repo,
  blog: [blog], ideas: [], about, skipped_discussions: [],
}));
const entryComment = { author: "reader", createdAt: "2026-01-01T00:00:00Z", avatarUrl: null };
writeFileSync(join(content, "comments.json"), JSON.stringify({
  avatars: {},
  discussions: {
    D_fixture_7: [
      { ...entryComment, id: 1, body: "First", replies: [{ ...entryComment, id: 2, body: "Nested" }] },
      { ...entryComment, id: 3, body: "Second [stale link](https://geoqiao.me/missing/)", replies: [] },
    ],
    D_fixture_8: [],
  },
}));
execFileSync("bun", ["run", "build"], {
  cwd, env: { ...process.env, CONTENT_DIR: content, PROJECT_METADATA: "offline", ASTRO_TELEMETRY_DISABLED: "1" },
});
