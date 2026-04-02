import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Screener App',
  description: 'EMA Cross Screener — Multi-pair crypto signal monitor',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
