import type { Metadata } from "next";
import { LibraryQuotesView } from "@/components/views/library-view";

export const metadata: Metadata = { title: "구절 · 도서관" };

export default function LibraryQuotesPage() {
  return <LibraryQuotesView />;
}
