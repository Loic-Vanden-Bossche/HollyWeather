import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  ...(dev ? {
    rewrites: async () => [{
      source: "/api/:path*",
      destination: "http://127.0.0.1:" + (process.env.API_PORT || "3000") + "/api/:path*",
    }],
  } : { output: "export" }),
};

export default config;
