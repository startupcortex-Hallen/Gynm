# VETOR — aplicativo particular de treinos

Plataforma particular (sem planos, assinaturas ou cobrança) para gestão de alunos, treinadores, biblioteca de exercícios e aparelhos, montagem e entrega de treinos por código, execução offline, evolução, periodização, cardio, anatomia, comunidade e desafios.

## Perfil, agenda por data, kit 3D e entrega por código

- **Perfil com nome e foto**: aluno edita nome, foto, telefone e cidade em `Editar perfil` (app); instrutor e proprietária editam em `Meu perfil` no painel. Fotos ficam no bucket público `avatars`.
- **Treino por dia e data**: cada dia de treino pode receber uma data (`scheduled_date`) definida pelo instrutor no construtor. O aluno vê a data, destaque de “Hoje” e pode acompanhar a atualização por versão publicada. Sem data explícita, a data é projetada pelo dia da semana a partir do início do treino.
- **Kit 3D de aparelhos**: 56 ícones vetoriais 3D em 11 categorias (peito, costas, ombros, bíceps, tríceps, pernas, glúteos, core, cardio, peso livre, funcional/acessórios). O instrutor escolhe o ícone no cadastro/edição de aparelhos (com sugestão automática pelo nome e galeria completa por categoria); exercícios e treinos exibem o aparelho com o ícone 3D. O catálogo inicial de 67 aparelhos é mapeado para o kit pela migration `0009`.
- **CRUD de exercícios e aparelhos**: criação, edição, duplicação, arquivamento, reativação, exclusão segura, mídias e histórico de aparelho. Somente a proprietária ou instrutores com permissão `can_manage_catalog` (“Gerenciar catálogo”) veem e editam — alunos não têm acesso.
- **Código com nome + número**: ao gerar o código, o instrutor informa nome e número do aluno (além do treino/versão). O código fica salvo (hash) no Supabase e vinculado ao destinatário. O app exige login; depois de entrar, o aluno resgata informando nome, número e código. Ao validar, o app baixa o planejamento completo (datas, exercícios, aparelhos, cargas) para o celular e funciona offline na academia.
- **Aplicação no banco**: migrations `0008_active_account_guard.sql` e `0009_profile_days_equipment_codes.sql` aplicadas no projeto `ochlgddyhwqmxmllarzj` em 26/12/2026 (`npm run db:apply` usa o PAT do `.env`). Na mesma data foram aplicadas `0010` a `0015` (exclusão segura de aparelhos, defaults de exercício, chaves anatômicas reais do 3D, acesso do treinador à programação dos alunos vinculados, índices de desempenho e política de SELECT de atribuições). O código mantém fallback de compatibilidade para ambientes em que a 0009/0013 ainda não tenham sido aplicadas.

## Estrutura

- `apps/admin` — painel Next.js 16 (proprietária e treinadores), responsivo/PWA.
- `apps/mobile` — aplicativo Expo/React Native do aluno.
- `apps/anatomy-viewer` — visualizador 3D com `open-anatomy-3d` (CC BY 4.0 nos modelos; MIT no código).
- `packages/design-tokens` — 5 temas × claro/escuro, contraste, preferências e CSS vars.
- `packages/core` — cálculos de treino, 1RM, progressão, periodização, MET, cardio.
- `supabase/migrations` — schema, RLS, RPCs, Storage.
- `supabase/functions/admin-create-user` — Edge Function de cadastro (código pronto; deploy opcional, pois o painel usa rota server-side equivalente).
- `supabase/seeds` e `scripts/` — geração/seed, provisionamento e testes.
- `e2e/` — testes Playwright de admin e mobile web.
- `references/fitness-ui-mobile` (fora deste pacote) — referência visual original, não alterada.

## Temas

VETOR Original, Ocean Blue, Royal Purple, Sunset Orange e Ruby Red, cada um em claro e escuro, com modo automático, alto contraste e redução de movimento. A preferência é por usuário em `user_settings`, com cache local e sincronização posterior quando offline. O seletor tem miniaturas reais, prévia instantânea, aplicar, descartar e restaurar padrão.

## Configuração

