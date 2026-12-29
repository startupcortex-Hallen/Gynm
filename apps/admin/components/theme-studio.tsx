'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check, CheckCircle2, Contrast, Eye, Monitor, Moon, Palette, RotateCcw, Sparkles, Sun, Wand2,
} from 'lucide-react';
import {
  THEME_PRESENTATION, THEMES, applyHighContrastTokens, getTheme, resolveColorMode,
  type AppearanceMode, type AppearancePreference, type ThemeId, type ThemeTokens,
} from '@vetor/design-tokens';
import { Button } from './ui';
import { useTheme, useToast } from './providers';

function previewVars(tokens: ThemeTokens): React.CSSProperties {
  return {
    '--preview-bg': tokens.background,
    '--preview-surface': tokens.surfaceElevated,
    '--preview-text': tokens.textPrimary,
    '--preview-muted': tokens.textMuted,
    '--preview-border': tokens.border,
    '--preview-primary': tokens.primary,
    '--preview-on-primary': tokens.onPrimary,
    '--preview-nav': tokens.navigationBackground,
  } as React.CSSProperties;
}

function ThemePreview({ tokens }: { tokens: ThemeTokens }) {
  const bars = [42, 68, 54, 82, 64, 92, 74];
  return (
    <div className="theme-preview" style={previewVars(tokens)} aria-hidden>
      <div className="tp-top">
        <span className="tp-logo">LIMOVE</span>
        <div className="tp-dots">
          <span className="tp-dot" style={{ background: tokens.primary }} />
          <span className="tp-dot" style={{ background: tokens.info }} />
          <span className="tp-dot" style={{ background: tokens.warning }} />
          <span className="tp-dot" style={{ background: tokens.surfaceVariant }} />
        </div>
      </div>
      <div>
        <div className="tp-title">Seu treino,<br />no seu ritmo.</div>
        <div className="tp-sub">Semana 2 · Hipertrofia ABC</div>
      </div>
      <div className="tp-row">
        <div className="tp-card">
          <span className="tp-label">Volume semanal</span>
          <span className="tp-stat">12,4 t</span>
          <div className="tp-bars">
            {bars.map((h, i) => <span key={i} className="tp-bar" style={{ height: `${h}%`, background: tokens.chartColors[i % tokens.chartColors.length] }} />)}
          </div>
        </div>
        <div className="tp-card" style={{ alignContent: 'space-between' }}>
          <div>
            <span className="tp-label">Frequência</span>
            <div className="tp-stat" style={{ marginTop: 4 }}>4/5</div>
          </div>
          <div className="tp-btn">Iniciar treino</div>
        </div>
      </div>
      <div className="tp-nav">
        <span className="active" /><span /><span /><span /><span />
      </div>
    </div>
  );
}

