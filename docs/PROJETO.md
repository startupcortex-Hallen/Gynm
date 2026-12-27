# GYMNAMIC / VETOR — Visão completa do projeto (fluxos, arquitetura, perfis e CRUD)

> Documento de referência gerado após a auditoria e as correções de 26/12/2026.
> Cobre o que é o produto, como cada perfil usa o sistema, os fluxos ponta a ponta, o modelo de dados, as regras de segurança (RLS), as migrations, os comandos e as evidências de teste.

---

## 1. O que é

Plataforma particular de treinos (sem planos, assinaturas ou cobrança), composta por:

| App | Público | Tecnologia | Onde roda |
|---|---|---|---|
| `apps/mobile` | **Aluno** | Expo SDK 58 / React Native 0.88 / expo-router | Android (APK release de teste), web (export) |
| `apps/admin` | **Proprietária (owner)** e **Personal Trainer (coach)** | Next.js 16 (App Router) + React 19 | Navegador (desktop e mobile/PWA) |
| `apps/anatomy-viewer` | embutido no app do aluno (WebView) | Vite + React + Three.js + `open-anatomy-3d` | Web (local no emulador ou URL HTTPS pública) |
| `packages/core` | compartilhado | TypeScript puro | cálculos, calendário, validações, kit 3D de aparelhos |
| `packages/design-tokens` | compartilhado | TypeScript | 5 temas × claro/escuro, contraste, preferências |
| `supabase/` | backend | PostgreSQL + PostgREST + Auth + Storage + Edge Functions | projeto `ochlgddyhwqmxmllarzj` |

**Regra de ouro de papéis:** o app mobile é **exclusivo do aluno**. Proprietária e personal trainer trabalham **somente no painel web** — no mobile eles caem na tela "Use o painel de gestão" e **não têm abas nem "Meu Treino"** (nem por deep link). Quem **atribui** treinos é o painel; quem **executa** é o aluno.

---

## 2. Perfis e matriz de acesso

| Recurso | Proprietária (owner) | Personal Trainer (coach) | Aluno (student) |
|---|---|---|---|
| App mobile (abas, Meu Treino) | Bloqueado (tela de orientação) | Bloqueado (tela de orientação) | **Sim** |
| Painel web (`apps/admin`) | Acesso total | Acesso conforme permissões | Bloqueado ("Acesso restrito à equipe") |
| Visão geral / dashboard | Todos os alunos | Apenas alunos vinculados | — |
| Alunos | CRUD + status (suspender/reativar/arquivar) | Vê/edita alunos vinculados (se `can_manage_students`); cria aluno se permitido | — |
| Treinadores | CRUD, permissões, vínculos | Sem acesso (`/treinadores` mostra aviso) | — |
| Treinos personalizados | CRUD completo (excluir só owner) | Cria/edita/duplica/arquiva os próprios; atribui aos vinculados | Visualiza e executa o treino atribuído |
| Modelos de treino | CRUD completo | CRUD (se `can_create_programs`/`can_edit_programs`) | — |
| Periodização | Todos | Alunos vinculados (com permissão) | — |
| Códigos de acesso | Gera/revoga/cancela | Apenas alunos vinculados/criados (se `can_manage_codes`) | Resgata com nome + número + código |
| Biblioteca (exercícios, aparelhos, métodos) | CRUD completo | Somente leitura sem `can_manage_catalog` | Consulta exercícios ativos |
| Relatórios / Comunidade / Conteúdos / Desafios | Acesso total | Conforme `can_view_reports`, `can_manage_community`, `can_manage_content`, `can_manage_challenges` | Consome conteúdo/desafios/comunidade |
| Anatomia 2D/3D | — | — | Sim |
| Evolução (medidas, cardio, recordes, fotos privadas) | Vê de todos | Vê dos vinculados (com `can_view_progress`) | Registra e vê apenas o próprio |

### Permissões do Personal Trainer (`coach_permissions`)
`can_manage_students`, `can_create_programs`, `can_edit_programs`, `can_manage_codes`, `can_view_progress`, `can_manage_catalog`, `can_manage_community`, `can_view_reports`, `can_manage_content`, `can_manage_challenges` — avaliadas **no banco (RLS)** e refletidas na interface.

