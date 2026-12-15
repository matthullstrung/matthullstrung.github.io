import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Matt Hullstrung | Product-minded AI Engineer",
  description: "Matt Hullstrung is a product-minded AI engineer. Explore how he identifies problems, decides what to build and measures what changes."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
