import React, { type PropsWithChildren } from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

const LIGHT_BG = '#F4F6EE';
const DARK_BG = '#080B08';

// Garante que a área acima do topo e abaixo do app (barra do navegador, status bar,
// overscroll) use a mesma cor de fundo do aplicativo antes mesmo do React montar.
const bootStyles = `
  html, body { height: 100%; background-color: ${LIGHT_BG}; overscroll-behavior-y: none; }
  html { -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
  body { margin: 0; overflow: hidden; }
  #root { display: flex; flex: 1; height: 100%; min-height: 100%; background-color: ${LIGHT_BG}; }
  @media (prefers-color-scheme: dark) {
    html, body, #root { background-color: ${DARK_BG}; }
  }
  @supports (padding: env(safe-area-inset-top)) {
    #root { padding: 0; }
  }
`;

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no" />
        <meta name="theme-color" content={LIGHT_BG} media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content={DARK_BG} media="(prefers-color-scheme: dark)" />
        <meta name="color-scheme" content="light dark" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="LIMOVE" />
        <meta name="description" content="LIMOVE — treinamento físico, nutrição profissional e assinaturas." />
        <title>LIMOVE — Treino, nutrição e evolução</title>
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: bootStyles }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
