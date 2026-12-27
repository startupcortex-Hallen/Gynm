import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const supabaseConfigured = Boolean(url && key);
export const supabase = createClient(url || 'http://localhost:54321', key || 'public-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

export function publicMediaUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http') || path.startsWith('/')) return path;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export async function uploadMedia(bucket: string, file: File, prefix: string): Promise<string> {
  const cleanName = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase();
  const path = `${prefix}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${cleanName}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false, cacheControl: '31536000' });
  if (error) throw new Error(`Falha no upload: ${error.message}`);
  return path;
}
