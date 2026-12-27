import React, { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Line, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { getEquipmentKitItem, type KitMaterial, type KitShape } from '@vetor/core';
import { useTheme } from '@/providers';

const SOLID_FILLS: Partial<Record<KitMaterial, string>> = {
  highlight: '#FFFFFF',
  ground: 'rgba(15,23,42,0.24)',
  white: '#F8FAFC',
};

function parseHex(color: string): [number, number, number] | null {
  const hex = color.trim().replace('#', '');
  if (hex.length === 3) return [parseInt(hex[0] + hex[0], 16), parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16)];
  if (hex.length === 6) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  return null;
}

function blend(base: string, other: string, otherWeight: number): string {
  const a = parseHex(base);
  const b = parseHex(other);
  if (!a || !b) return base;
  const w = Math.max(0, Math.min(1, otherWeight));
  const channels = a.map((value, index) => Math.round(value * (1 - w) + b[index] * w));
  return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

interface Equipment3DProps {
  kitKey?: string | null;
  size?: number;
  label?: string;
  flat?: boolean;
}

export function Equipment3D({ kitKey, size = 64, label, flat = false }: Equipment3DProps) {
  const { tokens: t } = useTheme();
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const item = getEquipmentKitItem(kitKey);
  const gid = (material: string) => `m${uid}${material}`;

  const primary = t.primary;
  const strokes: Record<KitMaterial, string> = {
    metal: '#94A3B8', metalDark: '#475569', pad: '#0F172A', rubber: '#0F172A', plate: '#0F172A',
    accent: primary, accentSoft: primary, screen: '#0369A1', highlight: '#FFFFFF', ground: 'rgba(15,23,42,0.3)', white: '#FFFFFF',
  };
  const fillFor = (material?: KitMaterial): string => {
    if (!material) return 'none';
    return SOLID_FILLS[material] ?? `url(#${gid(material)})`;
  };

  const renderShape = (shape: KitShape, index: number): React.ReactNode => {
    const styled = shape as { f?: KitMaterial; st?: KitMaterial; sw?: number };
    const common = {
      fill: fillFor(styled.f),
      stroke: styled.st ? strokes[styled.st] : 'none',
      strokeWidth: styled.sw ?? 0,
      opacity: shape.o,
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
    };
    switch (shape.s) {
      case 'rect':
        return <Rect key={index} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r ?? 0} ry={shape.r ?? 0} transform={shape.tf} {...common} />;
      case 'circle':
        return <Circle key={index} cx={shape.cx} cy={shape.cy} r={shape.r} transform={shape.tf} {...common} />;
      case 'ellipse':
        return <Ellipse key={index} cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} transform={shape.tf} {...common} />;
      case 'path':
        return <Path key={index} d={shape.d} transform={shape.tf} {...common} />;
      case 'line':
        return <Line key={index} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} transform={shape.tf} fill="none" stroke={styled.st ? strokes[styled.st] : strokes.metalDark} strokeWidth={styled.sw ?? 1.6} strokeLinecap="round" opacity={shape.o} />;
      case 'polygon':
        return <Polygon key={index} points={shape.pts} transform={shape.tf} {...common} />;
      case 'group':
        return <G key={index} transform={shape.tf} opacity={shape.o}>{shape.items.map(renderShape)}</G>;
      default:
        return null;
    }
  };

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityRole="image" accessibilityLabel={label ?? item.name}>
      <Defs>
        <LinearGradient id={gid('metal')} x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0%" stopColor="#F8FAFC" /><Stop offset="55%" stopColor="#CBD5E1" /><Stop offset="100%" stopColor="#64748B" />
        </LinearGradient>
        <LinearGradient id={gid('metalDark')} x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0%" stopColor="#94A3B8" /><Stop offset="100%" stopColor="#334155" />
        </LinearGradient>
        <LinearGradient id={gid('pad')} x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0%" stopColor="#475569" /><Stop offset="100%" stopColor="#0F172A" />
        </LinearGradient>
        <LinearGradient id={gid('rubber')} x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0%" stopColor="#334155" /><Stop offset="100%" stopColor="#020617" />
        </LinearGradient>
        <LinearGradient id={gid('plate')} x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0%" stopColor="#64748B" /><Stop offset="45%" stopColor="#334155" /><Stop offset="100%" stopColor="#0F172A" />
        </LinearGradient>
        <LinearGradient id={gid('accent')} x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0%" stopColor={blend(primary, '#FFFFFF', 0.4)} /><Stop offset="55%" stopColor={primary} /><Stop offset="100%" stopColor={blend(primary, '#000000', 0.32)} />
        </LinearGradient>
        <LinearGradient id={gid('accentSoft')} x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0%" stopColor={blend(primary, '#FFFFFF', 0.82)} /><Stop offset="100%" stopColor={blend(primary, '#FFFFFF', 0.48)} />
        </LinearGradient>
        <LinearGradient id={gid('screen')} x1="0" y1="0" x2="0.4" y2="1">
          <Stop offset="0%" stopColor="#BAE6FD" /><Stop offset="55%" stopColor="#38BDF8" /><Stop offset="100%" stopColor="#0369A1" />
        </LinearGradient>
        <LinearGradient id={gid('bg')} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor={blend(t.surfaceVariant, primary, 0.1)} /><Stop offset="100%" stopColor={t.surfaceVariant} />
        </LinearGradient>
        <RadialGradient id={gid('glow')} cx="50%" cy="34%" r="55%">
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.5" /><Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      {flat ? null : <Rect x={1.25} y={1.25} width={61.5} height={61.5} rx={18} ry={18} fill={`url(#${gid('bg')})`} stroke={t.border} strokeWidth={1} />}
      {flat ? null : <Rect x={1.25} y={1.25} width={61.5} height={61.5} rx={18} ry={18} fill={`url(#${gid('glow')})`} />}
      {item.shapes.map(renderShape)}
    </Svg>
  );
}
