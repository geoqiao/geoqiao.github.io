import type { APIRoute } from "astro";
import { redirects } from "../lib/site";

// Astro skips filenames beginning with "_", so generate the Cloudflare file as a dynamic route.
export function getStaticPaths() {
  return [{ params: { file: "_redirects" } }];
}

// The slash-redirects integration adds rules for the site's own pages after the build.
export const GET: APIRoute = () => {
  const rules = redirects().flatMap(({ from, to }) => {
    const paths = from.endsWith("/") ? [from, from.slice(0, -1)] : [from];
    return paths.map((path) => `${path} ${to} 301`);
  });
  return new Response(rules.join("\n") + "\n", { headers: { "content-type": "text/plain" } });
};
