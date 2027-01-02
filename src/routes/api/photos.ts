import { createFileRoute } from "@tanstack/react-router";

/**
 * Screenshot files. POST uploads the raw image bytes and answers with its `sb:` reference; GET ?key= returns the image.
 * Both need the user's Supabase token, and only ever touch that user's own folder. See `photo-server-core`.
 */
export const Route = createFileRoute("/api/photos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const [{ handleUpload }, { photoDeps }] = await Promise.all([import("@/lib/photo-server-core"), import("@/lib/photo-stores.server")]);
        return handleUpload(request, photoDeps());
      },
      GET: async ({ request }) => {
        const [{ handleDownload }, { photoDeps }] = await Promise.all([import("@/lib/photo-server-core"), import("@/lib/photo-stores.server")]);
        return handleDownload(request, photoDeps());
      },
    },
  },
});
