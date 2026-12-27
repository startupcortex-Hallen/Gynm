import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { root, runSql } from './lib.mjs';

const arg = process.argv[2];
let files;
if (arg) {
  files = [arg];
} else {
  const dir = path.join(root, 'supabase', 'seeds');
  files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort().map((f) => `supabase/seeds/${f}`);
}
for (const file of files) {
  const sql = await readFile(path.join(root, file), 'utf8');
  process.stdout.write(`Aplicando ${file} (${Math.round(sql.length / 1024)} KB)... `);
  try {
    await runSql(sql);
    console.log('OK');
  } catch (error) {
    console.log('ERRO');
    console.error(String(error.message).slice(0, 3000));
    process.exitCode = 1;
    break;
  }
}
