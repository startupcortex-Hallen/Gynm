'use client';

import React, { useEffect, useState } from 'react';
import { Camera, Save, Trash2, UserRound } from 'lucide-react';
import { initials } from '@vetor/core';
import { useAuth, useToast } from '@/components/providers';
import { Button, Field, Input, Notice, PageHeader, Textarea, formatSupabaseError } from '@/components/ui';
import { publicMediaUrl, supabase, uploadMedia } from '@/lib/supabase';

export default function ProfilePage() {
  const { profile, user, roles, refresh } = useAuth();
  const { toast } = useToast();
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name ?? '');
    setDisplayName(profile.display_name ?? '');
    setPhone(profile.phone ?? '');
    setCity(profile.city ?? '');
    setBio(profile.bio ?? '');
    setAvatarPath(profile.avatar_path ?? null);
  }, [profile]);

  const avatarUrl = publicMediaUrl('avatars', avatarPath);
  const previewInitials = initials(fullName || profile?.full_name);

  const uploadAvatar = async (file: File | undefined) => {
    if (!file || !user) return;
    setError(null);
    if (!file.type.startsWith('image/')) { setError('Envie uma imagem JPG, PNG ou WebP.'); return; }
    if (file.size > 3 * 1024 * 1024) { setError('A foto deve ter no máximo 3 MB.'); return; }
    setUploading(true);
    try {
      const path = await uploadMedia('avatars', file, user.id);
      const { error: e } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', user.id);
      if (e) throw e;
      setAvatarPath(path);
      await refresh();
      toast('Foto de perfil atualizada.', 'success');
    } catch (e) { setError(formatSupabaseError(e)); } finally { setUploading(false); }
  };

  const removeAvatar = async () => {
    if (!user) return;
    setUploading(true); setError(null);
    try {
      const { error: e } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', user.id);
      if (e) throw e;
      setAvatarPath(null);
      await refresh();
      toast('Foto de perfil removida.', 'success');
    } catch (e) { setError(formatSupabaseError(e)); } finally { setUploading(false); }
  };

  const save = async () => {
    if (!user) return;
    if (fullName.trim().length < 3) { setError('Informe seu nome completo (mínimo 3 caracteres).'); return; }
    setSaving(true); setError(null);
    try {
      const { error: e } = await supabase.from('profiles').update({
        full_name: fullName.trim(), display_name: displayName.trim() || fullName.trim(), phone: phone.trim() || null, city: city.trim() || null, bio: bio.trim() || null,
      }).eq('id', user.id);
      if (e) throw e;
      await refresh();
      toast('Perfil atualizado com sucesso.', 'success');
    } catch (e) { setError(formatSupabaseError(e)); } finally { setSaving(false); }
  };

  if (!profile || !user) return <div className="stack"><PageHeader title="Meu perfil" /><div className="skeleton" style={{ height: 180 }} /></div>;

  return (
    <div className="stack">
      <PageHeader title="Meu perfil" subtitle="Seu nome e sua foto aparecem no painel e para os alunos acompanhados. Disponível para instrutores e para a proprietária." />
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="split">
        <section className="card stack">
          <div className="row" style={{ alignItems: 'center', gap: 14 }}>
            <div className="profile-avatar-preview">{avatarUrl ? <img src={avatarUrl} alt={`Foto de ${fullName || 'perfil'}`} /> : previewInitials}</div>
            <div className="stack" style={{ gap: 8, flex: 1, minWidth: 0 }}>
              <div><div className="strong" style={{ fontSize: 17 }}>{fullName || profile.full_name}</div><div className="small secondary">{profile.email ?? user.email}{roles.length ? ` · ${roles.map((r) => r === 'owner' ? 'Proprietária' : r === 'coach' ? 'Instrutor(a)' : 'Aluno').join(' · ')}` : ''}</div></div>
              <div className="row" style={{ gap: 8 }}>
                <label className={`btn btn-secondary btn-sm ${uploading ? 'disabled' : ''}`} style={{ cursor: 'pointer', opacity: uploading ? 0.6 : 1 }}>
                  <Camera size={15} />{uploading ? 'Enviando…' : 'Alterar foto'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading} onChange={(e) => { void uploadAvatar(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {avatarPath ? <Button variant="ghost" size="sm" icon={Trash2} disabled={uploading} onClick={() => void removeAvatar()}>Remover foto</Button> : null}
              </div>
              <div className="tiny muted">JPG, PNG ou WebP · até 3 MB. A imagem fica salva no Supabase Storage (bucket avatars).</div>
            </div>
          </div>
          <hr className="divider" />
          <div className="form-grid">
            <Field label="Nome completo" required className="span-2"><Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Seu nome e sobrenome" autoComplete="name" /></Field>
            <Field label="Nome de exibição" hint="Como você prefere ser chamado(a)"><Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Ex.: Prof. Ana" /></Field>
            <Field label="Telefone / WhatsApp"><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999" inputMode="tel" /></Field>
            <Field label="Cidade"><Input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Cidade e estado" /></Field>
            <Field label="Bio profissional" className="span-2"><Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="CREF, especialidades, experiência…" /></Field>
          </div>
          <div className="row"><Button icon={Save} loading={saving} disabled={uploading} onClick={() => void save()}>Salvar perfil</Button></div>
        </section>

        <aside className="stack">
          <section className="card stack">
            <div className="row"><UserRound size={18} color="var(--color-primary)" /><h2 className="card-title">Como aparece</h2></div>
            <div className="card-subtle row" style={{ gap: 12 }}>
              <span className="avatar" style={{ width: 52, height: 52 }}>{avatarUrl ? <img src={avatarUrl} alt="" /> : previewInitials}</span>
              <div style={{ minWidth: 0 }}><div className="strong">{displayName || fullName || profile.full_name}</div><div className="small secondary">{roles.includes('owner') ? 'Proprietária' : 'Instrutor(a)'}</div></div>
            </div>
            <p className="small muted">A foto é pública dentro do aplicativo (bucket avatars) para aparecer no painel, nos treinos e nos acompanhamentos. Você pode trocar ou remover quando quiser.</p>
          </section>
          <section className="card stack">
            <h2 className="card-title">Dados da conta</h2>
            <div className="builder-meta-row"><span className="secondary">E-mail de acesso</span><strong>{profile.email ?? user.email}</strong></div>
            <div className="builder-meta-row"><span className="secondary">Papéis</span><strong>{roles.map((r) => r === 'owner' ? 'Proprietária' : r === 'coach' ? 'Instrutor' : 'Aluno').join(', ') || '—'}</strong></div>
            <p className="small muted">E-mail e senha são alterados pelos fluxos seguros de autenticação. Fale com a proprietária para trocar o e-mail de acesso.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
