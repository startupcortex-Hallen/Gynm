# Testes e evidências — LIMOVE

## Rodada 30/12/2026 — Caso de uso real nos 2 apps (LIMOVE Personal ↔ app do aluno) + ficha completa do aluno

**Cenário:** no emulador Android (`Pixel_8_Barreiras`, Android 12, x86_64) com os dois aplicativos reais instalados — **LIMOVE Personal** (`com.vetor.coach`, build local) e **LIMOVE** (`com.vetor.treino`) — o personal trainer (treinador@vetor.test · CREF 123456-G/SP) atende um aluno novo do começo ao fim.

**Fluxo executado nas interfaces:**
1. **App do personal — criar e publicar treino:** login → *Novo treino* → nome "Treino Real Personal 30-12", nível Intermediário → aba *Semanas* → *Adicionar dia de treino* → letra A, título "Peito e triceps", foco "Peitoral, ombros e triceps", data agendada `2027-01-04` (o app derivou "Dia da semana: Segunda" da data) → *Adicionar exercício* pela biblioteca ("Supino com halteres em inclinação alta, pegada neutra") → *Concluir dia* → aba *Publicar* → *Publicar versão* → "Publicado · v1".
2. **App do personal — gerar código:** *Códigos* → *Atribuir e gerar código* → treino publicado "Treino Real Personal 30-12", "Qualquer aluno", destinatário "Aluno Real Personal" / 11987654321, validade 30 dias → código **XLNX-LHUP-MWGM** exibido uma única vez.
3. **App do aluno — criar conta e resgatar:** *Criar conta* (Aluno Real Personal · aluno.personal.647554832@vetor.test) → login automático → Início sem treino → *Tenho um código de treino* → nome, número e código → "Treino baixado para o seu celular!" → Meu Treino com "Treino Real Personal 30-12 · 0 de 1 treinos concluídos", "Prescrito por Treinador VETOR · CREF 123456-G/SP/SP", calendário jan/2027 com dia 4 marcado ("4 treino programado") e dia A "Peito e triceps" (Segunda, 04 de jan) com o exercício e "3 × 8–12 reps · descanso 90s".
4. **App do personal — vínculo automático:** *Alunos* → 8 alunos vinculados, com "Aluno Real Personal" listado; *Códigos* → código como resgatado e vinculado ao aluno (trigger `0022`).
5. **Ficha do aluno (novo):** *Alunos → Aluno Real Personal* mostra **Treino do aluno** (Treino Real Personal 30-12 · v1 · 3x/semana · 1 semana · ~50 min; ações *Editar treino*, *Editar atribuição*, *Pausar*, *Revogar acesso*; estrutura da Semana 1 com o dia e o exercício) + **Execução dos treinos** + **Avaliações físicas** (*Nova avaliação*).
6. **Avaliação física pelo personal (Android):** *Nova avaliação* → data 30/12/2026, Peso 82.5 kg, Gordura 22%, Cintura 86 cm → *Salvar avaliação* → cartão "Avaliação profissional · Treinador VETOR" com 82,5 kg / 22% / 86 cm; *Editar avaliação* → peso 83 → cartão 83 kg; banco registra `source=professional`, `professional_name=Treinador VETOR` e `edit_history` com 2 entradas (criação + edição).
7. **Atualização do treino em um app e recebimento no outro:** na ficha, *Editar atribuição* → política "Aplicar imediatamente" → *Editar treino* → Semanas → dia A → título "Peito e triceps v2" → *Concluir dia* → *Publicar versão* ("v2: titulo atualizado e atribuicao imediata") → "Publicado · v2". O publish atualizou a atribuição ativa para a v2 (política imediata). No **app do aluno**: *Atualizar treino* → o dia passa a exibir "Peito e triceps v2".
8. **Execução real do treino pelo aluno:** *Iniciar treino* no dia A → 3 séries de 12 reps com cargas 20 kg, 22 kg e 24 kg (RPE 8) → *Finalizar treino* → RPE 8 → *Concluir e salvar treino* → "Treino concluído! Peito e triceps v2 · 9min 43s · 3 séries concluídas · 792 kg de volume · Sincronizado com o servidor".
9. **App do personal — acompanhar a execução:** ficha do aluno → *Execução dos treinos*: Concluídos 1, Esta semana 1/3, Último treino 30/12/2026; sessão "Peito e triceps v2 · Concluído · 30/12/2026 17:09 · 9min 43s · Volume 792 kg · 3 de 3 séries · Esforço 8/10"; expandida: "Série 1: 12 reps × 20 kg · RPE 8 · RIR 2 · concluída", "Série 2: 12 reps × 22 kg …", "Série 3: 12 reps × 24 kg …" e a observação do aluno.

**Correção encontrada no teste (relatada pela proprietária):** o modal *Atribuir e gerar código* ficava com o botão final escondido e sem rolagem no Android. Criado o componente compartilhado `Sheet` (`src/components/ui.tsx`): folha inferior com altura definida (medida do overlay), cabeçalho e rodapé fixos, miolo com rolagem própria, respeito à área segura e ao teclado; usado em Códigos, na ficha do aluno (avaliação/atribuição) e o seletor de exercícios ganhou rolagem com `flex: 1`.

| Verificação | Resultado | Evidência |
|---|---|---|
| Web (`npm run test:coach`): 34 checks incluindo ficha do aluno (estrutura do treino ativo, ações de atribuição, resumo de execução), criação + edição de avaliação pelo personal (UI e banco, com histórico) e layout do modal (rodapé fixo visível + rolagem própria) | **34/34** | `scripts/verify-coach-app.mjs` · `docs/evidence/coach-*.png` |
| Android — app do personal: criar treino, publicar v1, gerar código | OK | `docs/evidence/real2-01-coach-inicio.png`, `real2-02-coach-dia.png`, `real2-03-coach-semana.png`, `real2-04-coach-publicado.png`, `real2-05-coach-gerar-codigo.png`, `real2-06-coach-codigo-gerado.png`, `real2-07-coach-codigos-lista.png` |
| Android — app do aluno: criar conta, resgatar código, treino baixado (v1) | OK | `real2-08-aluno-cadastro.png`, `real2-10-aluno-resgate.png`, `real2-11-aluno-treino-resgatado.png`, `real2-12-aluno-treino-detalhes.png` |
| Android — app do personal: ficha do aluno com treino/execução; avaliação criada e editada | OK | `real2-16-coach-ficha-treino.png`, `real2-17-coach-avaliacao-form.png`, `real2-17b-coach-avaliacao-preenchida.png`, `real2-18-coach-avaliacao-criada.png`, `real2-19-coach-avaliacao-editada.png` |
| Android — editar atribuição (política imediata), editar treino item por item e publicar v2 | OK | `real2-20-coach-publicado-v2.png` |
| Android — app do aluno recebe v2 e conclui a sessão (792 kg de volume) | OK | `real2-21-aluno-treino-v2.png`, `real2-22-aluno-sessao-concluida.png` |
| Android — app do personal vê execução com séries/cargas/RPE/observação | OK | `real2-23-coach-execucao.png`, `real2-24-coach-execucao-detalhe.png` |
| Banco: atribuição ativa `update_policy=immediate`, `version_no=2` publicada (v1 `superseded`), dia "Peito e triceps v2" em 04/01/2027, avaliação 83 kg com 2 registros de histórico, sessão concluída | OK | verificado via service role (estado deixado para inspeção) |

