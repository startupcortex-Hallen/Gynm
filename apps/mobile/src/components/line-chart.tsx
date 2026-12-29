import React, { useMemo } from 'react';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { useTheme } from '@/providers';
import { formatDate } from '@vetor/core';

export interface LineChartPoint { date: string; value: number; }

interface LineChartProps {
  points: LineChartPoint[];
  color?: string;
  unit?: string;
  digits?: number;
  height?: number;
  accessibilityLabel?: string;
}

function formatValue(value: number, digits: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function LineChart({ points, color, unit = '', digits = 1, height = 180, accessibilityLabel }: LineChartProps) {
  const { tokens: t } = useTheme();
  const stroke = color ?? t.primary;
  const width = 320;
  const pad = { top: 16, right: 14, bottom: 28, left: 40 };
  const chart = useMemo(() => {
    const values = points.map((p) => p.value);
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const span = rawMax - rawMin;
    const padValue = span === 0 ? Math.max(1, Math.abs(rawMax) * 0.02) : span * 0.14;
    const min = rawMin - padValue;
    const max = rawMax + padValue;
    const innerW = width - pad.left - pad.right;
    const innerH = height - pad.top - pad.bottom;
    const coords = points.map((point, index) => {
      const x = points.length === 1 ? pad.left + innerW / 2 : pad.left + (index / (points.length - 1)) * innerW;
      const y = pad.top + innerH - ((point.value - min) / (max - min || 1)) * innerH;
      return { x, y, ...point };
    });
    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const areaPath = coords.length ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + innerH).toFixed(1)} L${coords[0].x.toFixed(1)} ${(pad.top + innerH).toFixed(1)} Z` : '';
    return { coords, linePath, areaPath, min, max, innerH };
  }, [points, height]);

  if (!points.length) return null;
  const mid = (chart.min + chart.max) / 2;
  const gridYs = [chart.min, mid, chart.max].map((value) => pad.top + chart.innerH - ((value - chart.min) / (chart.max - chart.min || 1)) * chart.innerH);
  const first = points[0];
  const last = points[points.length - 1];
  const midIndex = Math.floor((points.length - 1) / 2);

  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessibilityLabel={accessibilityLabel}>
      <Defs>
        <LinearGradient id="evolutionArea" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={stroke} stopOpacity={0.28} />
          <Stop offset="100%" stopColor={stroke} stopOpacity={0.02} />
        </LinearGradient>
      </Defs>
      {gridYs.map((y, i) => (
        <Line key={`g${i}`} x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke={t.divider} strokeWidth={1} strokeDasharray={i === 2 ? undefined : '3 4'} />
      ))}
      {[chart.max, mid, chart.min].map((value, i) => (
        <SvgText key={`y${i}`} x={pad.left - 6} y={gridYs[i] + 3} fontSize={9.5} fill={t.textMuted} textAnchor="end">{formatValue(value, digits)}</SvgText>
      ))}
      {points.length > 1 ? <Path d={chart.areaPath} fill="url(#evolutionArea)" /> : null}
      {points.length > 1 ? <Path d={chart.linePath} fill="none" stroke={stroke} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {chart.coords.map((c, i) => (
        <Circle key={`p${i}`} cx={c.x} cy={c.y} r={i === chart.coords.length - 1 ? 4.2 : 3} fill={stroke} stroke={t.surface} strokeWidth={1.6} />
      ))}
      <SvgText x={chart.coords[0].x} y={height - 8} fontSize={9.5} fill={t.textMuted} textAnchor={points.length === 1 ? 'middle' : 'start'}>{formatDate(first.date, { day: '2-digit', month: '2-digit', year: '2-digit' })}</SvgText>
      {points.length > 2 ? <SvgText x={chart.coords[midIndex].x} y={height - 8} fontSize={9.5} fill={t.textMuted} textAnchor="middle">{formatDate(points[midIndex].date, { day: '2-digit', month: '2-digit' })}</SvgText> : null}
      {points.length > 1 ? <SvgText x={chart.coords[chart.coords.length - 1].x} y={height - 8} fontSize={9.5} fill={t.textMuted} textAnchor="end">{formatDate(last.date, { day: '2-digit', month: '2-digit', year: '2-digit' })}</SvgText> : null}
      {unit ? <SvgText x={pad.left} y={11} fontSize={9} fill={t.textMuted}>{unit}</SvgText> : null}
    </Svg>
  );
}
