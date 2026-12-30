# LIMOVE — treinamento, nutrição e assinaturas

Plataforma para acompanhamento profissional de treino e nutrição por assinatura. A proprietária administra planos, alunos e a plataforma; personal trainers e nutricionistas trabalham com seus alunos conforme permissões e vínculos; o aluno usa os recursos liberados pelo plano contratado. A cobrança é feita pela própria LIMOVE via InfinitePay (Checkout Integrado, cobrança avulsa confirmada no servidor).

> Histórico: o projeto nasceu como Gynm/VETOR. A reformulação LIMOVE evoluiu o mesmo repositório, banco e aplicativos — sem recriar estrutura. Identificadores técnicos (pacotes `@vetor/*`, tema `vetor`, chaves de storage e caminhos de publicação) foram preservados por compatibilidade.

## O que existe hoje

- **App do aluno (`apps/mobile`, Expo/React Native + web)**: abas **Início, Meu Treino, Nutrição, Evolução e Perfil**. A biblioteca de exercícios continua acessível a partir de Meu Treino, Início e Perfil.
  - **Meu Treino**: calendário, treino do dia, sessão ao vivo offline, histórico, resumo, mapa muscular 2D e biblioteca de exercícios.
  - **Evolução completa**: avaliações corporais com data/hora/profissional responsável, medidas, composição corporal, linha do tempo, gráficos com período, fases de treinamento (Bulking, Cutting, Manutenção, Recomposição, Condicionamento, personalizada), metas com histórico e fotografias privadas vinculadas à avaliação com comparação lado a lado.
  - **Nutrição**: dieta atual publicada pela nutricionista (nome, registro profissional, objetivo e período), resumo nutricional por dia (calorias, proteínas, carboidratos, gorduras e fibras), dias do plano, refeições com apresentação própria (horário, ícone, fotografia do prato), alimentos com fotografia real, quantidade/unidade e valores calculados, orientações, marcação de refeições realizadas e histórico.
  - **Assinatura**: status do plano, recursos liberados, planos ativos, checkout InfinitePay, verificação de pagamento pendente e histórico de pagamentos. Retorno do checkout é reconfirmado no servidor.
- **App do personal trainer (`apps/coach`, Expo/React Native + web) — “LIMOVE Personal”**: aplicativo **separado** para o papel `coach` (pacote Android `com.vetor.coach`, scheme `limovecoach`, bundle iOS `com.vetor.coach`), com as mesmas bases visuais, temas e RLS do app do aluno. Acesso exclusivo de personal trainers ativos; contas de aluno/proprietária/nutricionista são orientadas a usar o aplicativo/painel correspondente.
  - Abas **Início, Alunos, Treinos, Códigos e Perfil**. **Início** mostra situação do CREF, alunos vinculados, treinos publicados, códigos ativos e atalhos.
  - **Alunos**: alunos vinculados ao personal (automático ao resgatar código, migration `0022`, ou por vínculo da proprietária), com busca e **ficha completa do aluno**: anamnese, **treino atual** com versão e estrutura (semanas → dias → exercícios, séries×repetições e descanso), ações de **editar treino** (item por item no editor), **editar atribuição** (início, validade, política de atualização e observações), **pausar/retomar** e **revogar acesso**, histórico de atribuições, **execução dos treinos** (sessões com data, duração, status, volume em kg, séries concluídas, RPE e, ao expandir, cada série com repetições, carga, RPE/RIR e observações; aviso quando o aluno para de registrar), **avaliações físicas** com criação e edição pelo personal (peso, composição, 12 medidas, objetivo, equipamento, observações técnicas e notas, com histórico de edições e comparação **antes e depois**), além de fases de treinamento e metas.
  - **Treinos**: criar, duplicar, editar e publicar planejamentos criados pelo próprio personal (exige CREF verificado + permissão de criar/editar; treinos de outros profissionais ficam somente leitura). Editor com abas **Geral / Semanas / Publicar**: semanas (deload), dias com data agendada e dia da semana derivado automaticamente, letra/título/foco, blocos (aquecimento, principal, finalizador, volta à calma) com rodadas/descanso e exercícios (séries, repetições mín/máx, descanso, observações) escolhidos da biblioteca, cardio do dia, resumo da versão, salvar rascunho, publicar versão (versionamento) e atribuir a alunos vinculados (política imediata ou com confirmação).
  - **Códigos**: gerar código de acesso (treino publicado + nome/número do aluno), compartilhar a mensagem de entrega, listar códigos e atribuições aguardando resgate, revogar código e cancelar atribuição pendente.
  - **Perfil**: dados do personal, registro CREF/conselho/UF com situação de verificação, permissões da conta (somente leitura) e saída.
