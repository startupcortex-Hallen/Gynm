-- 0012: identificadores anatômicos reais do catálogo open-anatomy-3d
-- Os valores anteriores (pectoralis_major_l, biceps_brachii_l, forearm_l etc.) não existem
-- no catálogo do modelo GLB e impediam o destaque muscular no visualizador 3D.
-- Chaves verificadas contra ANATOMY_BY_KEY do pacote open-anatomy-3d 0.1.0.

update public.muscle_groups set anatomy_keys = array['chest_muscles_l', 'chest_muscles_r'] where slug = 'peitoral';
update public.muscle_groups set anatomy_keys = array['back_muscles_l', 'back_muscles_r', 'trapezius_l', 'trapezius_r'] where slug = 'costas';
update public.muscle_groups set anatomy_keys = array['deltoid_l', 'deltoid_r', 'shoulder_muscles_l', 'shoulder_muscles_r'] where slug = 'ombros';
update public.muscle_groups set anatomy_keys = array['upper_arm_muscles_l', 'upper_arm_muscles_r'] where slug in ('biceps', 'triceps');
update public.muscle_groups set anatomy_keys = array['forearm_muscles_l', 'forearm_muscles_r'] where slug = 'antebracos';
update public.muscle_groups set anatomy_keys = array['abdominal_muscles'] where slug = 'abdomen';
update public.muscle_groups set anatomy_keys = array['quadriceps_l', 'quadriceps_r'] where slug = 'quadriceps';
update public.muscle_groups set anatomy_keys = array['hamstrings_l', 'hamstrings_r'] where slug = 'posterior-coxa';
update public.muscle_groups set anatomy_keys = array['gluteal_l', 'gluteal_r'] where slug in ('gluteos', 'abdutores');
update public.muscle_groups set anatomy_keys = array['calf_l', 'calf_r'] where slug = 'panturrilhas';
update public.muscle_groups set anatomy_keys = array['trapezius_l', 'trapezius_r'] where slug = 'trapezio';
update public.muscle_groups set anatomy_keys = array['adductors_l', 'adductors_r'] where slug = 'adutores';
update public.muscle_groups set anatomy_keys = array[
  'abdominal_muscles', 'adductors_l', 'adductors_r', 'back_muscles_l', 'back_muscles_r',
  'calf_l', 'calf_r', 'chest_muscles_l', 'chest_muscles_r', 'deltoid_l', 'deltoid_r',
  'forearm_muscles_l', 'forearm_muscles_r', 'gluteal_l', 'gluteal_r', 'hamstrings_l', 'hamstrings_r',
  'quadriceps_l', 'quadriceps_r', 'shoulder_muscles_l', 'shoulder_muscles_r', 'trapezius_l', 'trapezius_r',
  'upper_arm_muscles_l', 'upper_arm_muscles_r'
] where slug = 'corpo-inteiro';
