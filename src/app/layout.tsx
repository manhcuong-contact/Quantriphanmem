import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  variable: '--font-be-vietnam',
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'MC Operations — Nền tảng điều phối chuỗi cung ứng',
  description:
    'Nền tảng điều phối thu mua, tồn kho, tài chính và phê duyệt cho doanh nghiệp mẫu MC Coffe.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-cream text-espresso">{children}</body>
    </html>
  );
}
