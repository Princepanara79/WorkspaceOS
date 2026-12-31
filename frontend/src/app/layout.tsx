import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'WorkshopOS — CNC & Job-Work Operations',
  description: 'Multi-tenant operations platform for machining and job-work workshops',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
