import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useTheme } from '@/providers';

export type AnatomyView = 'front' | 'back' | 'side';
export type BodySide = 'both' | 'left' | 'right';

interface ShapeSpec { slug: string; d: string; side?: 'left' | 'right' }
interface ViewSpec { silhouette: string[]; muscles: ShapeSpec[]; mirrored: ShapeSpec[] }

const AnimatedG = Animated.createAnimatedComponent(G);

const FRONT: ViewSpec = {
  silhouette: [
    'M120 12 C106 12 96 22 96 36 C96 50 106 60 120 60 C134 60 144 50 144 36 C144 22 134 12 120 12 Z',
    'M108 58 L132 58 L136 76 L104 76 Z',
    'M80 80 C94 72 108 70 120 70 C132 70 146 72 160 80 C168 96 168 120 162 140 L158 160 C160 186 158 210 154 230 L150 262 C140 268 132 268 124 264 L120 270 L116 264 C108 268 100 268 90 262 L86 230 C82 210 80 186 82 160 L78 140 C72 120 72 96 80 80 Z',
    'M80 82 C64 84 52 98 48 116 L38 178 C36 198 40 218 50 232 L68 226 C62 212 60 196 62 180 L74 128 Z',
    'M160 82 C176 84 188 98 192 116 L202 178 C204 198 200 218 190 232 L172 226 C178 212 180 196 178 180 L166 128 Z',
    'M78 262 C66 292 64 340 72 378 L82 438 C84 454 96 462 110 458 L112 400 C110 362 110 312 114 272 Z',
    'M162 262 C174 292 176 340 168 378 L158 438 C156 454 144 462 130 458 L128 400 C130 362 130 312 126 272 Z',
  ],
  muscles: [
    { slug: 'trapezio', side: 'left', d: 'M104 74 C94 78 84 84 78 92 L84 100 C92 94 102 90 112 88 L112 78 Z' },
    { slug: 'ombros', side: 'left', d: 'M80 88 C64 90 52 102 48 120 C46 134 54 144 68 146 C72 130 74 110 84 98 Z' },
    { slug: 'peitoral', side: 'left', d: 'M116 100 C104 96 88 100 80 112 C78 126 86 142 102 148 C112 150 116 142 116 130 Z' },
    { slug: 'biceps', side: 'left', d: 'M54 142 C48 158 48 178 54 194 C62 198 70 194 72 184 C70 168 68 154 66 144 C62 138 58 138 54 142 Z' },
    { slug: 'antebracos', side: 'left', d: 'M52 198 C46 214 48 232 56 246 C64 248 70 242 70 232 C68 220 66 208 64 198 Z' },
    { slug: 'abdomen', side: 'left', d: 'M118 154 L117 188 L102 188 L102 154 Z' },
    { slug: 'abdomen', side: 'left', d: 'M118 192 L117 216 L102 216 L100 192 Z' },
    { slug: 'abdomen', side: 'left', d: 'M100 146 C94 160 90 174 90 188 L96 188 C96 174 100 160 104 148 Z' },
    { slug: 'abdutores', side: 'left', d: 'M92 250 C84 260 84 272 90 280 L98 276 C94 266 96 258 100 252 Z' },
    { slug: 'quadriceps', side: 'left', d: 'M102 270 C88 286 82 322 86 360 C88 374 96 380 106 376 C112 356 112 322 112 290 Z' },
    { slug: 'adutores', side: 'left', d: 'M114 278 C110 296 110 314 114 330 L106 334 C102 316 102 296 104 278 Z' },
    { slug: 'panturrilhas', side: 'left', d: 'M84 384 C78 400 80 424 90 442 L100 438 C94 420 92 400 96 384 Z' },
  ],
  mirrored: [
    { slug: 'trapezio', d: 'M104 74 C94 78 84 84 78 92 L84 100 C92 94 102 90 112 88 L112 78 Z' },
    { slug: 'ombros', d: 'M80 88 C64 90 52 102 48 120 C46 134 54 144 68 146 C72 130 74 110 84 98 Z' },
    { slug: 'peitoral', d: 'M116 100 C104 96 88 100 80 112 C78 126 86 142 102 148 C112 150 116 142 116 130 Z' },
    { slug: 'biceps', d: 'M54 142 C48 158 48 178 54 194 C62 198 70 194 72 184 C70 168 68 154 66 144 C62 138 58 138 54 142 Z' },
    { slug: 'antebracos', d: 'M52 198 C46 214 48 232 56 246 C64 248 70 242 70 232 C68 220 66 208 64 198 Z' },
    { slug: 'abdomen', d: 'M118 154 L117 188 L102 188 L102 154 Z' },
    { slug: 'abdomen', d: 'M118 192 L117 216 L102 216 L100 192 Z' },
    { slug: 'abdomen', d: 'M100 146 C94 160 90 174 90 188 L96 188 C96 174 100 160 104 148 Z' },
    { slug: 'abdutores', d: 'M92 250 C84 260 84 272 90 280 L98 276 C94 266 96 258 100 252 Z' },
    { slug: 'quadriceps', d: 'M102 270 C88 286 82 322 86 360 C88 374 96 380 106 376 C112 356 112 322 112 290 Z' },
    { slug: 'adutores', d: 'M114 278 C110 296 110 314 114 330 L106 334 C102 316 102 296 104 278 Z' },
    { slug: 'panturrilhas', d: 'M84 384 C78 400 80 424 90 442 L100 438 C94 420 92 400 96 384 Z' },
  ],
};

