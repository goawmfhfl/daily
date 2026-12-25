"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * 안의 중국어를 드래그할 수 있는 버튼. 브라우저는 <button> 안의 글을 드래그로 고르지 못하게 하므로
 * 중국어가 들어 있는 누르는 것은 이걸 쓴다 (드래그 풀이 카드: zh-lookup-layer.tsx).
 * 누르면 버튼처럼 동작하고, 드래그로 글을 고른 뒤 손을 뗄 때는 누른 것으로 치지 않는다.
 */
export const ZhButton = React.forwardRef<
  HTMLSpanElement,
  Omit<React.HTMLAttributes<HTMLSpanElement>, "role" | "tabIndex"> & { disabled?: boolean }
>(({ disabled, onClick, onKeyDown, className, ...props }, ref) => (
  <span
    ref={ref}
    role="button"
    tabIndex={disabled ? -1 : 0}
    aria-disabled={disabled || undefined}
    onClick={(e) => {
      if (disabled) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.containsNode(e.currentTarget, true)) return e.stopPropagation();
      onClick?.(e);
    }}
    onKeyDown={(e) => {
      onKeyDown?.(e);
      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      e.stopPropagation();
      if (!disabled) onClick?.(e as unknown as React.MouseEvent<HTMLSpanElement>);
    }}
    className={cn("inline-block select-text", disabled ? "cursor-default" : "cursor-pointer", className)}
    {...props}
  />
));
ZhButton.displayName = "ZhButton";
