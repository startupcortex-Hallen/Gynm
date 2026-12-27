export type EquipmentKitCategoryId =
  | 'peito' | 'costas' | 'ombros' | 'biceps' | 'triceps' | 'pernas' | 'gluteos' | 'core' | 'cardio' | 'livres' | 'funcional';

export const EQUIPMENT_KIT_CATEGORIES: ReadonlyArray<{ id: EquipmentKitCategoryId; label: string }> = [
  { id: 'peito', label: 'Peito' },
  { id: 'costas', label: 'Costas' },
  { id: 'ombros', label: 'Ombros' },
  { id: 'biceps', label: 'Bíceps' },
  { id: 'triceps', label: 'Tríceps' },
  { id: 'pernas', label: 'Pernas' },
  { id: 'gluteos', label: 'Glúteos' },
  { id: 'core', label: 'Abdômen e core' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'livres', label: 'Peso livre' },
  { id: 'funcional', label: 'Funcional e acessórios' },
];

export type KitMaterial = 'metal' | 'metalDark' | 'pad' | 'rubber' | 'plate' | 'accent' | 'accentSoft' | 'screen' | 'highlight' | 'ground' | 'white';

interface KitStyle { f?: KitMaterial; st?: KitMaterial; sw?: number; o?: number; tf?: string; }

export type KitShape =
  | (KitStyle & { s: 'rect'; x: number; y: number; w: number; h: number; r?: number })
  | (KitStyle & { s: 'circle'; cx: number; cy: number; r: number })
  | (KitStyle & { s: 'ellipse'; cx: number; cy: number; rx: number; ry: number })
  | (KitStyle & { s: 'path'; d: string })
  | (KitStyle & { s: 'line'; x1: number; y1: number; x2: number; y2: number })
  | (KitStyle & { s: 'polygon'; pts: string })
  | { s: 'group'; tf?: string; o?: number; items: KitShape[] };

const R = (x: number, y: number, w: number, h: number, f?: KitMaterial, r = 1.5, extra: KitStyle = {}): KitShape => ({ s: 'rect', x, y, w, h, r, f, ...extra });
const C = (cx: number, cy: number, r: number, f?: KitMaterial, extra: KitStyle = {}): KitShape => ({ s: 'circle', cx, cy, r, f, ...extra });
const E = (cx: number, cy: number, rx: number, ry: number, f?: KitMaterial, extra: KitStyle = {}): KitShape => ({ s: 'ellipse', cx, cy, rx, ry, f, ...extra });
const P = (d: string, f?: KitMaterial, extra: KitStyle = {}): KitShape => ({ s: 'path', d, f, ...extra });
const L = (x1: number, y1: number, x2: number, y2: number, st: KitMaterial = 'metalDark', sw = 1.6, extra: KitStyle = {}): KitShape => ({ s: 'line', x1, y1, x2, y2, st, sw, ...extra });
const Y = (pts: string, f: KitMaterial, extra: KitStyle = {}): KitShape => ({ s: 'polygon', pts, f, ...extra });
const G = (tf: string, items: KitShape[], extra: { o?: number } = {}): KitShape => ({ s: 'group', tf, items, ...extra });

const ground = (rx = 23, ry = 4): KitShape => E(32, 57.5, rx, ry, 'ground', { o: 0.5 });
const base = (x = 8, w = 48): KitShape[] => [ground(), R(x, 50, w, 3.6, 'metalDark', 1.8)];
const seat = (x: number, y: number, w: number, h: number, color: KitMaterial = 'accentSoft'): KitShape[] => [
  R(x, y, w, h, color, 2.4),
  R(x + 1.5, y + 1, Math.max(2, w - 3), 1.1, 'highlight', 0.6, { o: 0.45 }),
];
const backrest = (x: number, y: number, w: number, h: number, tf?: string): KitShape => R(x, y, w, h, 'pad', 2.4, tf ? { tf } : {});

function stack(x = 44, y = 16, w = 12, h = 34): KitShape[] {
  const plates: KitShape[] = [];
  const zone = h - 13;
  const step = zone / 6;
  for (let i = 0; i < 6; i += 1) plates.push(R(x + 1.8, y + 8 + i * step, w - 3.6, step - 1.3, 'plate', 0.9, { o: 0.96 }));
  return [
    R(x, y, w, h, 'metal', 3),
    R(x + 1.8, y + 2.5, w - 3.6, h - 5, 'rubber', 2),
    ...plates,
    R(x + 1.1, y + 3.2, 1.5, h - 7.5, 'highlight', 0.7, { o: 0.55 }),
    R(x + w - 2.6, y + 3.2, 1.3, h - 7.5, 'metalDark', 0.6, { o: 0.75 }),
    L(x + w / 2, y, x + w / 2, y - 5, 'metalDark', 1.6),
    C(x + w / 2, y - 6, 2.3, 'accentSoft'),
  ];
}

function platePair(cx: number, cy: number, big: number, small: number): KitShape[] {
  return [
    C(cx, cy, big, 'plate'), C(cx, cy, big, undefined, { st: 'metalDark', sw: 1.2 }),
    C(cx, cy, small, 'accent'), C(cx, cy, Math.max(1.1, small * 0.45), 'rubber'),
  ];
}

function barbellLoader(y = 22, plateBig = 6.5, plateSmall = 2.4): KitShape[] {
  return [
    R(4, y, 56, 2.8, 'metal', 1.4),
    ...platePair(9, y + 1.4, plateBig, plateSmall),
    ...platePair(55, y + 1.4, plateBig, plateSmall),
    R(2.5, y - 0.4, 3, 3.6, 'metalDark', 1.1), R(58.5, y - 0.4, 3, 3.6, 'metalDark', 1.1),
  ];
}

const machineBase = () => [...base()];
const tower = () => stack(44, 16, 12, 34);
const tallTower = () => stack(45, 8, 11, 42);

function chestPress(): KitShape[] {
  return [
    ...machineBase(), ...tower(),
    backrest(34, 28, 7, 18), ...seat(24, 44, 15, 6),
    L(27, 42, 17, 36, 'metal', 3), C(27, 43, 2.2, 'metalDark'), C(17, 36, 2.2, 'metalDark'),
    R(11, 30, 6, 11, 'accent', 2.6), R(12.5, 26, 3, 5, 'metalDark', 1.5), R(12, 31.5, 1.6, 8, 'highlight', 0.8, { o: 0.35 }),
  ];
}

function shoulderPress(): KitShape[] {
  return [
    ...machineBase(), ...tower(),
    backrest(34, 26, 7, 20), ...seat(24, 44, 15, 6),
    L(27, 40, 17, 24, 'metal', 3), C(27, 41, 2.2, 'metalDark'), C(17, 24, 2.2, 'metalDark'),
    R(10, 15, 6, 10, 'accent', 2.6), R(11.5, 25, 3, 6, 'metalDark', 1.5), R(11, 16.5, 1.6, 7, 'highlight', 0.8, { o: 0.35 }),
  ];
}

function pecDeck(): KitShape[] {
  return [
    ...machineBase(), ...stack(45, 16, 11, 34),
    backrest(35, 28, 7, 20), ...seat(25, 44, 14, 6), C(28, 38, 2.4, 'metalDark'),
    L(28, 36, 18, 24, 'metal', 2.8), R(8, 17, 6, 12, 'accent', 2.8, { tf: 'rotate(-24 11 23)' }),
    L(28, 41, 18, 45, 'metal', 2.8), R(8, 40, 6, 11, 'accent', 2.8, { tf: 'rotate(18 11 45)' }),
    R(9.5, 18.5, 1.5, 8, 'highlight', 0.7, { o: 0.35, tf: 'rotate(-24 11 23)' }),
  ];
}

