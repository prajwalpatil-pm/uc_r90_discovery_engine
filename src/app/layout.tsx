import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "R90 Discovery Engine", description: "Why Urban Company customers do or don't rebook, from public posts." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body>{children}</body></html>);
}
