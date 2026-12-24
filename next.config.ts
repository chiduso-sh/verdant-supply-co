import type { NextConfig } from "next";
import { SITE_URL } from "./lib/site-url";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      new URL("/products/*.jpg", SITE_URL),
      // The old placeholder photos. Still needed after the catalogue moves off
      // them: a guest's cart keeps the image URL it was filled with, and
      // next/image refuses a host that is not listed here.
      { protocol: "https", hostname: "picsum.photos" },
    ],
  },
  // Since 16.5, `next dev` writes an AGENTS.md into the repo root and
  // re-creates it if deleted. Both switches off: Next then removes its own
  // blocks and deletes the file if nothing else is in it.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
