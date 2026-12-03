import type { Metadata, Viewport } from 'next';
import './style.css';
import PwaRegister from './pwa-register';

export const metadata: Metadata = {
  title: 'Oaktrack',
  description: 'Staff points and promotion estimates',
  applicationName: 'Oaktrack',
  appleWebApp: {
    capable: true,
    title: 'Oaktrack',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
