import type { APIRoute } from "astro";
import { renderSiteOgImage } from "../../../lib/og-image";

export const GET: APIRoute = () => {
  const png = renderSiteOgImage();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