const BACK: ViewSpec = {
  silhouette: FRONT.silhouette,
  muscles: [
    { slug: 'trapezio', side: 'left', d: 'M120 74 C102 76 86 84 80 96 C82 112 92 126 104 138 L120 166 Z' },
    { slug: 'ombros', side: 'left', d: 'M80 90 C64 92 52 104 48 122 C46 136 54 146 68 148 C72 132 74 112 84 100 Z' },
    { slug: 'costas', side: 'left', d: 'M84 124 C76 142 78 166 88 188 L102 200 C100 178 100 152 106 134 Z' },
    { slug: 'triceps', side: 'left', d: 'M54 142 C48 158 48 178 54 194 C62 198 70 194 72 184 C70 168 68 154 66 144 C62 138 58 138 54 142 Z' },
    { slug: 'antebracos', side: 'left', d: 'M52 198 C46 214 48 232 56 246 C64 248 70 242 70 232 C68 220 66 208 64 198 Z' },
    { slug: 'gluteos', side: 'left', d: 'M104 244 C92 246 84 256 84 268 C84 280 94 288 108 288 C114 288 118 282 118 272 L116 250 Z' },
    { slug: 'abdutores', side: 'left', d: 'M86 252 C80 262 82 274 88 282 L94 278 C90 268 92 260 96 254 Z' },
    { slug: 'posterior-coxa', side: 'left', d: 'M100 288 C88 304 86 336 92 362 C100 370 110 364 112 350 C114 326 112 302 110 290 Z' },
    { slug: 'panturrilhas', side: 'left', d: 'M92 372 C84 390 86 416 96 434 C104 438 112 432 114 420 C114 404 110 384 108 374 Z' },
  ],
  mirrored: [
    { slug: 'trapezio', d: 'M120 74 C102 76 86 84 80 96 C82 112 92 126 104 138 L120 166 Z' },
    { slug: 'ombros', d: 'M80 90 C64 92 52 104 48 122 C46 136 54 146 68 148 C72 132 74 112 84 100 Z' },
    { slug: 'costas', d: 'M84 124 C76 142 78 166 88 188 L102 200 C100 178 100 152 106 134 Z' },
    { slug: 'triceps', d: 'M54 142 C48 158 48 178 54 194 C62 198 70 194 72 184 C70 168 68 154 66 144 C62 138 58 138 54 142 Z' },
    { slug: 'antebracos', d: 'M52 198 C46 214 48 232 56 246 C64 248 70 242 70 232 C68 220 66 208 64 198 Z' },
    { slug: 'gluteos', d: 'M104 244 C92 246 84 256 84 268 C84 280 94 288 108 288 C114 288 118 282 118 272 L116 250 Z' },
    { slug: 'abdutores', d: 'M86 252 C80 262 82 274 88 282 L94 278 C90 268 92 260 96 254 Z' },
    { slug: 'posterior-coxa', d: 'M100 288 C88 304 86 336 92 362 C100 370 110 364 112 350 C114 326 112 302 110 290 Z' },
    { slug: 'panturrilhas', d: 'M92 372 C84 390 86 416 96 434 C104 438 112 432 114 420 C114 404 110 384 108 374 Z' },
  ],
};