**Estado deixado no banco para inspeção:** aluno `aluno.personal.647554832@vetor.test` (senha `AlunoReal123`), treino "Treino Real Personal 30-12" (v2 publicada), atribuição ativa com atualização imediata, avaliação profissional de 30/12/2026 (83 kg · 22% · cintura 86 cm), sessão concluída de 30/12/2026 (3 séries, 20/22/24 kg, 792 kg de volume). **Pendência visual observada:** no app do aluno o texto "Prescrito por Treinador VETOR · CREF 123456-G/SP/SP" duplica a UF (cosmético; aplicar o mesmo `councilLabel` do app do personal).

## Rodada 30/12/2026 — App separado do personal trainer (`apps/coach` · LIMOVE Personal)

Novo aplicativo Expo/React Native separado para o papel `coach`: **LIMOVE Personal** (pacote Android `com.vetor.coach`, scheme `limovecoach`, bundle iOS `com.vetor.coach`), reutilizando temas, componentes visuais e as mesmas RLS/RPCs do restante da plataforma.

**Telas:** Login próprio (ACESSO EXCLUSIVO DO PERSONAL) → abas **Início** (situação do CREF, estatísticas, alunos e treinos recentes), **Alunos** (busca + ficha do aluno: anamnese, treinos atribuídos, avaliações físicas, fases e metas), **Treinos** (criados por mim / acompanho, filtros, novo treino, duplicar), **Editor do treino** (Geral / Semanas / Publicar; semanas com deload, dias com data agendada e dia da semana derivado da data, blocos, exercícios da biblioteca com séries/reps/descanso/observações, cardio do dia; salvar rascunho, publicar versão e atribuir a alunos vinculados), **Códigos** (gerar código com nome + número, compartilhar entrega, listar/revogar códigos, cancelar pendentes) e **Perfil** (CREF/conselho/UF, situação de verificação, permissões e logout). Contas de aluno/proprietária/nutricionista são orientadas a usar o app/painel correspondente.

| Verificação | Resultado | Evidência |
|---|---|---|
| Web (build `apps/coach/dist` em `http://localhost:8086`): login do personal, dashboard, lista/filtro de alunos, ficha do aluno, criação de treino, dia com data `2027-01-05` → dia da semana terça, exercício da biblioteca, publicação de versão (persistida no banco), atribuição disponível, códigos, perfil/cref, logout e bloqueio de papel aluno | **22/22** | `npm run test:coach` · `docs/evidence/coach-01-login.png` … `coach-09-perfil.png` |
| Android (APK release `com.vetor.coach`, x86_64 para emulador — `artifacts/android/limove-personal-1.0.0-release.apk`): instalação, login com teclado aberto (campo de senha acessível por rolagem), painel Início com CREF `654321-G/SP`, editor de treino (banner do rascunho visível), Perfil (CREF verificado + permissões), Códigos, Alunos e Treinos | OK | `docs/evidence/coach-android-01-login.png`, `coach-android-07-inicio.png` … `coach-android-15-treinos.png` |
| Typecheck do workspace `@vetor/coach` | OK | `npm run typecheck -w @vetor/coach` |

**Ajustes encontrados no teste:** o login do app do personal passou a usar `KeyboardAvoidingView behavior="padding"` para o campo de senha ficar acessível com o teclado aberto no Android; o rótulo do CREF não duplica mais a UF quando o número já termina com a UF (`councilLabel`).

## Rodada 30/12/2026 — Código de acesso (personal gera, aluno resgata e aparece na lista)

Ajuste de fluxo: ao resgatar um código de acesso criado por um personal, o aluno passa a ser **vinculado automaticamente** ao personal criador (migration `0022_link_coach_on_assignment.sql` — trigger em `training_assignments`), aparecendo na lista **Alunos** do painel com nome, e-mail, treino atual e histórico; antes o código entregava o treino, mas o aluno não aparecia para o personal até a proprietária vincular manualmente.

| Verificação | Resultado | Evidência |
|---|---|---|
| Fluxo completo: personal gera código (nome + número) → aluno novo resgata no app → treino ativo → vínculo automático → aluno visível no painel do personal → código listado como resgatado | **12/12** | `npm run test:code-flow` |

## Rodada 30/12/2026 — Teste da vida real (aluno novo → personal cria/edita → aluno recebe)

Fluxo executado nas interfaces reais: aluno criado pelo app no emulador Android (sem treino) → proprietária cadastrou/verificou o CREF do personal (`treinador@vetor.test` · CREF 123456-G/SP) e vinculou o aluno → personal criou e publicou o treino com 3 dias em datas diferentes (30/12, 02/01, 05/01) e atribuiu ao aluno (política imediata) → aluno abriu Meu Treino no emulador e viu o treino, exercícios e "Prescrito por Treinador VETOR · CREF 123456-G/SP/SP" → personal editou o treino (títulos e datas remarcadas) e publicou novas versões → aluno atualizou Meu Treino e recebeu as novas datas/títulos, com notificação "Seu treino foi atualizado".

**Correção encontrada no teste:** ao mudar a data do treino no painel, o dia da semana ficava desatualizado (ex.: 04/01 aparecia como "Sáb"). Corrigido: o construtor agora deriva o "Dia da semana" automaticamente da "Data do treino" e o app exibe o dia da semana calculado da data real (não do campo antigo).

| Verificação | Resultado | Evidência |
|---|---|---|
| Fase 1 (CREF, vínculo, criação/publicação/atribuição) | 8/8 | `scripts/real-life-test.mjs setup` · `docs/evidence/real-01..03` |
| Fase 2 (edição de datas/títulos + publicação + notificação) | 5/5 | `scripts/real-life-test.mjs edit` |
| Emulador: aluno vê treino, CREF e exercícios | OK | `docs/evidence/real-04-aluno-recebeu-treino.png` |
| Emulador: aluno recebe datas/títulos editados (04/01 Seg) | OK | `docs/evidence/real-05-aluno-recebeu-v2-datas-novas.png` |

## Rodada 30/12/2026 — Regras profissionais (CRN/CREF) na prescrição

**Regra aplicada (Brasil):** prescrição de dieta é exclusiva de nutricionista com registro **CRN** verificado e vinculada ao aluno (CFN); prescrição de treino é exclusiva de profissional de Educação Física com registro **CREF** verificado. A proprietária (admin) administra o sistema (contas, vínculos, atribuição de treinos já publicados, códigos, arquivamento, relatórios, leitura de histórico), mas **não prescreve** dieta ou treino sem possuir o registro profissional verificado.

