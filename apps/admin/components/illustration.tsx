import React from 'react';

const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export function ExerciseIllustration({ illustrationKey, size = 120, label }: { illustrationKey?: string | null; size?: number; label?: string }) {
  const key = illustrationKey ?? 'pattern-isolation';
  const kind = key.replace(/^(pattern|equipment)-/, '');
  let art: React.ReactNode;
  switch (kind) {
    case 'push':
      art = (<><circle cx="24" cy="22" r="7" {...base} /><path d="M24 29v22M24 36l-18 8M24 36l18 8M12 48h24M16 60h16M24 51v15" {...base} /><path d="M8 44l-3-6M56 44l3-6" {...base} /></>);
      break;
    case 'pull':
      art = (<><path d="M8 14h48M32 14v14" {...base} /><circle cx="32" cy="34" r="6" {...base} /><path d="M32 40v20M32 46L18 32M32 46l14-14M22 60h20" {...base} /></>);
      break;
    case 'squat':
    case 'lunge':
      art = (<><circle cx="32" cy="12" r="6" {...base} /><path d="M32 18v16M32 34l-12 10-6 14M32 34l12 10 6 14M18 44h-8M46 44h8M14 58h12M38 58h12" {...base} /></>);
      break;
    case 'hinge':
      art = (<><circle cx="44" cy="20" r="6" {...base} /><path d="M42 26L26 40l-5 20M26 40l16 6M21 60h-8M42 46l4 14M46 60h8M14 50h20" {...base} /></>);
      break;
    case 'core':
      art = (<><circle cx="12" cy="40" r="6" {...base} /><path d="M18 40l24-10 14 10M42 30l8-16M18 40l10 18 18-8M46 50l8 8M28 36h8M32 42h8" {...base} /></>);
      break;
    case 'cardio':
    case 'bike':
      art = (<><circle cx="14" cy="48" r="9" {...base} /><circle cx="50" cy="48" r="9" {...base} /><path d="M14 48l12-20h10l8 20H14M36 28l6-10h6M26 28l-4-6M46 18h8" {...base} /></>);
      break;
    case 'treadmill':
      art = (<><path d="M6 54h50l-6-18H16zM50 36V12M42 12h14M22 54v6M42 54v6" {...base} /><circle cx="30" cy="16" r="4" {...base} /><path d="M30 20l-6 10M36 26l8-4" {...base} /></>);
      break;
    case 'plyometric':
    case 'carry':
      art = (<><circle cx="32" cy="12" r="6" {...base} /><path d="M32 18v18M32 26l-12-8M32 26l12-8M32 36l-9 18M32 36l9 18M10 54h14M40 54h14M14 50v8M50 50v8" {...base} /></>);
      break;
    case 'mobility':
      art = (<><circle cx="40" cy="24" r="6" {...base} /><path d="M36 30L20 42l14 8M20 42l-8 10M36 30l14 4M34 50l-4 10M34 50l14 6" {...base} /></>);
      break;
    case 'rotation':
      art = (<><circle cx="32" cy="30" r="7" {...base} /><path d="M32 37v20M18 44l14-4 14 4M22 60h20M10 22c4-10 14-16 24-16M54 22c-2 5-5 8-9 10" {...base} /></>);
      break;
    case 'machine':
      art = (<><rect x="8" y="10" width="48" height="44" rx="8" {...base} /><path d="M16 46V26h16v20M40 18v28M46 22h8M40 46h12M24 22v4" {...base} /></>);
      break;
    case 'dumbbell':
      art = (<><path d="M14 32h36M10 24v16M18 22v20M46 22v20M54 24v16M6 28v8M58 28v8" {...base} /></>);
      break;
    case 'barbell':
      art = (<><path d="M6 32h52M14 20v24M22 18v28M42 18v28M50 20v24" {...base} /></>);
      break;
    case 'cable':
      art = (<><path d="M10 58V10h20v14M30 24l14 6M44 30v16M36 46h16l4 8H32z" {...base} /><circle cx="48" cy="52" r="3" {...base} /></>);
      break;
    case 'bodyweight':
      art = (<><circle cx="32" cy="16" r="6" {...base} /><path d="M32 22v20M32 30L16 40M32 30l16 10M32 42l-8 16M32 42l8 16M10 42h12M42 42h12" {...base} /></>);
      break;
    case 'functional':
    case 'band':
    case 'suspension':
      art = (<><path d="M8 12h48M18 12v22M46 12v22M18 34c0 12 6 18 14 18s14-6 14-18" {...base} /><circle cx="32" cy="46" r="5" {...base} /><path d="M32 51v9M22 60h20" {...base} /></>);
      break;
    default:
      art = (<><circle cx="32" cy="14" r="6" {...base} /><path d="M32 20v20M32 28L16 38M32 28l16 10M32 40l-8 20M32 40l8 20M12 60h40" {...base} /></>);
  }
  return (
    <svg viewBox="0 0 64 68" width={size} height={size} role="img" aria-label={label ?? 'Ilustração esquemática do exercício'} style={{ color: 'var(--color-primary)' }}>
      {art}
    </svg>
  );
}
