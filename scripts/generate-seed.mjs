import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  achievements, contentItems, divisions, equipmentCategories, equipmentItems, methods,
} from './seed-reference-data.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'scripts', 'data');
const outDir = path.join(root, 'supabase', 'seeds');
await mkdir(outDir, { recursive: true });

function uuidFor(key) {
  const h = createHash('md5').update(key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const q = (value) => `'${String(value ?? '').replace(/'/g, "''")}'`;
const j = (value) => `$j$${JSON.stringify(value)}$j$::jsonb`;
const arr = (values) => (values && values.length ? `ARRAY[${values.map(q).join(', ')}]::text[]` : "'{}'::text[]");
const nullable = (value) => (value === null || value === undefined || value === '' ? 'null' : q(value));

const muscleSeeds = [
  ['peitoral', 'Peitoral', 'Tronco anterior', 'front', ['pectoralis_major_l', 'pectoralis_major_r']],
  ['costas', 'Costas', 'Tronco posterior', 'back', ['latissimus_dorsi_l', 'latissimus_dorsi_r', 'trapezius_l', 'trapezius_r', 'rhomboid_l', 'rhomboid_r']],
  ['ombros', 'Ombros', 'Membros superiores', 'both', ['deltoid_l', 'deltoid_r']],
  ['biceps', 'Bíceps', 'Membros superiores', 'front', ['biceps_brachii_l', 'biceps_brachii_r']],
  ['triceps', 'Tríceps', 'Membros superiores', 'back', ['triceps_brachii_l', 'triceps_brachii_r']],
  ['antebracos', 'Antebraços', 'Membros superiores', 'both', ['forearm_l', 'forearm_r']],
  ['abdomen', 'Abdômen', 'Tronco anterior', 'front', ['rectus_abdominis', 'external_oblique_l', 'external_oblique_r']],
  ['quadriceps', 'Quadríceps', 'Membros inferiores', 'front', ['quadriceps_femoris_l', 'quadriceps_femoris_r']],
  ['posterior-coxa', 'Posterior de coxa', 'Membros inferiores', 'back', ['hamstring_l', 'hamstring_r']],
  ['gluteos', 'Glúteos', 'Membros inferiores', 'back', ['gluteus_maximus_l', 'gluteus_maximus_r', 'gluteus_medius_l', 'gluteus_medius_r']],
  ['panturrilhas', 'Panturrilhas', 'Membros inferiores', 'back', ['gastrocnemius_l', 'gastrocnemius_r', 'soleus_l', 'soleus_r']],
  ['trapezio', 'Trapézio', 'Tronco posterior', 'back', ['trapezius_l', 'trapezius_r']],
  ['adutores', 'Adutores', 'Membros inferiores', 'front', ['adductor_l', 'adductor_r']],
  ['abdutores', 'Abdutores', 'Membros inferiores', 'back', ['gluteus_medius_l', 'gluteus_medius_r']],
  ['corpo-inteiro', 'Corpo inteiro', 'Sistema completo', 'both', []],
];
const muscleId = Object.fromEntries(muscleSeeds.map(([slug]) => [slug, uuidFor(`muscle:${slug}`)]));
const exCatSeeds = [
  ['forca', 'Força'], ['hipertrofia', 'Hipertrofia'], ['cardio', 'Cardio'], ['core', 'Core'],
  ['pliometria', 'Pliometria'], ['funcional', 'Funcional'], ['mobilidade', 'Mobilidade'],
];
const exCatId = Object.fromEntries(exCatSeeds.map(([slug]) => [slug, uuidFor(`excat:${slug}`)]));
const eqCatUnit = { 'Máquinas guiadas': 'maquinas-guiadas', 'Pesos livres': 'pesos-livres', 'Cabos e polias': 'cabos-polias', 'Equipamentos funcionais': 'funcionais', 'Aeróbicos': 'aerobicos', 'Peso corporal': 'peso-corporal', 'Acessórios e apoio': 'acessorios' };
const eqCatId = Object.fromEntries(equipmentCategories.map(([slug]) => [slug, uuidFor(`eqcat:${slug}`)]));
const equipmentId = Object.fromEntries(equipmentItems.map((item) => [item.name, uuidFor(`equipment:${item.name}`)]));
const methodId = Object.fromEntries(methods.map((item) => [item.slug, uuidFor(`method:${item.slug}`)]));
const divisionId = Object.fromEntries(divisions.map((item) => [item.slug, uuidFor(`division:${item.slug}`)]));

let base = [];
base.push('-- Dados de referência do LIMOVE. Todos os registros são editáveis pela proprietária.');
base.push('begin;');
for (const [i, [slug, name, region, view, keys]] of muscleSeeds.entries()) {
  base.push(`insert into public.muscle_groups(id, slug, name, region, view_side, anatomy_keys, sort_order) values (${q(muscleId[slug])}, ${q(slug)}, ${q(name)}, ${q(region)}, ${q(view)}, ${arr(keys)}, ${i + 1}) on conflict (slug) do nothing;`);
}
for (const [i, [slug, name]] of exCatSeeds.entries()) {
  base.push(`insert into public.exercise_categories(id, slug, name, sort_order) values (${q(exCatId[slug])}, ${q(slug)}, ${q(name)}, ${i + 1}) on conflict (slug) do nothing;`);
}
for (const [i, [slug, name, description, icon]] of equipmentCategories.entries()) {
  base.push(`insert into public.equipment_categories(id, slug, name, description, icon, sort_order) values (${q(eqCatId[slug])}, ${q(slug)}, ${q(name)}, ${q(description)}, ${q(icon)}, ${i + 1}) on conflict (slug) do nothing;`);
}
for (const item of equipmentItems) {
  base.push(`insert into public.equipment(id, name, alternative_name, category_id, description, primary_muscle_group_id, instructions, cautions, illustration_key, tags, is_seed) values (${q(equipmentId[item.name])}, ${q(item.name)}, ${q(item.alt)}, ${q(eqCatId[item.cat])}, ${q(item.description)}, ${q(muscleId[item.muscle])}, ${q(item.instructions)}, ${q(item.cautions)}, ${q(`equipment-${item.icon}`)}, ${arr(item.tags)}, true) on conflict (id) do nothing;`);
}
for (const m of methods) {
  base.push(`insert into public.training_methods(id, slug, name, short_description, description, level_min, requires_supervision, config, sort_order, is_seed) values (${q(methodId[m.slug])}, ${q(m.slug)}, ${q(m.name)}, ${q(m.shortDescription)}, ${q(m.description)}, ${q(m.levelMin)}, ${m.requiresSupervision}, ${j({ tags: m.tags })}, ${m.sort}, true) on conflict (slug) do nothing;`);
}
for (const d of divisions) {
  base.push(`insert into public.training_divisions(id, slug, name, description, structure, default_frequency, is_seed) values (${q(divisionId[d.slug])}, ${q(d.slug)}, ${q(d.name)}, ${q(d.description)}, ${arr(d.structure)}, ${d.freq}, true) on conflict (slug) do nothing;`);
}
for (const a of achievements) {
  const id = uuidFor(`achievement:${a.code}`);
  base.push(`insert into public.achievements(id, code, title, description, icon, rule, points, category, sort_order) values (${q(id)}, ${q(a.code)}, ${q(a.title)}, ${q(a.description)}, ${q(a.icon)}, ${j(a.rule)}, ${a.points}, ${q(a.category)}, ${a.sort}) on conflict (code) do nothing;`);
}
for (const [i, c] of contentItems.entries()) {
  const id = uuidFor(`content:${c.title}`);
  base.push(`insert into public.content_items(id, title, subtitle, body, type, audience, status, is_featured, sort_order) values (${q(id)}, ${q(c.title)}, ${q(c.subtitle)}, ${q(c.body)}, ${q(c.type)}, 'all', 'active', ${c.featured}, ${c.sort}) on conflict (id) do nothing;`);
}
base.push(`insert into public.app_settings(key, value) values ('community_enabled', 'true'::jsonb), ('app_name', '"LIMOVE"'::jsonb), ('community_guidelines', '"Respeite outros alunos, não compartilhe dados pessoais ou orientações médicas e denuncie conteúdos inadequados."'::jsonb) on conflict (key) do nothing;`);
base.push('commit;');
await writeFile(path.join(outDir, '001_base.sql'), base.join('\n'), 'utf8');

const ptAll = JSON.parse(await readFile(path.join(dataDir, 'movekit-pt.json'), 'utf8'));
const movekit = JSON.parse(await readFile(path.join(dataDir, 'movekit-exercises.json'), 'utf8')).exercises;
const pt = ptAll.exercises;

const muscleMap = { Chest: 'peitoral', Back: 'costas', Shoulders: 'ombros', Biceps: 'biceps', Triceps: 'triceps', Forearms: 'antebracos', Core: 'abdomen', Quadriceps: 'quadriceps', Hamstrings: 'posterior-coxa', Glutes: 'gluteos', Calves: 'panturrilhas', Trapezius: 'trapezio', Adductors: 'adutores', 'Lower Back': 'costas', Tibialis: 'panturrilhas', Neck: 'trapezio' };
const equipmentMap = {
  Backpack: 'Peso corporal', Band: 'Elásticos', Barbell: 'Barras retas', 'Battle Ropes': 'Corda naval', Bench: 'Banco', Bicycle: 'Bicicleta ergométrica',
  Bodyweight: 'Peso corporal', Box: 'Caixa pliométrica', 'Cable Machine': 'Polia ajustável', Chair: 'Cadeira', 'Dip Bars': 'Paralelas', Dumbbell: 'Halteres',
  'Foam Roller': 'Rolo miofascial', Kettlebell: 'Kettlebells', Machine: 'Máquina guiada (genérica)', 'Medicine Ball': 'Medicine ball', 'Pull-up Bar': 'Barra fixa',
  'Stability Ball': 'Bola suíça', 'Suspension Straps': 'TRX', 'Weight Plate': 'Anilhas', 'Wrist Roller': 'Rolo de punho',
};
const patternCues = {
  Push: { position: 'Estabeleça uma base estável, com abdômen firme e escápulas controladas antes de iniciar o empurrão.', execution: 'Empurre a carga de forma controlada e retorne sem perder o alinhamento do tronco e dos punhos.', errors: ['Abrir os cotovelos de forma excessiva e perder o controle da trajetória.', 'Usar impulso do tronco ou da lombar para vencer o ponto mais difícil.', 'Travar as articulações de forma brusca no fim do movimento.'], breathing: 'Expire durante a fase de empurrar e inspire ao retornar de forma controlada.', cautions: 'Interrompa se sentir dor aguda no ombro, cotovelo ou punho.' },
  Pull: { position: 'Posicione o tronco de forma estável, com o peito aberto e os ombros longe das orelhas.', execution: 'Puxe conduzindo os cotovelos para trás e aproxime as escápulas; retorne devagar sem soltar a tensão.', errors: ['Encolher os ombros em direção às orelhas.', 'Balançar o tronco para gerar impulso.', 'Puxar atrás da nuca ou com amplitude que force o pescoço.'], breathing: 'Expire ao puxar e inspire durante o retorno controlado.', cautions: 'Ajuste a pegada e a carga para manter o pescoço e os ombros confortáveis.' },
  Squat: { position: 'Afaste os pés em uma base firme, aponte levemente os joelhos na direção dos pés e mantenha o tronco organizado.', execution: 'Desça com controle até a profundidade que preserve o alinhamento da coluna e suba empurrando o chão.', errors: ['Deixar os joelhos colapsarem para dentro.', 'Levantar o calcanhar ou perder o apoio dos pés.', 'Arredondar a lombar para buscar profundidade excessiva.'], breathing: 'Inspire antes de descer, expire na subida e estabilize o core durante todo o movimento.', cautions: 'Reduza a amplitude se sentir dor no joelho ou na lombar.' },
  Hinge: { position: 'Mantenha os pés firmes, joelhos levemente flexionados e a coluna neutra antes de inclinar o quadril.', execution: 'Leve o quadril para trás mantendo a carga próxima ao corpo e retorne estendendo o quadril sem hiperextender a lombar.', errors: ['Arredondar as costas ao descer.', 'Agachar demais e transformar o movimento em agachamento.', 'Hiperextender o quadril no topo.'], breathing: 'Inspire ao iniciar a descida, expire ao estender o quadril e mantenha o core firme.', cautions: 'Interrompa se sentir dor lombar ou tensão excessiva nos posteriores.' },
  Lunge: { position: 'Dê um passo ou posicione os pés em base estável, mantendo o tronco ereto e o abdômen ativo.', execution: 'Desça flexionando as duas pernas com controle e retorne empurrando pelo pé da frente.', errors: ['Colapsar o joelho da frente para dentro.', 'Inclinar o tronco para frente sem controle.', 'Dar passos curtos demais e sobrecarregar o joelho.'], breathing: 'Inspire ao descer e expire ao empurrar para voltar.', cautions: 'Use apoio lateral se precisar de equilíbrio.' },
  Core: { position: 'Alinhe costelas e pelve, mantenha o abdômen firme e respire de forma contínua.', execution: 'Execute o movimento sem gerar impulso; mantenha a lombar controlada e pare quando perder o alinhamento.', errors: ['Arquear a lombar para completar a repetição.', 'Prender a respiração.', 'Usar impulso de cabeça, braços ou quadril.'], breathing: 'Expire durante a fase de maior esforço e inspire no retorno, sem prender a respiração.', cautions: 'Interrompa se sentir dor lombar ou no pescoço.' },
  Isolation: { position: 'Estabilize o corpo e ajuste o eixo da articulação ao movimento, mantendo os ombros relaxados.', execution: 'Execute apenas a amplitude articular prevista, com contração consciente e retorno controlado.', errors: ['Usar impulso do corpo para mover a carga.', 'Aumentar a amplitude além do conforto articular.', 'Perder o controle na fase de retorno.'], breathing: 'Expire na contração e inspire no retorno.', cautions: 'Reduza a carga se a técnica ou o conforto articular piorarem.' },
  Carry: { position: 'Adote postura ereta, abdômen firme, escápulas organizadas e carga bem distribuída.', execution: 'Caminhe com passos controlados ou mantenha a posição pelo tempo prescrito sem perder a postura.', errors: ['Inclinar o tronco para o lado da carga.', 'Encolher os ombros.', 'Acelerar os passos e perder o controle.'], breathing: 'Respire de forma ritmada e mantenha o core firme sem prender a respiração.', cautions: 'Verifique o espaço livre e a integridade dos equipamentos.' },
  Plyometric: { position: 'Use piso firme, aterrissagem silenciosa e amplitude compatível com seu nível.', execution: 'Execute de forma explosiva, mas priorize a aterrissagem controlada e a recuperação entre repetições.', errors: ['Aterrissar com joelhos rígidos ou colapsados.', 'Pular em superfície instável ou escorregadia.', 'Acumular fadiga e perder a qualidade da aterrissagem.'], breathing: 'Expire no impulso e estabilize a respiração após a aterrissagem.', cautions: 'Não inicie pliometria sem base de força e sem progressão.' },
  Cardio: { position: 'Ajuste equipamento, vestimenta e intensidade inicial; mantenha postura confortável e respiração ritmada.', execution: 'Mantenha o ritmo prescrito, controlando respiração e técnica ao longo de toda a duração.', errors: ['Iniciar em intensidade máxima sem aquecimento.', 'Apoiar-se excessivamente no equipamento.', 'Ignorar sinais de tontura ou dor.'], breathing: 'Mantenha respiração ritmada; se não conseguir falar frases curtas, reduza a intensidade.', cautions: 'Interrompa em caso de dor no peito, tontura ou falta de ar anormal.' },
  Mobility: { position: 'Encontre uma posição estável e confortável, usando apoio quando necessário.', execution: 'Mova-se lentamente até o limite confortável, sem dor, e retorne com controle.', errors: ['Forçar a amplitude.', 'Fazer movimentos balísticos rápidos.', 'Prender a respiração.'], breathing: 'Respire de forma lenta e contínua, aprofundando o movimento ao expirar.', cautions: 'Mobilidade não deve causar dor; respeite seus limites.' },
  Stretch: { position: 'Posicione o corpo com apoio confortável e alinhamento neutro.', execution: 'Alongue de forma suave até uma tensão tolerável e mantenha sem balançar.', errors: ['Forçar além do desconforto.', 'Fazer movimento brusco.', 'Prender a respiração.'], breathing: 'Respire normalmente e relaxe a musculatura a cada expiração.', cautions: 'Evite alongar intensamente áreas lesionadas sem orientação.' },
  Rotation: { position: 'Estabilize quadril ou tronco conforme o apoio e mantenha o core firme.', execution: 'Gire de forma controlada a partir do segmento correto e retorne sem perder o alinhamento.', errors: ['Girar usando impulso.', 'Mover segmentos que deveriam permanecer estáveis.', 'Perder o controle da respiração.'], breathing: 'Expire durante a rotação e inspire ao retornar.', cautions: 'Reduza a amplitude se sentir desconforto na coluna.' },
  'Hip Abduction': { position: 'Mantenha o tronco e a pelve estáveis, com os pés e joelhos alinhados.', execution: 'Afaste a perna ou coxa contra a resistência e retorne com controle.', errors: ['Inclinar o tronco para ganhar amplitude.', 'Girar o pé para fora para compensar.', 'Usar impulso.'], breathing: 'Expire ao afastar e inspire no retorno.', cautions: 'Interrompa se sentir dor na lateral do quadril.' },
};
const categoryByPattern = { Cardio: 'cardio', Core: 'core', Plyometric: 'pliometria', Mobility: 'mobilidade', Stretch: 'mobilidade', Carry: 'funcional', Rotation: 'core', 'Hip Abduction': 'forca' };
const sentenceSplit = (text) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 12);
const slugify = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const exerciseRows = [];
const relationRows = [];
const exBySlug = new Map();
for (const e of movekit) {
  const localized = pt[e.slug];
  if (!localized || !localized.name) continue;
  const id = uuidFor(`exercise:${e.slug}`);
  const primarySlug = muscleMap[e.primaryMuscles?.[0]] ?? 'corpo-inteiro';
  const pattern = e.movementPattern?.[0] ?? 'Isolation';
  const cue = patternCues[pattern] ?? patternCues.Isolation;
  const categorySlug = categoryByPattern[pattern] ?? (e.primaryMuscles?.length > 1 && pattern === 'Isolation' ? 'hipertrofia' : 'forca');
  const description = localized.description || `${localized.name}: exercício de ${ptAll.patterns?.[pattern] ?? pattern}.`;
  const steps = [...sentenceSplit(description), cue.position, cue.execution];
  const difficulty = ['beginner', 'intermediate', 'advanced'].includes(e.difficulty) ? e.difficulty : 'intermediate';
  const equipmentNames = (e.equipment ?? []).map((name) => equipmentMap[name]).filter(Boolean);
  const tags = [...new Set([slugify(pattern), difficulty, ...(e.equipment ?? []).map((x) => slugify(eqCatUnit[x] ?? x)), ...(e.isUnilateral ? ['unilateral'] : [])])];
  exBySlug.set(e.slug, { id, name: localized.name, primarySlug, difficulty });
  exerciseRows.push({ id, slug: e.slug, name: localized.name, original: e.name, description, steps, primarySlug, categorySlug, difficulty, pattern, mechanic: e.mechanic, forceType: e.forceType, position: cue.position, execution: cue.execution, errors: cue.errors, breathing: cue.breathing, cautions: cue.cautions, tips: ['Registre carga e repetições para acompanhar sua progressão.', 'Priorize técnica consistente antes de aumentar a carga.'], illustration: `pattern-${slugify(pattern)}`, tags, sourceUrl: e.url, muscles: [[primarySlug, 'primary'], ...(e.secondaryMuscles ?? []).map((m) => [muscleMap[m], 'secondary']).filter(([slug]) => slug && slug !== primarySlug)], equipmentNames });
}

const chunks = [];
const chunkSize = 100;
for (let start = 0; start < exerciseRows.length; start += chunkSize) {
  const chunk = exerciseRows.slice(start, start + chunkSize);
  const lines = ['begin;'];
  for (const x of chunk) {
    lines.push(`insert into public.exercises(id, slug, name, original_name, description, steps, primary_muscle_group_id, category_id, difficulty, movement_pattern, mechanic, force_type, position_initial, execution, common_errors, breathing, cautions, tips, illustration_key, tags, source_name, source_url, source_license, is_seed) values (${q(x.id)}, ${q(x.slug)}, ${q(x.name)}, ${q(x.original)}, ${q(x.description)}, ${j(x.steps)}, ${q(muscleId[x.primarySlug])}, ${q(exCatId[x.categorySlug])}, ${q(x.difficulty)}, ${q(x.pattern)}, ${nullable(x.mechanic)}, ${nullable(x.forceType)}, ${q(x.position)}, ${q(x.execution)}, ${j(x.errors)}, ${q(x.breathing)}, ${q(x.cautions)}, ${j(x.tips)}, ${q(x.illustration)}, ${arr(x.tags)}, 'MoveKit Exercise Database', ${q(x.sourceUrl)}, 'CC BY 4.0', true) on conflict (slug) do nothing;`);
    const seenMuscles = new Set();
    for (const [slug, role] of x.muscles) {
      if (!slug || seenMuscles.has(slug)) continue;
      seenMuscles.add(slug);
      lines.push(`insert into public.exercise_muscles(exercise_id, muscle_group_id, role) values (${q(x.id)}, ${q(muscleId[slug])}, ${q(role)}) on conflict do nothing;`);
    }
    for (const eq of [...new Set(x.equipmentNames)]) {
      lines.push(`insert into public.exercise_equipment(exercise_id, equipment_id, is_required) values (${q(x.id)}, ${q(equipmentId[eq])}, true) on conflict do nothing;`);
    }
  }
  lines.push('commit;');
  const file = `exercises_${String(chunks.length + 1).padStart(2, '0')}.sql`;
  await writeFile(path.join(outDir, file), lines.join('\n'), 'utf8');
  chunks.push(file);
}

function requireEx(slug) {
  const found = exBySlug.get(slug);
  if (!found) throw new Error(`Slug de exercício não encontrado: ${slug}`);
  return found;
}

const templates = [
  {
    name: 'Full Body — Iniciante', objective: 'Adaptação e técnica', level: 'beginner', division: 'full-body', freq: 3, duration: 45,
    description: 'Modelo inicial de corpo inteiro com três sessões alternadas, foco em técnica e progressão gradual.',
    days: [
      { label: 'A', title: 'Corpo inteiro — Empurrar e pernas', focus: 'Peito, ombros, quadríceps e core', ex: [['bodyweight-squat', 3, 10, 12, 60], ['dumbbell-bench-press', 3, 8, 12, 90], ['lat-pulldown', 3, 8, 12, 90], ['dumbbell-lateral-raise', 3, 12, 15, 60], ['front-plank', 3, 20, 40, 45]] },
      { label: 'B', title: 'Corpo inteiro — Puxar e posterior', focus: 'Costas, posterior de coxa e glúteos', ex: [['dumbbell-stiff-leg-deadlift', 3, 8, 12, 90], ['dumbbell-seated-overhead-press', 3, 8, 12, 90], ['machine-seated-cable-row', 3, 8, 12, 90], ['machine-leg-extension', 3, 10, 12, 60], ['bicycle-crunches', 3, 12, 20, 45]] },
      { label: 'C', title: 'Corpo inteiro — Consolidação', focus: 'Pernas, costas e braços', ex: [['machine-leg-press', 3, 10, 12, 90], ['dumbbell-row-bilateral', 3, 8, 12, 90], ['dumbbell-lateral-raise', 3, 12, 15, 60], ['cable-rope-pushdown', 3, 10, 12, 60], ['standing-calf-raise-machine', 3, 12, 15, 60]] },
    ],
  },
  {
    name: 'ABC — Hipertrofia', objective: 'Hipertrofia', level: 'intermediate', division: 'abc', freq: 3, duration: 60,
    description: 'Divisão ABC clássica com empurrar, puxar e pernas, volume moderado a alto e faixas de 8 a 15 repetições.',
    days: [
      { label: 'A', title: 'Peito, ombros e tríceps', focus: 'Empurrar', ex: [['barbell-bench-press', 4, 8, 12, 120], ['machine-pec-fly', 3, 12, 15, 60], ['dumbbell-seated-overhead-press', 3, 8, 12, 90], ['dumbbell-lateral-raise', 3, 12, 15, 60], ['cable-rope-pushdown', 3, 10, 12, 60], ['cable-overhead-tricep-press', 3, 10, 12, 60]] },
      { label: 'B', title: 'Costas e bíceps', focus: 'Puxar', ex: [['wide-grip-lat-pulldown', 4, 8, 12, 90], ['machine-seated-cable-row', 4, 8, 12, 90], ['dumbbell-row-bilateral', 3, 10, 12, 90], ['cable-bar-face-pull', 3, 12, 15, 60], ['alternating-hammer-curl', 3, 10, 12, 60], ['barbell-curl', 3, 8, 12, 60]] },
      { label: 'C', title: 'Pernas e core', focus: 'Membros inferiores', ex: [['barbell-squat', 4, 8, 10, 150], ['barbell-romanian-deadlift', 4, 8, 10, 120], ['machine-leg-press', 3, 10, 12, 90], ['seated-leg-curl', 3, 10, 12, 60], ['standing-calf-raise-machine', 4, 12, 15, 60], ['bicycle-crunches', 3, 15, 20, 45]] },
    ],
  },
  {
    name: 'Upper/Lower — Força', objective: 'Força', level: 'intermediate', division: 'upper-lower', freq: 4, duration: 60,
    description: 'Quatro sessões semanais alternando membros superiores e inferiores, com compostos em faixas de força e acessórios.',
    days: [
      { label: 'Superior', title: 'Força superior', focus: 'Empurrar e puxar', ex: [['barbell-bench-press', 5, 5, 5, 180], ['barbell-bent-over-row-overhand', 4, 6, 8, 120], ['seated-barbell-military-press', 3, 6, 8, 120], ['chin-ups', 3, 6, 10, 90], ['barbell-curl', 3, 8, 10, 60], ['cable-bar-pushdown', 3, 8, 10, 60]] },
      { label: 'Inferior', title: 'Força inferior', focus: 'Agachamento e dobradiça', ex: [['barbell-squat', 5, 5, 5, 180], ['barbell-romanian-deadlift', 4, 6, 8, 120], ['machine-leg-press', 3, 10, 12, 90], ['seated-leg-curl', 3, 10, 12, 60], ['standing-calf-raise-machine', 4, 10, 15, 60], ['front-plank', 3, 30, 45, 45]] },
    ],
  },
  {
    name: 'Push/Pull/Legs', objective: 'Hipertrofia', level: 'intermediate', division: 'ppl', freq: 3, duration: 60,
    description: 'Divisão Push/Pull/Legs com seis exercícios por sessão para alunos com boa recuperação e experiência intermediária.',
    days: [
      { label: 'Push', title: 'Empurrar', focus: 'Peito, ombros e tríceps', ex: [['barbell-bench-press', 4, 6, 10, 120], ['dumbbell-seated-overhead-press', 4, 8, 12, 90], ['machine-pec-fly', 3, 12, 15, 60], ['dumbbell-lateral-raise', 4, 12, 15, 60], ['cable-rope-pushdown', 3, 10, 12, 60], ['cable-overhead-tricep-press', 3, 10, 12, 60]] },
      { label: 'Pull', title: 'Puxar', focus: 'Costas, deltoide posterior e bíceps', ex: [['lat-pulldown', 4, 8, 12, 90], ['barbell-bent-over-row-overhand', 4, 6, 10, 120], ['machine-seated-cable-row', 3, 8, 12, 90], ['cable-bar-face-pull', 4, 12, 15, 60], ['alternating-hammer-curl', 3, 10, 12, 60], ['barbell-curl', 3, 8, 12, 60]] },
      { label: 'Legs', title: 'Pernas', focus: 'Quadríceps, posterior, glúteos e panturrilhas', ex: [['barbell-squat', 4, 6, 10, 150], ['barbell-romanian-deadlift', 4, 8, 10, 120], ['machine-leg-press', 4, 10, 12, 90], ['lying-leg-curl', 3, 10, 12, 60], ['cable-hip-abduction', 3, 12, 15, 45], ['standing-calf-raise-machine', 4, 12, 15, 60]] },
    ],
  },
];

const programSpecs = [
  {
    key: 'abc-hipertrofia', name: 'ABC Hipertrofia — 4 semanas', objective: 'Hipertrofia', level: 'intermediate', division: 'abc', freq: 3, duration: 60, weeks: 4,
    description: 'Programa inicial periodizado em 4 semanas: três semanas de acúmulo progressivo e uma semana de deload. Totalmente editável pela proprietária.',
    mesos: [[1, 'Acúmulo progressivo', 'Volume e técnica', 1, 3], [2, 'Deload', 'Recuperação planejada', 4, 4]],
    weekPlan: [[1, false, 1.0, 1.0], [2, false, 1.05, 1.02], [3, false, 1.1, 1.04], [4, true, 0.6, 0.85]],
    days: [
      { weekday: 0, label: 'A', title: 'Peito, ombros e tríceps', focus: 'Empurrar', ex: [['barbell-bench-press', 4, 8, 12, 120], ['machine-pec-fly', 3, 12, 15, 60], ['dumbbell-seated-overhead-press', 3, 8, 12, 90], ['dumbbell-lateral-raise', 3, 12, 15, 60], ['cable-rope-pushdown', 3, 10, 12, 60], ['cable-overhead-tricep-press', 3, 10, 12, 60]], cardio: [] },
      { weekday: 2, label: 'B', title: 'Costas e bíceps', focus: 'Puxar', ex: [['wide-grip-lat-pulldown', 4, 8, 12, 90], ['machine-seated-cable-row', 4, 8, 12, 90], ['dumbbell-row-bilateral', 3, 10, 12, 90], ['cable-bar-face-pull', 3, 12, 15, 60], ['alternating-hammer-curl', 3, 10, 12, 60], ['barbell-curl', 3, 8, 12, 60]], cardio: [] },
      { weekday: 4, label: 'C', title: 'Pernas e core', focus: 'Membros inferiores', ex: [['barbell-squat', 4, 8, 10, 150], ['barbell-romanian-deadlift', 4, 8, 10, 120], ['machine-leg-press', 3, 10, 12, 90], ['seated-leg-curl', 3, 10, 12, 60], ['standing-calf-raise-machine', 4, 12, 15, 60], ['bicycle-crunches', 3, 15, 20, 45]], cardio: [{ modality: 'treadmill', title: 'Cardio leve pós-treino', duration_min: 15, target_zone: 'Z2', description: 'Caminhada ou trote leve em intensidade confortável.' }] },
    ],
  },
  {
    key: 'upper-lower-forca', name: 'Upper/Lower — Base de Força', objective: 'Força', level: 'intermediate', division: 'upper-lower', freq: 4, duration: 60, weeks: 4,
    description: 'Programa de base de força em quatro semanas com dois estímulos superiores e dois inferiores por semana e deload na quarta semana.',
    mesos: [[1, 'Base de força', 'Compostos com carga', 1, 3], [2, 'Deload', 'Recuperação', 4, 4]],
    weekPlan: [[1, false, 1.0, 1.0], [2, false, 1.0, 1.03], [3, false, 1.05, 1.05], [4, true, 0.6, 0.85]],
    days: [
      { weekday: 0, label: 'Superior A', title: 'Força superior A', focus: 'Empurrar e puxar', ex: [['barbell-bench-press', 5, 5, 5, 180], ['barbell-bent-over-row-overhand', 4, 6, 8, 120], ['seated-barbell-military-press', 3, 6, 8, 120], ['chin-ups', 3, 6, 10, 90], ['barbell-curl', 3, 8, 10, 60], ['cable-bar-pushdown', 3, 8, 10, 60]], cardio: [] },
      { weekday: 1, label: 'Inferior A', title: 'Força inferior A', focus: 'Agachamento e dobradiça', ex: [['barbell-squat', 5, 5, 5, 180], ['barbell-romanian-deadlift', 4, 6, 8, 120], ['machine-leg-press', 3, 10, 12, 90], ['seated-leg-curl', 3, 10, 12, 60], ['standing-calf-raise-machine', 4, 10, 15, 60]], cardio: [] },
      { weekday: 3, label: 'Superior B', title: 'Força superior B', focus: 'Puxar e empurrar', ex: [['lat-pulldown', 4, 6, 10, 120], ['dumbbell-bench-press', 4, 8, 10, 120], ['dumbbell-row-bilateral', 4, 8, 10, 90], ['dumbbell-seated-overhead-press', 3, 8, 10, 90], ['cable-bar-face-pull', 3, 12, 15, 60], ['alternating-hammer-curl', 3, 10, 12, 60]], cardio: [] },
      { weekday: 4, label: 'Inferior B', title: 'Força inferior B', focus: 'Posterior, unilateral e core', ex: [['barbell-deadlift', 4, 4, 6, 180], ['bulgarian-split-squat', 3, 8, 10, 90], ['lying-leg-curl', 3, 10, 12, 60], ['cable-hip-abduction', 3, 12, 15, 45], ['standing-calf-raise-machine', 4, 12, 15, 60], ['front-plank', 3, 30, 45, 45]], cardio: [{ modality: 'bike', title: 'Cardio regenerativo', duration_min: 15, target_zone: 'Z1-Z2', description: 'Pedalada leve para recuperação.' }] },
    ],
  },
];

const sql = ['begin;'];
for (const [tIndex, t] of templates.entries()) {
  const templateId = uuidFor(`template:${t.name}`);
  sql.push(`insert into public.workout_templates(id, name, objective, description, level, division_id, frequency_per_week, estimated_duration_min, status, is_seed) values (${q(templateId)}, ${q(t.name)}, ${q(t.objective)}, ${q(t.description)}, ${q(t.level)}, ${q(divisionId[t.division])}, ${t.freq}, ${t.duration}, 'active', true) on conflict (id) do nothing;`);
  for (const [dIndex, d] of t.days.entries()) {
    const dayId = uuidFor(`template:${t.name}:day:${d.label}`);
    sql.push(`insert into public.workout_template_days(id, template_id, position, label, title, focus) values (${q(dayId)}, ${q(templateId)}, ${dIndex}, ${q(d.label)}, ${q(d.title)}, ${q(d.focus)}) on conflict (id) do nothing;`);
    const blockId = uuidFor(`template:${t.name}:block:${d.label}`);
    sql.push(`insert into public.workout_template_blocks(id, day_id, position, block_type, rounds, rest_sec, label) values (${q(blockId)}, ${q(dayId)}, 0, 'main', 1, 60, 'Bloco principal') on conflict (id) do nothing;`);
    for (const [eIndex, [slug, sets, repsMin, repsMax, rest]] of d.ex.entries()) {
      const ex = requireEx(slug);
      const rowId = uuidFor(`template:${t.name}:block:${d.label}:ex:${eIndex}`);
      const mode = slug === 'front-plank' ? 'time' : (slug === 'bodyweight-squat' || slug === 'chin-ups' ? 'bodyweight' : 'kg');
      sql.push(`insert into public.workout_template_exercises(id, block_id, position, exercise_id, sets, reps_min, reps_max, load_mode, rest_sec, substitution_allowed) values (${q(rowId)}, ${q(blockId)}, ${eIndex}, ${q(ex.id)}, ${sets}, ${repsMin}, ${repsMax}, ${q(mode)}, ${rest}, true) on conflict (id) do nothing;`);
    }
  }
}

for (const p of programSpecs) {
  const programId = uuidFor(`program:${p.key}`);
  const versionId = uuidFor(`program:${p.key}:v1`);
  sql.push(`insert into public.workout_programs(id, name, objective, description, level, status, created_by) values (${q(programId)}, ${q(p.name)}, ${q(p.objective)}, ${q(p.description)}, ${q(p.level)}, 'draft', null) on conflict (id) do nothing;`);
  sql.push(`insert into public.workout_program_versions(id, program_id, version_no, status, change_summary, frequency_per_week, duration_weeks, estimated_duration_min, created_by, published_at) values (${q(versionId)}, ${q(programId)}, 1, 'published', 'Versão inicial de demonstração, totalmente editável.', ${p.freq}, ${p.weeks}, ${p.duration}, null, now()) on conflict (id) do nothing;`);
  sql.push(`update public.workout_programs set current_version_id = ${q(versionId)}, status = 'published' where id = ${q(programId)};`);
  for (const [position, name, focus, startWeek, endWeek] of p.mesos) {
    const mesoId = uuidFor(`program:${p.key}:meso:${position}`);
    sql.push(`insert into public.training_mesocycles(id, version_id, position, name, focus, start_week, end_week) values (${q(mesoId)}, ${q(versionId)}, ${position}, ${q(name)}, ${q(focus)}, ${startWeek}, ${endWeek}) on conflict (id) do nothing;`);
  }
  for (const [weekNumber, deload, volumeMult, intensityMult] of p.weekPlan) {
    const mesoPos = weekNumber <= p.mesos[0][4] ? 1 : 2;
    const microId = uuidFor(`program:${p.key}:week:${weekNumber}`);
    const mesoName = p.mesos.find((m) => m[0] === mesoPos)[1];
    sql.push(`insert into public.training_microcycles(id, version_id, mesocycle_id, week_number, label, is_deload, volume_multiplier, intensity_multiplier, notes) values (${q(microId)}, ${q(versionId)}, ${q(uuidFor(`program:${p.key}:meso:${mesoPos}`))}, ${weekNumber}, ${q(`Semana ${weekNumber}${deload ? ' — Deload' : ''}`)}, ${deload}, ${volumeMult}, ${intensityMult}, ${deload ? q('Semana de recuperação planejada: reduza volume e mantenha técnica impecável.') : 'null'}) on conflict (id) do nothing;`);
    for (const [dIndex, d] of p.days.entries()) {
      const dayId = uuidFor(`program:${p.key}:week:${weekNumber}:day:${d.label}`);
      sql.push(`insert into public.workout_program_days(id, microcycle_id, weekday, position, label, title, focus, estimated_duration_min) values (${q(dayId)}, ${q(microId)}, ${d.weekday}, ${dIndex}, ${q(d.label)}, ${q(d.title)}, ${q(d.focus)}, 55) on conflict (id) do nothing;`);
      const blockId = uuidFor(`program:${p.key}:week:${weekNumber}:day:${d.label}:block`);
      sql.push(`insert into public.workout_program_blocks(id, day_id, position, block_type, rounds, rest_sec, label) values (${q(blockId)}, ${q(dayId)}, 0, 'main', 1, 90, 'Bloco principal') on conflict (id) do nothing;`);
      for (const [eIndex, [slug, sets, repsMin, repsMax, rest]] of d.ex.entries()) {
        const ex = requireEx(slug);
        const rowId = uuidFor(`program:${p.key}:week:${weekNumber}:day:${d.label}:ex:${eIndex}`);
        const mode = slug === 'front-plank' ? 'time' : (['chin-ups', 'barbell-squat', 'barbell-deadlift'].includes(slug) ? 'kg' : 'kg');
        const durationSec = mode === 'time' ? Math.max(repsMin, 30) : null;
        sql.push(`insert into public.workout_program_exercises(id, block_id, position, exercise_id, sets, reps_min, reps_max, load_mode, rest_sec, rpe_target, duration_sec, substitution_allowed, progression_rule) values (${q(rowId)}, ${q(blockId)}, ${eIndex}, ${q(ex.id)}, ${sets}, ${repsMin}, ${repsMax}, ${q(mode)}, ${slug === 'front-plank' ? 45 : rest}, 8, ${durationSec ?? 'null'}, true, ${j({ type: 'double_progression', min_increment_kg: 2.5, max_increment_pct: 5 })} ) on conflict (id) do nothing;`);
      }
      for (const [cIndex, c] of (d.cardio ?? []).entries()) {
        const cardioId = uuidFor(`program:${p.key}:week:${weekNumber}:day:${d.label}:cardio:${c.modality}`);
        sql.push(`insert into public.cardio_programs(id, version_id, day_id, position, modality, title, description, duration_min, target_zone, intervals, notes) values (${q(cardioId)}, ${q(versionId)}, ${q(dayId)}, ${cIndex}, ${q(c.modality)}, ${q(c.title)}, ${q(c.description)}, ${c.duration_min}, ${q(c.target_zone)}, '[]'::jsonb, null) on conflict (id) do nothing;`);
      }
    }
  }
}

const challengeId = uuidFor('challenge:primeiro-mes');
sql.push(`insert into public.challenges(id, title, description, metric, target_value, unit, starts_on, ends_on, visibility, created_by, status) values (${q(challengeId)}, 'Primeiro mês em movimento', 'Conclua 8 treinos no período para desenvolver consistência desde o início.', 'completed_sessions', 8, 'treinos', current_date, current_date + 30, 'public', null, 'active') on conflict (id) do nothing;`);
sql.push('commit;');
await writeFile(path.join(outDir, '090_templates_programs.sql'), sql.join('\n'), 'utf8');

const restSeed = {
  muscles: muscleSeeds.map(([slug, name, region, view, keys], i) => ({ id: muscleId[slug], slug, name, region, view_side: view, anatomy_keys: keys, sort_order: i + 1 })),
  exercise_categories: exCatSeeds.map(([slug, name], i) => ({ id: exCatId[slug], slug, name, sort_order: i + 1 })),
  equipment_categories: equipmentCategories.map(([slug, name, description, icon], i) => ({ id: eqCatId[slug], slug, name, description, icon, sort_order: i + 1 })),
  equipment: equipmentItems.map((item) => ({ id: equipmentId[item.name], name: item.name, alternative_name: item.alt, category_id: eqCatId[item.cat], description: item.description, primary_muscle_group_id: muscleId[item.muscle], instructions: item.instructions, cautions: item.cautions, illustration_key: `equipment-${item.icon}`, tags: item.tags, is_seed: true, status: 'active' })),
  training_methods: methods.map((m) => ({ id: methodId[m.slug], slug: m.slug, name: m.name, short_description: m.shortDescription, description: m.description, level_min: m.levelMin, requires_supervision: m.requiresSupervision, config: { tags: m.tags }, sort_order: m.sort, is_seed: true, status: 'active' })),
  training_divisions: divisions.map((d) => ({ id: divisionId[d.slug], slug: d.slug, name: d.name, description: d.description, structure: d.structure, default_frequency: d.freq, is_seed: true, status: 'active' })),
  achievements: achievements.map((a) => ({ id: uuidFor(`achievement:${a.code}`), code: a.code, title: a.title, description: a.description, icon: a.icon, rule: a.rule, points: a.points, category: a.category, sort_order: a.sort, is_active: true })),
  content_items: contentItems.map((c) => ({ id: uuidFor(`content:${c.title}`), title: c.title, subtitle: c.subtitle, body: c.body, type: c.type, audience: 'all', status: 'active', is_featured: c.featured, sort_order: c.sort })),
  app_settings: [
    { key: 'community_enabled', value: true },
    { key: 'app_name', value: 'LIMOVE' },
    { key: 'community_guidelines', value: 'Respeite outros alunos, não compartilhe dados pessoais ou orientações médicas e denuncie conteúdos inadequados.' },
  ],
  exercises: exerciseRows.map((x) => ({
    id: x.id, slug: x.slug, name: x.name, original_name: x.original, description: x.description, steps: x.steps,
    primary_muscle_group_id: muscleId[x.primarySlug], category_id: exCatId[x.categorySlug], difficulty: x.difficulty,
    movement_pattern: x.pattern, mechanic: x.mechanic ?? null, force_type: x.forceType ?? null, position_initial: x.position,
    execution: x.execution, common_errors: x.errors, breathing: x.breathing, cautions: x.cautions, tips: x.tips,
    illustration_key: x.illustration, tags: x.tags, source_name: 'MoveKit Exercise Database', source_url: x.sourceUrl,
    source_license: 'CC BY 4.0', is_seed: true, status: 'active',
    _muscles: [...new Map(x.muscles.filter(([slug]) => Boolean(slug)).map(([slug, role]) => [slug, role])).entries()].map(([slug, role]) => ({ exercise_id: x.id, muscle_group_id: muscleId[slug], role })),
    _equipment: [...new Set(x.equipmentNames)].map((name) => ({ exercise_id: x.id, equipment_id: equipmentId[name], is_required: true })),
  })),
  templates: templates.map((t) => ({ id: uuidFor(`template:${t.name}`), name: t.name, objective: t.objective, description: t.description, level: t.level, division_id: divisionId[t.division], frequency_per_week: t.freq, estimated_duration_min: t.duration, status: 'active', is_seed: true, days: t.days.map((d, di) => ({ id: uuidFor(`template:${t.name}:day:${d.label}`), position: di, label: d.label, title: d.title, focus: d.focus, blocks: [{ id: uuidFor(`template:${t.name}:block:${d.label}`), position: 0, block_type: 'main', rounds: 1, rest_sec: 60, label: 'Bloco principal', exercises: d.ex.map(([slug, sets, repsMin, repsMax, rest], ei) => ({ id: uuidFor(`template:${t.name}:block:${d.label}:ex:${ei}`), position: ei, exercise_id: requireEx(slug).id, sets, reps_min: repsMin, reps_max: repsMax, load_mode: slug === 'front-plank' ? 'time' : (['bodyweight-squat', 'chin-ups'].includes(slug) ? 'bodyweight' : 'kg'), rest_sec: rest, substitution_allowed: true })) }] })) })),
  programs: programSpecs.map((p) => ({ id: uuidFor(`program:${p.key}`), versionId: uuidFor(`program:${p.key}:v1`), name: p.name, objective: p.objective, description: p.description, level: p.level, frequency: p.freq, duration: p.duration, weeks: p.weeks, mesos: p.mesos, weekPlan: p.weekPlan, days: p.days })),
  challenge: { id: uuidFor('challenge:primeiro-mes'), title: 'Primeiro mês em movimento', description: 'Conclua 8 treinos no período para desenvolver consistência desde o início.', metric: 'completed_sessions', target_value: 8, unit: 'treinos', visibility: 'public', status: 'active' },
};
await writeFile(path.join(dataDir, 'seed-rest.json'), JSON.stringify(restSeed), 'utf8');
console.log(JSON.stringify({ ok: true, exercises: exerciseRows.length, exerciseFiles: chunks.length, templates: templates.length, programs: programSpecs.length, seedDir: outDir, restSeed: 'scripts/data/seed-rest.json' }));
