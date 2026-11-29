import type { Metadata } from "next";
import { LibraryReviewsView } from "@/components/views/library-view";

export const metadata: Metadata = { title: "독후감 · 도서관" };

export default function LibraryReviewsPage() {
  return <LibraryReviewsView />;
}