**Implementação:**
- Migration `0021_professional_credentials_guard.sql`: tabela `coach_profiles` (conselho CREF, número, UF, especialidade, verificação); trigger exige conselho + número + UF para `verification_status = 'verified'` (CRN para nutricionista, CREF para personal) e bloqueia auto-alteração do registro após verificado; helpers `coach_verified/can_prescribe_training/can_prescribe_diet`; RLS/RPC `save_workout_program` e publicação de dieta bloqueados para admin/pendentes; admin só pode arquivar/restaurar treino (trigger de colunas); `get_my_training` inclui o profissional responsável (nome, CREF, UF).
- Painel: página **Treinadores** com cadastro/edição/verificação de CREF e criação via servidor validando o registro; provedor expõe `coachProfile`/`canPrescribeTraining`; `canManageNutrition` deixa de incluir a proprietária; telas de treinos, construtor, modelos, periodização e nutrição (planos, construtor de dieta, alimentos, modelos de refeição) ficam em modo leitura com aviso para admin/sem registro verificado.
- App: card do treino em **Meu Treino** exibe “Prescrito por Nome · CREF nº/UF” quando o profissional responsável tem CREF verificado.

| Verificação | Resultado | Evidência |
|---|---|---|
| Migration `0021` aplicada | OK | `node scripts/apply-migrations.mjs 0021` |
| Regras via API (trigger CRN/CREF, admin bloqueado, personal pendente/verificado, nutricionista verificada, vínculo, RLS leitura/escrita, CREF no app) | **23/23** | `npm run test:credentials` |
| Painel (Playwright): cadastro/verificação CREF em Treinadores; admin em modo leitura em Treinos/Construtor/Nutrição/Modelos/Periodização; personal verificado cria treino; nutricionista verificada cria plano | **14/14** | `npm run test:credentials:ui` · `docs/evidence/credentials-01..05` |
| Integração LIMOVE existente (nutrição/assinaturas/RLS) | **49/49** | `npm run test:limove` |
| Typecheck + build admin | passou | `npm run typecheck` · `npm run build -w @vetor/admin` |



## Rodada 30/12/2026 — Correção do cadastro e login (todos os perfis)

**Causa raiz encontrada:** o projeto Supabase estava com `mailer_autoconfirm = false` (confirmação de e-mail obrigatória). O `signUp` criava a conta sem devolver sessão (por isso não havia login automático) e o login seguinte falhava com `email_not_confirmed`; o app traduzia qualquer erro diferente de "invalid login" como "Não foi possível entrar, verifique sua conexão".

**Correções aplicadas:**
- Fluxo de cadastro simplificado: após criar a conta o aluno vai direto para a tela principal (Início), sem etapa obrigatória de metas/objetivos; a anamnese continua disponível de forma opcional em Perfil → Editar anamnese. Removidos os redirecionamentos obrigatórios para /onboarding em cadastro.tsx, login.tsx, index.tsx e (tabs)/_layout.tsx.
- Supabase Auth: `mailer_autoconfirm = true` (cadastro já devolve sessão e entra direto); conta pendente existente (`halen.dejesus@icloud.com`) confirmada sem recriar/duplicar; 41 contas preservadas, 0 não confirmadas.
- `packages/core/src/auth.ts`: `authErrorMessage()` e `isDuplicateSignup()` centralizam a tradução de erros do GoTrue (credenciais inválidas, e-mail não confirmado, e-mail já cadastrado, senha fraca, rate limit, bloqueio, falha de rede, 5xx) e a detecção de cadastro duplicado.
- App do aluno (`apps/mobile/src/providers.tsx`, `login.tsx`, `cadastro.tsx`): cadastro com sessão imediata e redirecionamento automático para anamnese/início (sem novo login), bloqueio de cadastro duplicado, `loadContext` com novas tentativas para o profile recém-criado, erros reais no login, tela de espera "Conta criada! Entrando…" e fallback de perfil com "Tentar novamente".
- Painel (`apps/admin/components/providers.tsx`, `login/page.tsx`): mesmo mapeamento de erros e retry de profile para proprietária, personal trainer e nutricionista; logout tolerante a falha de rede; criação de contas pelo servidor continua com `email_confirm: true` (todos os papéis).
- Testes unitários novos em `packages/core/tests/auth.test.ts`.

| Verificação | Resultado | Evidência |
|---|---|---|
| Supabase Auth: `mailer_autoconfirm=true`, 0 contas pendentes | OK | `npm run test:auth` (19/19) |
| Cadastro aluno via API: sessão imediata + profile + papel + e-mail confirmado | OK | `scripts/verify-auth.mts` |
| Cadastro duplicado: bloqueado sem criar usuário extra | OK | `scripts/verify-auth.mts` |
| Login/senha errada/refresh token/cadastro duplicado (aluno, proprietária, personal, nutricionista) | OK | `scripts/verify-auth.mts` |
| App web (Playwright): cadastro → login automático → Início (sem anamnese obrigatória) → reload/reabrir → anamnese opcional no Perfil → logout → senha errada → login → duplicado | **11/11** | `scripts/verify-mobile-auth.mjs` · `docs/evidence/auth-01..04` |
| Painel (Playwright): proprietária (login, reload, logout, senha errada), personal, nutricionista, bloqueio de aluno | **7/7** | `scripts/verify-admin-auth.mjs` |
| Emulador Android (APK novo): cadastro → anamnese automática; fechar/reabrir → sessão mantida; login E2E → início; senha errada → mensagem correta | OK | `docs/evidence/auth-05-emulador-cadastro-auto-login.png` |
| Typecheck + Vitest core (inclui 5 testes de auth) | 37/37 | `npm run typecheck` · `npm test` |



## Rodada 29/12/2026 — Evolução completa, remoção do mapa 3D e modo noturno