### Segurança (RLS)
- Todas as tabelas públicas têm RLS habilitada.
- Aluno só lê/grava os próprios dados; funções `private.is_active_user()` bloqueiam contas suspensas/arquivadas.
- Treinador só acessa alunos vinculados (`coach_students`) e recursos com permissão; criador do treino edita apenas os próprios treinos.
- `private.can_read_program` (0013) permite ao treinador com `can_view_progress` ler versões/dias/blocos/exercícios dos treinos atribuídos a alunos vinculados; `profiles_update` (0013) permite editar dados básicos do aluno vinculado; `private.guard_profile_fields` protege status, e-mail, id, anamnese, onboarding, avatar e bio.
- `assignments_select_staff` (0015) permite SELECT por colunas para treinadores, viabilizando `insert(...).select()`; o modal de atribuição múltipla gera UUID no cliente e insere sem RETURNING (mesmo padrão de `/codigos`).
- Códigos de treino: 12 caracteres aleatórios, hash HMAC-SHA-256 no banco, uso único, expiração/revogação, limite de tentativas, resgate transacional (`redeem_training_code`).
- Fotos de evolução em bucket privado (`progress-photos`), acesso por link assinado (1h) e RLS por dono; avatares em bucket público `avatars`.

---

## 3. Fluxos ponta a ponta

### 3.1 Proprietária (painel web)
1. **Login** em `/login` (e-mail/senha Supabase Auth).
2. **Visão geral (`/`)**: alunos vinculados/ativos/sem treino, treinos em andamento, próximos treinos programados (datas reais), atividades recentes, gráfico de 8 semanas, biblioteca.
3. **Treinadores (`/treinadores`)**: criar conta (rota server-side `/api/admin/create-user` com service role no servidor), editar dados, permissões (toggles), vincular alunos, suspender/reativar/arquivar.
4. **Alunos (`/alunos`)**: criar aluno (senha temporária gerada), buscar, filtrar (Todos/Ativos/Sem treino/Suspensos/Arquivados), ver treino atual, última atividade, abrir perfil.
5. **Perfil do aluno (`/alunos/[id]`)**: anamnese, dados físicos, situação atual, abas:
   - **Visão geral**: anamnese + dados + situação.
   - **Programação e calendário**: calendário mensal do treino atual (concluído/pendente/hoje/programado), dia selecionado com exercícios, lista completa de exercícios atribuídos (séries × reps, descanso).
   - **Treinos**: histórico de atribuições com pausar/retomar/encerrar/revogar e botão "Atribuir treino" (modal com seleção de treino publicado, versão, datas, política de atualização, observações e **prévia da primeira semana**).
   - **Histórico**: sessões de musculação e cardio.
   - **Evolução**: recordes atuais e medidas corporais.
6. **Treinos personalizados (`/treinos`)**: criar (construtor), buscar, filtrar (Todos/Publicados/Rascunhos/Arquivados), editar, duplicar, atribuir a vários alunos (modal com prévia), arquivar/restaurar, excluir definitivamente (bloqueado por FK se houver sessões).
7. **Construtor (`/treinos/[id]`)**: nome, objetivo, nível, frequência, duração, descrição, resumo; semanas (adicionar/duplicar/remover, mesociclo, deload, multiplicadores); dias (rótulo, título, dia da semana, **data do treino**, foco, duração); blocos (tipo, método, rounds, descanso, agrupamento); exercícios (busca no catálogo, aparelho, séries, reps mín/máx, tipo de carga, carga, descanso, RPE, cadência, observações, substituição, %1RM; duplicar/mover/remover); cardio; salvar rascunho; publicar nova versão (confirmar); salvar 1ª semana como modelo; timeline de versões.
8. **Modelos (`/modelos`, `/modelos/[id]`)**: criar, editar dias/blocos/exercícios, duplicar, arquivar/reativar, excluir.
9. **Códigos (`/codigos`)**: criar atribuição pendente (aluno cadastrado ou não) e gerar código com nome + número do aluno; listar pendentes; gerar código; revogar; cancelar pendente; copiar código/mensagem de entrega.
10. **Biblioteca**: `/exercicios` (CRUD completo, mídias, músculos primário/secundário, equipamentos, padrões de prescrição, duplicar, arquivar, excluir), `/aparelhos` (CRUD, ícone 3D do kit, mídias, histórico), `/metodos` (CRUD + duplicar), `/conteudos` (CRUD + publicar/arquivar), `/desafios` (desafios + conquistas CRUD), `/comunidade` (moderação), `/relatorios`.
11. **Sistema**: `/perfil` (nome, foto, telefone), `/aparencia` (5 temas × claro/escuro, automático, alto contraste, redução de movimento), `/configuracoes`.

