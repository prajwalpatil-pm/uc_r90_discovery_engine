import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Urban Company — R90 AI Discovery Engine",
  description: "AI-powered consumer retention discovery engine for Urban Company R90.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