1. Copie `.env.example` para `.env.local` e `.env` (ou rode `node scripts/setup-env.mjs` com um PAT válido).
2. Variáveis do admin: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; no servidor Next: `SUPABASE_SERVICE_ROLE_KEY` (nunca exposta ao navegador).
3. Mobile: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` em `apps/mobile/.env`; opcional `EXPO_PUBLIC_ANATOMY_URL` para o visualizador 3D.
4. Nunca commite `.env`, `.env.local`, `.env.e2e.local` nem tokens.

## Executar

```bash
npm install --legacy-peer-deps
npm run dev:admin       # http://localhost:3001
npm run dev:mobile      # Expo (tecle w para web ou use Expo Go)
npm run dev:anatomy     # http://localhost:5174
```

Builds:

```bash
npm run build -w @vetor/admin
npm run build -w @vetor/anatomy-viewer
npm run build:web -w @vetor/mobile
```

Android nativo (release de teste, embutindo o bundle JS):

```bash
cd apps/mobile
npx expo prebuild --platform android --no-install
cd android
./gradlew assembleRelease
```

APK de teste validado em `artifacts/android/vetor-1.0.0-release.apk` (`com.vetor.treino`, v1.0.0, 94 MB, assinado com certificado de debug — não usar em loja). Perfis EAS em `apps/mobile/eas.json`.

## Publicação web (GitHub Pages)

- Site: **https://startupcortex-hallen.github.io/Gynm/**
- App do aluno (web/PWA): **https://startupcortex-hallen.github.io/Gynm/app/**
- Anatomia 3D: **https://startupcortex-hallen.github.io/Gynm/anatomia/**
- Repositório: https://github.com/startupcortex-Hallen/Gynm

O workflow `.github/workflows/deploy-pages.yml` publica a cada push na `main`: compila o visualizador 3D e o app do aluno com `EXPO_BASE_URL=/Gynm/app` (mais `EXPO_PUBLIC_ANATOMY_URL` apontando para a URL pública do viewer), monta a landing page e o fallback `404.html` da SPA via `scripts/build-pages.mjs` e envia para o GitHub Pages. No app web, o “Ver em 3D” usa `<iframe>` (o WebView só existe no Android/iOS), e a cor da barra do navegador/áreas ao redor acompanha o tema ativo via `meta[name=theme-color]` e fundo de `html/body`. O painel administrativo (Next.js com rotas de servidor e chave de serviço) não é publicado no Pages — veja `docs/DEPLOYMENT.md` para Vercel/Docker. Para testar localmente: `node scripts/build-pages.mjs` após os builds e servir `site/` sob o prefixo `/Gynm`.

## Banco e provisionamento

```bash
node scripts/setup-env.mjs
npm run db:apply                 # aplica as migrations 0001..0009 (todas aplicadas)
npm run seed:generate            # gera SQL + scripts/data/seed-rest.json
npm run seed:rest                # seed via PostgREST com service role (aplicado)
npm run bootstrap:owner -- email@exemplo.com
npm run create:test-users        # contas de teste locais (credenciais em .env.e2e.local)
```

Conteúdo inicial carregado: 697 exercícios (MoveKit, CC BY 4.0), 67 aparelhos, 21 métodos, 10 divisões, 12 conquistas, 4 conteúdos, 4 modelos e 2 programas periodizados de 4 semanas, 1 desafio público.

## Testes

```bash
npm run test -w @vetor/design-tokens   # 47 testes
npm run test -w @vetor/core            # 20 testes
npm run typecheck                      # workspaces
npm run test:e2e                       # 27 testes Playwright (admin, treinador, CRUD completo, mobile web, fotos, anatomia 3D)
npm run test:integration               # 44 verificações reais no Supabase
npm run verify:edge                    # 4 verificações da Edge Function publicada
npm run verify:prod                    # 7 verificações de ambiente de produção
node scripts/verify-anatomy-viewer.mjs # 11 verificações WebGL do visualizador 3D
```

Ver `docs/TESTING.md` para resultados, evidências e pendências conhecidas, `docs/PROJETO.md` para a visão completa dos fluxos, perfis, arquitetura e CRUD do projeto e `docs/TELAS-E-RECURSOS.md` para o inventário completo de telas e recursos (aluno, personal trainer e proprietária).

## Segurança e privacidade

- RLS em todas as tabelas públicas; aluno só acessa os próprios dados; treinador somente alunos vinculados e recursos autorizados; proprietária com acesso total.
- Códigos de treino: 12 caracteres aleatórios, hash HMAC-SHA-256, uso único, validade opcional, revogação, limite de 8 tentativas/15 min, resgate transacional no servidor. Não são pagamento nem assinatura.
- Fotos de evolução em bucket privado, acessíveis apenas pelo dono.
- Suspensão/arquivamento: RPC + bloqueio no Auth + guarda `is_active_user()` nas políticas (migration `0008_active_account_guard` aplicada).

## Licenças e atribuições

- Fitness UI Mobile (referência visual): aviso MIT declarado no README original; nenhum ativo externo (Unsplash) reutilizado.
- MoveKit Exercise Database: dados CC BY 4.0; previews não utilizados.
- Open Anatomy 3D: código MIT; modelos CC BY 4.0 (BodyParts3D © DBCLS; HRA/HuBMAP CC BY 4.0; MakeHuman CC0), atribuição exibida no visualizador.
- ExerciseDB API (AGPL-3.0) e modelo do Free Muscles (CC BY-SA 4.0): não incorporados.
- Fontes Sora e Manrope: OFL; ícones Ionicons/Lucide: MIT/ISC.
