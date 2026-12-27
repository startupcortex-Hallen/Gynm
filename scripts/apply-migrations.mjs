import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { root, runSql } from './lib.mjs';

const dir = path.join(root, 'supabase', 'migrations');
const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
const only = process.argv[2];
for (const file of files) {
  if (only && !file.includes(only)) continue;
  const sql = await readFile(path.join(dir, file), 'utf8');
  process.stdout.write(`Aplicando ${file}... `);
  try {
    await runSql(sql);
    console.log('OK');
  } catch (error) {
    console.log('ERRO');
    console.error(String(error.message).slice(0, 4000));
    process.exitCode = 1;
    break;
  }
}
