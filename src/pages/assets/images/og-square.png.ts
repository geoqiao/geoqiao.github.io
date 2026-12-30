import type { APIRoute } from "astro";
import { loadOgAssets, renderSquareBrandImage } from "../../../lib/og-image";

export const GET: APIRoute = async () => {
  const png = await renderSquareBrandImage(await loadOgAssets([]));
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
