import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { categoryOf, type Category } from "./categories";
import { site } from "./config";
import { migrationIndex } from "./discussions";

const contentDir = resolve(process.cwd(), process.env.CONTENT_DIR ?? "content");

export interface Tag {
  name: string;
  key: string;
}

type Source = { issueNumber: number; discussionNumber?: never } | {
  issueNumber?: never;
  discussionId: string;
  discussionNumber: number;
  discussionUrl: string;
  category: string;
};

export type About = Source & {
  title: string;
  description: string;
  markdown: string;
};

export type Post = About & {
  slug: string;
  createdDate: string;
  /** The day the author last revised the post; equal to createdDate when never. */
  updateDate: string;
  sitemapOrder: number;
  publishedAt: string;
  updatedAt: string;
  group?: Category;
  tags: Tag[];
  path: string;
};

interface Entry {
  path: string;
  slug?: string;
  issue_number?: number;
  discussion_id?: string;
  discussion_number?: number;
  discussion_url?: string;
  category?: string;
  type?: string;
}

interface Manifest {
  export_version: number;
  source?: string;
  repository: string;
  blog: Entry[];
  ideas: unknown[];
  about: Entry | null;
  skipped_discussions?: unknown[];
}

function loadManifest(): Manifest {
  const file = resolve(contentDir, "manifest.json");
  if (!existsSync(file)) {
    throw new Error(`No content at ${contentDir}. Run "escaping-site export --config config.yaml --output content" first (see README.md).`);
  }
  const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
  if (manifest.export_version !== 1 && manifest.export_version !== 2) {
    throw new Error(`Content export version ${manifest.export_version} is not supported.`);
  }
  if (manifest.export_version === 2 && (manifest.source !== "discussions" || manifest.skipped_discussions?.length !== 0)) {
    throw new Error("Expected a complete Discussions export.");
  }
  if (manifest.repository !== site.repo) {
    throw new Error(`The export is from ${manifest.repository}, not ${site.repo}.`);
  }
  if (manifest.ideas.length) {
    console.warn(`Ignoring ${manifest.ideas.length} exported Idea(s): this site has no Ideas pages.`);
  }
  return manifest;
}

const manifest = loadManifest();
const migrations = resolve("content-migrations/discussions.json");
const publication = migrationIndex(manifest.export_version === 2 && existsSync(migrations)
  ? JSON.parse(readFileSync(migrations, "utf8")) : []);
const ids = new Set<string>();
const numbers = new Set<number>();
const slugs = new Set<string>();

function readEntry(item: Entry, type: "blog" | "about") {
  const text = readFileSync(resolve(contentDir, item.path), "utf8");
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) throw new Error(`${item.path} has no front matter`);
  const data = parse(match[1]);
  const markdown = text.slice(match[0].length);
  if (data.type !== type || data.slug !== item.slug || (type === "blog" && (!item.slug || slugs.has(item.slug)))) {
    throw new Error(`Invalid type or slug for ${item.path}`);
  }
  if (item.slug) slugs.add(item.slug);
  let source: Source;
  if (manifest.export_version === 1) {
    if (!item.issue_number || item.issue_number !== data.issue_number) throw new Error(`Invalid Issue for ${item.path}`);
    source = { issueNumber: item.issue_number };
  } else {
    // Number mapping bypasses category search. Never send a mismatched thread to the widget.
    const { discussion_id: id, discussion_number: number, discussion_url: url, category } = item;
    if (!number || !Number.isSafeInteger(number) || number < 1 || numbers.has(number)
      || typeof id !== "string" || !id.trim() || ids.has(id)
      || url !== `https://github.com/${site.repo}/discussions/${number}`
      || category !== (type === "blog" ? site.comments.category : "Pages") || item.type !== type
      || data.discussion_id !== id || data.discussion_number !== number
      || data.discussion_url !== url || data.category !== category) {
      throw new Error(`Invalid Discussion for ${item.path}`);
    }
    ids.add(id);
    numbers.add(number);
    source = { discussionId: id, discussionNumber: number, discussionUrl: url, category };
  }
  return { data, markdown, source };
}

const categoryFile = resolve(contentDir, "categories.json");
const labels: Record<string, string[]> = manifest.export_version === 2 && existsSync(categoryFile)
  ? JSON.parse(readFileSync(categoryFile, "utf8")) : {};

/** Blog posts, newest first in manifest order. */
export const posts: Post[] = manifest.blog.map((item) => {
  const { data, markdown, source } = readEntry(item, "blog");
  return {
    ...source,
    title: data.title,
    slug: data.slug,
    description: data.description,
    createdDate: data.created_date,
    updateDate: data.update_date,
    ...publication(data, markdown),
    group: source.discussionNumber ? categoryOf(source.discussionNumber, labels[source.discussionId]) : undefined,
    tags: data.tags ?? [],
    markdown,
    path: `/blog/${data.slug}/`,
  };
});

export const about: About | null = manifest.about
  ? (() => {
      const { data, markdown, source } = readEntry(manifest.about, "about");
      return { ...source, title: data.title, description: data.description, markdown };
    })()
  : null;