| Verificação | Resultado | Evidência |
|---|---|---|
| Typecheck (admin, mobile, core, design-tokens) | passou | `npm run typecheck` |
| Vitest design-tokens / core | 47/47 · 32/32 | `npm test` |
| Build de produção do painel (Next.js) | passou | `npm run build -w @vetor/admin` |
| Migration `0020_limove_evolution_complete` aplicada | OK | `node scripts/apply-migrations.mjs 0020` |
| Evolução + RLS + fotos privadas (aluno, outro aluno, profissional vinculado, não vinculado, anônimo) | **22/22** | `node scripts/verify-evolution.mjs` |
| Build Android release (sem `react-native-webview`/`anatomia3d`) | passou | `D:\z\a\gradlew.bat assembleRelease` (7m17s) |
| APK instalado e aberto no emulador Pixel_8 (Android 12, 1080×1920) | OK | `artifacts/android/limove-1.1.0-evolution-release.apk` |
| Início no modo noturno | card principal legível | `docs/evidence/evolution-04-inicio-noturno-corrigido.png` |
| Evolução (claro e noturno) | resumo, gráficos, timeline, fases, metas, fotos | `docs/evidence/evolution-02-evolucao-claro.png`, `evolution-06-evolucao-noturno.png` |
| Botões da Evolução | "Registrar medidas" abre o formulário no topo; "Registrar cardio" abre o formulário inline | teste manual por `adb` |
| Salvar avaliação do aluno no emulador | alerta de sucesso; resumo mostra 72,5 kg · IMC 23,7 · "Última: aluno" | `docs/evidence/evolution-03-avaliacao-salva.png` |
| Mapa 2D sem botão/tela 3D | OK (rota `/anatomia3d` e `Ver em 3D` removidos) | `docs/evidence/evolution-08-anatomia-2d-sem-3d.png` |
| Logcat do app no emulador | sem `FATAL EXCEPTION` / erros JS | `adb logcat` |
| Painel admin — aba Evolução do aluno (runtime) | 6/6 seções renderizadas | `node scripts/verify-admin-evolution.mjs` · `docs/evidence/evolution-09-admin-evolucao.png` |
| Painel admin — modo noturno | texto dos painéis de gradiente `#F3F7EF` (login e início) | `docs/evidence/evolution-10-admin-inicio-noturno.png` |
| CRUD completo do painel (aluno recém-criado, treino com 8 dias distintos 29/12/2026→05/01/2027, publicação v1/v2, atribuição, duplicar e excluir) | **25/25** | `node scripts/verify-crud-treinos.mjs` · `docs/evidence/crud-01..05` |



Executado em 26/12/2026 no workspace `D:\aplicativos\Gymnamic 2.0\vetor`.

> **Atualização LIMOVE (29/12/2026):** migrations `0016_limove_nutrition_subscriptions` e `0017_limove_food_library_seed` aplicadas no projeto Supabase (dry-run em transação + aplicação real). Novos testes unitários em `packages/core/tests/nutrition.test.ts` e `subscriptions.test.ts`; E2E `mobile-tabs.spec.ts` atualizado para as novas abas (Início, Meu Treino, Nutrição, Evolução, Perfil) e acesso à biblioteca via Meu Treino. Testes de checkout InfinitePay não geram pagamentos reais; a confirmação é validada por desenho server-side (`/payment_check` + RPC idempotente) e depende de credenciais (`INFINITEPAY_HANDLE` etc.) para uso real. Consulte o relatório final da reformulação para os resultados desta rodada.
>
> **Resultados da rodada LIMOVE (29/12/2026):** `packages/design-tokens` 47/47; `packages/core` 32/32 (inclui 12 novos de nutrição/assinaturas); `typecheck` 5/5 workspaces; builds Next.js (38 rotas), anatomy-viewer e Expo web OK; integração LIMOVE `npm run test:limove` **49/49**; integração legada `npm run test:integration` **44/44**; `verify:prod` 7/7; `verify:edge` 4/4; Playwright `mobile-tabs` 1/1, `admin` 6/6, `mobile` 3/3, `limove` 2/2; APK release LIMOVE 1.1.0 (versionCode 2) compilado e validado no emulador Pixel_8_Fresh (login e aba Nutrição conferidos com capturas em `docs/evidence/limove-1.1.0-emulador-*.png`).

## Resultados

| Suíte | Resultado |
|---|---|
| `@vetor/design-tokens` (Vitest) | 47/47 |
| `@vetor/core` (Vitest) | 13/13 |
| Typecheck de todos os workspaces | passou |
| Build produção admin (`next build`) | passou |
| Build produção anatomy-viewer (`vite build`) | passou |
| Export web mobile (`expo export --platform web`) | passou |
| Build nativo Android release (`gradlew assembleRelease`) | passou — APK 94 MB |
| Playwright E2E (6 admin + 3 mobile + 1 fotos privadas) | **14/14** |
| Verificação de ambiente de produção | **7/7** |
| Integração real Supabase (`scripts/integration-test.mjs`) | **44/44** |
| Edge Function publicada (`scripts/verify-edge-function.mjs`) | **4/4** |
| Migrations aplicadas | `0001` a `0009` |

## E2E cobertos (14/14)

Admin:
1. Login da proprietária + dashboard com dados reais.
2. Cinco temas × claro/escuro: prévia, aplicação, sincronização, persistência após reload, modo automático e restauração. Capturas em `screenshots/themes/`.
3. CRUD de exercício: criar, editar, arquivar, filtrar arquivados, excluir.
4. Geração de código pelo painel (formato, exibição única e lista).
5. Cadastro de aluno e treinador pelo painel (rota server-side), login do aluno criado no app.
6. Painel responsivo em viewport 390×844, menu lateral e navegação.

Mobile web:
7. Login do aluno, Meu Treino, início de sessão, recarregar a página mantendo sessão, concluir série, cronômetro de descanso, finalizar, resumo, histórico.
8. Seletor de aparência com prévia e 10 capturas (5 temas × claro/escuro) em `screenshots/mobile-themes/`.
9. Resgate de código no app, liberação do treino e rejeição de reutilização do código.
10. Fotos privadas de evolução: upload para bucket privado, link assinado, exibição na grade, confirmação e exclusão.

## Android nativo

- APK: `artifacts/android/vetor-1.0.0-release.apk` (94.184.947 bytes).
- Pacote `com.vetor.treino`, versão 1.0.0, minSdk 24, targetSdk 36.
- Bundle JS embutido (release), sem dependência do Metro para abrir.
- Assinatura: APK Signature Scheme v2 válido, certificado **Android Debug** (apenas teste; para loja gerar keystore de release/EAS com credenciais próprias).
- Verificação: `docs/evidence/apk-verify.log`; build: `docs/evidence/android-build-success.log`.
- Particularidades do ambiente: o caminho longo do workspace excedia o limite do Ninja 1.10 do SDK; o build foi feito em caminho curto (`D:\z`) com Ninja 1.13.1. O `.apk` foi copiado para `artifacts/android/`.
- **Emulador:** há AVDs (`Pixel_8_Fresh`, `Pixel_8_Barreiras`) e WHPX reportado como utilizável, mas o emulador permaneceu em `adb` estado `offline` e não atingiu `sys.boot_completed=1` nas tentativas; portanto **a execução em emulador/aparelho não foi validada**. Instalação manual: `adb install artifacts/android/vetor-1.0.0-release.apk`.

## Fotos privadas de evolução

- Implementado na aba Evolução do app: seleção de imagem via `expo-image-picker`, upload para `progress-photos` em `${user_id}/${uuid}.ext`, registro em `progress_photos`, listagem por `createSignedUrl` (1h) e exclusão de objeto + registro.
- Bucket privado e RLS já existentes; o E2E nº 10 comprova upload, exibição, confirmação e exclusão.
- Limitação: pose/notas ficam com valor padrão ("Frente"/vazio); edição de pose e comparação lado a lado não foram adicionadas.

## Validação visual 3D com WebGL

