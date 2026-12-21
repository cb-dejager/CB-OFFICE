import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "PostAI — Start", appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "PostAI" } };
export const viewport: Viewport = { themeColor: "#241259", viewportFit: "cover" };
export default function StartLayout({ children }: { children: ReactNode }) { return children; }
