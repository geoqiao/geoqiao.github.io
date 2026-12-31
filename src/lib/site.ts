import { categories } from "./categories";
import { origin, projectRedirects, redirectMap, site } from "./config";
import { posts, type Post } from "./content";
import { buildTagPages, tagPath } from "./tags";

export const tags = buildTagPages(posts);

export const groups = categories.map(group => {
  const members = posts.filter(post => post.group?.key === group.key);
  const topics = buildTagPages(members).sort((a, b) => b.posts.length - a.posts.length);
  return { ...group, count: members.length, tags: topics };
});

export interface Archive {
  number: number;
  total: number;
  path: string;
  prev: string | null;
  next: string | null;
  posts: Post[];
}

export function archivePath(number: number): string {
  return number === 1 ? "/blog/" : `/blog/page/${number}/`;
}

/** The Blog in pages; an empty Blog has one page. */
export const archives: Archive[] = (() => {
  const total = Math.max(1, Math.ceil(posts.length / site.pageSize));
  return Array.from({ length: total }, (_, index) => ({
    number: index + 1,
    total,
    path: archivePath(index + 1),
    prev: index > 0 ? archivePath(index) : null,
    next: index + 1 < total ? archivePath(index + 2) : null,
    posts: posts.slice(index * site.pageSize, (index + 1) * site.pageSize),
  }));
})();

/** Every page of the site, in sitemap order. */
export function pagePaths(): string[] {
  const paths = ["/", "/blog/", "/about/", "/projects/", "/tags/", "/links/"];
  const seen = new Set<string>();
  // Append new posts after the frozen sequence, with each tag before its first post.
  const ordered = [...posts].sort((a, b) => a.sitemapOrder - b.sitemapOrder
    || a.createdDate.localeCompare(b.createdDate) || a.slug.localeCompare(b.slug));
  for (const post of ordered) {
    for (const tag of post.tags) {
      if (!seen.has(tag.key)) {
        seen.add(tag.key);
        paths.push(tagPath(tag));
      }
    }
    paths.push(post.path);
  }
  for (const archive of archives.slice(1)) paths.push(archive.path);
  return paths;
}

export interface Redirect {
  from: string;
  to: string;
}

function shadowsPage(from: string, pageRoutes: Set<string>): boolean {
  // Cloudflare matches the URL pathname and supports splats and named placeholders.
  const path = new URL(`${origin}/${from.trim().replace(/^\//, "")}`).pathname;
  const tokens = path.split(/(\*|:[A-Za-z]\w*)/);
  if (tokens.length === 1) return pageRoutes.has(path);
  const pattern = tokens.map((token, index) => index % 2 === 0
    ? RegExp.escape(token)
    : token === "*" ? ".*" : "[^/]+").join("");
  const matcher = new RegExp(`^${pattern}$`);
  return [...pageRoutes].some((page) => matcher.test(page));
}

/**
 * Old addresses that lead to a page of this site or to another site. A redirect
 * to another old address follows it to the page. A page always wins over a
 * redirect, and a redirect whose page is gone is left out: both depend on published posts.
 */
export function redirects(): Redirect[] {
  const pages = new Set(pagePaths());
  const pageRoutes = new Set([...pages].flatMap((page) => page === "/" ? [page] : [page, page.slice(0, -1)]));
  const result: Redirect[] = Array.from(projectRedirects, ([from, to]) => ({ from, to }));
  for (const [from, configured] of Object.entries(redirectMap)) {
    if (shadowsPage(from, pageRoutes)) {
      console.warn(`redirects: ${from} matches a page of this site; the redirect is left out`);
      continue;
    }
    if (/^https?:\/\//.test(configured)) {
      result.push({ from, to: configured });
      continue;
    }
    let to = configured;
    const followed = new Set([from]);
    while (!pages.has(to) && to in redirectMap) {
      if (followed.has(to)) throw new Error(`redirects: ${from} is part of a loop`);
      followed.add(to);
      to = redirectMap[to];
    }
    if (!pages.has(to)) {
      console.warn(`redirects: ${from} points to ${configured}, which is not a page of this site; the redirect is left out`);
    } else {
      result.push({ from, to });
    }
  }
  return result;
}