### 3.2 Personal Trainer (painel web)
- Vê o **mesmo dashboard** restrito aos alunos vinculados (alunos ativos/sem treino, treinos em andamento, próximos treinos, atividades recentes).
- **Alunos**: lista somente dos vinculados (com treino atual/última atividade), cria aluno se `can_manage_students`, edita dados básicos, abre perfil.
- **Perfil do aluno**: mesma visão de programação/calendário/exercícios/histórico/evolução (com `can_view_progress`).
- **Montagem e atribuição de treinos**:
  1. `/treinos` → "Novo treino" → construtor → monta dias/exercícios/cargas/descanso/observações/datas → salva rascunho → publica versão.
  2. Na lista, "Atribuir a alunos" → prévia da 1ª semana → escolhe um ou vários alunos vinculados → datas de início/validade, política de atualização, observações → confirma.
  3. O treino aparece automaticamente no **Meu Treino** do aluno, no calendário (data agendada ou projetada pelo dia da semana) e com as orientações do treinador.
  4. Pode editar e publicar nova versão (imediata ou com confirmação do aluno), duplicar, arquivar/restaurar; **não pode excluir definitivamente** (botão exclusivo da proprietária).
  5. Pausar/retomar/encerrar planejamento no perfil do aluno mantém o histórico.
- **Códigos**: gera códigos para alunos vinculados/criados quando tem `can_manage_codes`.
- **Sem permissão de catálogo**: Exercícios/Aparelhos/Métodos mostram aviso "Somente leitura" e não exibem ações de edição.
- **Sem acesso** a Treinadores (menu oculto e página com aviso).

### 3.3 Aluno (app mobile)
1. **Login/Cadastro** (`/login`, `/cadastro`) — após entrar, aluno sem onboarding vai para `/onboarding` (anamnese); aluno com onboarding vai para `/(tabs)/inicio`.
2. **Resgate de código** (`/resgatar`) — nome + número + código; baixa o planejamento completo para uso offline. Também pode receber o treino diretamente do treinador (sem código).
3. **Início**: saudação, avatar, notificações, card do planejamento atual (progresso semanal, versão, aviso de nova versão), estatísticas (treinos concluídos, recordes, peso), próximo treino, acesso rápido (Exercícios, Anatomia, Comunidade, Desafios), conteúdos.
4. **Meu Treino** (`/(tabs)/treino`):
   - Banner de treino em andamento, card do programa (offline), orientações do treinador, aviso de atualização de versão (aplicar/manter).
   - **Calendário mensal** com navegação, hoje, indicadores de concluído/programado, seleção de qualquer dia, card do dia com status (Concluído com data/hora, Pendente, Programado), exercícios (séries × reps, descanso, aparelho com ícone 3D), cardio, botão Iniciar/Treinar novamente.
   - Próximos treinos, histórico de treinos (servidor + local).
