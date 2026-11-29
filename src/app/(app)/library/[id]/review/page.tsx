import type { Metadata } from "next";
import { BookReviewView } from "@/components/views/book-view";

export const metadata: Metadata = { title: "독후감 · 도서관" };

export const dynamic = "force-static";

export default async function BookReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BookReviewView id={id} />;
}
