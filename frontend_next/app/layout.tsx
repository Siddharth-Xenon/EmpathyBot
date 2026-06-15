import type {Metadata, Viewport} from 'next';
import './globals.css';
import {AuthGuard} from './components/AuthGuard';
import {AppHeader} from './components/layout/AppHeader';

export const metadata: Metadata = {
  title: 'EmpathySpace - Serene Sessions Dashboard',
  description: 'Your peaceful space for clinical management.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html lang="en">
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=swap" rel="stylesheet" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&family=Merriweather:ital,wght@0,300;0,400;0,700;1,300&display=swap" rel="stylesheet" />
      </head>
      <body className="font-sans antialiased min-h-screen flex flex-col selection:bg-stone-200 selection:text-stone-800" suppressHydrationWarning>
        <AuthGuard>
          <AppHeader />
          {children}
        </AuthGuard>
      </body>
    </html>
  );
}
