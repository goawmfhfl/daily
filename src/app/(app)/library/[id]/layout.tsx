import type * as React from "react";
import { BookShell } from "@/components/views/book-view";

/** 책 상세: 머리(표지·제목·상태)와 책 안 탭은 그대로 두고 아래만 바꾼다 */
export default async function BookLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <BookShell id={id}>{children}</BookShell>;
}
