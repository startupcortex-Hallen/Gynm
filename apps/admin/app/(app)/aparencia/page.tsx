'use client';

import React from 'react';
import { Palette } from 'lucide-react';
import { PageHeader, Notice } from '@/components/ui';
import { ThemeStudio } from '@/components/theme-studio';

export default function AppearancePage() {
  return (
    <div className="stack">
      <PageHeader title="Aparência" subtitle="Escolha entre cinco identidades visuais completas, cada uma com modo claro e escuro. A preferência é individual, salva no seu perfil e sincronizada entre dispositivos." />
      <Notice tone="info"><span><strong>Pré-visualização instantânea:</strong> ao selecionar um tema ou modo, todo o painel muda imediatamente. Clique em <strong>Aplicar tema</strong> para salvar. Sem conexão, a preferência fica neste dispositivo e é sincronizada quando a internet voltar.</span></Notice>
      <ThemeStudio />
      <div className="card"><div className="row" style={{ alignItems: 'flex-start' }}><Palette size={18} color="var(--color-primary)" style={{ marginTop: 2 }} /><div className="small secondary">Os tokens de cor, superfícies, gráficos, navegação, campos e estados semânticos vêm de <span className="mono">@vetor/design-tokens</span>, compartilhado entre o painel e o aplicativo. O contraste mínimo WCAG 2.2 AA é validado automaticamente por testes para os dez pares tema/modo.</div></div></div>
    </div>
  );
}
