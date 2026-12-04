import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "picsum.photos" }],
  },
  // Since 16.5, `next dev` writes an AGENTS.md into the repo root and
  // re-creates it if deleted. Both switches off: Next then removes its own
  // blocks and deletes the file if nothing else is in it.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