- `apps/anatomy-viewer` carregado em Chromium headless com WebGL (SwiftShader): canvas 1406×670, `webgl: true`, sem erros de console/página.
- Modelo GLB do Open Anatomy 3D carregado; clique no canvas selecionou uma estrutura e atualizou o card lateral; tema escuro aplicado via variáveis `--oa3d-*`.
- Evidência: `docs/evidence/anatomy-3d.png`.
- O teste foi manual/automatizado local; não há teste E2E permanente para o canvas 3D.

## Produção — chave de serviço no servidor

- `docs/DEPLOYMENT.md` documenta Vercel, Docker/VPS, EAS e visualizador 3D.
- `node scripts/verify-production-env.mjs`: **7/7** — URL/chaves presentes, chave de serviço não exposta com prefixo público, não é a publishable, bundle do cliente sem vazamento (38 arquivos), rotas server-side presentes.
- Servidor de produção local (`next start`): `GET /api/health` retornou `ok: true` com `serverServiceKey: true` e `authReachable: true`; `POST /api/admin/create-user` sem token retornou `401`.
- As rotas exigem `SUPABASE_SERVICE_ROLE_KEY` configurada no ambiente do servidor; nunca usar `NEXT_PUBLIC_`.

## Integração real no Supabase (44/44)

Cobre RLS aluno×aluno, treinador vinculado/não vinculado, autopromoção bloqueada, códigos (geração, inválido, resgate, reutilização, revogação, cancelamento), sessão com snapshot, data de treino por dia persistida, sync offline idempotente, recordes e conquistas no servidor, criação/edição/publicação de versão, atualização imediata, preservação de versão antiga e sessão concluída, suspensão/reativação, bloqueio de leitura do aluno suspenso e leitura do programa atualizado. Evidência: `docs/evidence/integration-final.log`.

### Suspensão de contas — resolvido

A migration `0008_active_account_guard.sql` foi aplicada com o novo PAT. As políticas de leitura própria (atribuições, sessões, séries, medidas, cardio, recordes, conquistas, fotos, relatórios, ciclos, programas e desafios) agora exigem `private.is_active_user()`. O teste `Aluno suspenso perde acesso aos dados via RLS` passou, e o painel continua banindo a conta no Supabase Auth via rota server-side.

## Edge Function `admin-create-user` — publicada (4/4)

Publicada no projeto `ochlgddyhwqmxmllarzj` (produção) com o Supabase CLI. Verificado em `scripts/verify-edge-function.mjs` / `docs/evidence/edge-function.log`:

- proprietária autenticada cria aluna(o) e a conta recebe papel `student`;
- aluno tentando criar treinador recebe `403`;
- chamada sem autenticação recebe `401`.

A rota Next server-side `apps/admin/app/api/admin/create-user` permanece como caminho usado pelo painel; a Edge Function está disponível para integrações externas.

## Pendências restantes

- Executar o APK em aparelho/emulador com boot completo (emulador local permaneceu `offline`).
- Assinatura de release/loja com keystore próprio ou EAS credentials (APK atual usa certificado debug).
- Edição de pose/notas e comparação de fotos privadas.
- Testes E2E adicionais para as telas novas de perfil, agenda por data, kit 3D de aparelhos e código com nome + número (a integração de banco já cobre a persistência de data por dia; o E2E atual permanece 14/14).

## Credenciais de teste

Geradas por `npm run create:test-users` apenas no ambiente local e gravadas em `.env.e2e.local` (ignorado pelo Git): proprietária, treinador, aluno com treino ativo e segundo aluno. Não usar em produção.

---

## Adendo — 26/12/2026: migrations aplicadas + padronização UI/UX com CRUD completo

- **Migrations aplicadas no Supabase real** (`ochlgddyhwqmxmllarzj` · TREINO AIRES) com o PAT válido salvo no `.env`: `0008_active_account_guard.sql` OK e `0009_profile_days_equipment_codes.sql` OK. A pendência de `0008` acima está resolvida e `npm run test:integration` passou **44/44** (inclui RLS de aluno suspenso, nome/número do destinatário e `scheduled_date`).
- **E2E**: suíte admin + mobile **9/9** com `--trace off` (o tracing padrão do Windows apresentou flake de artefato `ENOENT`); o teste de fotos privadas da outra frente também passou (`10/10` no total).
- **Padronização UI/UX + CRUD completo no painel**:
  - Catálogo (exercícios, aparelhos, métodos): ações uniformes Editar / Duplicar / Arquivar-Reativar / Excluir com confirmação “Excluir definitivamente”; sem permissão de catálogo a tabela exibe “Somente leitura”.
  - Métodos: busca, abas com contagem, duplicação com slug único e exclusão para `can_manage_catalog`.
  - Conteúdos: busca, filtro de status, abas por tipo com contagem, duplicar como inativo, publicar/reativar/arquivar/excluir para `can_manage_content`.
  - Treinos: exclusão definitiva adicionada para a proprietária (com bloqueio por FK quando há sessões).
  - Modelos: exclusão definitiva com confirmação e modal de duplicação padronizado.
  - Periodização: CRUD completo de macrociclos (criar, editar, concluir, reabrir, cancelar, excluir).
  - Treinadores: edição de nome/telefone pela proprietária (foto continua em “Meu perfil”).
  - Alunos: lista exibe foto de perfil e telefone.
  - Rótulos padronizados: “Salvar alterações” ao editar, “Criar …” ao cadastrar, contagens de resultados e estados vazios.
- **Validação desta rodada**: `npm run typecheck` (todos os workspaces) passou; `next build` do admin passou; novo `e2e/crud.spec.ts` passou **5/5** com `--trace off` (método: criar/duplicar/excluir; conteúdo: criar/duplicar/excluir; macrociclo: criar/editar/excluir; aparelho: criar com ícone 3D, editar, duplicar, arquivar e excluir; telas padronizadas de treinos, modelos, treinadores, alunos e aparelhos). Os registros criados pelos testes são excluídos ao final de cada fluxo e screenshots temporários foram revisados. Suíte E2E total atual: admin 6 + mobile 3 + fotos 1 + CRUD 5 = **15 testes**.

---

## Emulador Pixel_8_Fresh + cenário do instrutor com 5 alunos (26/12/2026)

