import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { avatarData } from "./sync-issue-comments.mjs";
import { githubQuery } from "./github-query.ts";

type Entry = { discussion_id: string; discussion_number: number; category: string };
type Page<T> = { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
type Message = {
  id: string; databaseId: number; body: string; createdAt: string; isMinimized: boolean;
  author: { login: string; avatarUrl: string } | null;
};
type Thread = Message & { upvoteCount: number; replies: Page<Message> };

const info = "pageInfo { hasNextPage endCursor }";
const fields = "id databaseId body createdAt isMinimized author { login avatarUrl(size: 64) }";
const threads = `${info} nodes { ${fields} upvoteCount replies(first: 10) { ${info} nodes { ${fields} } } }`;
const initial = `query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on Discussion {
    id number category { name } repository { nameWithOwner isPrivate }
    comments(first: 20) { ${threads} }
  } }
}`;
const moreComments = `query($id: ID!, $after: String!) {
  node(id: $id) { ... on Discussion { comments(first: 20, after: $after) { ${threads} } } }
}`;
const moreReplies = `query($id: ID!, $after: String!) {
  node(id: $id) { ... on DiscussionComment { replies(first: 100, after: $after) { ${info} nodes { ${fields} } } }
}`;

async function collect<T extends Message>(page: Page<T>, next: (after: string) => Promise<Page<T>>) {
  const messages = [];
  const cursors = new Set<string>();
  for (;;) {
    for (const message of page.nodes) {
      if (!message || !Number.isSafeInteger(message.databaseId) || message.databaseId < 1 ||
          typeof message.isMinimized !== "boolean") throw new Error("Incomplete comment");
      if (!message.isMinimized) messages.push(message);
    }
    if (!page.pageInfo.hasNextPage) break;
    const after = page.pageInfo.endCursor;
    if (!after || cursors.has(after)) throw new Error("Invalid comment pagination");
    cursors.add(after);
    page = await next(after);
  }
  return messages.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.databaseId - b.databaseId);
}

export function discussionAvatar(value: string | null) {
  const url = value && URL.parse(value);
  if (url && url.origin === "https://avatars.githubusercontent.com" && !url.username && !url.password
    && /^\/u\/\d+$/.test(url.pathname)) return url.href;
  return null;
}

function project(message: Message) {
  return {
    id: message.databaseId,
    author: message.author?.login || "ghost",
    avatarUrl: discussionAvatar(message.author?.avatarUrl ?? null),
    createdAt: message.createdAt,
    body: message.body,
  };
}

// Only query the published manifest. Never consume event text or paths from the webhook.
export async function exportComments(dir: string, query = githubQuery) {
  const { repository, blog, about } = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const entries: Entry[] = about ? [...blog, about] : blog;
  const discussions: Record<string, ReturnType<typeof project>[]> = {};
  const urls = new Set<string>();
  for (let i = 0; i < entries.length; i += 20) {
    const batch = entries.slice(i, i + 20);
    const { nodes } = await query(initial, { ids: batch.map(post => post.discussion_id) });
    for (const [index, post] of batch.entries()) {
      const node = nodes[index];
      if (!node || node.id !== post.discussion_id || node.number !== post.discussion_number ||
          node.category.name !== post.category || node.repository.isPrivate !== false ||
          node.repository.nameWithOwner !== repository) throw new Error("Mismatched Discussion #" + post.discussion_number);

      const comments = await collect<Thread>(node.comments, async after =>
        (await query(moreComments, { id: node.id, after })).node.comments);
      const rows = [];
      for (const comment of comments) {
        const replies = await collect<Message>(comment.replies, async after =>
          (await query(moreReplies, { id: comment.id, after })).node.replies);
        rows.push({ ...project(comment), upvotes: comment.upvoteCount, replies: replies.map(project) });
      }
      for (const row of rows) {
        for (const entry of [row, ...row.replies]) if (entry.avatarUrl) urls.add(entry.avatarUrl);
      }
      discussions[node.id] = rows;
    }
  }
  const avatars: Record<string, string> = {};
  for (const url of [...urls].sort()) {
    const image = await avatarData(url, fetch);
    if (image) avatars[url] = image;
  }
  // Replace only after every page succeeds. A full refresh also removes deletions.
  writeFileSync(join(dir, "comments.json"), JSON.stringify({ discussions, avatars }, null, 2) + "\n");
}

if (import.meta.main) await exportComments(process.env.CONTENT_DIR || "content");
