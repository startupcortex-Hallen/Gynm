import React, { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnatomyViewer } from 'open-anatomy-3d-react';
import { ANATOMY_BY_KEY, ANATOMY_STRUCTURES, type AnatomySex, type AnatomySystem } from 'open-anatomy-3d';
import { useProgress } from '@react-three/drei';
import maleModelUrl from 'open-anatomy-3d/models/anatomy-male.glb?url';
import femaleModelUrl from 'open-anatomy-3d/models/anatomy-female.glb?url';

const PT_LABELS: Record<string, string> = {
  Pectoralis: 'Peitoral', Chest: 'Peitoral', Deltoid: 'Deltoides', Biceps: 'Bíceps', Triceps: 'Tríceps', Brachialis: 'Braquial',
  Latissimus: 'Dorsal', Back: 'Costas', Trapezius: 'Trapézio', Rhomboid: 'Romboides', Quadriceps: 'Quadríceps', Hamstring: 'Posterior de coxa',
  Glute: 'Glúteo', Calf: 'Panturrilha', Gastrocnemius: 'Gastrocnêmio', Soleus: 'Sóleo', Rectus: 'Reto abdominal', Abdominal: 'Abdômen', Oblique: 'Oblíquo',
  Sartorius: 'Sartório', Adductor: 'Adutor', Tibialis: 'Tibial anterior', Erector: 'Eretores da espinha', Infraspinatus: 'Infraespinhal',
  Forearm: 'Antebraço', Arm: 'Braço', Shoulder: 'Ombro', Neck: 'Pescoço', Hip: 'Quadril', Thigh: 'Coxa', Foot: 'Pé', Hand: 'Mão', Shin: 'Canela',
};
function pt(label: string): string {
  const found = Object.keys(PT_LABELS).find((k) => label.toLowerCase().includes(k.toLowerCase()));
  return found && PT_LABELS[found] !== label ? `${PT_LABELS[found]} — ${label}` : label;
}
function shortLabel(label: string): string {
  const found = Object.keys(PT_LABELS).find((k) => label.toLowerCase().includes(k.toLowerCase()));
  return found ? PT_LABELS[found] : label;
}

// O catálogo do open-anatomy-3d agrupa alguns músculos em conjuntos maiores que os
// grupos usados no aplicativo. Este mapa traduz cada grupo do VETOR para as chaves
// reais existentes no modelo GLB (verificado contra ANATOMY_BY_KEY).
interface MuscleKeyEntry { keys: string[]; note?: string }
const MUSCLE_KEY_MAP: Record<string, MuscleKeyEntry> = {
  peitoral: { keys: ['chest_muscles_l', 'chest_muscles_r'] },
  costas: { keys: ['back_muscles_l', 'back_muscles_r', 'trapezius_l', 'trapezius_r'] },
  ombros: { keys: ['deltoid_l', 'deltoid_r', 'shoulder_muscles_l', 'shoulder_muscles_r'] },
  biceps: { keys: ['upper_arm_muscles_l', 'upper_arm_muscles_r'], note: 'No modelo 3D, bíceps e tríceps formam o conjunto “músculos do braço”.' },
  triceps: { keys: ['upper_arm_muscles_l', 'upper_arm_muscles_r'], note: 'No modelo 3D, bíceps e tríceps formam o conjunto “músculos do braço”.' },
  antebracos: { keys: ['forearm_muscles_l', 'forearm_muscles_r'], note: 'O modelo 3D inclui também os músculos da mão no mesmo membro; apenas o antebraço é destacado.' },
  abdomen: { keys: ['abdominal_muscles'] },
  quadriceps: { keys: ['quadriceps_l', 'quadriceps_r'] },
  'posterior-coxa': { keys: ['hamstrings_l', 'hamstrings_r'] },
  gluteos: { keys: ['gluteal_l', 'gluteal_r'] },
  panturrilhas: { keys: ['calf_l', 'calf_r'] },
  trapezio: { keys: ['trapezius_l', 'trapezius_r'] },
  adutores: { keys: ['adductors_l', 'adductors_r'] },
  abdutores: { keys: ['gluteal_l', 'gluteal_r'], note: 'No modelo 3D, abdutores e glúteos compartilham o conjunto “músculos glúteos”.' },
  'corpo-inteiro': { keys: ANATOMY_STRUCTURES.filter((s) => s.system === 'muscles').map((s) => s.key) },
};

function onlyExisting(keys: string[]): string[] {
  return keys.filter((key) => Boolean(ANATOMY_BY_KEY[key]));
}