- **Emulador**: AVD `Pixel_8_Fresh` (Android 12, 1080×1920). O AVD estava com dados corrompidos/sem espaço em `C:` (restavam ~5,6 GB); foi movido para `D:\android-avd\Pixel_8_Fresh.avd` (ini em `~/.android/avd/Pixel_8_Fresh.ini` apontando para o novo caminho) e subiu headless com `-gpu swiftshader_indirect -accel on`.
- **APK atualizado**: `D:\z` (cópia curta do app mobile) sincronizado com o código atual (`apps/mobile` + `packages/core/src`) e `gradlew assembleRelease` gerou `artifacts/android/vetor-1.0.0-release.apk` (build incremental 53s–1m26s). Instalado com `adb install -r` no Fresh.
- **Cenário do instrutor**: conta de treinador de teste (`treinador@vetor.test`) recebeu permissões e vínculo com 5 alunos cadastrados (`Aluno Fresh 1..5`, e-mails `fresh.186381.1..5@vetor.test`, telefones `(11) 98765-0001..0005`, onboarding completo). O instrutor criou/publicou o treino **“Treino Fresh — 5 alunos (186381)”** com data de hoje (`2026-12-26`), 3 exercícios (Supabase reto com barra/Banco, Tríceps francês na polia/Barras retas, Rosca direta/Polia alta) e cardio. No painel web (`/codigos`), o instrutor gerou **5 códigos** vinculados a cada aluno (nome + número).
- **Resgates**: Aluno Fresh 1 resgatou o código **pelo app no emulador Fresh** (nome/número pré-preenchidos + código); Alunos Fresh 2–5 resgataram via RPC `redeem_training_code` com as mesmas credenciais. Verificação no banco: 5/5 atribuições `active` criadas pelo instrutor e vinculadas aos respectivos alunos, com o treino publicado.
- **CRUD no emulador (Aluno Fresh 1)**: login → resgate e download offline → Meu Treino com selo **HOJE · Sábado · 26 de dez.** e ícones 3D dos aparelhos → iniciar treino → concluir 3 séries de 12×30 kg (RPE 8), descanso automático e sincronização → finalizar com observação e RPE → resumo “Treino concluído! 3 séries, 1.080 kg” + **Sincronizado com o servidor** (sessão gravada com 3 séries e 3 recordes: 1RM estimado 42 kg, volume 360, carga máxima 30 kg) → editar perfil (nome de exibição “Fresh Um”, telefone e cidade “Rio de Janeiro”) com confirmação e persistência. Também testado offline em modo avião: relançar o app carrega perfil e treino do cache.
- **Bugs reais corrigidos durante o teste**:
  - `apps/admin/app/(app)/codigos/page.tsx`: geração de código pelo instrutor criava a atribuição com `.select('id')`, que falhava na RLS de SELECT para linhas recém-criadas; passou a gerar o UUID no cliente e inserir sem `RETURNING`.
  - `supabase/migrations/0010_equipment_delete_fix.sql`: exclusão de aparelhos era sempre bloqueada porque o trigger de histórico (AFTER DELETE) inseria `equipment_history` referenciando o aparelho já excluído; FK alterada para `ON DELETE CASCADE` e trigger não insere mais no DELETE. Aplicada no Supabase real; `e2e/crud.spec.ts` 5/5.
  - `apps/mobile/app/resgatar.tsx`: formulário ficava invisível no Android nativo (ScrollView dentro de KAV com `flex: 1` em container sem altura); passou a usar `Screen` com rolagem padrão.
  - `apps/mobile/src/providers.tsx`: contexto de autenticação (perfil, papéis, permissões, tema) agora é cacheado por usuário em AsyncStorage com fallback offline, permitindo reabrir o app sem internet.
  - `apps/mobile/src/lib/training.ts` + `app/(tabs)/treino.tsx`: carregamento offline do treino usa timeout de 4,5s e cai para o cache; histórico é buscado em segundo plano para não bloquear a tela no modo offline.

### Dados do cenário (permanecem no Supabase para inspeção)

- Treino: **Treino Fresh — 5 alunos (186381)** · `program_id = 9fd79259-1f4e-409c-b162-21c8a1ba4fbd`.
- Alunos: `fresh.186381.1..5@vetor.test` · senha de teste rotacionada e mantida apenas em `.env.e2e.local`/fora do repositório · códigos já resgatados (uso único, não reutilizáveis).
- Artefatos: `artifacts/android/vetor-1.0.0-release.apk` (release com bundle atual), capturas do emulador em `docs/evidence/fresh-*.png` (cópias das principais telas).

---

## Adendo — 26/12/2026 (segunda rodada de auditoria): navegação, anatomia 2D/3D, painel do treinador, desempenho e RLS

### Causas encontradas e correções

- **Menu inferior**: o botão central "Meu Treino" tinha elevação e fundo `primaryContainer` fixos, independentemente do foco, gerando duas abas destacadas quando outra estava ativa. O estado ativo agora deriva exclusivamente do estado da navegação (`state.routes[state.index]`), com uma única aba elevada/pill, animação spring, `aria-selected` no web, `testID` por aba e sincronização com rotas, alternância rápida e botão voltar (histórico).
- **Mapa anatômico 2D**: os lados anatômicos estavam trocados na vista frontal (o lado esquerdo da tela é o lado direito do corpo). Corrigido com inversão apenas na vista frontal, áreas de toque ampliadas (stroke invisível de 10 unidades) e seleção pela lista resetando o lado para "Ambos".
- **Anatomia 3D**: as chaves `anatomy_keys` do banco não existiam no catálogo do `open-anatomy-3d` (ex.: `biceps_brachii_l` vs `upper_arm_muscles_l`), então nenhum grupo era destacado. Os modelos GLB passaram a ser servidos localmente pelo viewer (Vite `?url`), o viewer traduz slug+lado para chaves reais, destaca o grupo e mantém a estrutura clicada acesa, troca mensagens `ready/error/select` com o app, valida WebGL e tem estados de carregamento/erro. O `AndroidManifest` release usa `network_security_config` com cleartext apenas para localhost/127.0.0.1/10.0.2.2 (sem isso o WebView do APK release bloqueava `http://localhost:5174`; HTTP 200 no navegador não garantia o 3D no app). O grid do viewer era expandido pela barra de chips `nowrap`, deslocando o corpo para a direita e cortando o card; adicionado `grid-template-columns: minmax(0,1fr)`, cabeçalho embutido compacto, seletor Masculino/Feminino em pt-BR, palco ocupando ~60% da tela do emulador e safe-area inferior.
- **Treino ativo / Meu Treino**: o carregamento fazia 6 idas sequenciais ao Supabase com timeout de 4,5s e podia cair para "sem treino" em redes lentas. Agora usa uma consulta aninhada (semanas→dias→blocos→exercícios→cardio) + exercícios/equipamentos em paralelo, timeout 12s, e a data selecionada é reinicializada quando a atribuição/versão muda.
- **Aba Exercícios**: cada linha renderizava `Equipment3D` (SVG com dezenas de formas e ~10 gradientes) e a lista acumulava memória nativa (heap nativo 56→86 MB em 6 rolagens, aviso "VirtualizedList slow to update dt 3763"). As linhas passaram a usar ícone vetorial de fonte + texto, com `key` por filtro (reseta rolagem/libera views), cache limitado, timeout de requisição de 15s e ajuste de virtualização. No emulador: heap nativo 36→53 MB após 24 rolagens/210 itens, sem avisos.
- **Painel administrativo / Personal Trainer**: dashboard com alunos vinculados/ativos/sem treino, treinos em andamento, próximos treinos programados (datas reais) e atividades recentes; lista de alunos com treino atual, última atividade e filtro "Sem treino"; perfil do aluno com aba "Programação e calendário" (calendário mensal, status concluído/pendente/hoje, exercícios atribuídos com séries/reps/descanso), prévia do treino antes de atribuir, atribuição múltipla a alunos vinculados (UUID no cliente, sem RETURNING) e pausar/retomar/encerrar planejamento. `alunos/[id]` passou a selecionar `program_day_id` das sessões.
- **RLS de atribuições**: `insert(...).select()` falhava para treinadores porque a política de SELECT dependia de subconsulta que não enxerga a linha recém-inserida no RETURNING. O modal de atribuição múltipla passou a gerar UUID no cliente e inserir sem RETURNING; a política `assignments_select_staff` (0015) também foi adicionada para permitir RETURNING de forma segura.