5. **Sessão ao vivo** (`/sessao/[id]`): cabeçalho com cronômetro/pendências de sync/minimizar, barra de progresso, exercício atual (nome, músculos, aparelho, séries/reps/descanso/RPE alvo, notas, última carga/1RM), chips de séries, campos reps/carga/RPE, chips de RPE, "Concluir série n" (inicia descanso com vibração), avanço automático de exercício, pausar/retomar, pular/substituir exercício (busca alternativas do mesmo grupo), finalizar treino (RPE da sessão + observações) → resumo (séries, volume, sincronizado) → voltar ao Meu Treino. Tudo é salvo localmente e enfileirado; sincroniza via RPC `sync_workout_batch` (idempotente) quando há conexão.
6. **Exercícios** (`/(tabs)/exercicios`): busca com debounce, filtros por músculo e nível, lista paginada com cache, skeleton/erro/vazio, detalhe do exercício (instruções, músculos, aparelho, mídia), atalho para o mapa anatômico.
7. **Anatomia** (`/anatomia`, `/anatomia3d`): mapa 2D (Frente/Costas/Lateral, lado Ambos/Esquerdo/Direito, seleção por toque ou lista, músculo destacado individualmente, lado anatômico correto), exercícios do músculo selecionado; botão "Ver em 3D" → WebView com modelo GLB real, rotação 360°, zoom, reset, Masculino/Feminino, camadas, destaque do grupo e da estrutura clicada, fallback para o 2D em caso de erro.
8. **Evolução** (`/(tabs)/evolucao`): medidas corporais (data, peso, gordura, cintura, abdômen, quadril, braço, coxa, observações), cardio (modalidade, duração, distância, FC, zona, observações), recordes atuais, gráfico de peso, fotos privadas (upload para bucket privado, links assinados, exclusão).
9. **Perfil** (`/(tabs)/perfil`): dados do aluno, objetivos da anamnese, atalhos (Aparência, Editar anamnese, Biblioteca, Mapa anatômico, Comunidade, Desafios, Notificações), editar nome/foto/telefone/cidade, sair.
10. **Outros**: Comunidade (posts, curtidas, comentários, denúncias, bloqueios), Desafios (individuais/entre amigos), Notificações, Aparência (temas).

---

## 4. Modelo de dados (Supabase)

### Identidade e acesso
`profiles` (id = auth.users.id, nome, avatar, status active/suspended/archived, anamnese, onboarding), `user_roles` (owner/coach/student), `coach_permissions`, `coach_students` (vínculo N:N), `user_settings` (tema/modo/contraste/movimento/descanso padrão), `notifications`, `audit_log`, `app_settings`.

### Biblioteca
`muscle_groups` (slug, região, view_side, `anatomy_keys` reais do open-anatomy-3d), `exercise_categories`, `equipment_categories`, `equipment` (ícone 3D, status, histórico), `equipment_media`, `equipment_history`, `exercises` (descrição, passos, erros, dicas, dificuldade, padrão de movimento, defaults séries/reps/descanso/carga, status, mídias), `exercise_media`, `exercise_muscles` (primário/secundário), `exercise_equipment`, `exercise_variations`, `training_methods`, `training_divisions`, `content_items`.

### Treinamento
`workout_templates` (+ days/blocks/exercises), `workout_programs` (status draft/published/archived, current_version_id, created_by), `workout_program_versions` (version_no, status draft/published/superseded, frequency, duration_weeks), `training_mesocycles`, `training_microcycles` (semana, deload, multiplicadores), `workout_program_days` (weekday, **scheduled_date**, foco, duração), `workout_program_blocks` (tipo, método, rounds, descanso, agrupamento), `workout_program_exercises` (séries, reps, carga, RPE, descanso, tempo, notas, substituição), `cardio_programs`, `training_assignments` (aluno, programa/versão, status pending/active/paused/completed/revoked/replaced/expired/cancelled, update_policy, datas, notas, pending_version_id), `training_cycles`.

### Execução e evolução
`workout_sessions` (aluno, assignment, versão, microciclo, dia, título, status, tempos, notas, RPE), `workout_session_exercises`, `workout_sets`, `exercise_substitutions`, `personal_records`, `body_measurements`, `cardio_sessions`, `progress_photos` (bucket privado), `progress_reports`.

### Social
`posts`, `post_comments`, `post_likes`, `reports`, `blocked_users`, `challenges`, `challenge_participants`, `achievements`, `user_achievements`.

### Funções/RPC principais
`save_workout_program` (cria/edita versão rascunho e publica), `publish_program_version`, `respond_program_update`, `create_training_code`, `redeem_training_code`, `revoke_training_code`, `revoke_training_assignment`, `admin_list_training_codes`, `sync_workout_batch` (sessão/exercícios/séries idempotentes), `finish_workout_session`/`start_workout_session` (legado), `refresh_personal_records`, `evaluate_achievements`, `set_account_status`, `join_challenge`, `create_friend_challenge`, `generate_progress_report`.