function latPulldown(): KitShape[] {
  return [
    ...machineBase(), ...tallTower(),
    L(50.5, 8, 20, 8, 'metalDark', 3), C(50.5, 8, 2.4, 'metal'), C(20, 8, 2.4, 'metal'),
    L(24, 10.4, 24, 22, 'metalDark', 1.6),
    R(12, 22, 24, 3.2, 'accent', 1.6), R(10, 22, 3, 7, 'metalDark', 1.2), R(35, 22, 3, 7, 'metalDark', 1.2),
    R(13, 23, 22, 1, 'highlight', 0.5, { o: 0.4 }),
    ...seat(25, 44, 15, 6), R(20, 38, 9, 4.4, 'pad', 2.2), L(38, 42, 38, 50, 'metalDark', 1.8),
  ];
}

function rowMachine(): KitShape[] {
  return [
    ...machineBase(), ...stack(45, 16, 11, 34),
    ...seat(26, 44, 15, 6), R(16, 30, 7, 16, 'pad', 2.6, { tf: 'rotate(-10 19 38)' }),
    R(17.5, 31.5, 1.4, 12, 'highlight', 0.7, { o: 0.35, tf: 'rotate(-10 19 38)' }),
    L(45, 36, 27, 34, 'metal', 2.8), C(27, 34, 2.2, 'metalDark'),
    R(11, 31.5, 11, 3.2, 'accent', 1.6), R(10, 28, 3, 8, 'metalDark', 1.3), R(22, 28, 3, 8, 'metalDark', 1.3),
  ];
}

function cableRow(): KitShape[] {
  return [
    ...machineBase(), ...seat(26, 42, 14, 6), R(37, 46, 11, 4.6, 'accentSoft', 1.6),
    R(44, 46, 4, 6, 'metalDark', 1.4), C(48, 42, 6, 'metal'), C(48, 42, 2.6, 'accent'), C(48, 42, 1, 'rubber'),
    P('M48 36 L26 33', undefined, { st: 'metalDark', sw: 1.8 }),
    R(14, 30, 11, 5.2, 'accent', 2.2), R(14.8, 31.4, 8, 1.3, 'highlight', 0.6, { o: 0.35 }),
    R(34, 30, 5, 14, 'pad', 2.4, { tf: 'rotate(10 36 37)' }),
  ];
}

function pulloverMachine(): KitShape[] {
  return [
    ...machineBase(), ...stack(45, 18, 11, 32),
    ...seat(26, 44, 14, 6), backrest(34, 30, 6, 16),
    L(25, 39, 12, 24, 'metal', 3), C(25, 39, 2.6, 'metalDark'), C(12, 24, 2.4, 'metalDark'),
    R(5, 16, 12, 8, 'pad', 3.2, { tf: 'rotate(-24 11 20)' }), R(6.6, 17.2, 8, 1.4, 'highlight', 0.7, { o: 0.35, tf: 'rotate(-24 11 20)' }),
  ];
}

function pullupBar(): KitShape[] {
  return [
    ground(22),
    R(12, 10, 4, 42, 'metal', 2), R(48, 10, 4, 42, 'metal', 2),
    R(12, 10, 40, 3.6, 'metalDark', 1.8), R(10, 48, 44, 4, 'metalDark', 1.8),
    R(6, 20, 52, 3.2, 'accent', 1.6), R(7, 21, 50, 1, 'highlight', 0.5, { o: 0.35 }),
    R(6, 20, 4, 6, 'metalDark', 1.2), R(54, 20, 4, 6, 'metalDark', 1.2), R(20, 20, 3, 6, 'metalDark', 1.2), R(41, 20, 3, 6, 'metalDark', 1.2),
    R(13.4, 12, 1.2, 34, 'highlight', 0.6, { o: 0.4 }), R(49.4, 12, 1.2, 34, 'highlight', 0.6, { o: 0.4 }),
  ];
}

function lateralRaise(): KitShape[] {
  return [
    ...machineBase(), ...stack(45, 14, 11, 36),
    ...seat(27, 44, 13, 6), backrest(32, 28, 6, 17),
    L(28, 34, 18, 34, 'metal', 2.6), C(28, 35, 2.2, 'metalDark'),
    R(13, 30, 5, 12, 'pad', 2.4, { tf: 'rotate(14 15 36)' }), R(38, 30, 5, 12, 'pad', 2.4, { tf: 'rotate(-14 40 36)' }),
    R(14.2, 31, 1.3, 9, 'highlight', 0.6, { o: 0.32, tf: 'rotate(14 15 36)' }),
  ];
}

function bicepsCurl(): KitShape[] {
  return [
    ...machineBase(), ...stack(45, 18, 11, 32),
    ...seat(27, 44, 14, 6),
    R(15, 33, 13, 6, 'pad', 2.6, { tf: 'rotate(-30 21 36)' }), R(16.4, 34.2, 9, 1.2, 'highlight', 0.6, { o: 0.35, tf: 'rotate(-30 21 36)' }),
    C(15, 47, 4.6, 'accent'), C(15, 47, 2, 'metalDark'), C(15, 47, 1, 'highlight', { o: 0.4 }),
    L(23, 44, 15, 47, 'metal', 2.8), R(34, 32, 5, 12, 'pad', 2.2),
  ];
}

function scottBench(): KitShape[] {
  return [
    ground(21), R(14, 48, 36, 4, 'metalDark', 2), R(31, 22, 4, 26, 'metal', 2),
    ...seat(30, 42, 16, 6),
    R(12, 21, 26, 6.5, 'pad', 3, { tf: 'rotate(-28 25 24)' }), R(14, 22.4, 21, 1.3, 'highlight', 0.6, { o: 0.35, tf: 'rotate(-28 25 24)' }),
    R(7, 13, 22, 2.6, 'metal', 1.3, { tf: 'rotate(-28 18 14)' }), ...platePair(7.5, 15.6, 3.8, 1.4), ...platePair(29, 4, 3.8, 1.4),
  ];
}

function tricepsPushdown(): KitShape[] {
  return [
    ...machineBase(), ...tallTower(),
    L(50.5, 8, 34, 8, 'metalDark', 3), C(34, 11, 3, 'metal'), C(34, 11, 1.3, 'accent'),
    L(34, 14, 34, 32, 'metalDark', 1.6),
    R(22, 32, 24, 3.2, 'accent', 1.6), R(20, 32, 3, 7, 'metalDark', 1.2), R(45, 32, 3, 7, 'metalDark', 1.2),
    R(23, 33, 22, 1, 'highlight', 0.5, { o: 0.4 }),
    R(22, 42, 5, 4, 'pad', 2), R(27, 42, 5, 4, 'pad', 2),
  ];
}

function dipStation(): KitShape[] {
  return [
    ground(22),
    R(12, 12, 4, 40, 'metal', 2), R(48, 12, 4, 40, 'metal', 2),
    R(12, 12, 40, 3.6, 'metalDark', 1.8), R(10, 48, 44, 4, 'metalDark', 1.8),
    R(25, 12, 14, 6, 'pad', 2.6),
    R(5, 25, 22, 3.4, 'accent', 1.7), R(37, 25, 22, 3.4, 'accent', 1.7),
    R(6, 26, 20, 1, 'highlight', 0.5, { o: 0.35 }), R(38, 26, 20, 1, 'highlight', 0.5, { o: 0.35 }),
    R(12.6, 14, 1.2, 32, 'highlight', 0.6, { o: 0.4 }),
  ];
}