- **Painel administrativo (`apps/admin`, Next.js 16)**: navegação reorganizada em Gestão (Visão geral, Alunos, Personais, Nutricionistas), Treinamento (Treinos, Modelos, Periodização, Códigos), Biblioteca (Exercícios, Aparelhos, Métodos), Nutrição (Alunos vinculados, Planos alimentares, Alimentos, Modelos de refeições, Acompanhamento), Assinaturas (Planos, Assinantes, Pagamentos, Inadimplência), Acompanhamento e Sistema (Perfil, Configurações, Administração).
  - **Construtor de dietas**: dias, refeições, alimentos, quantidades, fotos, orientações, resumo nutricional em tempo real, salvar rascunho, prévia como aluno, publicar com versionamento e histórico, duplicar dias/refeições/planos.
  - **Biblioteca de alimentos**: cadastro, edição, busca, fotografia, porção de referência, valores nutricionais com fonte obrigatória, arquivamento e duplicação; 36 alimentos reais da TACO 4ª ed. como ponto de partida (migração 0017).
  - **Modelos de refeições**: refeições reutilizáveis com alimentos e quantidades, duplicação e aplicação no construtor.
  - **Nutricionistas**: cadastro via rota server-side, registro profissional (conselho, número, UF, especialidade), verificação, vínculo de alunos e status. Somente profissional verificado prescreve/publica dietas. Personal trainer não recebe acesso às dietas.
  - **Assinaturas**: planos personalizáveis (nome, descrição, preço, periodicidade, dias de teste, status, recursos independentes, limites JSON), assinantes, pagamentos, inadimplência e Administração (auditoria, cobrança obrigatória, status InfinitePay).
- **Mapa muscular 2D** (`/anatomia`): silhuetas SVG com músculos clicáveis, vistas frente/costas/lateral e seleção de lado. O visualizador 3D e o `apps/anatomy-viewer` foram removidos em 29/12/2026.
- **Pacotes compartilhados**: `packages/core` (cálculos de treino + nutrição + assinaturas/entitlements) e `packages/design-tokens` (5 temas × claro/escuro; o tema `vetor` agora exibe “LIMOVE Original”).
- **Supabase**: PostgreSQL + PostgREST + Auth + Storage + RLS. Projeto `ochlgddyhwqmxmllarzj`.

## Reformulação LIMOVE — banco e segurança

Migrations novas (aplicadas em 29/12/2026):

- `0016_limove_nutrition_subscriptions.sql`
  - papel `nutritionist` no enum `app_role`; `nutritionist_profiles` (registro, conselho, UF, especialidade, verificação) e `nutritionist_students` (vínculo gerenciado pela proprietária).
  - biblioteca: `food_categories`, `foods`, `meal_templates`, `meal_template_items`.
  - dietas: `diet_plans`, `diet_plan_versions`, `diet_days`, `diet_meals`, `diet_meal_items` (macros calculados por trigger conforme quantidade/porção de referência), `diet_assignments`, `diet_meal_logs`.
  - assinaturas: `subscription_plans`, `subscriptions` (status `trialing/pending/active/past_due/canceled/expired`), `subscription_payments`, `subscription_events`.
  - RPCs: `get_my_entitlements`, `get_my_diet`, `get_my_diet_logs`, `get_my_training`, `process_subscription_payment` (somente `service_role`, idempotente, valida valor).
  - RLS completa; bucket `nutrition-media`; auditoria de alimentos, dietas, planos e assinaturas; políticas restritivas de recursos (`training`, `nutrition`, `exercise_library`, `evolution`, `community`, `challenges`) ativadas somente quando `subscriptions_enforced = true` em `app_settings`. Com a cobrança obrigatória desligada, o comportamento atual (acesso completo para alunos ativos) é preservado. Histórico de sessões e evolução permanece legível após expirar.
  - Publicação de dieta: trigger valida conteúdo, versiona (versão anterior vira `superseded`), atualiza o plano e a atribuição ativa do aluno (substituindo atribuições antigas de outros planos), mantém histórico e notifica o aluno.
