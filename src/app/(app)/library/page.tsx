import type { Metadata } from "next";
import { LibraryShelfView } from "@/components/views/library-view";

export const metadata: Metadata = { title: "서재 · 도서관" };

export default function LibraryPage() {
  return <LibraryShelfView />;
}