function legPress(): KitShape[] {
  return [
    ...machineBase(),
    G('rotate(-32 28 26)', [
      R(16, 24, 30, 4, 'metal', 2), R(11, 8, 24, 9, 'accent', 3),
      R(13, 9.4, 20, 1.4, 'highlight', 0.7, { o: 0.4 }), R(21, 19, 18, 4, 'metalDark', 1.8),
    ]),
    ...seat(33, 42, 14, 6),
    R(40, 30, 8, 16, 'pad', 2.4, { tf: 'rotate(-24 44 38)' }),
    L(44, 46, 50, 50, 'metal', 2.6), R(46, 28, 10, 10, 'pad', 2.6, { tf: 'rotate(-24 51 33)' }),
  ];
}

function hackSquat(): KitShape[] {
  return [
    ...machineBase(),
    G('rotate(-20 30 32)', [R(14, 28, 34, 5, 'metal', 2.2), R(11, 45, 24, 7, 'accent', 2.5), R(13, 46.4, 20, 1.2, 'highlight', 0.6, { o: 0.35 })]),
    R(33, 18, 8, 24, 'pad', 3, { tf: 'rotate(-20 37 30)' }),
    R(23, 12, 17, 5, 'accentSoft', 2.4, { tf: 'rotate(-20 31 14)' }),
    R(40, 44, 8, 5, 'metalDark', 1.6), R(22, 14, 1.5, 12, 'highlight', 0.7, { o: 0.35, tf: 'rotate(-20 37 30)' }),
  ];
}

function smithMachine(): KitShape[] {
  return [
    ...machineBase(),
    R(12, 10, 4, 42, 'metal', 2), R(48, 10, 4, 42, 'metal', 2), R(12, 10, 40, 3.6, 'metalDark', 1.8),
    ...barbellLoader(20, 5.5, 2),
    ...seat(24, 42, 18, 5, 'accentSoft'), R(28, 29, 11, 5, 'pad', 2.2, { tf: 'rotate(-14 33 31)' }),
    R(30, 47, 3, 5, 'metalDark', 1.2), R(42, 47, 3, 5, 'metalDark', 1.2),
    R(13.3, 12, 1.2, 34, 'highlight', 0.6, { o: 0.4 }),
  ];
}

function squatRack(): KitShape[] {
  return [
    ground(24),
    R(12, 10, 4, 42, 'metal', 2), R(48, 10, 4, 42, 'metal', 2), R(12, 10, 40, 3.6, 'metalDark', 1.8), R(10, 48, 44, 4, 'metalDark', 1.8),
    ...barbellLoader(21, 6.5, 2.4),
    R(12, 27, 5, 4, 'accent', 1.4), R(47, 27, 5, 4, 'accent', 1.4),
    R(13.3, 12, 1.2, 34, 'highlight', 0.6, { o: 0.4 }), R(49.3, 12, 1.2, 34, 'highlight', 0.6, { o: 0.4 }),
  ];
}

function legExtension(): KitShape[] {
  return [
    ...machineBase(), ...stack(46, 16, 10, 34),
    ...seat(24, 42, 16, 5.5), backrest(33, 24, 6, 19),
    C(25, 47.5, 3, 'metalDark'), L(25, 47.5, 13, 52, 'metalDark', 3.2),
    R(5, 48, 9, 6.5, 'pad', 3.2), R(6.4, 49.2, 6, 1.2, 'highlight', 0.6, { o: 0.35 }),
  ];
}

function legCurl(): KitShape[] {
  return [
    ...machineBase(), ...stack(46, 16, 10, 34),
    ...seat(11, 40, 31, 5.5),
    R(13, 42, 4, 8, 'metalDark', 1.4), R(39, 42, 4, 8, 'metalDark', 1.4),
    C(21, 46, 2.8, 'metalDark'), L(21, 46, 12, 51, 'metalDark', 3), R(5, 47, 8, 6, 'pad', 3),
  ];
}

function calfRaise(): KitShape[] {
  return [
    ...machineBase(), ...stack(46, 14, 10, 36),
    R(9, 46, 23, 5, 'accent', 2.4), R(11, 47.2, 19, 1.1, 'highlight', 0.6, { o: 0.38 }),
    G('rotate(-14 26 30)', [R(20, 22, 14, 18, 'pad', 3), R(17, 15, 19, 5, 'accentSoft', 2.4), R(21.5, 24, 1.6, 13, 'highlight', 0.7, { o: 0.35 })]),
    L(28, 46, 32, 50, 'metalDark', 2.2),
  ];
}

function hipAbductor(): KitShape[] {
  return [
    ...machineBase(),
    ...seat(27, 42, 14, 6), backrest(31, 26, 6, 17),
    L(21, 48, 13, 44, 'metal', 3), R(5, 39, 9, 6, 'pad', 3, { tf: 'rotate(24 9 42)' }),
    L(43, 48, 51, 44, 'metal', 3), R(50, 39, 9, 6, 'pad', 3, { tf: 'rotate(-24 54 42)' }),
    R(6.5, 40, 6.5, 1.2, 'highlight', 0.6, { o: 0.35, tf: 'rotate(24 9 42)' }), R(51, 40, 6.5, 1.2, 'highlight', 0.6, { o: 0.35, tf: 'rotate(-24 54 42)' }),
    C(27, 48, 2.4, 'metalDark'),
  ];
}

function hipAdductor(): KitShape[] {
  return [
    ...machineBase(),
    ...seat(27, 42, 14, 6), backrest(31, 26, 6, 17),
    L(23, 48, 15, 45, 'metal', 3), R(8, 41, 9, 6, 'pad', 3, { tf: 'rotate(-22 12 44)' }),
    L(41, 48, 49, 45, 'metal', 3), R(47, 41, 9, 6, 'pad', 3, { tf: 'rotate(22 51 44)' }),
    C(32, 48, 2.4, 'metalDark'),
  ];
}

function gluteMachine(): KitShape[] {
  return [
    ...machineBase(), ...stack(46, 16, 10, 34),
    R(21, 34, 14, 6, 'pad', 3, { tf: 'rotate(-24 28 37)' }),
    R(13, 27, 10, 5, 'accentSoft', 2.4, { tf: 'rotate(-24 18 29)' }),
    R(7, 45, 9, 7, 'pad', 3.2), C(35, 46, 2.6, 'metalDark'), L(35, 46, 24, 38, 'metal', 2.8),
    R(22.4, 35.2, 10, 1.2, 'highlight', 0.6, { o: 0.35, tf: 'rotate(-24 28 37)' }),
  ];
}

function abMachine(): KitShape[] {
  return [
    ...machineBase(), ...stack(46, 18, 10, 32),
    ...seat(27, 44, 14, 5.5), R(29, 28, 6, 15, 'pad', 2.2),
    L(50, 13, 26, 18, 'metal', 2.8), C(26, 18, 2.6, 'metalDark'),
    R(13, 15, 14, 6, 'pad', 2.8, { tf: 'rotate(-16 20 18)' }), R(14.6, 16.2, 10, 1.2, 'highlight', 0.6, { o: 0.35, tf: 'rotate(-16 20 18)' }),
  ];
}

