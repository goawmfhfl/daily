import type { Metadata } from "next";
import { Suspense } from "react";
import { ProgressView } from "@/components/dream/progress-view";
import { PageSkeleton } from "@/components/ui/query-state";

export const metadata: Metadata = { title: "꿈 · 진척" };

export default function DreamProgressPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProgressView />
    </Suspense>
  );
}