### Migrations aplicadas
`0001_schema` → `0002_identity_helpers` → `0003_codes_assignments` → `0004_programs_sessions` → `0005_sync_metrics_social` → `0006_rls` → `0007_storage` → `0008_active_account_guard` → `0009_profile_days_equipment_codes` → `0010_equipment_delete_fix` → `0011_exercise_defaults` → `0012_anatomy_keys` → `0013_coach_student_access` → `0014_perf_indexes` → `0015_assignments_select_staff`.

---

## 5. Fluxo de dados de um treino (resumo)

```
Proprietária/Treinador
  └─ /treinos → construtor → save_workout_program (draft) → publicar (version published)
       └─ /treinos [Atribuir a alunos]  ──┐
       └─ /alunos/[id] [Atribuir treino] ─┼─ training_assignments (status active, datas, update_policy, notas)
       └─ /codigos [gerar código] ────────┘        │
                                                   ▼
Aluno (app)  ◄── loadActiveTraining (consulta aninhada + cache AsyncStorage/offline)
  ├─ Meu Treino / calendário (scheduled_date ou dia da semana a partir de start_date)
  ├─ Sessão ao vivo → salva local + fila → sync_workout_batch (idempotente) → workout_sessions/sets/PRs/conquistas
  └─ Evolução → body_measurements, cardio_sessions, progress_photos (bucket privado)
                                                   │
Painel ◄── aluno/[id] (calendário, exercícios atribuídos, histórico, evolução) e dashboard (próximos treinos/atividades)
```

---

## 6. Anatomia 2D/3D

- **2D** (`src/components/anatomy-map.tsx`): silhuetas SVG com músculos individuais; vista frontal inverte os lados anatômicos (lado esquerdo da tela = lado direito do corpo); vista posterior e lateral mantêm o desenho; área de toque ampliada; seleção por toque ou lista.
- **Slugs mapeados**: peitoral, costas, ombros, bíceps, tríceps, antebraços, abdômen, quadríceps, posterior de coxa, glúteos, panturrilhas, trapézio, adutores, abdutores, corpo inteiro.
- **3D** (`apps/anatomy-viewer`): `open-anatomy-3d` (GLB masculino 7,6 MB e feminino 8,1 MB servidos localmente via Vite `?url`), mapeamento slug+lado → chaves reais (`chest_muscles_l/r`, `back_muscles_l/r`, `upper_arm_muscles_l/r`, `forearm_muscles_l/r`, `abdominal_muscles`, `quadriceps_l/r`, `hamstrings_l/r`, `gluteal_l/r`, `calf_l/r`, `trapezius_l/r`, `adductors_l/r`, `deltoid_l/r`, `shoulder_muscles_l/r`).
- Grupo selecionado + estrutura clicada ficam destacados (`highlightedKeys`), estrutura selecionada é enviada ao app via `postMessage` (`vetor:anatomy-ready/error/select`) e exibida no banner.
- No Android release, o WebView acessa `http://localhost:5174` (emulador + `adb reverse`) graças ao `network_security_config` restrito a localhost/127.0.0.1/10.0.2.2. Para produção, definir `EXPO_PUBLIC_ANATOMY_URL` com URL HTTPS pública do viewer.

---

## 7. Padrões visuais e UX

- **Temas**: VETOR Original, Ocean Blue, Royal Purple, Sunset Orange, Ruby Red × claro/escuro; preferência por usuário em `user_settings` com cache local; alto contraste e redução de movimento.
- **Mobile**: tipografia Sora (títulos) e Manrope (texto); cards com borda/sombra suave; skeletons; estados vazios com ícone/título/descrição/ação; menu inferior com **uma única aba ativa** (pill + elevação suave, ícone e rótulo na cor de destaque, `aria-selected`/`selected`); ícones 3D de aparelho no detalhe do exercício e treino; lista de exercícios com ícone vetorial leve.
- **Painel**: sidebar por grupos (Gestão, Treinamento, Biblioteca, Acompanhamento, Sistema), DataTable com busca/ordenação/paginação, modais com validação, confirmação antes de excluir, toasts de sucesso/erro, badges de status, abas com contagem, layout responsivo (390px).

