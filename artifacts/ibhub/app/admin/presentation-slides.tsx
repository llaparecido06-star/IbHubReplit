import { Redirect } from "expo-router";

/**
 * Legacy route kept for bookmarks and older admin drawer links.
 * Presentation administration now lives in the unified Slides de Mercado flow.
 */
export default function LegacyPresentationSlidesRoute() {
  return <Redirect href="/admin/slides-mercado" />;
}