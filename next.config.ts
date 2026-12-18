import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Upload de figurinha/GIF via Server Action: limite padrão é 1MB.
  // 5mb cobre o arquivo de até 4MB (types.ts) + o overhead do multipart.
  experimental: {
    serverActions: {
      bodySizeLimit: "5mb",
    },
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
