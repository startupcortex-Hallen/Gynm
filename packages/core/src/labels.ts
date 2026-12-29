import type { AccountStatus, AssignmentStatus, BlockType, Difficulty, LoadMode, ProgramVersionStatus, RecordStatus, SessionStatus } from './types';

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  beginner: 'Iniciante',
  intermediate: 'Intermediário',
  advanced: 'Avançado',
};

export const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  warmup: 'Aquecimento',
  main: 'Trabalho principal',
  finisher: 'Finalizador',
  cooldown: 'Desaquecimento',
  cardio: 'Cardio',
};

export const LOAD_MODE_LABELS: Record<LoadMode, string> = {
  kg: 'Carga (kg)',
  bodyweight: 'Peso corporal',
  percent: 'Percentual de 1RM',
  time: 'Tempo (segundos)',
  distance: 'Distância (metros)',
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Ativa',
  suspended: 'Suspensa',
  archived: 'Arquivada',
};

export const RECORD_STATUS_LABELS: Record<RecordStatus, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  archived: 'Arquivado',
};

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  pending: 'Aguardando resgate',
  active: 'Ativo',
  paused: 'Pausado',
  completed: 'Concluído',
  revoked: 'Revogado',
  expired: 'Expirado',
  replaced: 'Substituído',
  cancelled: 'Cancelado',
};

export const VERSION_STATUS_LABELS: Record<ProgramVersionStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  superseded: 'Versão anterior',
};

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  in_progress: 'Em andamento',
  paused: 'Pausada',
  completed: 'Concluída',
  abandoned: 'Abandonada',
};

export const GOAL_LABELS: Record<string, string> = {
  emagrecimento: 'Emagrecimento e definição',
  hipertrofia: 'Ganho de massa muscular',
  forca: 'Força',
  condicionamento: 'Condicionamento físico',
  saude: 'Saúde e qualidade de vida',
};

export const ROLE_LABELS: Record<string, string> = {
  owner: 'Proprietária',
  coach: 'Personal trainer',
  student: 'Aluno',
  nutritionist: 'Nutricionista',
};

export const PERMISSION_LABELS: Record<string, string> = {
  can_manage_students: 'Gerenciar alunos',
  can_create_programs: 'Criar treinos',
  can_edit_programs: 'Editar treinos',
  can_manage_codes: 'Gerenciar códigos',
  can_view_progress: 'Ver evolução',
  can_manage_catalog: 'Gerenciar catálogo',
  can_manage_community: 'Moderar comunidade',
  can_view_reports: 'Ver relatórios',
  can_manage_content: 'Gerenciar conteúdos',
  can_manage_challenges: 'Gerenciar desafios',
};