function keysForSlug(slug: string | null, side: string): { keys: string[]; note?: string } {
  if (!slug) return { keys: [] };
  const entry = MUSCLE_KEY_MAP[slug];
  if (!entry) return { keys: [] };
  const valid = onlyExisting(entry.keys);
  if (side !== 'left' && side !== 'right') return { keys: valid, note: entry.note };
  const suffix = side === 'left' ? '_l' : '_r';
  const filtered = valid.filter((key) => key.endsWith(suffix) || !/_[lr]$/.test(key));
  return { keys: filtered.length ? filtered : valid, note: entry.note };
}

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
  } catch { return false; }
}

function notify(payload: Record<string, unknown>) {
  const message = JSON.stringify({ source: 'vetor-anatomy', ...payload });
  try { if (window.parent && window.parent !== window) window.parent.postMessage(message, '*'); } catch { /* janela isolada */ }
  try { (window as unknown as { ReactNativeWebView?: { postMessage: (value: string) => void } }).ReactNativeWebView?.postMessage(message); } catch { /* fora do WebView */ }
}

class ViewerErrorBoundary extends Component<{ children: ReactNode; onError: (message: string) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { this.props.onError(error instanceof Error ? error.message : 'Falha ao renderizar o modelo 3D.'); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function App() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const initialHighlights = useMemo(() => (params.get('highlight') ?? '').split(',').map((s) => s.trim()).filter(Boolean), [params]);
  const slug = params.get('slug');
  const side = params.get('side') ?? 'both';
  const groupName = params.get('name') ?? '';
  const embedded = params.get('embedded') === '1';
  const mapped = useMemo(() => keysForSlug(slug, side), [slug, side]);
  const initialKeys = useMemo(() => {
    if (mapped.keys.length) return mapped.keys;
    return onlyExisting(initialHighlights).filter((key) => ANATOMY_BY_KEY[key]?.system === 'muscles');
  }, [mapped.keys, initialHighlights]);

  const [webgl] = useState(detectWebGL);
  const [error, setError] = useState<string | null>(webgl ? null : 'Seu dispositivo não oferece WebGL para o modelo 3D. Use o mapa 2D.');
  const [sex, setSex] = useState<AnatomySex>('male');
  const [selected, setSelected] = useState<{ key: string; label: string; category: string; color: string } | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [layers, setLayers] = useState<Record<AnatomySystem, boolean>>({ skin: false, skeleton: true, joints: true, muscles: true, organs: false, vessels: false, nerves: false });
  const [highlights] = useState<string[]>(initialKeys);
  // Além do grupo muscular selecionado no app, a estrutura clicada no modelo também
  // permanece destacada (pulsando na cor de destaque) até outra ser escolhida.
  const activeHighlights = useMemo(() => {
    const keys = new Set(highlights);
    if (selectedKey && ANATOMY_BY_KEY[selectedKey]) keys.add(selectedKey);
    return Array.from(keys);
  }, [highlights, selectedKey]);
  const [ready, setReady] = useState(false);
  const { active, progress, total, loaded } = useProgress();
  const layerLabels: Array<[AnatomySystem, string]> = [['muscles', 'Músculos'], ['skeleton', 'Esqueleto'], ['joints', 'Articulações'], ['skin', 'Pele'], ['organs', 'Órgãos'], ['vessels', 'Vasos'], ['nerves', 'Nervos']];

  useEffect(() => {
    if (webgl && total > 0 && !active && loaded >= total) setReady(true);
  }, [webgl, total, active, loaded]);

  const fail = useCallback((message: string) => {
    setError(message);
    setReady(false);
    notify({ type: 'error', message });
  }, []);

