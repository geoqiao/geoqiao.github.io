import type { APIRoute } from "astro";
import { loadOgAssets, renderSiteOgImage } from "../../../lib/og-image";

export const GET: APIRoute = async () => {
  const png = await renderSiteOgImage(await loadOgAssets([]));
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