function treadmill(): KitShape[] {
  return [
    ground(25),
    R(4, 48, 56, 6, 'metalDark', 2.6), R(7, 43.5, 50, 5, 'rubber', 2.2), R(9, 44.7, 46, 1.2, 'highlight', 0.5, { o: 0.22 }),
    R(44, 14, 4, 31, 'metal', 2), R(44.6, 16, 1.2, 27, 'highlight', 0.6, { o: 0.4 }),
    P('M46 22 L37 22 L37 26', undefined, { st: 'metalDark', sw: 2.2 }),
    R(37, 7, 19, 12, 'metal', 3), R(40, 9.6, 13, 6, 'screen', 1.2), R(41, 10.6, 11, 1.2, 'highlight', 0.5, { o: 0.35 }),
    C(52, 20, 1.6, 'accent'), R(10, 54, 5, 3, 'metalDark', 1), R(46, 54, 5, 3, 'metalDark', 1),
  ];
}

function bike(): KitShape[] {
  return [
    ground(23), R(8, 52, 48, 3.4, 'metalDark', 1.7),
    C(16, 40, 11, 'metal'), C(16, 40, 5, 'accent'), C(16, 40, 1.6, 'metalDark'),
    P('M13 34 C14 30 18 29 21 31', undefined, { st: 'highlight', sw: 1.6, o: 0.5 }),
    L(16, 40, 30, 22, 'metalDark', 3.4), L(30, 22, 44, 28, 'metal', 3.4), L(44, 28, 43, 50, 'metalDark', 3.4),
    L(30, 22, 28, 16, 'metalDark', 2.6), R(20, 11, 16, 5, 'pad', 2.4), R(21.5, 12, 13, 1, 'highlight', 0.5, { o: 0.35 }),
    L(44, 28, 49, 14, 'metalDark', 3), R(43, 10, 13, 4, 'accent', 2), R(44, 11, 11, 1, 'highlight', 0.5, { o: 0.35 }),
    R(36, 48, 12, 3.4, 'metalDark', 1.7), C(16, 40, 11, undefined, { st: 'metalDark', sw: 1.4 }),
  ];
}

function elliptical(): KitShape[] {
  return [
    ground(25), R(8, 50, 50, 3.4, 'metalDark', 1.7),
    C(48, 42, 9, 'metal'), C(48, 42, 4, 'accent'), C(48, 42, 1.4, 'metalDark'),
    R(43, 12, 4.5, 30, 'metal', 2.2),
    R(12, 43, 26, 3.6, 'rubber', 1.8, { tf: 'rotate(-10 25 45)' }), R(20, 37, 25, 3.6, 'rubber', 1.8, { tf: 'rotate(-10 32 39)' }),
    L(16, 43, 22, 16, 'metal', 2.8), L(26, 39, 32, 14, 'metal', 2.8),
    L(22, 16, 32, 12, 'accent', 2.4), L(32, 14, 42, 10, 'accent', 2.4),
    C(42, 10, 2.2, 'metalDark'), C(22, 16, 2, 'metalDark'),
    R(11, 42, 9, 2.2, 'highlight', 0.9, { o: 0.3, tf: 'rotate(-10 25 45)' }),
  ];
}

function stairClimber(): KitShape[] {
  return [
    ground(23),
    R(20, 12, 24, 40, 'metal', 3), R(22, 14, 20, 36, 'rubber', 2),
    R(25, 20, 16, 4.4, 'accentSoft', 1.4), R(23, 28, 18, 4.4, 'accentSoft', 1.4), R(23, 36, 18, 4.4, 'accentSoft', 1.4), R(25, 44, 16, 4.4, 'accent', 1.4),
    L(15, 52, 15, 20, 'metalDark', 2.6), L(49, 52, 49, 16, 'metalDark', 2.6),
    P('M15 20 Q32 10 49 16', undefined, { st: 'metalDark', sw: 2.6 }),
    R(28, 7, 9, 5, 'screen', 1.2), R(10, 51, 8, 3, 'metalDark', 1.2), R(46, 51, 8, 3, 'metalDark', 1.2),
    R(21.4, 14, 1.2, 35, 'highlight', 0.6, { o: 0.4 }),
  ];
}

function rower(): KitShape[] {
  return [
    ground(25), R(4, 50, 56, 4, 'metalDark', 2), R(8, 45, 48, 3, 'metal', 1.5),
    C(12, 34, 9.5, 'metal'), C(12, 34, 4.4, 'accent'), C(12, 34, 1.5, 'metalDark'),
    P('M8 28 C10 24 15 24 18 27', undefined, { st: 'highlight', sw: 1.6, o: 0.5 }),
    L(12, 34, 26, 44, 'metalDark', 2.8), ...seat(28, 35, 11, 5, 'accentSoft'),
    L(30, 32, 46, 22, 'metalDark', 1.6), R(45, 19, 9, 3.2, 'accent', 1.6),
    R(20, 47, 4, 5, 'metalDark', 1.2), R(46, 47, 4, 5, 'metalDark', 1.2),
  ];
}

function airBike(): KitShape[] {
  return [
    ground(25), R(8, 52, 48, 3.4, 'metalDark', 1.7),
    C(15, 36, 11, 'metal'), C(15, 36, 3.2, 'accent'), L(9, 30, 21, 42, 'metalDark', 1.4), L(21, 30, 9, 42, 'metalDark', 1.4),
    C(49, 40, 9, 'metal'), C(49, 40, 2.8, 'accent'), L(44, 35, 54, 45, 'metalDark', 1.2), L(54, 35, 44, 45, 'metalDark', 1.2),
    L(15, 36, 28, 24, 'metalDark', 3), L(28, 24, 48, 30, 'metal', 3), L(48, 30, 49, 40, 'metalDark', 3),
    L(28, 24, 27, 15, 'metalDark', 2.6), ...seat(20, 10, 14, 5, 'pad'),
    L(46, 30, 52, 14, 'metalDark', 2.8), R(46, 10, 13, 4, 'accent', 2),
    C(15, 36, 11, undefined, { st: 'metalDark', sw: 1.4 }), C(49, 40, 9, undefined, { st: 'metalDark', sw: 1.4 }),
  ];
}

function dumbbells(): KitShape[] {
  return [
    ground(22),
    R(6, 22, 8, 20, 'plate', 2.6), R(26, 22, 8, 20, 'plate', 2.6), R(14, 30, 12, 4, 'metal', 2),
    R(7.4, 23.4, 1.8, 16, 'highlight', 0.9, { o: 0.38 }), R(27.4, 23.4, 1.8, 16, 'highlight', 0.9, { o: 0.38 }),
    G('rotate(-22 45 29)', [
      R(36, 16, 8, 17, 'accent', 2.4), R(48, 16, 8, 17, 'accent', 2.4), R(44, 22.5, 4, 4, 'metalDark', 1.8),
      R(37.4, 17.4, 1.6, 13, 'highlight', 0.9, { o: 0.38 }), R(49.4, 17.4, 1.6, 13, 'highlight', 0.9, { o: 0.38 }),
    ]),
  ];
}

function barbell(): KitShape[] {
  return [
    ground(24),
    R(4, 30, 56, 3.2, 'metal', 1.6), R(6, 31, 52, 0.9, 'highlight', 0.45, { o: 0.4 }),
    R(8, 23, 5.5, 17, 'plate', 2.4), R(15, 20, 5.5, 23, 'plate', 2.4), R(50.5, 23, 5.5, 17, 'plate', 2.4), R(43.5, 20, 5.5, 23, 'plate', 2.4),
    R(9.6, 24.4, 1.5, 14, 'highlight', 0.8, { o: 0.38 }), R(16.6, 21.4, 1.5, 20, 'highlight', 0.8, { o: 0.38 }),
    R(52.1, 24.4, 1.5, 14, 'highlight', 0.8, { o: 0.38 }), R(45.1, 21.4, 1.5, 20, 'highlight', 0.8, { o: 0.38 }),
    R(2, 29, 3, 5.2, 'metalDark', 1.2), R(59, 29, 3, 5.2, 'metalDark', 1.2),
  ];
}