const SIDE: ViewSpec = {
  silhouette: [
    'M124 12 C110 12 100 22 100 36 C100 50 110 60 124 60 C138 60 148 50 148 36 C148 22 138 12 124 12 Z',
    'M114 58 L136 58 L138 76 L112 76 Z',
    'M116 72 C100 80 92 100 94 124 C94 148 98 170 100 192 C100 216 108 242 116 264 L142 264 C148 238 148 208 144 178 C148 148 148 118 140 96 C136 84 130 76 122 72 Z',
    'M116 92 C104 92 96 104 96 120 C96 140 100 160 102 176 C108 178 114 170 114 158 C112 140 112 122 118 108 Z',
    'M104 176 C96 196 100 220 108 236 L120 230 C114 214 112 196 112 178 Z',
    'M114 262 C104 290 104 330 112 366 L122 436 C126 450 140 454 150 446 L148 392 C146 350 142 306 142 268 Z',
  ],
  muscles: [
    { slug: 'trapezio', d: 'M104 76 C112 76 124 82 132 92 L124 102 C116 94 108 90 100 88 Z' },
    { slug: 'ombros', d: 'M116 94 C104 96 98 110 100 124 C106 130 116 128 120 118 C122 108 122 100 116 94 Z' },
    { slug: 'peitoral', d: 'M130 102 C142 100 146 114 144 132 C140 144 130 146 126 138 C124 124 126 112 130 102 Z' },
    { slug: 'costas', d: 'M106 104 C96 124 94 154 100 180 C106 188 114 184 116 174 C114 152 116 130 120 112 Z' },
    { slug: 'biceps', d: 'M104 128 C96 142 98 162 104 176 C112 176 116 166 114 154 C112 142 112 132 110 126 Z' },
    { slug: 'triceps', d: 'M96 128 C88 144 90 164 96 180 C102 182 108 174 106 162 C104 150 106 138 102 128 Z' },
    { slug: 'antebracos', d: 'M98 182 C92 198 96 218 104 232 C112 232 116 222 112 210 C108 198 106 190 104 180 Z' },
    { slug: 'abdomen', d: 'M124 142 C122 160 122 184 126 202 C132 208 138 202 138 190 C138 172 138 154 134 142 Z' },
    { slug: 'gluteos', d: 'M112 246 C104 252 102 268 110 278 C122 284 134 276 134 262 C132 252 122 244 112 246 Z' },
    { slug: 'abdutores', d: 'M112 250 C100 256 96 266 102 276 C108 272 112 266 116 258 Z' },
    { slug: 'quadriceps', d: 'M118 270 C114 292 116 324 124 350 C134 354 142 344 142 326 C142 302 138 282 132 268 Z' },
    { slug: 'posterior-coxa', d: 'M108 270 C100 290 102 322 110 348 C118 350 124 340 122 322 C120 302 118 284 116 270 Z' },
    { slug: 'panturrilhas', d: 'M116 364 C110 384 112 410 122 428 C130 426 136 414 134 398 C132 382 128 372 124 362 Z' },
  ],
  mirrored: [],
};

const VIEWS: Record<AnatomyView, ViewSpec> = { front: FRONT, back: BACK, side: SIDE };

export function AnatomyMap({ view, selectedSlug, side, onSelect, height = 330 }: { view: AnatomyView; selectedSlug: string | null; side: BodySide; onSelect: (slug: string, tappedSide?: 'left' | 'right') => void; height?: number }) {
  const { tokens: t } = useTheme();
  const pulse = useRef(new Animated.Value(0.35)).current;
  const spec = VIEWS[view];

  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.85, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.35, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  // Na vista frontal o corpo está de frente para quem olha: o lado esquerdo da tela
  // corresponde ao lado direito anatômico do corpo (e vice-versa). Na vista posterior
  // e na lateral, o lado desenhado coincide com o lado anatômico.
  const anatomicalSide = (drawn?: 'left' | 'right'): 'left' | 'right' | undefined => {
    if (!drawn || view === 'side') return drawn;
    if (view === 'front') return drawn === 'left' ? 'right' : 'left';
    return drawn;
  };

  const isActive = (slug: string, shapeSide?: 'left' | 'right') => {
    if (!selectedSlug || slug !== selectedSlug) return false;
    if (view === 'side' || !shapeSide || side === 'both') return true;
    return shapeSide === side;
  };

  const renderMuscle = (m: ShapeSpec, drawnSide: 'left' | 'right' | undefined, key: string) => {
    const shapeSide = anatomicalSide(drawnSide);
    const active = isActive(m.slug, shapeSide);
    const select = () => onSelect(m.slug, shapeSide);
    return (
      <G key={key}>
        {active ? <AnimatedG opacity={pulse} pointerEvents="none"><Path d={m.d} fill="none" stroke={t.primary} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" /></AnimatedG> : null}
        <Path d={m.d} fill={active ? t.primary : t.surfaceVariant} stroke={active ? t.onPrimary : t.border} strokeWidth={active ? 1.3 : 1} opacity={active ? 1 : 0.92} onPress={select} />
        <Path d={m.d} fill="transparent" stroke="transparent" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" onPress={select} />
      </G>
    );
  };

  const leftShapes = useMemo(() => spec.muscles.filter((m) => !m.side || m.side === 'left'), [spec]);
  const rightShapes = useMemo(() => spec.mirrored.map((m) => ({ ...m, side: 'right' as const })), [spec]);

  return (
    <Svg width="100%" height={height} viewBox="0 0 240 470" accessibilityLabel={`Mapa anatômico ${view === 'front' ? 'frontal' : view === 'back' ? 'posterior' : 'lateral'}`}>
      {spec.silhouette.map((d, i) => <Path key={`s${i}`} d={d} fill={t.surfaceElevated} stroke={t.border} strokeWidth={1.2} />)}
      <G>{leftShapes.map((m, i) => renderMuscle(m, view === 'side' ? undefined : 'left', `l${i}`))}</G>
      {view !== 'side' ? <G transform="translate(240,0) scale(-1,1)">{rightShapes.map((m, i) => renderMuscle(m, 'right', `r${i}`))}</G> : null}
      <Rect x={109} y={56} width={22} height={18} rx={8} fill={t.surfaceElevated} stroke={t.border} strokeWidth={1} pointerEvents="none" />
      <Circle cx={120} cy={36} r={23} fill="none" stroke={t.border} strokeWidth={1} pointerEvents="none" />
    </Svg>
  );
}
