import type { Metadata } from "next";
import "./globals.css";
import { BeaconInitializer } from "@/components/BeaconInitializer";

export const metadata: Metadata = {
  title: "Corporate Retreat",
  description: "Plan corporate trips, capture and approve expenses, export clean data.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <BeaconInitializer />
        {children}
      </body>
    </html>
  );
}