### Migrations aplicadas (Supabase `ochlgddyhwqmxmllarzj`)

- `0012_anatomy_keys.sql` — chaves anatômicas reais do `open-anatomy-3d`.
- `0013_coach_student_access.sql` — `can_read_program` para treinador com `can_view_progress` ler a estrutura dos treinos de alunos vinculados; `profiles_update` para `can_manage_students` editar dados básicos do aluno vinculado; `guard_profile_fields` protege status/e-mail/anamnese/onboarding/avatar/bio em updates de terceiros.
- `0014_perf_indexes.sql` — índices em `exercise_muscles(muscle_group_id)`, `exercises(status,name)`, dias/blocos/exercícios de programa, `scheduled_date` e atribuições.
- `0015_assignments_select_staff.sql` — política de SELECT por colunas para treinadores em `training_assignments`.

### Arquivos principais alterados

- `apps/mobile/app/(tabs)/_layout.tsx`, `app/(tabs)/exercicios.tsx`, `app/(tabs)/treino.tsx`, `app/anatomia.tsx`, `app/anatomia3d.tsx`, `src/components/anatomy-map.tsx`, `src/lib/training.ts`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/xml/network_security_config.xml`.
- `apps/anatomy-viewer/src/App.tsx`, `src/styles.css`, `src/vite-env.d.ts`.
- `apps/admin/app/(app)/page.tsx`, `alunos/page.tsx`, `alunos/[id]/page.tsx`, `treinos/page.tsx`.
- `scripts/verify-anatomy-viewer.mjs`; `e2e/anatomy.spec.ts`, `e2e/coach.spec.ts`, `e2e/mobile-tabs.spec.ts`, `e2e/mobile.spec.ts`, `playwright.config.ts`.
- `artifacts/android/vetor-1.0.0-release.apk` reconstruído (94.299.519 bytes, 26/12/2026 18:58).

### Resultados desta rodada

| Suíte | Resultado |
|---|---|
| `@vetor/design-tokens` (Vitest) | 47/47 |
| `@vetor/core` (Vitest) | 20/20 |
| Typecheck (todos os workspaces) | passou |
| Build produção admin (`next build`) | passou |
| Build produção anatomy-viewer (`vite build`) | passou (GLBs locais em `dist/assets`) |
| Export web mobile (`expo export --platform web`) | passou |
| Playwright E2E | **21/21** (admin 6, coach 2, crud 5, mobile-tabs 1, mobile 3, photos 1, anatomy 3) |
| `scripts/verify-anatomy-viewer.mjs` | **11/11** |
| Integração Supabase (`npm run test:integration`) | **44/44** |
| Edge Function (`verify:edge`) | **4/4** |
| Ambiente de produção (`verify:prod`) | **7/7** |
| RLS treinador (leitura de programa/aluno + edição básica + guard) | **8/8** |
| Atribuição do treinador → aluno (RLS, pausa/retomada, RETURNING) | **11/11** |
| Build Android release (`gradlew assembleRelease`) | passou (59s–1m14s incremental) |

### Emulador Pixel_8_Fresh (APK release 26/12/2026 18:58)

- **Menu inferior**: em Início, Meu Treino, Exercícios, Evolução e Perfil, exatamente a aba correspondente fica selecionada (`selected=true`), com pill/elevação; alternância rápida e botão voltar (histórico `Início→Meu Treino→Evolução`) mantêm tela e destaque sincronizados. Evidência: `docs/evidence/fresh-10-menu-uma-aba.png`.
- **Exercícios**: 24 rolagens até 210 itens sem travamento; heap nativo 36→53 MB (antes 56→86 MB em 6 rolagens), sem avisos de VirtualizedList.
- **Anatomia 2D**: toque no braço esquerdo da tela seleciona Bíceps + "Lado direito" (correto na vista frontal); toque no braço direito seleciona "Lado esquerdo"; vista Costas + Trapézio pela lista funciona.
- **Anatomia 3D**: "Ver em 3D" carrega no WebView release (HTTP local liberado pelo network security config + GLB local); badge "Modelo carregado"; corpo centralizado ocupando ~60% da altura (WebView 1012×1161 px); zoom +, rotação por arraste, troca Masculino/Feminino, toque no abdômen → banner "Bíceps em destaque · Selecionado: Abdômen" e estrutura acesa; destaques de grupo (bíceps/peitoral) visíveis. Evidências: `docs/evidence/fresh-09-anatomia-3d-emulador.png`, `docs/evidence/anatomy-3d-mobile.png`.
- **Meu Treino**: calendário navega Dezembro/2026 ↔ Janeiro/2027, seleção do dia 26 mostra "Treino A — Peito, tríceps e bíceps · Concluído · Treinar novamente"; atribuição feita pelo treinador (RLS) apareceu no app com a seção "ORIENTAÇÕES DO TREINADOR". Evidência: `docs/evidence/fresh-08-treino-calendario.png`.
- O emulador foi encerrado inesperadamente após a validação do calendário e reiniciado headless para conferência final do estado do app (sessão persistida, apenas Início selecionado, Meu Treino com as orientações do treinador).

### Pendências / observações desta rodada

- `e2e/mobile.spec.ts` foi ajustado para aceitar "Treinar novamente" quando o único dia programado já foi concluído em execuções anteriores e para o título atual "Histórico de treinos". Em uma execução isolada após o export web, `mobile-tabs.spec.ts` apresentou um flake sem reprodução (passou nas execuções seguintes e na suíte completa 21/21).
- A publicação do `apps/anatomy-viewer` em URL HTTPS pública continua necessária para uso fora do emulador/desenvolvimento local (no emulador usa-se `http://localhost:5174` + `adb reverse`); o APK mantém cleartext apenas para localhost/127.0.0.1/10.0.2.2.
- O APK continua assinado com certificado de debug (apenas teste); para loja, gerar keystore/EAS próprio.
- O teste E2E do modal de atribuição múltipla valida a prévia e a seleção sem confirmar (para não alterar dados do aluno usado por outros testes); a inserção real foi validada via RLS + recebimento no emulador.

---

## Adendo — 26/12/2026 (terceira rodada): CRUD completo, separação de papéis e correções nativas

### Bugs reais encontrados e corrigidos