  useEffect(() => {
    const onError = (event: ErrorEvent) => { if (!ready) fail(event.message || 'Falha ao carregar o modelo 3D.'); };
    const onRejection = (event: PromiseRejectionEvent) => { if (!ready) fail(event.reason instanceof Error ? event.reason.message : 'Falha ao carregar o modelo 3D.'); };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection); };
  }, [fail, ready]);

  useEffect(() => {
    if (ready) notify({ type: 'ready', keys: activeHighlights, sex });
  }, [ready, activeHighlights, sex]);
  useEffect(() => {
    if (error) notify({ type: 'error', message: error });
  }, [error]);

  const toggleLayer = (key: AnatomySystem) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className={`anatomy-app${embedded ? ' is-embedded' : ''}`} data-theme="dark" data-ready={ready ? '1' : '0'} data-webgl={webgl ? '1' : '0'} data-highlight={highlights.join(',')} data-highlight-active={activeHighlights.join(',')} data-slug={slug ?? ''} data-side={side} data-selected-key={selected?.key ?? ''} data-error={error ?? ''}>
      <header className="anatomy-header">
        <div>
          <div className="eyebrow">VETOR · ANATOMIA INTERATIVA</div>
          <h1>Corpo humano em 3D</h1>
          <p>Arraste para girar 360° · use os botões ou o gesto de pinça para zoom · toque em uma estrutura para selecionar.</p>
        </div>
        <div className="layer-chips" aria-label="Sistemas do corpo">
          <div className="sex-toggle" role="radiogroup" aria-label="Corpo">
            {(['male', 'female'] as AnatomySex[]).map((option) => (
              <button key={option} type="button" role="radio" aria-checked={sex === option} className={sex === option ? 'layer-chip active' : 'layer-chip'} onClick={() => { setSex(option); setSelected(null); setSelectedKey(null); }}>{option === 'male' ? 'Masculino' : 'Feminino'}</button>
            ))}
          </div>
          {layerLabels.map(([key, label]) => (
            <button key={key} type="button" className={layers[key] ? 'layer-chip active' : 'layer-chip'} aria-pressed={layers[key]} onClick={() => toggleLayer(key)}>{label}</button>
          ))}
        </div>
      </header>

      <main className="anatomy-stage">
        {error ? (
          <div className="viewer-state" role="alert">
            <strong>Não foi possível exibir o modelo 3D</strong>
            <span>{error}</span>
            <button type="button" className="layer-chip active" onClick={() => window.location.reload()}>Tentar novamente</button>
          </div>
        ) : (
          <>
            {!ready ? (
              <div className="viewer-loading" role="status" aria-live="polite">
                <div className="viewer-spinner" />
                <strong>Carregando anatomia 3D…</strong>
                <span>{total > 0 ? `${Math.min(99, Math.round((loaded / Math.max(total, 1)) * 100))}%` : 'Preparando o modelo'}</span>
              </div>
            ) : null}
            <ViewerErrorBoundary onError={fail}>
              <AnatomyViewer
                sex={sex}
                onSexChange={setSex}
                layers={layers}
                onLayersChange={setLayers}
                highlightedKeys={activeHighlights}
                modelUrls={{ male: maleModelUrl, female: femaleModelUrl }}
                onStructureClick={(key, structure) => {
                  setSelectedKey(key);
                  setSelected({ key, label: pt(structure.label), category: structure.category, color: structure.color });
                  setLayers((prev) => ({ ...prev, muscles: true }));
                  notify({ type: 'select', key, label: shortLabel(structure.label), category: structure.category });
                }}
                onStructureHover={() => undefined}
                hoverHint="Clique para selecionar"
                highlightColor="#C8FF3D"
                showSexToggle={false}
                showLayerToggles={false}
                showRotateControl
                showZoomControls
              />
            </ViewerErrorBoundary>
          </>
        )}

        {!embedded ? <aside className="anatomy-panel">
          {selected ? (
            <div className="selected-card">
              <span className="selected-dot" style={{ background: selected.color || '#C8FF3D' }} />
              <div>
                <div className="selected-category">{selected.category}</div>
                <div className="selected-name">{selected.label}</div>
                {highlights.length ? <div className="selected-note">Estruturas destacadas pelo grupo selecionado: {highlights.join(', ')}.</div> : null}
              </div>
            </div>
          ) : (
            <div className="selected-card empty">
              <div>
                <div className="selected-name">{groupName ? `Grupo em destaque: ${groupName}` : 'Selecione uma estrutura'}</div>
                <div className="selected-note">{groupName ? (mapped.note ?? 'O modelo já está destacando este grupo muscular. Toque em uma estrutura para identificá-la.') : 'Ative a camada “Músculos” e toque em um músculo para identificá-lo. Use os controles para frente, costas, rotação e zoom.'}</div>
              </div>
            </div>
          )}
          <div className="tips-card">
            <strong>Como usar</strong>
            <ul>
              <li>Ative <b>Músculos</b> para explorar a musculatura superficial.</li>
              <li>Arraste o modelo para girar 360° e observar frente e costas.</li>
              <li>Use os botões de zoom para aproximar regiões específicas.</li>
              <li>No aplicativo VETOR, os músculos do exercício chegam destacados por parâmetro.</li>
            </ul>
          </div>
        </aside> : null}
      </main>

      <footer className="anatomy-footer">
        Modelos anatômicos: BodyParts3D © DBCLS (CC BY 4.0); órgãos femininos: Human Reference Atlas / HuBMAP (CC BY 4.0); corpo feminino: MakeHuman (CC0); modificados por open-anatomy-3d (CC BY 4.0). Código do visualizador: MIT. Este conteúdo é educativo e não substitui avaliação profissional.
      </footer>
    </div>
  );
}