function weightPlate(): KitShape[] {
  return [
    ground(22),
    C(25, 33, 19, 'plate'), C(25, 33, 19, undefined, { st: 'metalDark', sw: 1.6 }),
    C(25, 33, 12, 'metal'), C(25, 33, 5.2, 'rubber'), C(25, 33, 5.2, undefined, { st: 'accent', sw: 1.8 }),
    P('M13 24 C16 18 21 15 26 15', undefined, { st: 'highlight', sw: 2.2, o: 0.55 }),
    C(48, 43, 12, 'accent'), C(48, 43, 8.6, 'metalDark'), C(48, 43, 3.6, 'rubber'),
    C(48, 43, 12, undefined, { st: 'metalDark', sw: 1.2 }), P('M42 38 C44 35 47 34 50 34', undefined, { st: 'highlight', sw: 1.8, o: 0.4 }),
  ];
}

function kettlebell(): KitShape[] {
  return [
    ground(19),
    P('M21 26 C17 7 47 7 43 26', undefined, { st: 'metalDark', sw: 5 }),
    P('M22 23 C20 10 44 10 42 23', undefined, { st: 'highlight', sw: 1.4, o: 0.5 }),
    C(32, 38, 16, 'pad'), C(32, 38, 16, undefined, { st: 'metalDark', sw: 1.6 }),
    E(25.5, 32, 4.5, 7, 'highlight', { o: 0.3, tf: 'rotate(-24 25.5 32)' }), C(32, 47, 3.2, 'accent'),
  ];
}

function bench(): KitShape[] {
  return [
    ground(24),
    R(8, 25, 48, 9, 'pad', 4), R(10, 26.6, 44, 1.6, 'highlight', 0.8, { o: 0.42 }),
    R(14, 34, 4, 16.5, 'metal', 2), R(46, 34, 4, 16.5, 'metal', 2),
    R(10, 50, 12, 3.4, 'metalDark', 1.7), R(42, 50, 12, 3.4, 'metalDark', 1.7),
    R(13, 44, 38, 3, 'metalDark', 1.5), R(15.2, 35, 1.2, 14, 'highlight', 0.6, { o: 0.4 }),
  ];
}

function genericMachine(): KitShape[] {
  return [
    ...machineBase(), ...stack(43, 14, 13, 36),
    backrest(33, 28, 7, 18), ...seat(23, 44, 15, 6),
    L(26, 42, 16, 34, 'metal', 3), R(9, 28, 8, 10, 'accent', 2.6), C(16, 34, 2.4, 'metalDark'),
    R(10.4, 29.4, 1.6, 7, 'highlight', 0.8, { o: 0.35 }),
  ];
}

function cableCrossover(): KitShape[] {
  return [
    ...machineBase(), ...stack(3, 12, 9, 38), ...stack(52, 12, 9, 38),
    L(7.5, 12, 24, 12, 'metalDark', 2.6), L(56.5, 12, 40, 12, 'metalDark', 2.6),
    C(24, 14, 2.6, 'metal'), C(40, 14, 2.6, 'metal'), C(24, 14, 1, 'accent'), C(40, 14, 1, 'accent'),
    L(24, 16.6, 32, 31, 'metalDark', 1.6), L(40, 16.6, 32, 31, 'metalDark', 1.6),
    R(28, 30, 8, 3.4, 'accent', 1.7),
  ];
}

function cableTower(): KitShape[] {
  return [
    ...machineBase(), ...stack(42, 8, 13, 42),
    L(48.5, 8, 30, 8, 'metalDark', 3), C(30, 11, 3, 'metal'), C(30, 11, 1.3, 'accent'),
    L(30, 14, 30, 28, 'metalDark', 1.6),
    R(22, 28, 16, 3.2, 'accent', 1.6), R(20, 28, 3, 7, 'metalDark', 1.2), R(37, 28, 3, 7, 'metalDark', 1.2),
    R(23, 29, 14, 1, 'highlight', 0.5, { o: 0.4 }), C(48.5, 38, 2.4, 'accentSoft'),
  ];
}

function suspension(): KitShape[] {
  return [
    ground(18, 3.6),
    R(10, 8, 44, 4, 'metalDark', 2), R(14, 9, 8, 1.4, 'highlight', 0.7, { o: 0.35 }),
    L(20, 12, 25, 40, 'accent', 2.4), L(44, 12, 39, 40, 'accent', 2.4),
    L(25, 40, 21, 47, 'metalDark', 2), L(39, 40, 43, 47, 'metalDark', 2),
    R(14, 46, 14, 7, 'metalDark', 3.2), R(36, 46, 14, 7, 'metalDark', 3.2),
    R(15.6, 47.4, 10.5, 1.4, 'highlight', 0.6, { o: 0.3 }), C(25, 41, 2.4, 'metal'), C(39, 41, 2.4, 'metal'),
  ];
}

function resistanceBand(): KitShape[] {
  return [
    ground(21, 3.6),
    P('M10 46 C4 26 22 11 32 11 C42 11 60 26 54 46', undefined, { st: 'accent', sw: 6 }),
    P('M10 46 C4 26 22 11 32 11 C42 11 60 26 54 46', undefined, { st: 'highlight', sw: 1.6, o: 0.45 }),
    R(6, 43, 8, 10, 'metalDark', 2.6), R(50, 43, 8, 10, 'metalDark', 2.6),
    R(7.6, 44.4, 2, 6, 'highlight', 0.8, { o: 0.3 }), R(51.6, 44.4, 2, 6, 'highlight', 0.8, { o: 0.3 }),
  ];
}

function bosu(): KitShape[] {
  return [
    ground(23),
    E(32, 45.5, 24, 6.5, 'rubber'), E(32, 44.6, 20, 4.2, 'metalDark'),
    P('M10 44 C10 12 54 12 54 44 Z', 'accent'),
    P('M10 44 C10 12 54 12 54 44 Z', undefined, { st: 'metalDark', sw: 1.4 }),
    P('M18 32 C19 22 26 17 33 17', undefined, { st: 'highlight', sw: 2.4, o: 0.4 }),
  ];
}

function medicineBall(): KitShape[] {
  return [
    ground(18),
    C(32, 34, 19, 'accent'), C(32, 34, 19, undefined, { st: 'metalDark', sw: 1.4 }),
    E(24, 25, 6, 9, 'highlight', { o: 0.34, tf: 'rotate(-28 24 25)' }),
    P('M14 39 C23 47 41 47 50 39', undefined, { st: 'metalDark', sw: 1.8, o: 0.35 }),
    P('M32 15 V53', undefined, { st: 'metalDark', sw: 1.4, o: 0.25 }),
    P('M13 34 H51', undefined, { st: 'metalDark', sw: 1.4, o: 0.25 }),
  ];
}

function plyoBox(): KitShape[] {
  return [
    ground(23),
    Y('16,32 38,24 48,31 26,40', 'accentSoft'),
    Y('16,32 26,40 26,56 16,47', 'accent'),
    Y('26,40 48,31 48,47 26,56', 'metalDark'),
    P('M16 32 L38 24 L48 31', undefined, { st: 'white', sw: 1.2, o: 0.5 }),
    P('M26 40 V55', undefined, { st: 'white', sw: 1, o: 0.3 }),
    P('M20 37 L20 51', undefined, { st: 'highlight', sw: 1.2, o: 0.3 }),
  ];
}

