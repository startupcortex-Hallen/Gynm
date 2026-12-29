'use client';

import React from 'react';
import { useTheme } from './providers';
import { Modal } from './ui';
import { ThemeStudio } from './theme-studio';

export function GlobalCustomizer() {
  const { customizerOpen, closeCustomizer } = useTheme();
  return (
    <Modal open={customizerOpen} onClose={closeCustomizer} title="Aparência" description="Personalize o LIMOVE com pré-visualização instantânea em todo o aplicativo." size="xl">
      <ThemeStudio compact />
    </Modal>
  );
}
