export * from './types';
export * from './labels';
export * from './calculations';
export * from './progression';
export * from './program';
export * from './format';
export * from './schedule';
export * from './equipment-kit';
export * from './nutrition';
export * from './subscriptions';
export * from './evolution';
export * from './auth';

export const CARDIO_MODALITIES = [
  { value: 'treadmill', label: 'Esteira', met: 7.0 },
  { value: 'running', label: 'Corrida', met: 9.8 },
  { value: 'walking', label: 'Caminhada', met: 3.8 },
  { value: 'bike', label: 'Bicicleta ergométrica', met: 7.0 },
  { value: 'horizontal_bike', label: 'Bicicleta horizontal', met: 5.5 },
  { value: 'elliptical', label: 'Elíptico', met: 5.0 },
  { value: 'stairs', label: 'Escada ergométrica', met: 8.8 },
  { value: 'rowing', label: 'Remo ergométrico', met: 7.0 },
  { value: 'air_bike', label: 'Air bike', met: 8.5 },
  { value: 'hiit', label: 'HIIT', met: 8.0 },
  { value: 'continuous', label: 'Cardio contínuo', met: 6.0 },
  { value: 'interval', label: 'Cardio intervalado', met: 8.0 },
] as const;

export function modalityLabel(value: string | null | undefined): string {
  return CARDIO_MODALITIES.find((item) => item.value === value)?.label ?? value ?? 'Cardio';
}

export function modalityMet(value: string | null | undefined): number {
  return CARDIO_MODALITIES.find((item) => item.value === value)?.met ?? 6.0;
}

export const DEFAULT_METHOD_SLUGS = [
  'tradicional', 'piramide-crescente', 'piramide-decrescente', 'drop-set', 'bi-set', 'tri-set', 'superserie',
  'rest-pause', 'cluster-set', 'giant-set', 'circuito', 'pre-exaustao', 'pos-exaustao', 'isometria',
  'repeticoes-parciais', 'tempo-controlado', 'amrap', 'emom', 'fst-7', 'myo-reps', 'forcadas',
] as const;

export const MUSCLE_GROUP_SEEDS = [
  { slug: 'peitoral', name: 'Peitoral', region: 'Tronco anterior', view: 'front', keys: ['pectoralis_major_l', 'pectoralis_major_r'] },
  { slug: 'costas', name: 'Costas', region: 'Tronco posterior', view: 'back', keys: ['latissimus_dorsi_l', 'latissimus_dorsi_r', 'trapezius_l', 'trapezius_r', 'rhomboid_l', 'rhomboid_r'] },
  { slug: 'ombros', name: 'Ombros', region: 'Membros superiores', view: 'both', keys: ['deltoid_l', 'deltoid_r'] },
  { slug: 'biceps', name: 'Bíceps', region: 'Membros superiores', view: 'front', keys: ['biceps_brachii_l', 'biceps_brachii_r'] },
  { slug: 'triceps', name: 'Tríceps', region: 'Membros superiores', view: 'back', keys: ['triceps_brachii_l', 'triceps_brachii_r'] },
  { slug: 'antebracos', name: 'Antebraços', region: 'Membros superiores', view: 'both', keys: ['forearm_l', 'forearm_r'] },
  { slug: 'abdomen', name: 'Abdômen', region: 'Tronco anterior', view: 'front', keys: ['rectus_abdominis', 'external_oblique_l', 'external_oblique_r'] },
  { slug: 'quadriceps', name: 'Quadríceps', region: 'Membros inferiores', view: 'front', keys: ['quadriceps_femoris_l', 'quadriceps_femoris_r'] },
  { slug: 'posterior-coxa', name: 'Posterior de coxa', region: 'Membros inferiores', view: 'back', keys: ['hamstring_l', 'hamstring_r'] },
  { slug: 'gluteos', name: 'Glúteos', region: 'Membros inferiores', view: 'back', keys: ['gluteus_maximus_l', 'gluteus_maximus_r', 'gluteus_medius_l', 'gluteus_medius_r'] },
  { slug: 'panturrilhas', name: 'Panturrilhas', region: 'Membros inferiores', view: 'back', keys: ['gastrocnemius_l', 'gastrocnemius_r', 'soleus_l', 'soleus_r'] },
  { slug: 'trapezio', name: 'Trapézio', region: 'Tronco posterior', view: 'back', keys: ['trapezius_l', 'trapezius_r'] },
  { slug: 'adutores', name: 'Adutores', region: 'Membros inferiores', view: 'front', keys: ['adductor_l', 'adductor_r'] },
  { slug: 'abdutores', name: 'Abdutores', region: 'Membros inferiores', view: 'back', keys: ['gluteus_medius_l', 'gluteus_medius_r'] },
  { slug: 'corpo-inteiro', name: 'Corpo inteiro', region: 'Sistema completo', view: 'both', keys: [] },
] as const;
