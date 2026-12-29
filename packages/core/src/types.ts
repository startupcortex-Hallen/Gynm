export type UUID = string;

export type AppRole = 'owner' | 'coach' | 'student' | 'nutritionist';
export type AccountStatus = 'active' | 'suspended' | 'archived';
export type RecordStatus = 'active' | 'inactive' | 'archived';
export type Difficulty = 'beginner' | 'intermediate' | 'advanced';
export type BlockType = 'warmup' | 'main' | 'finisher' | 'cooldown' | 'cardio';
export type LoadMode = 'kg' | 'bodyweight' | 'percent' | 'time' | 'distance';
export type ProgramVersionStatus = 'draft' | 'published' | 'superseded';
export type AssignmentStatus = 'pending' | 'active' | 'paused' | 'completed' | 'revoked' | 'expired' | 'replaced' | 'cancelled';
export type UpdatePolicy = 'immediate' | 'confirm';
export type SessionStatus = 'in_progress' | 'paused' | 'completed' | 'abandoned';
export type SessionExerciseStatus = 'pending' | 'active' | 'completed' | 'skipped';

export interface Profile {
  id: UUID;
  email: string | null;
  full_name: string;
  display_name: string | null;
  avatar_path: string | null;
  bio: string | null;
  phone: string | null;
  birth_date: string | null;
  biological_sex: string | null;
  height_cm: number | null;
  city: string | null;
  status: AccountStatus;
  suspension_reason?: string | null;
  suspended_at?: string | null;
  archived_at?: string | null;
  onboarding_completed: boolean;
  anamnesis: Anamnesis;
  created_at: string;
  updated_at: string;
}

export interface Anamnesis {
  goal?: 'emagrecimento' | 'hipertrofia' | 'forca' | 'condicionamento' | 'saude' | '';
  experience?: Difficulty | '';
  days_per_week?: number;
  session_minutes?: number;
  equipment_access?: string;
  preferences?: string;
  restrictions?: string;
  injury_history?: string;
  avoid_exercises?: string;
  notes?: string;
}

export interface UserSettings {
  user_id: UUID;
  theme_id: string;
  appearance_mode: 'light' | 'dark' | 'system';
  high_contrast: boolean;
  reduce_motion: boolean;
  rest_timer_default_sec: number;
  auto_start_rest: boolean;
  notifications_enabled: boolean;
  share_activity: boolean;
  updated_at?: string;
}

export interface CoachPermissions {
  user_id: UUID;
  can_manage_students: boolean;
  can_create_programs: boolean;
  can_edit_programs: boolean;
  can_manage_codes: boolean;
  can_view_progress: boolean;
  can_manage_catalog: boolean;
  can_manage_community: boolean;
  can_view_reports: boolean;
  can_manage_content: boolean;
  can_manage_challenges: boolean;
}

export interface MuscleGroup {
  id: UUID; slug: string; name: string; region: string; view_side: 'front' | 'back' | 'both';
  anatomy_keys: string[]; sort_order: number;
}

export interface Equipment {
  id: UUID; name: string; alternative_name: string | null; category_id: UUID | null; description: string | null;
  category_name?: string; manufacturer: string | null; primary_muscle_group_id: UUID | null; instructions: string | null;
  cautions: string | null; status: RecordStatus; tags: string[]; illustration_key: string | null; is_seed: boolean;
  created_at: string; updated_at: string; archived_at: string | null;
}

export interface Exercise {
  id: UUID; slug: string; name: string; original_name: string | null; description: string | null;
  steps: string[]; primary_muscle_group_id: UUID | null; category_id: UUID | null; difficulty: Difficulty;
  movement_pattern: string | null; mechanic: string | null; force_type: string | null; position_initial: string | null;
  execution: string | null; common_errors: string[]; breathing: string | null; cautions: string | null; tips: string[];
  illustration_key: string | null; status: RecordStatus; tags: string[]; source_name: string | null; source_url: string | null;
  source_license: string | null; is_seed: boolean; created_at: string; updated_at: string;
  default_sets?: number | null; default_reps_min?: number | null; default_reps_max?: number | null; default_rest_sec?: number | null; default_load_mode?: LoadMode | null;
  primary_muscle?: MuscleGroup | null; exercise_muscles?: Array<{ muscle_group_id: UUID; role: 'primary' | 'secondary'; muscle_groups?: MuscleGroup }>;
  exercise_equipment?: Array<{ equipment_id: UUID; is_required: boolean; equipment?: Equipment }>;
}

export interface TrainingMethod {
  id: UUID; slug: string; name: string; short_description: string | null; description: string | null;
  config: Record<string, unknown>; level_min: Difficulty; requires_supervision: boolean; status: RecordStatus;
  sort_order: number; is_seed: boolean;
}

export interface WorkoutExercisePayload {
  exercise_id: UUID;
  equipment_id?: UUID | null;
  sets: number;
  reps_min: number;
  reps_max: number;
  load_mode: LoadMode;
  load_kg?: number | null;
  intensity_pct?: number | null;
  rpe_target?: number | null;
  rest_sec?: number;
  tempo?: string | null;
  duration_sec?: number | null;
  notes?: string | null;
  substitution_allowed?: boolean;
  progression_rule?: Record<string, unknown>;
}

export interface WorkoutBlockPayload {
  block_type: BlockType;
  group_key?: string | null;
  method_id?: UUID | null;
  rounds?: number;
  rest_sec?: number;
  label?: string | null;
  exercises: WorkoutExercisePayload[];
}

export interface CardioProgramPayload {
  modality: string;
  title: string;
  description?: string | null;
  duration_min?: number | null;
  distance_km?: number | null;
  target_zone?: string | null;
  target_hr_min?: number | null;
  target_hr_max?: number | null;
  intervals?: Array<{ label?: string; duration_sec: number; intensity?: string }>;
  notes?: string | null;
}

export interface WorkoutDayPayload {
  weekday?: number | null;
  scheduled_date?: string | null;
  label: string;
  title: string;
  focus?: string | null;
  estimated_duration_min?: number | null;
  blocks: WorkoutBlockPayload[];
  cardio_programs?: CardioProgramPayload[];
}

export interface WorkoutMicrocyclePayload {
  week_number: number;
  label?: string | null;
  mesocycle_position?: number | null;
  mesocycle_name?: string | null;
  mesocycle_focus?: string | null;
  mesocycle_start_week?: number | null;
  mesocycle_end_week?: number | null;
  is_deload?: boolean;
  volume_multiplier?: number;
  intensity_multiplier?: number;
  notes?: string | null;
  days: WorkoutDayPayload[];
}

export interface ProgramPayload {
  name: string;
  objective?: string | null;
  description?: string | null;
  level: Difficulty;
  frequency_per_week?: number;
  duration_weeks?: number;
  estimated_duration_min?: number;
  change_summary?: string | null;
  microcycles: WorkoutMicrocyclePayload[];
}

export interface WorkoutSetLog {
  set_number: number;
  reps?: number | null;
  load_kg?: number | null;
  duration_sec?: number | null;
  distance_m?: number | null;
  rpe?: number | null;
  rir?: number | null;
  is_warmup?: boolean;
  completed: boolean;
}

export interface DraftExerciseState extends WorkoutExercisePayload {
  exercise: Pick<Exercise, 'id' | 'name' | 'illustration_key'> & { primary_muscle?: MuscleGroup | null };
}