function battleRope(): KitShape[] {
  return [
    ground(24, 3.8),
    R(2, 14, 5, 28, 'metal', 2.4), C(4.5, 18, 2.4, 'metalDark'), C(4.5, 26, 2.4, 'metalDark'), C(4.5, 34, 2.4, 'metalDark'),
    P('M7 18 C20 32 24 16 36 30 C44 39 46 30 55 40', undefined, { st: 'accent', sw: 5.2 }),
    P('M7 26 C20 40 26 24 38 38 C44 45 48 36 56 44', undefined, { st: 'metalDark', sw: 5.2 }),
    C(55, 40, 3.2, 'pad'), C(56, 44, 3.2, 'pad'),
  ];
}

function abWheel(): KitShape[] {
  return [
    ground(20, 3.6),
    C(32, 35, 17, 'pad'), C(32, 35, 17, undefined, { st: 'metalDark', sw: 1.6 }),
    C(32, 35, 8.6, 'accent'), C(32, 35, 3.2, 'metalDark'),
    L(23, 40, 11, 46, 'metal', 3.2), L(41, 40, 53, 46, 'metal', 3.2),
    C(10.5, 46.8, 3.4, 'metalDark'), C(53.5, 46.8, 3.4, 'metalDark'),
    P('M18 27 C21 21 27 19 32 19', undefined, { st: 'highlight', sw: 2, o: 0.4 }),
  ];
}

function swissBall(): KitShape[] {
  return [
    ground(20),
    C(32, 34, 19, 'accentSoft'), C(32, 34, 19, undefined, { st: 'metalDark', sw: 1.3 }),
    E(24, 25, 6, 9, 'highlight', { o: 0.55, tf: 'rotate(-26 24 25)' }),
    P('M13 37 C22 43 42 43 51 37', undefined, { st: 'accent', sw: 2.4, o: 0.75 }),
    P('M18 23 C26 19 38 19 46 23', undefined, { st: 'accent', sw: 2.4, o: 0.5 }),
    P('M32 15 V53', undefined, { st: 'metalDark', sw: 1.2, o: 0.18 }),
  ];
}

function foamRoller(): KitShape[] {
  return [
    ground(20, 3.8),
    G('rotate(-18 32 34)', [
      R(8, 26, 48, 16, 'pad', 8),
      C(8, 34, 8, 'accent'), C(56, 34, 8, 'accent'),
      C(8, 34, 8, undefined, { st: 'metalDark', sw: 1.2 }), C(56, 34, 8, undefined, { st: 'metalDark', sw: 1.2 }),
      C(8, 34, 2.6, 'metalDark'), C(56, 34, 2.6, 'metalDark'),
      R(14, 28.4, 36, 2.4, 'highlight', 1.2, { o: 0.32 }),
    ]),
  ];
}

function sled(): KitShape[] {
  return [
    ground(24),
    R(6, 50, 52, 3.2, 'metal', 1.6), R(6, 45.6, 52, 2.4, 'metalDark', 1.2),
    L(16, 46, 24, 31, 'metalDark', 3), L(40, 46, 36, 31, 'metalDark', 3),
    R(18, 22, 22, 9, 'accent', 3), R(20, 23.4, 18, 1.4, 'highlight', 0.7, { o: 0.38 }),
    ...platePair(11, 24, 5, 1.8), ...platePair(47, 24, 5, 1.8),
    L(13, 30, 10, 13, 'metal', 2.8), L(47, 30, 51, 13, 'metal', 2.8), R(9, 10, 43, 3.2, 'metalDark', 1.6),
  ];
}

function dipBelt(): KitShape[] {
  return [
    ground(17, 3.6),
    P('M13 24 C13 11 51 11 51 24 L51 31 C51 22 13 22 13 31 Z', 'pad'),
    R(21, 26, 22, 6, 'accent', 2), R(23, 27.4, 18, 1.2, 'highlight', 0.6, { o: 0.38 }),
    L(32, 34, 32, 39, 'metalDark', 2.2), R(30, 37, 4, 4, 'metalDark', 1.2),
    C(32, 46, 9.5, 'plate'), C(32, 46, 9.5, undefined, { st: 'metalDark', sw: 1.3 }), C(32, 46, 3.6, 'metalDark'),
    P('M26 42 C27 39 30 38 32 38', undefined, { st: 'highlight', sw: 1.6, o: 0.4 }),
  ];
}

function slider(): KitShape[] {
  return [
    ground(21, 3.8),
    E(32, 49, 22, 5.6, 'rubber', { o: 0.25 }),
    E(34, 43.5, 21, 8, 'metal'), E(34, 43.5, 21, 8, undefined, { st: 'metalDark', sw: 1.6 }),
    E(34, 42.6, 14, 4.6, 'accent'), E(34, 42.2, 6, 2, 'metalDark'),
    P('M19 38 C26 33 42 33 49 37', undefined, { st: 'highlight', sw: 2, o: 0.4 }),
  ];
}

function wristRoller(): KitShape[] {
  return [
    ground(20),
    R(8, 16, 48, 3.4, 'metal', 1.7), R(14, 15, 4, 9, 'metalDark', 1.4), R(46, 15, 4, 9, 'metalDark', 1.4),
    R(22, 19, 20, 9, 'accent', 3), R(24, 20.4, 16, 1.3, 'highlight', 0.6, { o: 0.38 }),
    L(32, 28, 32, 38, 'metalDark', 1.6),
    C(32, 46, 8.5, 'plate'), C(32, 46, 8.5, undefined, { st: 'metalDark', sw: 1.2 }), C(32, 46, 3, 'metalDark'),
  ];
}

function mat(): KitShape[] {
  return [
    ground(23),
    R(6, 40, 34, 8, 'accentSoft', 4), R(8, 41.4, 28, 1.6, 'highlight', 0.8, { o: 0.45 }),
    R(34, 27, 24, 25, 'accent', 7), C(46, 40, 9, 'accentSoft'), C(46, 40, 4.6, 'rubber'), C(46, 40, 2.2, 'accent'),
    P('M39 29 C42 28 46 28 49 29', undefined, { st: 'highlight', sw: 1.8, o: 0.45 }),
  ];
}

function pushupBars(): KitShape[] {
  return [
    ground(21),
    R(6, 43, 4, 12, 'metalDark', 2), R(20, 43, 4, 12, 'metalDark', 2), R(4, 33, 22, 3.6, 'accent', 1.8), R(6, 45, 18, 2.4, 'metal', 1.2),
    R(40, 43, 4, 12, 'metalDark', 2), R(54, 43, 4, 12, 'metalDark', 2), R(38, 33, 22, 3.6, 'accent', 1.8), R(40, 45, 18, 2.4, 'metal', 1.2),
    R(5.4, 34.2, 18, 1, 'highlight', 0.5, { o: 0.4 }), R(39.4, 34.2, 18, 1, 'highlight', 0.5, { o: 0.4 }),
  ];
}

function chair(): KitShape[] {
  return [
    ground(20),
    R(20, 12, 7, 31, 'pad', 3.2), R(21.4, 13.4, 1.4, 26, 'highlight', 0.7, { o: 0.33 }),
    R(20, 40, 26, 7, 'accent', 3), R(22, 41.2, 20, 1.2, 'highlight', 0.6, { o: 0.36 }),
    R(22, 47, 4, 9, 'metalDark', 1.8), R(42, 47, 4, 9, 'metalDark', 1.8),
    L(24, 36, 30, 40, 'metalDark', 2), R(26, 34, 3, 7, 'metalDark', 1.4),
  ];
}

