import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 기기에 저장한 React Query 캐시는 배포(빌드)가 바뀌면 버린다 (데이터 모양이 바뀌었을 수 있으므로)
  env: { NEXT_PUBLIC_CACHE_BUSTER: Date.now().toString(36) },
  // 모든 화면이 로그인 사용자 기준의 동적 데이터이므로 Cache Components는 사용하지 않습니다.
  cacheComponents: false,
  // 중국어 탭 순서를 단어장 · 번역 · HSK 로 바꾸며 옮긴 주소 (예전 즐겨찾기·링크용)
  async redirects() {
    return [
      { source: "/chinese", destination: "/chinese/vocab", permanent: false },
      { source: "/chinese/reading", destination: "/chinese/hsk", permanent: false },
      // 타임라인 탭을 대시보드 안으로 합쳤다 (검색어 p·s·e·f 는 그대로 넘어간다)
      { source: "/timeline", destination: "/dashboard", permanent: false },
      { source: "/timeline/factors/:id", destination: "/dashboard/factors/:id", permanent: false },
      // 활동 메모 탭을 지속 활동 탭으로 넓혔다 (?habit= 는 그대로 넘어간다)
      { source: "/notes", destination: "/habits", permanent: false },
    ];
  },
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
