import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/sora';
import '@fontsource-variable/manrope';
import './tokens.generated.css';
import './globals.css';
import { Providers } from '@/components/providers';
import { GlobalCustomizer } from '@/components/global-customizer';

export const metadata: Metadata = {
  title: { default: 'LIMOVE — Painel de gestão', template: '%s · LIMOVE' },
  description: 'Aplicativo particular de gestão de treinos, alunos, treinadores e evolução.',
  applicationName: 'LIMOVE',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F4F6EE' },
    { media: '(prefers-color-scheme: dark)', color: '#080B08' },
  ],
};

const bootScript = `(function(){try{var raw=localStorage.getItem('vetor.appearance.guest');var p=raw?JSON.parse(raw):{};var theme=['vetor','ocean','royal','sunset','ruby'].indexOf(p.themeId)>=0?p.themeId:'vetor';var mode=p.appearance==='light'||p.appearance==='dark'?p.appearance:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');var el=document.documentElement;el.dataset.theme=theme;el.dataset.mode=mode;el.dataset.reduceMotion=p.reduceMotion?'true':'false';el.style.colorScheme=mode;}catch(e){document.documentElement.dataset.theme='vetor';document.documentElement.dataset.mode='light';}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        <Providers>
          {children}
          <GlobalCustomizer />
        </Providers>
      </body>
    </html>
  );
}
