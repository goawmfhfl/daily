"use client";

import * as React from "react";

/** 키패드로 볼 만큼 화면이 줄어든 높이(px). 주소창이 접히는 정도는 무시한다 */
const KEYBOARD_MIN = 120;

/**
 * 화면 키패드가 올라와 있을 때 실제로 보이는 영역 (없으면 null).
 * iOS 는 키패드가 올라와도 dvh 를 줄이지 않고 화면을 위로 밀어서,
 * 전체 화면 창은 이 값으로 위치와 높이를 직접 맞춰야 윗부분이 잘리지 않는다.
 */
export function useKeyboardViewport() {
  const [area, setArea] = React.useState<{ top: number; height: number } | null>(null);

  React.useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      // innerHeight 는 iOS 에서 키패드와 함께 줄기도 해서 레이아웃 높이와 비교한다. 손가락 확대 중에는 건드리지 않는다
      const open = Math.abs(vv.scale - 1) < 0.01 && document.documentElement.clientHeight - vv.height > KEYBOARD_MIN;
      const top = Math.max(0, Math.round(vv.offsetTop));
      const height = Math.round(vv.height);
      setArea((prev) => (!open ? null : prev?.top === top && prev.height === height ? prev : { top, height }));
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  return area;
}
