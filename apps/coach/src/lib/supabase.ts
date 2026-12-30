import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const supabaseConfigured = Boolean(url && key);
export const supabase = createClient(url || 'http://localhost:54321', key || 'public-anon-key', {
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

export function mediaUrl(bucket: string, path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export async function uploadToBucket(bucket: string, path: string, uri: string, contentType: string): Promise<string> {
  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    const arrayBuffer = await response.arrayBuffer();
    const { error } = await supabase.storage.from(bucket).upload(path, arrayBuffer, { contentType, upsert: false, cacheControl: '31536000' });
    if (error) throw error;
    return path;
  }
  // No Android/iOS, fetch(file://) não é suportado pelo React Native: enviamos o arquivo
  // local como FormData, padrão aceito pelo Storage do Supabase no React Native.
  const form = new FormData();
  form.append('file', { uri, name: path.split('/').pop() || 'arquivo', type: contentType } as unknown as Blob);
  const { error } = await supabase.storage.from(bucket).upload(path, form as unknown as ArrayBuffer, { contentType: undefined, upsert: false, cacheControl: '31536000' });
  if (error) throw error;
  return path;
}
