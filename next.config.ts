import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 기기에 저장한 React Query 캐시는 배포(빌드)가 바뀌면 버린다 (데이터 모양이 바뀌었을 수 있으므로)
  env: { NEXT_PUBLIC_CACHE_BUSTER: Date.now().toString(36) },
  // 모든 화면이 로그인 사용자 기준의 동적 데이터이므로 Cache Components는 사용하지 않습니다.
  cacheComponents: false,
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