- `0017_limove_food_library_seed.sql`: 9 categorias e 36 alimentos (TACO 4ª ed., porção de referência; fonte registrada; fibras nulas quando não informadas). Fotos são cadastradas pela equipe (bucket `nutrition-media`), sem imagens genéricas inventadas.
- `0018_limove_rls_returning_fix.sql`: ajusta as políticas de SELECT de `diet_plans` e `diet_plan_versions` para permitir `INSERT ... RETURNING` pela nutricionista verificada.
- `0019_diet_assignments_created_by.sql`: adiciona `created_by` em `diet_assignments` (usado pela trigger de publicação ao criar a atribuição ativa).
- `0020_limove_evolution_complete.sql` (aplicada em 29/12/2026): amplia `body_measurements` (data/hora `assessed_at`, profissional responsável, origem aluno/profissional, status rascunho/final, altura, objetivo, massa gorda/magra/muscular, água corporal, equipamento, observações técnicas, medidas extras JSON, histórico de edições); cria `training_phases` (fases com tipo/status/período/pesos/metas/observações), `evolution_goals` e `evolution_goal_updates`; vincula `progress_photos.assessment_id`; RLS para aluno (próprios dados), equipe vinculada com `can_view_progress` e proprietária, incluindo bucket privado `progress-photos`.
- `0021_professional_credentials_guard.sql` (aplicada em 30/12/2026): perfil profissional do personal (`coach_profiles` com CREF/conselho/UF/verificação), trigger que exige registro válido para verificar (CRN/CREF) e bloqueia alteração do registro após verificado; RLS/RPCs de treino e nutrição passam a exigir profissional verificado (a proprietária administra, mas não prescreve sem registro); admin só arquiva/restaura treino; `get_my_training` inclui o profissional responsável (CREF).
- `0022_link_coach_on_assignment.sql` (aplicada em 30/12/2026): trigger que vincula automaticamente o aluno ao personal criador quando uma atribuição é ativada (inclusive ao resgatar código de acesso), garantindo que o aluno apareça na lista de alunos do personal.

### InfinitePay (Checkout Integrado)

- Rotas server-side no painel: `POST /api/subscriptions/checkout` (autentica aluno, lê preço do banco, cria/atualiza pedido e chama `POST https://api.checkout.infinitepay.io/links`), `POST /api/subscriptions/verify` (consulta `POST /payment_check` e processa), `POST /api/webhooks/infinitepay` (sempre reconfirma em `/payment_check` e chama `process_subscription_payment`).
- A API oficial **não possui recorrência** nem assinatura de webhook; renovações são novas cobranças avulsas (manual ou novo checkout). Nenhum pagamento é liberado apenas pelo retorno visual do checkout. Valores são validados contra o pedido; processamento é idempotente; eventos e payloads ficam registrados.
- Variáveis server-side: `INFINITEPAY_HANDLE`, `INFINITEPAY_API_KEY` (opcional; necessária para `single_payment`/`valid_until`), `INFINITEPAY_WEBHOOK_URL` (HTTPS público; padrão `<APP_URL>/api/webhooks/infinitepay`), `APP_URL`. App: `EXPO_PUBLIC_API_URL`.
- **Pendência de credenciais**: sem `INFINITEPAY_HANDLE` configurado, o checkout responde 503 com mensagem clara. Não há sandbox oficial; testes automáticos não geram pagamentos reais.

## Estrutura

- `apps/admin` — painel Next.js 16 (proprietária, personais e nutricionistas), responsivo/PWA.
- `apps/mobile` — aplicativo Expo/React Native do aluno.
- `apps/coach` — aplicativo Expo/React Native do personal trainer (LIMOVE Personal, `com.vetor.coach`).
- `packages/design-tokens` — 5 temas × claro/escuro, contraste, preferências e CSS vars.
- `packages/core` — treino, 1RM, periodização, MET, nutrição, assinaturas/entitlements.
- `supabase/migrations` — schema, RLS, RPCs, Storage (0001..0020).
- `supabase/functions/admin-create-user` — Edge Function de cadastro (o painel usa rota server-side equivalente).
- `scripts/` — geração/seed, provisionamento, integração e verificação.
- `e2e/` — testes Playwright de admin e mobile web.
- `references/fitness-ui-mobile` (fora deste pacote) — referência visual original, não alterada.

