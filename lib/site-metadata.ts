import type { Metadata } from "next";
import { SITE_URL } from "./site-url";

/**
 * The site-wide metadata, including what a shared link shows on LinkedIn,
 * WhatsApp, X and the like.
 *
 * The preview image is not listed here. Next picks up
 * `app/opengraph-image.png` and its `.alt.txt` by file name, and adds the
 * image tags to every page. Title and description are also left out of
 * `openGraph`: Next copies them from the page's own, so /link is not shared
 * under the home page's title.
 */
export const siteMetadata: Metadata = {
  // Crawlers need absolute URLs. Next resolves relative ones against this.
  metadataBase: new URL(SITE_URL),
  title: "Verdant Supply Co. — plants, vessels, care",
  description:
    "A small demo shop: houseplants, hand-thrown vessels, and the tools to keep them alive.",
  openGraph: {
    type: "website",
    siteName: "Verdant Supply Co.",
    // "./" means the current page. A fixed "/" would be inherited by every
    // page, telling crawlers that a product link is really the home page.
    url: "./",
  },
};
