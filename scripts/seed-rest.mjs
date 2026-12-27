import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { root } from './lib.mjs';

const env = Object.fromEntries((await readFile(path.join(root, '.env.local'), 'utf8')).split(/\r?\n/).filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const url = env.SUPABASE_URL; const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('SUPABASE_URL/SERVICE_ROLE_KEY ausentes.');
const seed = JSON.parse(await readFile(path.join(root, 'scripts/data/seed-rest.json'), 'utf8'));

async function rest(pathname, options = {}) {
  const res = await fetch(`${url}/rest/v1/${pathname}`, { ...options, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal', ...(options.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`PostgREST ${res.status} em ${pathname}: ${text.slice(0, 600)}`);
  return text;
}
async function upsert(table, rows, conflict = 'id', chunk = 150) {
  const list = Array.isArray(rows) ? rows : (rows ? [rows] : []);
  if (!list.length) return 0;
  for (let i = 0; i < list.length; i += chunk) {
    const part = list.slice(i, i + chunk);
    const suffix = conflict ? `?on_conflict=${conflict}` : '';
    await rest(`${table}${suffix}`, { method: 'POST', body: JSON.stringify(part) });
  }
  process.stdout.write(`${table}:${list.length} `);
  return list.length;
}

const { createHash } = await import('node:crypto');
function det(keyName) { const h = createHash('md5').update(keyName).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; }

await upsert('muscle_groups', seed.muscles, 'id');
await upsert('exercise_categories', seed.exercise_categories, 'id');
await upsert('equipment_categories', seed.equipment_categories, 'id');
await upsert('equipment', seed.equipment, 'id', 100);
await upsert('training_methods', seed.training_methods, 'id');
await upsert('training_divisions', seed.training_divisions, 'id');
await upsert('achievements', seed.achievements, 'id');
await upsert('content_items', seed.content_items, 'id');
await upsert('app_settings', seed.app_settings, 'key', 50);

const exercises = seed.exercises.map(({ _muscles, _equipment, ...row }) => row);
await upsert('exercises', exercises, 'id', 80);
const muscleRows = seed.exercises.flatMap((e) => e._muscles); const equipRows = seed.exercises.flatMap((e) => e._equipment);
await upsert('exercise_muscles', muscleRows, null, 400);
await upsert('exercise_equipment', equipRows, null, 400);

for (const t of seed.templates) {
  await upsert('workout_templates', { id: t.id, name: t.name, objective: t.objective, description: t.description, level: t.level, division_id: t.division_id, frequency_per_week: t.frequency_per_week, estimated_duration_min: t.estimated_duration_min, status: 'active', is_seed: true }, 'id');
  const days = t.days.map(({ blocks, ...d }) => ({ ...d, template_id: t.id }));
  const blocks = t.days.flatMap((d) => d.blocks.map(({ exercises: _ex, ...b }) => ({ ...b, day_id: d.id })));
  const exs = t.days.flatMap((d) => d.blocks.flatMap((b) => b.exercises.map((e) => ({ ...e, block_id: b.id }))));
  await upsert('workout_template_days', days, 'id');
  await upsert('workout_template_blocks', blocks, 'id');
  await upsert('workout_template_exercises', exs, 'id', 200);
}

for (const p of seed.programs) {
  await upsert('workout_programs', { id: p.id, name: p.name, objective: p.objective, description: p.description, level: p.level, status: 'draft' }, 'id');
  await upsert('workout_program_versions', { id: p.versionId, program_id: p.id, version_no: 1, status: 'published', change_summary: 'Versão inicial de demonstração, totalmente editável.', frequency_per_week: p.frequency, duration_weeks: p.weeks, estimated_duration_min: p.duration, published_at: new Date().toISOString() }, 'id');
  await rest(`workout_programs?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ current_version_id: p.versionId, status: 'published' }) });
  for (const [position, name, focus, startWeek, endWeek] of p.mesos) {
    await upsert('training_mesocycles', { id: det(`program:${p.name}:meso:${position}`), version_id: p.versionId, position, name, focus, start_week: startWeek, end_week: endWeek }, 'id');
  }
  for (const [weekNumber, deload, volumeMult, intensityMult] of p.weekPlan) {
    const microId = det(`program:${p.name}:week:${weekNumber}`); const mesoPos = p.mesos.find((m) => weekNumber >= m[3] && weekNumber <= m[4])?.[0] ?? 1;
    await upsert('training_microcycles', { id: microId, version_id: p.versionId, mesocycle_id: det(`program:${p.name}:meso:${mesoPos}`), week_number: weekNumber, label: `Semana ${weekNumber}${deload ? ' — Deload' : ''}`, is_deload: deload, volume_multiplier: volumeMult, intensity_multiplier: intensityMult, notes: deload ? 'Semana de recuperação planejada: reduza volume e mantenha técnica impecável.' : null }, 'id');
    for (const [dIndex, d] of p.days.entries()) {
      const dayId = det(`program:${p.name}:week:${weekNumber}:day:${d.label}`);
      await upsert('workout_program_days', { id: dayId, microcycle_id: microId, weekday: d.weekday, position: dIndex, label: d.label, title: d.title, focus: d.focus, estimated_duration_min: 55 }, 'id');
      const blockId = det(`program:${p.name}:week:${weekNumber}:day:${d.label}:block`);
      await upsert('workout_program_blocks', { id: blockId, day_id: dayId, position: 0, block_type: 'main', rounds: 1, rest_sec: 90, label: 'Bloco principal' }, 'id');
      for (const [ei, [slug, sets, repsMin, repsMax, rest]] of d.ex.entries()) {
        const exId = seed.exercises.find((e) => e.slug === slug)?.id; if (!exId) throw new Error(`Slug ausente: ${slug}`);
        const mode = slug === 'front-plank' ? 'time' : 'kg';
        await upsert('workout_program_exercises', { id: det(`program:${p.name}:week:${weekNumber}:day:${d.label}:ex:${ei}`), block_id: blockId, position: ei, exercise_id: exId, sets, reps_min: repsMin, reps_max: repsMax, load_mode: mode, rest_sec: slug === 'front-plank' ? 45 : rest, rpe_target: 8, duration_sec: mode === 'time' ? Math.max(repsMin, 30) : null, substitution_allowed: true, progression_rule: { type: 'double_progression', min_increment_kg: 2.5, max_increment_pct: 5 } }, 'id');
      }
      for (const [ci, c] of (d.cardio ?? []).entries()) {
        await upsert('cardio_programs', { id: det(`program:${p.name}:week:${weekNumber}:day:${d.label}:cardio:${c.modality}`), version_id: p.versionId, day_id: dayId, position: ci, modality: c.modality, title: c.title, description: c.description, duration_min: c.duration_min, target_zone: c.target_zone, intervals: [] }, 'id');
      }
    }
  }
}
const today = new Date(); const end = new Date(Date.now() + 30 * 86400000);
await upsert('challenges', { ...seed.challenge, starts_on: today.toISOString().slice(0, 10), ends_on: end.toISOString().slice(0, 10) }, 'id');
console.log('\nSeed REST concluído.');
