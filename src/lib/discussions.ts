import { createHash } from "node:crypto";

export interface Migration {
  slug: string;
  issue_number: number;
  discussion_id: string;
  discussion_number: number;
  published_at: string;
  updated_at: string;
  markdown_sha256: string;
}

// Hash only the exported Markdown, excluding the exporter-specific YAML header.
export function markdownHash(markdown: string): string {
  return createHash("sha256").update(markdown).digest("hex");
}

export function migrationIndex(entries: Migration[]) {
  const byId = new Map<string, Migration>();
  const bySlug = new Map<string, Migration>();
  const numbers = new Set<number>();
  for (const entry of entries) {
    if (!entry.slug || !entry.discussion_id || !Number.isSafeInteger(entry.discussion_number)
      || entry.discussion_number < 1 || !/^[a-f0-9]{64}$/.test(entry.markdown_sha256)
      || !Number.isFinite(Date.parse(entry.published_at)) || !Number.isFinite(Date.parse(entry.updated_at))
      || byId.has(entry.discussion_id) || bySlug.has(entry.slug) || numbers.has(entry.discussion_number)) {
      throw new Error(`Invalid or duplicate migration for ${entry.slug}`);
    }
    byId.set(entry.discussion_id, entry);
    bySlug.set(entry.slug, entry);
    numbers.add(entry.discussion_number);
  }
  return (data: {
    slug: string;
    issue_number?: number;
    discussion_id?: string;
    discussion_number?: number;
    published_at: string;
    updated_at: string;
  }, markdown: string) => {
    const old = byId.get(data.discussion_id ?? "");
    if ((bySlug.has(data.slug) && bySlug.get(data.slug) !== old)
      || (old && old.discussion_number !== data.discussion_number)
      || (!old && data.discussion_number && numbers.has(data.discussion_number))) {
      throw new Error(`Discussion mapping changed for ${data.slug}`);
    }
    return {
      // Keep the frozen sitemap order independently of new Discussion numbers.
      sitemapOrder: old?.issue_number ?? data.issue_number ?? Number.MAX_SAFE_INTEGER,
      publishedAt: old?.published_at ?? data.published_at,
      updatedAt: old && old.markdown_sha256 === markdownHash(markdown) ? old.updated_at : data.updated_at,
    };
  };
}
