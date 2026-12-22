import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/admin/whatsapp", destination: "/admin?secao=participantes", permanent: true }];
  },
  // Upload de figurinha/GIF via Server Action: limite padrão é 1MB.
  // 5mb cobre o arquivo de até 4MB (types.ts) + o overhead do multipart.
  experimental: {
    serverActions: {
      bodySizeLimit: "5mb",
    },
  },
  // Never ship the local WhatsApp session, media or participant database.
  outputFileTracingExcludes: {
    "/*": ["./bot/data/**/*", "./bot/.env*"],
    "next-server": ["./bot/data/**/*", "./bot/.env*"],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