function wall(): KitShape[] {
  return [
    ground(22, 3.8),
    R(8, 12, 48, 40, 'metal', 4),
    P('M8 25 H56', undefined, { st: 'metalDark', sw: 1.2, o: 0.45 }), P('M8 38 H56', undefined, { st: 'metalDark', sw: 1.2, o: 0.45 }),
    P('M24 12 V25 M40 12 V25 M16 25 V38 M32 25 V38 M48 25 V38 M24 38 V52 M40 38 V52', undefined, { st: 'metalDark', sw: 1.2, o: 0.45 }),
    C(17, 19, 2.2, 'accent'), C(47, 44, 2.2, 'accent'), C(39, 31, 2, 'accent'), C(26, 45, 2, 'accentSoft'),
    R(9.6, 13.4, 1.6, 36, 'highlight', 0.8, { o: 0.35 }),
  ];
}

function bodyweight(): KitShape[] {
  return [
    ground(20),
    C(32, 13, 5.6, 'metal'), C(32, 13, 5.6, undefined, { st: 'metalDark', sw: 1.2 }),
    P('M32 20 C24 20 22 26 22 32 L22 37 L42 37 L42 32 C42 26 40 20 32 20 Z', 'accent'),
    L(23, 26, 13, 35, 'metalDark', 4), C(11, 36, 3, 'metal'), R(6, 33, 4.6, 3, 'accent', 1.4),
    L(41, 26, 52, 33, 'metalDark', 4), C(54, 34, 3, 'metal'), R(53, 31, 4.6, 3, 'accent', 1.4),
    L(27, 37, 24, 53, 'pad', 5), L(37, 37, 41, 53, 'pad', 5),
    R(18, 53, 12, 3.6, 'metalDark', 1.8), R(35, 53, 12, 3.6, 'metalDark', 1.8),
  ];
}

export interface EquipmentKitItem {
  key: string;
  name: string;
  category: EquipmentKitCategoryId;
  shapes: KitShape[];
}

export const EQUIPMENT_KIT: readonly EquipmentKitItem[] = [
  { key: 'chest-press', name: 'Supino máquina / Chest press', category: 'peito', shapes: chestPress() },
  { key: 'pec-deck', name: 'Peck deck / Voador', category: 'peito', shapes: pecDeck() },
  { key: 'cable-crossover', name: 'Cross over', category: 'peito', shapes: cableCrossover() },
  { key: 'lat-pulldown', name: 'Puxada alta', category: 'costas', shapes: latPulldown() },
  { key: 'row-machine', name: 'Remada articulada', category: 'costas', shapes: rowMachine() },
  { key: 'cable-row', name: 'Remada baixa', category: 'costas', shapes: cableRow() },
  { key: 'pullover-machine', name: 'Pullover máquina', category: 'costas', shapes: pulloverMachine() },
  { key: 'pullup-bar', name: 'Barra fixa', category: 'costas', shapes: pullupBar() },
  { key: 'shoulder-press', name: 'Desenvolvimento de ombros', category: 'ombros', shapes: shoulderPress() },
  { key: 'lateral-raise', name: 'Elevação lateral máquina', category: 'ombros', shapes: lateralRaise() },
  { key: 'biceps-curl', name: 'Rosca bíceps máquina', category: 'biceps', shapes: bicepsCurl() },
  { key: 'scott-bench', name: 'Banco scott', category: 'biceps', shapes: scottBench() },
  { key: 'triceps-pushdown', name: 'Tríceps pulley / máquina', category: 'triceps', shapes: tricepsPushdown() },
  { key: 'dip-station', name: 'Paralelas / mergulho', category: 'triceps', shapes: dipStation() },
  { key: 'leg-press', name: 'Leg press 45°', category: 'pernas', shapes: legPress() },
  { key: 'hack-squat', name: 'Hack squat', category: 'pernas', shapes: hackSquat() },
  { key: 'smith-machine', name: 'Smith machine', category: 'pernas', shapes: smithMachine() },
  { key: 'squat-rack', name: 'Rack de agachamento', category: 'pernas', shapes: squatRack() },
  { key: 'leg-extension', name: 'Cadeira extensora', category: 'pernas', shapes: legExtension() },
  { key: 'leg-curl', name: 'Mesa / cadeira flexora', category: 'pernas', shapes: legCurl() },
  { key: 'calf-raise', name: 'Panturrilha máquina', category: 'pernas', shapes: calfRaise() },
  { key: 'hip-abductor', name: 'Abdutora', category: 'gluteos', shapes: hipAbductor() },
  { key: 'hip-adductor', name: 'Adutora', category: 'gluteos', shapes: hipAdductor() },
  { key: 'glute-machine', name: 'Glúteo máquina', category: 'gluteos', shapes: gluteMachine() },
  { key: 'ab-machine', name: 'Máquina de abdominal', category: 'core', shapes: abMachine() },
  { key: 'ab-wheel', name: 'Roda abdominal', category: 'core', shapes: abWheel() },
  { key: 'swiss-ball', name: 'Bola suíça', category: 'core', shapes: swissBall() },
  { key: 'mat', name: 'Colchonete', category: 'core', shapes: mat() },
  { key: 'treadmill', name: 'Esteira', category: 'cardio', shapes: treadmill() },
  { key: 'bike', name: 'Bicicleta ergométrica', category: 'cardio', shapes: bike() },
  { key: 'elliptical', name: 'Elíptico', category: 'cardio', shapes: elliptical() },
  { key: 'stair-climber', name: 'Escada ergométrica', category: 'cardio', shapes: stairClimber() },
  { key: 'rower', name: 'Remo ergométrico', category: 'cardio', shapes: rower() },
  { key: 'air-bike', name: 'Air bike', category: 'cardio', shapes: airBike() },
  { key: 'dumbbells', name: 'Halteres', category: 'livres', shapes: dumbbells() },
  { key: 'barbell', name: 'Barra e anilhas', category: 'livres', shapes: barbell() },
  { key: 'weight-plate', name: 'Anilhas', category: 'livres', shapes: weightPlate() },
  { key: 'kettlebell', name: 'Kettlebell', category: 'livres', shapes: kettlebell() },
  { key: 'bench', name: 'Banco reto / ajustável', category: 'livres', shapes: bench() },
  { key: 'cable-tower', name: 'Estação de polias', category: 'funcional', shapes: cableTower() },
  { key: 'suspension', name: 'TRX / suspensão', category: 'funcional', shapes: suspension() },
  { key: 'resistance-band', name: 'Elásticos', category: 'funcional', shapes: resistanceBand() },
  { key: 'bosu', name: 'Bosu', category: 'funcional', shapes: bosu() },
  { key: 'medicine-ball', name: 'Medicine ball', category: 'funcional', shapes: medicineBall() },
  { key: 'plyo-box', name: 'Caixa pliométrica', category: 'funcional', shapes: plyoBox() },
  { key: 'battle-rope', name: 'Corda naval', category: 'funcional', shapes: battleRope() },
  { key: 'foam-roller', name: 'Rolo miofascial', category: 'funcional', shapes: foamRoller() },
  { key: 'sled', name: 'Trenó', category: 'funcional', shapes: sled() },
  { key: 'dip-belt', name: 'Cinto de carga', category: 'funcional', shapes: dipBelt() },
  { key: 'slider', name: 'Disco deslizante', category: 'funcional', shapes: slider() },
  { key: 'wrist-roller', name: 'Rolo de punho', category: 'funcional', shapes: wristRoller() },
  { key: 'pushup-bars', name: 'Barras de apoio', category: 'funcional', shapes: pushupBars() },
  { key: 'chair', name: 'Cadeira', category: 'funcional', shapes: chair() },
  { key: 'wall', name: 'Parede', category: 'funcional', shapes: wall() },
  { key: 'bodyweight', name: 'Peso corporal', category: 'funcional', shapes: bodyweight() },
  { key: 'weight-stack-machine', name: 'Estação guiada (genérica)', category: 'funcional', shapes: genericMachine() },
];

