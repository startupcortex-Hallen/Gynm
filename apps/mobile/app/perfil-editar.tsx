import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuth, useTheme, FONT_NAMES } from '@/providers';
import { AlertBanner, Avatar, Button, Field, Header, Input, Screen } from '@/components/ui';
import { uploadToBucket } from '@/lib/supabase';

export default function EditProfileScreen() {
  const { user, profile, updateProfile, refresh } = useAuth();
  const { tokens: t, space, radius } = useTheme();
  const router = useRouter();
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [avatarPath, setAvatarPath] = useState<string | null>(profile?.avatar_path ?? null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name ?? ''); setDisplayName(profile.display_name ?? ''); setPhone(profile.phone ?? ''); setCity(profile.city ?? ''); setAvatarPath(profile.avatar_path ?? null);
  }, [profile]);

  const pickPhoto = async () => {
    if (!user) return;
    setError(null); setInfo(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError('Permita o acesso às suas fotos para escolher uma imagem de perfil.'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const contentType = asset.mimeType ?? 'image/jpeg';
      if (!contentType.startsWith('image/')) { setError('Escolha uma imagem JPG, PNG ou WebP.'); return; }
      setUploading(true);
      const extension = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
      const path = `${user.id}/avatar-${Date.now()}.${extension}`;
      await uploadToBucket('avatars', path, asset.uri, contentType);
      const resultError = await updateProfile({ avatar_path: path });
      if (resultError) { setError(resultError); return; }
      setAvatarPath(path);
      setInfo('Foto de perfil atualizada e salva no Supabase.');
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      setError(message.toLowerCase().includes('bucket') || message.toLowerCase().includes('row-level') ? 'Não foi possível enviar a foto. Verifique sua conexão e tente novamente.' : 'Não foi possível enviar a foto agora. Tente novamente.');
    } finally { setUploading(false); }
  };

  const removePhoto = async () => {
    setError(null); setInfo(null); setUploading(true);
    const result = await updateProfile({ avatar_path: null });
    setUploading(false);
    if (result) { setError(result); return; }
    setAvatarPath(null); setInfo('Foto de perfil removida. Suas iniciais serão exibidas.');
  };

  const save = async () => {
    setError(null); setInfo(null);
    if (fullName.trim().length < 3) { setError('Informe seu nome completo (mínimo 3 caracteres).'); return; }
    setSaving(true);
    const result = await updateProfile({ full_name: fullName.trim(), display_name: displayName.trim() || fullName.trim(), phone: phone.trim() || null, city: city.trim() || null });
    setSaving(false);
    if (result) { setError(result); return; }
    await refresh();
    Alert.alert('Perfil atualizado', 'Seu nome e sua foto já aparecem no aplicativo.', [{ text: 'OK', onPress: () => router.back() }]);
  };

  return (
    <Screen>
      <Header title="Editar perfil" subtitle="Nome, foto e dados de contato" onBack={() => router.back()} />
      <View style={{ gap: space.md }}>
        {error ? <AlertBanner tone="error">{error}</AlertBanner> : null}
        {info ? <AlertBanner tone="success">{info}</AlertBanner> : null}

          <View style={{ alignItems: 'center', gap: 10, backgroundColor: t.cardBackground, borderColor: t.cardBorder, borderWidth: 1, borderRadius: radius.lg, padding: 18 }}>
            <Pressable onPress={() => void pickPhoto()} disabled={uploading} accessibilityRole="button" accessibilityLabel="Alterar foto de perfil" style={{ opacity: uploading ? 0.6 : 1 }}>
              <Avatar name={fullName || profile?.full_name} path={avatarPath} size={108} radius={54} />
              <View style={{ position: 'absolute', right: -2, bottom: -2, width: 36, height: 36, borderRadius: 18, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: t.cardBackground }}>
                <Ionicons name={uploading ? 'hourglass-outline' : 'camera'} size={16} color={t.onPrimary} />
              </View>
            </Pressable>
            <Text style={{ fontFamily: FONT_NAMES.bold, fontSize: 14.5, color: t.textPrimary }}>{uploading ? 'Enviando foto…' : 'Sua foto de perfil'}</Text>
            <Text style={{ fontFamily: FONT_NAMES.regular, fontSize: 12.5, color: t.textSecondary, textAlign: 'center', lineHeight: 18 }}>JPG, PNG ou WebP. A imagem fica salva no Supabase e aparece no início, no perfil e para o seu instrutor.</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="Escolher foto" icon="image-outline" small onPress={() => void pickPhoto()} loading={uploading} />
              {avatarPath ? <Button title="Remover" icon="trash-outline" variant="ghost" small onPress={() => void removePhoto()} disabled={uploading} /> : null}
            </View>
          </View>

          <View style={{ backgroundColor: t.cardBackground, borderColor: t.cardBorder, borderWidth: 1, borderRadius: radius.lg, padding: space.lg, gap: space.md }}>
            <Field label="Nome completo"><Input value={fullName} onChangeText={setFullName} placeholder="Seu nome e sobrenome" autoComplete="name" /></Field>
            <Field label="Como quer ser chamado(a)" hint="Opcional — usado nas saudações do app."><Input value={displayName} onChangeText={setDisplayName} placeholder="Ex.: João" /></Field>
            <Field label="Número / WhatsApp" hint="Opcional — com DDD."><Input value={phone} onChangeText={setPhone} placeholder="(11) 99999-9999" keyboardType="phone-pad" /></Field>
            <Field label="Cidade"><Input value={city} onChangeText={setCity} placeholder="Cidade e estado" /></Field>
            <Button title="Salvar perfil" icon="checkmark-circle-outline" onPress={() => void save()} loading={saving} disabled={uploading} full />
          </View>
      </View>
    </Screen>
  );
}