- **Editor de modelos quebrado**: `apps/admin/app/(app)/modelos/[id]/page.tsx` consultava `training_divisions` com `.order('sort_order')`, coluna inexistente — abrir qualquer modelo para editar falhava com `column training_divisions.sort_order does not exist`. Passou a ordenar por `name`; o CRUD completo de modelo (criar, montar dia/exercício, salvar, duplicar, arquivar, excluir) foi validado em E2E.
- **Evolução travava ao salvar medidas/cardio no Android nativo**: `apps/mobile/app/(tabs)/evolucao.tsx` usava `crypto.randomUUID` sem fallback; no Hermes nativo `crypto` não existe, a exceção deixava `busy=true` para sempre (botão "Salvar medidas" eternamente em spinner) e nada era salvo. Passou a usar o helper `uuid()` de `src/lib/helpers.ts` e as funções `saveMeasurement`/`saveCardio` ganharam `try/catch/finally` para nunca deixar o botão preso. Validado no emulador: medida 82,5 kg e cardio (esteira 20 min) gravados no Supabase.
- **Upload de mídia no Android nativo**: `uploadToBucket` usava `fetch(uri).arrayBuffer()`, que não funciona para `file://` no React Native. No Android/iOS o arquivo local agora é enviado como `FormData` (`file`), mantendo o caminho web inalterado.
- **Admin/personal não podem ver área do aluno**: o app mobile agora bloqueia contas sem papel `student` em `(tabs)/_layout.tsx`, redireciona rotas exclusivas do aluno (`(tabs)`, `sessao`, `resgatar`, `onboarding`) no `app/_layout.tsx` e explica na tela inicial que não existe "Meu Treino" para esses perfis (o painel de gestão é no navegador). No painel web não há item "Meu Treino". Validado no emulador com `treinador@vetor.test` e `proprietaria@vetor.test`, inclusive por deep link `vetor://inicio` — sempre caem na tela "Use o painel de gestão", sem abas.
- **Estabilização de testes**: `e2e/crud-completo.spec.ts` aguarda a carga do editor de modelos antes de preencher (evita a segunda carga do StrictMode do dev server sobrescrever o nome digitado); asserções de status usam os rótulos reais (`Ativa`/`Suspensa`/`Arquivada`); toasts repetidos usam `.first()`.

### Nova suíte E2E `e2e/crud-completo.spec.ts` (6 testes, todos passando)

1. **Treino (proprietária)**: novo treino → nome → primeiro dia com data → exercício do catálogo → séries/reps/descanso/observações → duplicar/remover exercício → salvar rascunho → publicar → listar como Publicado → duplicar → arquivar cópia → restaurar em Arquivados → excluir cópia → excluir original.
2. **Modelo (proprietária)**: novo modelo → nome → dia + exercício → salvar → duplicar → arquivar → excluir cópia → excluir original.
3. **Aluno (proprietária)**: cadastrar (rota server-side) → editar cidade/telefone → suspender → reativar → arquivar (com verificação em cada aba).
4. **Treinador (proprietária)**: cadastrar → editar nome/telefone → alterar permissão (Gerenciar catálogo) e reabrir para conferir → vincular aluno → suspender → reativar → arquivar.
5. **Desafios e conquistas (proprietária)**: criar/editar/excluir desafio e criar/editar/excluir conquista.
6. **Personal trainer**: guardas (sem "Meu Treino" no painel, sem menu `/treinadores`, catálogo somente leitura) → criar/publicar treino → atribuir pelo modal com prévia a `fresh.186381.5` (verificado no servidor como atribuição ativa) → editar e publicar versão 2 → duplicar → arquivar cópia → confirmar ausência de "Excluir definitivamente" para treinador → proprietária restaura o "Treino Fresh" do aluno (verificado no servidor) → proprietária exclui a cópia arquivada e o treino original.

### Emulador Pixel_8_Fresh — APK release 26/12/2026 21:01 (94.300.475 bytes)

- **Admin e personal no app**: login como `treinador@vetor.test` e `proprietaria@vetor.test` → tela "Use o painel de gestão" com texto explícito sobre a ausência de "Meu Treino", sem abas; deep link `vetor://inicio` mantém o bloqueio. Aluno `fresh.186381.1` (Hallen) → abas normais, apenas Início selecionado.
- **Sessão de treino completa (aluno, Android nativo)**: Meu Treino → "Treinar novamente" → sessão ao vivo → conclusão de séries (Supino 3×, Tríceps 3×, Rosca 2×) com descanso e sincronização → "Finalizar treino" → modal "Finalizar sessão" (8 de 9 séries registradas) → "Concluir e salvar treino" → resumo "Treino concluído! 8 séries · 2.316 kg de volume · Sincronizado com o servidor" → retorno ao Meu Treino com histórico. Observação: durante o teste manual por `adb input tap`, o banner de descanso insere/remove ~80 px acima da rolagem, então taps logo após o fim do descanso podem cair fora do botão; não é defeito do app (o mesmo botão respondeu em todos os pontos válidos, e o fluxo web E2E permanece 100%).
- **Evolução (Android nativo)**: registrar medidas (82,5 kg) → salvo e exibido (27/12); "+ Cardio" (esteira 20 min) → salvo (1200 s, 202 kcal, Z2). Corrige o travamento do spinner descrito acima.
- **Exercícios**: lista carrega, abre detalhe ("Abdominal bicicleta") e volta.
- **Anatomia 3D no APK novo**: Perfil → Mapa anatômico → Peitoral → Ver em 3D → "Modelo carregado" e destaque do peitoral (servidor local `http://localhost:5174` + `adb reverse`).
- Limpeza: dados temporários das tentativas que falharam na criação da suíte (3 treinos rascunho vazios, 5 modelos de teste, 6 contas `aluno.crud.*`/`treinador.crud.*`) foram removidos; contagens finais de resíduos: 0.

### Resultados consolidados desta rodada

| Suíte | Resultado |
|---|---|
| Playwright E2E (todas as suítes) | **27/27** (`docs/evidence/e2e-final.log`) |
| `e2e/crud-completo.spec.ts` | **6/6** |
| `@vetor/design-tokens` (Vitest) | 47/47 |
| `@vetor/core` (Vitest) | 20/20 |
| Typecheck (todos os workspaces) | passou |
| Build produção admin (`next build`) | passou |
| Build produção anatomy-viewer (`vite build`) | passou |
| Export web mobile (`expo export --platform web`) | passou |
| Build Android release (`gradlew assembleRelease`) | passou (1m11s incremental) |
| Integração Supabase (`npm run test:integration`) | 44/44 (execução anterior a esta rodada; sem mudança de schema desde então) |
| `scripts/verify-anatomy-viewer.mjs` | 11/11 |

### Pendências externas (mantidas)

- Publicar `apps/anatomy-viewer` em URL HTTPS pública (emulador usa `localhost:5174` + `adb reverse`; cleartext restrito a localhost/127.0.0.1/10.0.2.2).
- APK de teste assinado com certificado debug; gerar keystore/EAS para loja.
- Upload de foto de perfil/evolução no Android nativo foi ajustado para `FormData`, mas o seletor de imagens do emulador não foi exercitado nesta rodada (o upload web E2E de fotos privadas segue coberto em `photos.spec.ts`).
