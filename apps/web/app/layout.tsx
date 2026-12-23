import { toCssVariables } from '@blueprint/client';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AccountProvider } from '../components/account';
import { themeBootScript } from '../lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: 'Blueprint',
  description: '생각을 구조로, 목표를 실행으로 — Blueprint와 함께 이어가는 계획',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

// Theme colors from the shared tokens. System is the default; a manual
// choice sets data-theme on <html> (lib/theme.ts).
const themeCss = `
:root{color-scheme:light;${toCssVariables('light')}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;${toCssVariables('dark')}}}
:root[data-theme="dark"]{color-scheme:dark;${toCssVariables('dark')}}
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCss }} />
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>
        <AccountProvider>{children}</AccountProvider>
      </body>
    </html>
  );
}