---

## 8. Comandos

```bash
npm install --legacy-peer-deps
npm run dev:admin            # painel em http://localhost:3001
npm run dev:mobile           # Expo (tecla w para web)
npm run dev:anatomy          # viewer 3D em http://localhost:5174
npm run typecheck            # todos os workspaces
npm run test                 # design-tokens (47) + core (20) + admin
npm run build                # admin (next build) + anatomy-viewer (vite build)
npm run build:web -w @vetor/mobile
npx playwright test --trace off   # E2E (27 testes)
node scripts/verify-anatomy-viewer.mjs   # 11 verificações WebGL
npm run test:integration     # 44 verificações reais no Supabase
npm run verify:prod / verify:edge
npm run db:apply             # aplica migrations (usa PAT do .env)
node scripts/apply-migrations.mjs 0015   # aplica uma migration específica
```

### Android release (emulador/aparelho)
```bash
cd apps/mobile
npx expo prebuild --platform android --no-install
cd android && ./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
adb reverse tcp:5174 tcp:5174     # necessário para o 3D local
```
APK de teste: `artifacts/android/vetor-1.0.0-release.apk` (assinado com certificado debug).
Em caminho curto (`D:\z`) o build incremental leva ~1 min. `EXPO_PUBLIC_ANATOMY_URL=http://localhost:5174` está em `apps/mobile/.env`.

---

## 9. Testes e evidências (estado atual)

| Verificação | Resultado | Evidência |
|---|---|---|
| E2E Playwright (`e2e/`) | **27/27** | `docs/evidence/e2e-final.log` |
| — admin (login, temas, exercício, código, cadastro aluno/treinador, responsivo) | 6 | `e2e/admin.spec.ts` |
| — coach (dashboard, alunos, programação/calendário, prévia do modal) | 2 | `e2e/coach.spec.ts` |
| — CRUD completo (treino, modelo, aluno, treinador, desafio/conquista, personal) | 6 | `e2e/crud-completo.spec.ts` |
| — CRUD padronizado (método, conteúdo, macrociclo, aparelho, telas) | 5 | `e2e/crud.spec.ts` |
| — mobile abas (uma única aba ativa) | 1 | `e2e/mobile-tabs.spec.ts` |
| — mobile fluxo (Meu Treino/sessão, temas, resgate) | 3 | `e2e/mobile.spec.ts` |
| — fotos privadas | 1 | `e2e/photos.spec.ts` |
| — anatomia 3D (GLB, destaque, rotação, zoom, seleção, mobile centralizado, 14 grupos) | 3 | `e2e/anatomy.spec.ts` |
| Viewer 3D (script WebGL) | 11/11 | `docs/evidence/anatomy-verify.log` |
| Vitest design-tokens / core | 47/47 · 20/20 | `npm run test` |
| Typecheck (todos os workspaces) | passou | `npm run typecheck` |
| Build admin / anatomy-viewer / web mobile | passou | `npm run build`, `build:web` |
| Build Android release | passou | `artifacts/android/vetor-1.0.0-release.apk` |
| Integração Supabase | 44/44 | `docs/evidence/integration-final.log` |
| Edge Function | 4/4 | `npm run verify:edge` |
| Ambiente de produção | 7/7 | `npm run verify:prod` |
| RLS treinador (leitura/edição/guard) | 8/8 | scripts autenticados |
| Atribuição treinador→aluno (RLS, pausa/retomada, RETURNING) | 11/11 | scripts autenticados |

