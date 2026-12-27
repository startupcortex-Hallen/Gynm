'use client';

import React, { useId } from 'react';
import { getEquipmentKitItem, type KitMaterial, type KitShape } from '@vetor/core';

const SOLID_FILLS: Partial<Record<KitMaterial, string>> = {
  highlight: '#FFFFFF',
  ground: 'rgba(15,23,42,0.24)',
  white: '#F8FAFC',
};

const STROKES: Record<KitMaterial, string> = {
  metal: '#94A3B8',
  metalDark: '#475569',
  pad: '#0F172A',
  rubber: '#0F172A',
  plate: '#0F172A',
  accent: 'var(--color-primary)',
  accentSoft: 'var(--color-primary)',
  screen: '#0369A1',
  highlight: '#FFFFFF',
  ground: 'rgba(15,23,42,0.3)',
  white: '#FFFFFF',
};

interface Equipment3DProps {
  kitKey?: string | null;
  size?: number;
  label?: string;
  className?: string;
  flat?: boolean;
  title?: string;
}

export function Equipment3D({ kitKey, size = 64, label, className, flat = false, title }: Equipment3DProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const item = getEquipmentKitItem(kitKey);
  const gid = (material: string) => `eq3d-${uid}-${material}`;

  const fillFor = (material?: KitMaterial): string => {
    if (!material) return 'none';
    const solid = SOLID_FILLS[material];
    return solid ?? `url(#${gid(material)})`;
  };

  const renderShape = (shape: KitShape, index: number): React.ReactNode => {
    const styled = shape as { f?: KitMaterial; st?: KitMaterial; sw?: number };
    const fill = fillFor(styled.f);
    const stroke = styled.st ? STROKES[styled.st] : 'none';
    const common = {
      fill,
      stroke,
      strokeWidth: styled.sw ?? 0,
      opacity: shape.o,
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
    };
    switch (shape.s) {
      case 'rect':
        return <rect key={index} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r ?? 0} ry={shape.r ?? 0} transform={shape.tf} {...common} />;
      case 'circle':
        return <circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} transform={shape.tf} {...common} />;
      case 'ellipse':
        return <ellipse key={index} cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} transform={shape.tf} {...common} />;
      case 'path':
        return <path key={index} d={shape.d} transform={shape.tf} {...common} />;
      case 'line':
        return <line key={index} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} transform={shape.tf} fill="none" stroke={styled.st ? STROKES[styled.st] : STROKES.metalDark} strokeWidth={styled.sw ?? 1.6} strokeLinecap="round" opacity={shape.o} />;
      case 'polygon':
        return <polygon key={index} points={shape.pts} transform={shape.tf} {...common} />;
      case 'group':
        return <g key={index} transform={shape.tf} opacity={shape.o}>{shape.items.map(renderShape)}</g>;
      default:
        return null;
    }
  };

  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} role="img" aria-label={label ?? item.name} data-kit-key={item.key}>
      <title>{title ?? label ?? item.name}</title>
      <defs>
        <linearGradient id={gid('metal')} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0%" stopColor="#F8FAFC" /><stop offset="55%" stopColor="#CBD5E1" /><stop offset="100%" stopColor="#64748B" />
        </linearGradient>
        <linearGradient id={gid('metalDark')} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0%" stopColor="#94A3B8" /><stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id={gid('pad')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#475569" /><stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={gid('rubber')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#334155" /><stop offset="100%" stopColor="#020617" />
        </linearGradient>
        <linearGradient id={gid('plate')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="#64748B" /><stop offset="45%" stopColor="#334155" /><stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
        <linearGradient id={gid('accent')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="color-mix(in srgb, var(--color-primary) 60%, white)" />
          <stop offset="55%" stopColor="var(--color-primary)" />
          <stop offset="100%" stopColor="color-mix(in srgb, var(--color-primary) 68%, black)" />
        </linearGradient>
        <linearGradient id={gid('accentSoft')} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor="color-mix(in srgb, var(--color-primary) 18%, white)" />
          <stop offset="100%" stopColor="color-mix(in srgb, var(--color-primary) 52%, white)" />
        </linearGradient>
        <linearGradient id={gid('screen')} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#BAE6FD" /><stop offset="55%" stopColor="#38BDF8" /><stop offset="100%" stopColor="#0369A1" />
        </linearGradient>
        <linearGradient id={gid('bg')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="color-mix(in srgb, var(--color-primary) 12%, var(--color-surface-variant))" />
          <stop offset="100%" stopColor="var(--color-surface-variant)" />
        </linearGradient>
        <radialGradient id={gid('glow')} cx="50%" cy="34%" r="55%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.5" /><stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      {flat ? null : <rect x="1.25" y="1.25" width="61.5" height="61.5" rx="18" fill={`url(#${gid('bg')})`} stroke="var(--color-border)" strokeWidth="1" />}
      {flat ? null : <rect x="1.25" y="1.25" width="61.5" height="61.5" rx="18" fill={`url(#${gid('glow')})`} />}
      {item.shapes.map(renderShape)}
    </svg>
  );
}