## Temas

LIMOVE Original (tema técnico `vetor`), Ocean Blue, Royal Purple, Sunset Orange e Ruby Red, cada um em claro e escuro, com modo automático, alto contraste e redução de movimento. A preferência é por usuário em `user_settings`, com cache local e sincronização posterior quando offline.

## Configuração

1. Copie `.env.example` para `.env.local` e `.env` em `apps/admin` (ou rode `node scripts/setup-env.mjs` com um PAT válido).
2. Painel: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; no servidor Next: `SUPABASE_SERVICE_ROLE_KEY` (nunca exposta ao navegador) e as variáveis `INFINITEPAY_*`/`APP_URL`.
3. Mobile: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_API_URL` (painel para checkout).
4. Nunca commite `.env`, `.env.local`, `.env.e2e.local` nem tokens.

## Executar

```bash
npm install --legacy-peer-deps
npm run dev:admin       # http://localhost:3001
npm run dev:mobile      # Expo (tecle w para web ou use Expo Go)
npm run dev:coach       # Expo do app do personal (LIMOVE Personal)
```

Builds:

```bash
npm run build -w @vetor/admin
npm run build:web -w @vetor/mobile
npm run build:web -w @vetor/coach   # LIMOVE Personal web (EXPO_BASE_URL="" para servir na raiz)
```

App do personal (Android): o projeto nativo usa o pacote `com.vetor.coach` e o nome **LIMOVE Personal**. Para gerar o APK, faça o prebuild do app em uma pasta de build (com `node_modules` disponível) e rode `./gradlew assembleRelease` (no emulador x86_64: `./gradlew assembleRelease -PreactNativeArchitectures=x86_64`).

Android nativo (release de teste, embutindo o bundle JS):

```bash
cd apps/mobile
npx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease
```

APK de teste anterior em `artifacts/android/vetor-1.0.0-release.apk` (`com.vetor.treino`, certificado debug — não usar em loja). O nome exibido e a versão Android atuais são LIMOVE 1.1.0 (versionCode 2), mantendo o applicationId técnico `com.vetor.treino` e o scheme `vetor` para compatibilidade. Perfis EAS em `apps/mobile/eas.json`.

## Publicação web (GitHub Pages)

- Landing: **https://startupcortex-hallen.github.io/Gynm/**
- App do aluno (web/PWA): **https://startupcortex-hallen.github.io/Gynm/app/**
- Repositório: https://github.com/startupcortex-Hallen/Gynm

O workflow `.github/workflows/deploy-pages.yml` publica a cada push na `main`: compila o app do aluno com `EXPO_BASE_URL=/Gynm/app` e `EXPO_PUBLIC_API_URL` (variável `LIMOVE_API_URL` do repositório), monta a landing LIMOVE e o fallback `404.html` via `scripts/build-pages.mjs`. O painel administrativo (rotas server-side com service role e checkout InfinitePay) **não** é publicado no Pages — veja `docs/DEPLOYMENT.md`. Os caminhos `/Gynm/` foram mantidos por compatibilidade com links já publicados.

## Banco e provisionamento

```bash
node scripts/setup-env.mjs
npm run db:apply 0016            # migration de nutrição/assinaturas (aplicada)
npm run db:apply 0017            # biblioteca inicial de alimentos (aplicada)
node scripts/apply-migrations.mjs 0018   # correção RLS RETURNING (aplicada)
node scripts/apply-migrations.mjs 0019   # created_by em diet_assignments (aplicada)
npm run db:apply 0020                    # evolução completa: avaliações, fases, metas e fotos (aplicada)
npm run seed:generate            # gera SQL + scripts/data/seed-rest.json
npm run seed:rest                # seed via PostgREST com service role
npm run bootstrap:owner -- email@exemplo.com
npm run create:test-users        # contas de teste locais (credenciais em .env.e2e.local)
```

Conteúdo inicial anterior preservado: 697 exercícios (MoveKit, CC BY 4.0), 67 aparelhos, 21 métodos, 10 divisões, 12 conquistas, 4 conteúdos, 4 modelos e 2 programas periodizados. Novo: 9 categorias e 36 alimentos TACO.

## Testes

```bash
npm run test -w @vetor/design-tokens   # temas/preferências
npm run test -w @vetor/core            # treino + nutrição + assinaturas
npm run typecheck                      # workspaces
npm run test:e2e                       # Playwright (requer Supabase + servidores)
npm run test:integration               # verificações reais legadas no Supabase (44)
npm run test:limove                    # integração real LIMOVE: nutrição, RLS, assinaturas e gating (49)
node scripts/verify-evolution.mjs       # evolução + RLS + fotos privadas (22 verificações reais)
npm run test:coach                      # app do personal (web build em http://localhost:8086): 34 verificações
```

Ver `docs/TESTING.md`, `docs/PROJETO.md`, `docs/TELAS-E-RECURSOS.md` e `docs/DEPLOYMENT.md`.

## Segurança e privacidade

- RLS em todas as tabelas públicas; aluno acessa somente os próprios dados; personal vinculado (com permissões) e nutricionista verificada vinculada acessam somente seus alunos; proprietária com acesso total.
- Dietas: aluno lê apenas versões publicadas atribuídas a ele e registra apenas as próprias refeições; nunca altera prescrição. Nutricionista sem verificação não cria/edita/publica; personal não recebe acesso às dietas.
- Assinaturas: aluno lê apenas as próprias; escritas de pagamento só pelo servidor (service role) via RPC idempotente; `subscriptions_enforced` aplica os recursos no banco com políticas restritivas.
- Códigos de treino: 12 caracteres aleatórios, hash HMAC-SHA-256, uso único, validade opcional, revogação, limite de tentativas, resgate transacional. Não são pagamento nem assinatura.
- Fotos de evolução em bucket privado; fotos de alimentos/pratos em bucket público `nutrition-media` com escrita restrita à equipe de nutrição verificada.
- Suspensão/arquivamento: RPC + bloqueio no Auth + guarda `is_active_user()` nas políticas.
- Prescrição profissional (Brasil): dietas somente por nutricionista com **CRN** verificado e vinculada ao aluno; treinos somente por profissional de Educação Física com **CREF** verificado (`coach_profiles`). A proprietária (admin) administra contas, vínculos, atribuição de treinos publicados, códigos e arquivamento, mas não prescreve dieta/treino sem o registro verificado. Verificação exige conselho + número + UF; `get_my_training` informa o profissional responsável (CREF) exibido no app. Testes: `npm run test:credentials` (23/23) e `npm run test:credentials:ui` (14/14).
- App do personal (`apps/coach`): fala direto com o Supabase usando as mesmas RLS/RPCs do painel — só vê alunos vinculados (`coach_students`), só edita treinos que criou (`created_by`), só prescreve com CREF verificado + permissão, e só gerencia atribuições/códigos com `can_manage_codes`. Nenhum dado da proprietária ou de outros alunos é exposto; contas de outros papéis são bloqueadas no próprio app.
- Autenticação (todos os perfis): cadastro de aluno com login automático (`mailer_autoconfirm = true` no Supabase Auth); erros do GoTrue traduzidos por `authErrorMessage()` em `@vetor/core` para app e painel (proprietária, personal, nutricionista e aluno); cadastro duplicado bloqueado por e-mail; verificação em `scripts/verify-auth.mts`, `verify-mobile-auth.mjs` e `verify-admin-auth.mjs`.

## Licenças e atribuições

- Fitness UI Mobile (referência visual): aviso MIT declarado no README original; nenhum ativo externo (Unsplash) reutilizado.
- MoveKit Exercise Database: dados CC BY 4.0; previews não utilizados.
- TACO — Tabela Brasileira de Composição de Alimentos, 4ª ed. (2011): valores nutricionais dos alimentos iniciais (fonte registrada em cada alimento).
- ExerciseDB API (AGPL-3.0) e modelo do Free Muscles (CC BY-SA 4.0): não incorporados.
- Fontes Sora e Manrope: OFL; ícones Ionicons/Lucide: MIT/ISC.