### Validação no emulador Pixel_8_Fresh (APK 26/12/2026 21:01, 94.300.475 bytes)
- Login/perfil: aluno `fresh.186381.1` (Hallen) com abas; proprietária e treinador bloqueados no app (tela "Use o painel de gestão", sem abas/Meu Treino, inclusive deep link `vetor://inicio`).
- Menu inferior: apenas a aba ativa selecionada em todas as abas; alternância rápida e voltar sincronizados.
- Meu Treino: calendário (Dez/2026 ↔ Jan/2027), dia 26 concluído, orientações do treinador recebidas de atribuição real feita pelo treinador.
- Sessão ao vivo completa: séries concluídas com descanso → finalizar → resumo ("8 séries, 2.316 kg, Sincronizado com o servidor") → histórico.
- Evolução: medida 82,5 kg e cardio esteira 20 min salvos no Supabase.
- Exercícios: lista + detalhe + voltar; memória nativa 36→53 MB após 24 rolagens (antes 56→86 MB em 6).
- Anatomia 2D (bíceps com lado anatômico correto, Costas/Trapézio) e 3D ("Modelo carregado", corpo centralizado, zoom, rotação, troca de sexo, seleção "Peitoral em destaque · Selecionado: Abdômen").
- Evidências: `docs/evidence/fresh-08-treino-calendario.png`, `fresh-09-anatomia-3d-emulador.png`, `fresh-10-menu-uma-aba.png`, `anatomy-3d-mobile.png`, `anatomy-3d-biceps.png`.

---

## 10. Pendências externas / observações

- **Deploy do viewer 3D** em URL HTTPS pública (fora do emulador). No emulador: `http://localhost:5174` + `adb reverse`.
- **APK de loja**: gerar keystore/EAS próprio (o atual usa certificado debug).
- **Modelo 3D**: bíceps/tríceps compartilham `upper_arm_muscles_l/r`, abdutores/glúteos compartilham `gluteal_l/r` (limitação do catálogo open-anatomy-3d; o viewer explica no painel).
- **Upload nativo de fotos** (avatar/evolução) foi migrado para `FormData`; o seletor de imagens do emulador não foi exercitado nesta rodada (o E2E web de fotos privadas cobre o fluxo completo).
- **iOS** não foi validado (apenas Android/emulador e web).
- Em testes manuais por `adb input tap` na sessão ao vivo, o banner de descanso insere/remove ~80 px de layout; taps disparados exatamente nessa transição podem cair fora do botão — não é defeito do app (o E2E web e os cliques seguintes confirmam o funcionamento).

---

## 11. Publicação web no GitHub Pages

| Endereço | Conteúdo |
|---|---|
| https://startupcortex-hallen.github.io/Gynm/ | Página inicial (links e aviso sobre o painel) |
| https://startupcortex-hallen.github.io/Gynm/app/ | App do aluno (Expo web/PWA; `EXPO_BASE_URL=/Gynm/app`) |
| https://startupcortex-hallen.github.io/Gynm/anatomia/ | Visualizador 3D (`open-anatomy-3d` com GLBs locais) |
| https://github.com/startupcortex-Hallen/Gynm | Código-fonte (branch `main`) |

- Workflow: `.github/workflows/deploy-pages.yml` (push em `main` ou execução manual). `scripts/build-pages.mjs` monta `site/` com landing, `app/`, `anatomia/`, `.nojekyll` e `404.html` (fallback de SPA — mantém rotas profundas como `/Gynm/app/inicio` após recarregar).
- Cores do navegador no celular: `site/app/index.html` recebe `<meta name="theme-color">` claro/escuro + CSS de fundo; o `ThemeProvider` atualiza `theme-color`, `html/body/#root` para a cor real do tema escolhido pelo usuário (inclusive temas alternativos). O painel admin faz o mesmo via `viewport.themeColor` + efeito no `ThemeProvider` (atualizando o `content` dos metas sem removê-los, para não conflitar com o React/Next).
- 3D na web: em `Platform.OS === 'web'` o app renderiza um `<iframe>` para o viewer (o `react-native-webview` não existe na web) e recebe `ready/error/select` por `window.postMessage`; no Android/iOS continua usando `WebView`.
- O painel administrativo **não** é publicado no Pages porque usa rotas de servidor (criação de usuários com service role e bloqueio de conta no Auth). Continua documentado para Vercel/Docker em `docs/DEPLOYMENT.md`.
- Segurança: `.env`, `.env.local`, `.env.e2e.local`, `supabase/.temp`, `site/`, `artifacts/` e builds ficam fora do Git; senhas de teste foram removidas do código/docs e rotacionadas no Supabase; as contas E2E usam agora a senha mantida apenas em `.env.e2e.local`.