export function ThemeStudio({ compact = false }: { compact?: boolean }) {
  const { active, preference, isPreviewing, preview, cancelPreview, apply, reset } = useTheme();
  const { toast } = useToast();
  const [systemDark, setSystemDark] = useState(false);
  const [busy, setBusy] = useState<'apply' | 'reset' | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const handler = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const effectiveMode = resolveColorMode(active.appearance, systemDark);

  const updateDraft = (patch: Partial<AppearancePreference>) => {
    preview({ ...active, ...patch });
  };

  const handleApply = async () => {
    setBusy('apply');
    try {
      const result = await apply(active);
      if (result.synced) toast('Tema aplicado e sincronizado com sua conta.', 'success');
      else toast(result.error ?? 'Tema aplicado neste dispositivo.', 'info');
    } finally {
      setBusy(null);
    }
  };

  const handleReset = async () => {
    setBusy('reset');
    try {
      const result = await reset();
      toast(result.synced ? 'Aparência padrão restaurada.' : 'Aparência padrão restaurada neste dispositivo.', result.synced ? 'success' : 'info');
    } finally {
      setBusy(null);
    }
  };

  const options = useMemo(() => THEME_PRESENTATION.map((meta) => {
    const tokens = getTheme(meta.id, effectiveMode);
    const display = active.highContrast ? applyHighContrastTokens(tokens) : tokens;
    return { ...meta, tokens: display, raw: tokens };
  }), [effectiveMode, active.highContrast]);

  const otherMode: 'light' | 'dark' = effectiveMode === 'dark' ? 'light' : 'dark';

  return (
    <div className="stack">
      <div className="theme-studio-toolbar">
        <div className="row">
          <div className="segmented" role="group" aria-label="Modo de aparência">
            {([
              { id: 'light' as AppearanceMode, label: 'Claro', icon: Sun },
              { id: 'dark' as AppearanceMode, label: 'Escuro', icon: Moon },
              { id: 'system' as AppearanceMode, label: 'Automático', icon: Monitor },
            ]).map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" className={active.appearance === id ? 'active' : ''} aria-pressed={active.appearance === id} onClick={() => updateDraft({ appearance: id })}>
                <Icon size={15} />{label}
              </button>
            ))}
          </div>
          {isPreviewing ? <span className="badge badge-info"><Eye size={12} /> Pré-visualizando — ainda não aplicado</span> : null}
        </div>
        <div className="row">
          <Button variant={active.highContrast ? 'primary' : 'secondary'} size="sm" icon={Contrast} onClick={() => updateDraft({ highContrast: !active.highContrast })} aria-pressed={active.highContrast}>
            Alto contraste {active.highContrast ? 'on' : 'off'}
          </Button>
          <Button variant={active.reduceMotion ? 'primary' : 'secondary'} size="sm" icon={Sparkles} onClick={() => updateDraft({ reduceMotion: !active.reduceMotion })} aria-pressed={active.reduceMotion}>
            Reduzir movimento {active.reduceMotion ? 'on' : 'off'}
          </Button>
        </div>
      </div>

      {!compact ? (
        <div className="row-between">
          <div>
            <div className="row"><Palette size={18} color="var(--color-primary)" /><h3 className="card-title">Escolha uma identidade</h3></div>
            <p className="small secondary" style={{ marginTop: 4 }}>A pré-visualização é instantânea em todo o painel. Confirme para salvar em sua conta.</p>
          </div>
          <span className="pill"><Wand2 size={14} /> {options.length} temas · claro e escuro</span>
        </div>
      ) : null}

      <div className="theme-studio-grid" role="radiogroup" aria-label="Temas disponíveis">
        {options.map(({ id, name, description, tokens, raw }) => {
          const selected = active.themeId === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={selected} className={`theme-card ${selected ? 'selected' : ''}`} onClick={() => updateDraft({ themeId: id as ThemeId })}>
              {selected ? <span className="theme-card-check"><Check size={15} /></span> : null}
              <ThemePreview tokens={tokens} />
              <div>
                <div className="theme-card-name">{name}</div>
                <div className="theme-card-desc">{description}</div>
              </div>
              <div className="theme-card-swatches" aria-hidden>
                <span style={{ background: raw.primary }} />
                <span style={{ background: raw.secondary }} />
                <span style={{ background: raw.tertiary }} />
                <span style={{ background: raw.background, border: `1px solid ${raw.border}` }} />
                <span style={{ background: raw.surfaceElevated, border: `1px solid ${raw.border}` }} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="row-between">
        <span className="small muted">Prévia no modo {effectiveMode === 'dark' ? 'escuro' : 'claro'} · {THEMES[active.themeId]?.name ?? 'LIMOVE Original'}. Alterne o modo acima para comparar.</span>
        <Button variant="ghost" size="sm" icon={Sun} onClick={() => updateDraft({ appearance: otherMode })}>
          Ver no modo {otherMode === 'dark' ? 'escuro' : 'claro'}
        </Button>
      </div>

      <div className="card" style={{ position: 'sticky', bottom: 12, zIndex: 5 }}>
        <div className="row-between">
          <div className="row">
            <div className="thumb"><Palette size={20} /></div>
            <div>
              <div className="strong">{options.find((o) => o.id === active.themeId)?.name}</div>
              <div className="small muted">
                Selecionado: {preference.themeId === active.themeId && preference.appearance === active.appearance ? 'aplicado' : 'prévia não aplicada'} · Modo {active.appearance === 'system' ? 'automático' : active.appearance === 'dark' ? 'escuro' : 'claro'}
              </div>
            </div>
          </div>
          <div className="row">
            {isPreviewing ? <Button variant="ghost" size="sm" onClick={cancelPreview}>Descartar prévia</Button> : null}
            <Button variant="secondary" size="sm" icon={RotateCcw} loading={busy === 'reset'} disabled={busy !== null} onClick={() => void handleReset()}>Restaurar padrão</Button>
            <Button size="sm" icon={CheckCircle2} loading={busy === 'apply'} disabled={busy !== null || (!isPreviewing && JSON.stringify(active) === JSON.stringify(preference))} onClick={() => void handleApply()}>
              {JSON.stringify(active) === JSON.stringify(preference) && !isPreviewing ? 'Tema aplicado' : 'Aplicar tema'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
