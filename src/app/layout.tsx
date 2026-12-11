import type { Metadata, Viewport } from "next";
import { Hahmlet, IBM_Plex_Mono, Noto_Serif_KR } from "next/font/google";
import "./globals.css";
import { ThemeScript } from "@/components/theme/theme-script";
import { ToastProvider } from "@/components/ui/toast";
import { QueryProvider } from "@/components/providers/query-provider";

/** 글자 로고 daily (globals.css 의 --font-brand). 라틴 글자만 쓴다 */
const hahmlet = Hahmlet({ subsets: ["latin"], variable: "--font-hahmlet", display: "swap" });

/** 숫자 · 라벨 (globals.css 의 --font-num) */
const plex = IBM_Plex_Mono({ weight: ["400", "500"], subsets: ["latin"], variable: "--font-plex", display: "swap" });

/** 쪽 제목 · 도서관 글씨 명조 (globals.css 의 --font-serif). 한글 조각이 많아 미리 받지 않고 쓰는 글자만 받는다 */
const bookSerif = Noto_Serif_KR({ variable: "--font-book", display: "swap", preload: false });

export const metadata: Metadata = {
  title: {
    default: "Daily — 나를 연구하는 기록",
    template: "%s · Daily",
  },
  description:
    "매일 쌓는 기록을 AI가 분석해 나는 어떤 사람이고, 무엇을 지속할 수 있으며, 언제 무너지는지 답해주는 개인 데이터 서비스.",
  applicationName: "Daily",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Daily", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f1e8" },
    { media: "(prefers-color-scheme: dark)", color: "#14181f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${hahmlet.variable} ${plex.variable} ${bookSerif.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full flex flex-col">
        <QueryProvider>
          <ToastProvider>{children}</ToastProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
