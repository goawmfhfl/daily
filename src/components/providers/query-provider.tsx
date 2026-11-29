"use client";

import * as React from "react";
import { QueryCache, QueryClient, MutationCache } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ApiError } from "@/lib/api";
import { createIdbPersister, PERSIST_BUSTER, PERSIST_MAX_AGE, shouldPersistQuery } from "@/lib/query/persist";

/** 세션이 만료되면 어떤 요청이든 401 → 로그인 화면으로 */
function onAuthError(error: unknown) {
  if (error instanceof ApiError && error.status === 401 && typeof window !== "undefined") {
    const next = window.location.pathname + window.location.search;
    // 이전 사용자 캐시가 남지 않도록 클라이언트 이동이 아닌 전체 새로고침으로 보낸다
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`;
  }
}

function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: onAuthError }),
    mutationCache: new MutationCache({ onError: onAuthError }),
    defaultOptions: {
      queries: {
        // 이 앱의 데이터는 내가 바꿀 때만 바뀐다. 바꾸는 쪽(mutation)이 캐시를 직접 갱신하므로
        // 탭을 오갈 때는 다시 요청하지 않고, 5분이 지난 뒤 창으로 돌아올 때만 조용히 새로 받는다.
        staleTime: 5 * 60 * 1000,
        // 기기에 저장해 둔 캐시(7일)를 다시 열 때 꺼내 쓰려면 메모리에서도 그만큼 남아 있어야 한다
        gcTime: PERSIST_MAX_AGE,
        refetchOnWindowFocus: true,
        retry: (count, error) =>
          !(error instanceof ApiError && error.status < 500) && count < 2,
      },
    },
  });
}

/**
 * 캐시는 이 기기(IndexedDB)에도 저장된다. 다시 열면 저장본으로 화면을 바로 그리고,
 * 오래된 것(staleTime 지남)은 뒤에서 조용히 새로 받는다. 저장본을 꺼내는 동안은 요청을 보내지 않는다.
 */
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(makeQueryClient);
  const [persister] = React.useState(createIdbPersister);
  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={{
        persister,
        maxAge: PERSIST_MAX_AGE,
        buster: PERSIST_BUSTER,
        dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
      }}
    >
      {children}
      <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
    </PersistQueryClientProvider>
  );
}