export const EQUIPMENT_KIT_KEYS: readonly string[] = EQUIPMENT_KIT.map((item) => item.key);
export const FALLBACK_EQUIPMENT_KIT_KEY = 'weight-stack-machine';

const KIT_INDEX = new Map(EQUIPMENT_KIT.map((item) => [item.key, item]));

const LEGACY_EQUIPMENT_KEYS: Record<string, string> = {
  'equipment-machine': 'weight-stack-machine',
  'equipment-dumbbell': 'dumbbells',
  'equipment-barbell': 'barbell',
  'equipment-cable': 'cable-tower',
  'equipment-cardio': 'treadmill',
  'equipment-bike': 'bike',
  'equipment-functional': 'resistance-band',
  'equipment-bodyweight': 'bodyweight',
  'equipment-accessory': 'mat',
  'equipment-roller': 'foam-roller',
  'equipment-band': 'resistance-band',
  'equipment-rower': 'rower',
  'equipment-airbike': 'air-bike',
  'equipment-stairs': 'stair-climber',
  'equipment-treadmill': 'treadmill',
  'equipment-elliptical': 'elliptical',
  'equipment-chair': 'chair',
  'equipment-wall': 'wall',
  'equipment-mat': 'mat',
  'equipment-pullup': 'pullup-bar',
  'equipment-dip': 'dip-station',
  'equipment-pushup': 'pushup-bars',
  'equipment-slider': 'slider',
  'equipment-suspension': 'suspension',
  'equipment-weight-plate': 'weight-plate',
  'equipment-bosu': 'bosu',
  'equipment-rack': 'squat-rack',
  'equipment-bench': 'bench',
  'equipment-kettlebell': 'kettlebell',
  'equipment-medicine-ball': 'medicine-ball',
  'equipment-ball': 'swiss-ball',
  'equipment-sled': 'sled',
  'equipment-belt': 'dip-belt',
  'equipment-box': 'plyo-box',
  'equipment-rope': 'battle-rope',
  'equipment-wheel': 'ab-wheel',
};

export function resolveEquipmentKitKey(value: string | null | undefined): string {
  if (!value) return FALLBACK_EQUIPMENT_KIT_KEY;
  const key = value.trim().toLowerCase();
  if (KIT_INDEX.has(key)) return key;
  if (LEGACY_EQUIPMENT_KEYS[key]) return LEGACY_EQUIPMENT_KEYS[key];
  const stripped = key.replace(/^equipment-/, '');
  if (KIT_INDEX.has(stripped)) return stripped;
  return FALLBACK_EQUIPMENT_KIT_KEY;
}

export function getEquipmentKitItem(value: string | null | undefined): EquipmentKitItem {
  return KIT_INDEX.get(resolveEquipmentKitKey(value)) ?? (KIT_INDEX.get(FALLBACK_EQUIPMENT_KIT_KEY) as EquipmentKitItem);
}

export function equipmentKitLabel(value: string | null | undefined): string {
  return getEquipmentKitItem(value).name;
}

export function equipmentKitByCategory(category: EquipmentKitCategoryId): EquipmentKitItem[] {
  return EQUIPMENT_KIT.filter((item) => item.category === category);
}

export function equipmentKitGrouped(): Array<{ id: EquipmentKitCategoryId; label: string; items: EquipmentKitItem[] }> {
  return EQUIPMENT_KIT_CATEGORIES.map((category) => ({ ...category, items: equipmentKitByCategory(category.id) }));
}

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

const SUGGESTION_RULES: Array<[RegExp, string]> = [
  [/cross\s*over|crossover/, 'cable-crossover'],
  [/peck|voador/, 'pec-deck'],
  [/supino|chest\s*press/, 'chest-press'],
  [/puxada|lat\s*pull/, 'lat-pulldown'],
  [/pullover/, 'pullover-machine'],
  [/remada baixa|seated.*row|cabo.*remada/, 'cable-row'],
  [/remada/, 'row-machine'],
  [/barra fixa|pull-?up/, 'pullup-bar'],
  [/desenvolvimento|shoulder\s*press|ombro/, 'shoulder-press'],
  [/elevacao lateral|lateral\s*raise/, 'lateral-raise'],
  [/scott/, 'scott-bench'],
  [/biceps|rosca/, 'biceps-curl'],
  [/triceps.*(pulley|maquina|testa)|pulley.*triceps|pushdown/, 'triceps-pushdown'],
  [/paralela|mergulho|\bdip\b/, 'dip-station'],
  [/leg\s*press/, 'leg-press'],
  [/hack/, 'hack-squat'],
  [/smith/, 'smith-machine'],
  [/rack|agachamento/, 'squat-rack'],
  [/extensora/, 'leg-extension'],
  [/flexora|leg\s*curl/, 'leg-curl'],
  [/panturrilha|calf|gemeos/, 'calf-raise'],
  [/abdutora/, 'hip-abductor'],
  [/adutora/, 'hip-adductor'],
  [/gluteo/, 'glute-machine'],
  [/abdominal/, 'ab-machine'],
  [/roda abdominal|ab\s*wheel/, 'ab-wheel'],
  [/bola suica|swiss\s*ball/, 'swiss-ball'],
  [/colchonete|\bmat\b|tapete/, 'mat'],
  [/esteira|treadmill/, 'treadmill'],
  [/bicicleta|bike/, 'bike'],
  [/eliptic|elliptical/, 'elliptical'],
  [/escada|stair/, 'stair-climber'],
  [/remo ergometrico|\brower\b/, 'rower'],
  [/air\s*bike|assault/, 'air-bike'],
  [/halter|dumbbell/, 'dumbbells'],
  [/trx|suspens/, 'suspension'],
  [/elastico|mini\s*band|band/, 'resistance-band'],
  [/bosu/, 'bosu'],
  [/medicine/, 'medicine-ball'],
  [/caixa|box|pliometric/, 'plyo-box'],
  [/corda naval|battle\s*rope/, 'battle-rope'],
  [/rolo|foam\s*roller/, 'foam-roller'],
  [/treno|sled/, 'sled'],
  [/cinto|dip\s*belt/, 'dip-belt'],
  [/deslizante|slider/, 'slider'],
  [/punho|wrist/, 'wrist-roller'],
  [/barra(m)? de apoio|push-?up/, 'pushup-bars'],
  [/cadeira|chair/, 'chair'],
  [/parede|wall/, 'wall'],
  [/peso corporal|bodyweight/, 'bodyweight'],
  [/cabo|polia|cable|tower/, 'cable-tower'],
  [/barra|barbell|anilha/, 'barbell'],
  [/kettlebell/, 'kettlebell'],
  [/banco|bench/, 'bench'],
];

export function suggestEquipmentKitKey(name: string | null | undefined): string | null {
  if (!name) return null;
  const normalized = normalizeText(name);
  if (!normalized) return null;
  for (const [pattern, key] of SUGGESTION_RULES) {
    if (pattern.test(normalized)) return key;
  }
  return null;
}
