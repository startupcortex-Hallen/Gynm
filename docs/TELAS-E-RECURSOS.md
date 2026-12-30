# LIMOVE — Inventário completo de telas e recursos

> Documento de visão geral de **tudo o que existe no aplicativo e no painel**, tela por tela, por perfil (aluno, personal trainer, nutricionista e proprietária) e por plataforma (Android, web/PWA e painel web).
> Complementa `docs/PROJETO.md` (fluxos e arquitetura) e `docs/TESTING.md` (testes e evidências).
>
> **Atualização 30/12/2026 (app do personal — LIMOVE Personal):** foi criado o aplicativo **separado** do personal trainer em `apps/coach` (Expo/React Native + web, pacote Android `com.vetor.coach`, scheme `limovecoach`), com login próprio e abas **Início, Alunos, Treinos, Códigos e Perfil**. O personal cria/edita/publica treinos, atribui aos alunos vinculados, gera códigos de acesso, consulta a ficha/evolução dos alunos e acompanha permissões e CREF. O painel web continua sendo usado para gestão; contas de aluno não têm acesso ao app do personal (e vice-versa).
>
> **Atualização 30/12/2026 (regras profissionais CRN/CREF):** dietas só podem ser criadas/editadas/publicadas por nutricionista com **CRN verificado** e vinculada ao aluno; treinos, modelos e periodização só por profissional de Educação Física com **CREF verificado** (`coach_profiles`, migration `0021`). A proprietária/admin consulta, atribui treino publicado, gerencia códigos/vínculos e arquiva, mas não prescreve sem registro. Página **Treinadores** agora cadastra/edita/verifica CREF (conselho, número, UF); o app exibe “Prescrito por … CREF …” em Meu Treino.
>
> **Atualização 29/12/2026 (evolução completa):** o mapa 3D foi removido (rota `/anatomia3d`, botão "Ver em 3D", `apps/anatomy-viewer` e `react-native-webview`); o mapa muscular 2D permanece. A aba **Evolução** e a aba Evolução do aluno no painel viraram o módulo **Avaliação e Evolução** (histórico com data/hora/profissional, composição, gráficos, fases Bulking/Cutting, metas e fotos privadas comparáveis — migration `0020`). O modo noturno foi corrigido nos cards de gradiente do app e do painel.
>
> **Atualização LIMOVE anterior (29/12/2026):** o inventário abaixo descreve a base de treinos preservada. As abas do aluno agora são **Início, Meu Treino, Nutrição, Evolução e Perfil** (a biblioteca de exercícios virou a rota `/exercicios`, acessível por Meu Treino, Início e Perfil). Foram adicionadas: tela **Nutrição** (dieta atual, resumo nutricional, refeições com fotos, orientações, marcar como realizada, histórico), tela **Assinatura** (status, recursos, planos, checkout InfinitePay, verificação e histórico de pagamentos), painel **Nutricionistas**, seção **Nutrição** (alunos vinculados, planos alimentares + construtor com prévia/publicação/versões/duplicação, biblioteca de alimentos, modelos de refeições, acompanhamento), seção **Assinaturas** (planos, assinantes, pagamentos, inadimplência) e **Administração** (cobrança obrigatória, saúde, InfinitePay, auditoria).

---

## 1. Produtos, perfis e onde cada um usa

| Produto | Quem usa | Tecnologia | Onde abre |
|---|---|---|---|
| **App do aluno** (`apps/mobile`) | Somente papel `student` | Expo SDK 58 / React Native 0.88 / expo-router | APK Android (release de teste), navegador (web/PWA no GitHub Pages) |
| **App do personal** (`apps/coach` · LIMOVE Personal) | Somente papel `coach` | Expo SDK 58 / React Native 0.88 / expo-router | APK Android `com.vetor.coach` (release de teste), web local (`build:web -w @vetor/coach`) |
| **Painel de gestão** (`apps/admin`) | **Proprietária** (`owner`), **Personal Trainer** (`coach`) e **Nutricionista** (`nutritionist`) | Next.js 16 + React 19 + Supabase (RLS + rotas server-side) | Navegador desktop ou celular; deploy em Vercel/Docker (não é publicado no GitHub Pages) |
| **Portal web (GitHub Pages)** | Todos | HTML estático + app web | `https://startupcortex-hallen.github.io/Gynm/` |

Regra de ouro: **admin e personal não têm “Meu Treino”**. Eles montam, atribuem e acompanham treinos pelo painel web e/ou pelo app do personal (LIMOVE Personal). No app do aluno, contas `owner`/`coach` caem na tela “Use o painel de gestão”; no app do personal, contas de aluno caem em “Use o aplicativo do aluno” e a proprietária/nutricionista em “Use o painel de gestão” (sem abas, nem por deep link).

---

## 2. Endereços

| Ambiente | URL |
|---|---|
| Portal / site | https://startupcortex-hallen.github.io/Gynm/ |
| App do aluno (web/PWA) | https://startupcortex-hallen.github.io/Gynm/app/ |
| Repositório | https://github.com/startupcortex-Hallen/Gynm |
| Painel admin (local) | http://localhost:3001 |
| App do aluno (dev) | `npm run dev:mobile` → tecla `w` (web) ou Expo Go |

---

## 3. APP DO ALUNO (mobile Android + web/PWA)

### 3.1 Mapa de rotas

| Rota (expo-router) | Arquivo | Tela |
|---|---|---|
| `/` | `app/index.tsx` | Porta de entrada / roteador de sessão e papel |
| `/login` | `app/login.tsx` | Login do aluno |
| `/cadastro` | `app/cadastro.tsx` | Criar conta de aluno |
| `/onboarding` | `app/onboarding.tsx` | Anamnese em 4 passos (primeiro acesso e edição) |
| `/(tabs)/inicio` | `app/(tabs)/inicio.tsx` | **Início** (aba 1) |
| `/(tabs)/treino` | `app/(tabs)/treino.tsx` | **Meu Treino** (aba 2) — calendário e treinos |
| `/(tabs)/exercicios` | `app/(tabs)/exercicios.tsx` | **Exercícios** (aba 3) — biblioteca |
| `/(tabs)/evolucao` | `app/(tabs)/evolucao.tsx` | **Evolução** (aba 4) |
| `/(tabs)/perfil` | `app/(tabs)/perfil.tsx` | **Perfil** (aba 5) |
| `/sessao/[id]` | `app/sessao/[id].tsx` | Sessão de treino ao vivo |
| `/exercicio/[id]` | `app/exercicio/[id].tsx` | Detalhe do exercício |
| `/anatomia` | `app/anatomia.tsx` | Mapa anatômico 2D (sem 3D) |
| `/resgatar` | `app/resgatar.tsx` | Resgate de código de treino |
| `/perfil-editar` | `app/perfil-editar.tsx` | Editar nome, foto e contato |
| `/aparencia` | `app/aparencia.tsx` | Temas, claro/escuro, acessibilidade |
| `/notificacoes` | `app/notificacoes.tsx` | Central de notificações |
| `/comunidade` | `app/comunidade.tsx` | Feed da comunidade |
| `/desafios` | `app/desafios.tsx` | Desafios (públicos e entre amigos) |
| `/post/[id]` | `app/post/[id].tsx` | Conteúdo educativo ou publicação da comunidade |
| — | `app/(tabs)/_layout.tsx` | Barra inferior (5 abas) + guardas de papel |
| — | `app/_layout.tsx` | Stack raiz + redirecionamentos + fonte/tema |
| — | `app/+html.tsx` / `app.config.js` | Shell HTML web (theme-color/fundo) e `baseUrl` para Pages |

### 3.2 Barra de navegação inferior (`(tabs)/_layout.tsx`)

- 5 abas: **Início, Meu Treino, Exercícios, Evolução, Perfil**.
- **Apenas uma aba ativa por vez**: a ativa sobe (`translateY`), ganha pill (`primaryContainer`), ícone preenchido e rótulo na cor de destaque; as demais ficam neutras.
- Estado ativo vem do estado da navegação (`state.routes[state.index]`) — sincronizado com rotas, alternância rápida e botão Voltar do Android (histórico).
- Guardas: sem usuário → `/login`; sem perfil → aguarda; **não-aluno → `/`**; conta suspensa/arquivada → `/`; onboarding pendente → `/onboarding`.

### 3.3 Telas — detalhamento

#### `/` — Porta de entrada (`index.tsx`)
- Carregando → indicador “Preparando seu treino…”.
- Sem usuário → redireciona para `/login`.
- Sem perfil → erro de conexão com “Tentar novamente” / “Sair” ou spinner.
- **Owner/coach** → `EmptyState` “Use o painel de gestão” (explica que não há “Meu Treino” para esses perfis e que o painel é no navegador) + botão **Sair**.
- Conta suspensa/arquivada → tela de bloqueio com motivo (`suspension_reason`) + Sair.
- Onboarding pendente → redireciona para `/onboarding`.
- Aluno pronto → redireciona para `/(tabs)/inicio`.

#### `/login` — Login
- Marca LIMOVE, selo “APLICATIVO DO ALUNO”, título e texto de apresentação.
- Campos: **E-mail**, **Senha** (mostrar/ocultar), validação de formato.
- Ações: **Entrar**, **Esqueci minha senha** (envia e-mail de redefinição), botão **Aparência**, link **Criar conta**.
- Redireciona por papel: aluno → abas (ou onboarding); owner/coach → `/` (tela de orientação).

#### `/cadastro` — Criar conta
- Campos: nome completo, e-mail, senha (mín. 8), confirmar senha; mostrar/ocultar senha.
- Cria conta com papel **student**; mensagem de confirmação de e-mail quando aplicável; link para login.

#### `/onboarding` — Anamnese (4 passos)
- Passos: **Objetivo → Experiência → Rotina → Cuidados** (barra de progresso “1 de 4” etc.).
- Passo 1: nome completo, nascimento (opcional), altura em cm (opcional), objetivo principal (hipertrofia, emagrecimento, saúde etc.).
- Passo 2: nível de experiência.
- Passo 3: dias disponíveis por semana, duração desejada da sessão, local/equipamentos, preferências de treino.
- Passo 4: restrições/limitações, histórico de lesões, exercícios a evitar, outras observações + aviso de que não é diagnóstico médico.
- Botões: Voltar / Continuar / **Concluir e começar**; em modo edição (`?edit=1`): **EDITAR ANAMNESE** e **Salvar alterações**.

#### `/(tabs)/inicio` — Início
- Cabeçalho: avatar (abre editar perfil), saudação por horário + nome de exibição, botão **Notificações** com badge de não lidas.
- Banner de **treino em andamento** (se houver sessão local não finalizada) → retomar.
- **Card do planejamento atual** (gradiente): nome do programa, versão, frequência semanal, data final, anel de progresso semanal (`concluídos/meta`), mensagem de consistência, botão **Abrir Meu Treino**.
- Sem treino ativo: card **“Libere seu planejamento”** + botão **Tenho um código de treino**.
- Aviso de **nova versão do treino** publicada pelo treinador (pendente de confirmação).
- Três indicadores: **Treinos concluídos**, **Recordes atuais**, **Último peso** (ou “Peso não registrado”).
- **Próximo treino** (primeiro dia da semana 1) com “Ver todos”.
- **Acesso rápido**: Exercícios, Anatomia, Comunidade, Desafios.
- **Para ler e aplicar**: carrossel de conteúdos ativos (artigo/dica/vídeo) → abre `/post/[id]`.

#### `/(tabs)/treino` — Meu Treino (calendário)
- Cabeçalho “Meu Treino” + subtítulo (programa · X de Y treinos concluídos) + botão **Atualizar**.
- Banner de boas-vindas após resgate de código.
- Banner de **erro** (quando há).
- **Sessão em andamento**: card de aviso + **Retomar treino**.
- Sem treino: estado vazio “Nenhum treino atribuído ainda” + **Tenho um código de treino** + aviso de segurança do código.
- **Nova versão disponível**: card para **Aplicar atualização** ou **Manter atual**.
- Card do programa: nome, objetivo, frequência, selo “Disponível offline”, orientações do treinador.
- **Calendário mensal**: navegação mês anterior/próximo, dia atual destacado, dias com treino (indicador de programado/concluído/parcial), seleção de qualquer data, legenda.
- Cabeçalho do dia selecionado (data por extenso, nº de treinos, selo HOJE ou botão “Ir para hoje”) e estado “Dia livre”.
- Card do treino do dia: título, foco, duração, **data agendada** (ou projetada pelo dia da semana), selo de status (**Concluído com data/hora**, **Pendente / não realizado**, **Programado**), blocos (tipo, rótulo, voltas, agrupamento), exercícios (ícone 3D do aparelho ou ilustração, nome, séries × repetições, descanso, aparelho), cardio do dia, botão **Iniciar treino** / **Treinar novamente**.
- **Próximos treinos** (carrossel por data) e **Histórico de treinos** (servidor + registros locais, com data/hora e duração).
- Funciona offline: treino ativo, calendário e histórico local em cache; sincroniza ao reconectar.

#### `/sessao/[id]` — Sessão ao vivo
- Cabeçalho: **minimizar** (volta ao Meu Treino mantendo a sessão), título do dia, status “Treino em andamento / pausado”, contador de exercícios, cronômetro ativo, indicador de sincronização (pendentes / sincronizado, toque para sincronizar).
- Barra de progresso de séries.
- Banner de **descanso entre séries** com contagem regressiva e vibração ao final.
- Avisos de erro/sincronização.
- Card do exercício atual: ilustração, posição (“Exercício X de Y”), nome, músculos/aparelho, chips de séries/reps/descanso/RPE alvo, observações do treinador, “Última vez: carga × reps · 1RM estimado” (ou primeira vez).
- Card da série: chips de séries (concluídas com check), campos **Repetições/Tempo**, **Carga (kg)**, **RPE** (editáveis; carga bloqueada em peso corporal), chips rápidos **RPE 6–10**, texto de RIR estimado, botão **Concluir série N**, dica de progressão; ao concluir todas as séries: **Avançar para o próximo exercício**.
- Ações: **Pausar/Retomar**, **Pular / substituir** (modal com alternativas do mesmo grupo muscular, respeitando se o treinamento permite substituição, ou “Pular sem substituir”), **Finalizar treino**.
- Modal **Finalizar sessão**: resumo de séries registradas, RPE da sessão (5–10), observações, **Concluir e salvar treino**.
- Tela de resumo: “Treino concluído!”, duração, séries concluídas, volume em kg, status de sincronização (com **Tentar** se pendente), **Voltar ao Meu Treino**, **Ir para Evolução**.
- Estado “Sessão não encontrada” com retorno.

#### `/(tabs)/exercicios` — Exercícios
- Cabeçalho + atalho para o **Mapa anatômico**.
- Busca por nome (com debounce), filtros em chips por **grupo muscular** e por **nível** (Iniciante/Intermediário/Avançado).
- Contador (“X exercícios encontrados · Y carregados”).
- Lista paginada (30 por página, carregamento incremental, cache por filtro, pull-to-refresh, skeletons, estados de erro/vazio/fim de lista).
- Cada item: ícone vetorial, nome, músculo principal · nível, padrão de movimento · aparelho → abre o detalhe.

#### `/exercicio/[id]` — Detalhe do exercício
- Ilustração, nome, nome original, selos (nível, padrão, mecânica etc.), descrição.
- Músculos principais e secundários, aparelho/equipamento (ícone 3D), mídias demonstrativas quando cadastradas.
- Seções: passo a passo numerado, execução, erros comuns, respiração, cuidados, dicas, fonte/licença.
- Botão **“Ver músculos no mapa 2D”** → abre `/anatomia?exercise=<id>` já com o músculo principal selecionado.

#### `/(tabs)/evolucao` — Minha Evolução
- Cabeçalho **Minha Evolução** + botão **Avaliação** (abre o formulário no topo e rola a tela até ele).
- **Resumo atual**: peso atual, variação vs. avaliação anterior, data/hora e origem da última avaliação (aluno ou profissional), IMC calculado (rótulo de indicador), fase ativa, objetivo e botões **Registrar medidas** (abre o formulário) e **Registrar cardio** (abre o formulário de cardio inline na seção de cardio).
- **Nova avaliação corporal** (registro do aluno, salvo como novo registro com data/hora): abas *Dados gerais* (data, peso, altura, IMC ao vivo, objetivo, observações), *Medidas* (braço D/E, antebraço D/E, peitoral, cintura, abdômen, quadril, coxa D/E, panturrilha D/E, pescoço, ombros e medidas adicionais ilimitadas) e *Composição* (gordura %, massa gorda, massa magra, massa muscular, água corporal, método, equipamento, observações técnicas).
- **Gráficos de evolução**: métricas Peso, Cintura, Abdômen, Peitoral, Braços, Coxas, Panturrilhas, Gordura e Massa muscular; filtros 30 dias / 90 dias / 6 meses / 12 meses / Tudo. Usa somente dados reais; sem dados suficientes mostra estado vazio; datas sem medição não viram zero.
- **Linha do tempo**: cada avaliação com data/hora, origem (profissional responsável ou informado pelo aluno), peso, variação vs. anterior, medidas, composição, fase vigente, quantidade de fotos, observações e expansão **Ver todos os dados**.
- **Fases de treinamento**: histórico de Bulking, Cutting, Manutenção, Recomposição, Condicionamento ou personalizadas, com período, status, pesos inicial/referência/meta, variação de peso, nº de avaliações no período, objetivos e observações.
- **Metas**: valor inicial/meta/atual, prazo, status, barra de progresso e histórico de atualizações.
- **Fotos de evolução**: pose (Frontal, Lateral, Posterior, Extra), data e vínculo opcional a uma avaliação; bucket privado com links assinados; seleção de duas fotos da mesma pose para comparação lado a lado; exclusão com confirmação.
- **Cardio recente** (formulário inline), **Recordes pessoais** e estatísticas (treinos, recordes, minutos de cardio).

#### `/anatomia` — Mapa anatômico 2D
- Cabeçalho + voltar; alternador **Frente / Costas / Lateral**; seletor de lado **Ambos / Esquerdo / Direito**.
- Mapa SVG com silhueta e músculos individuais clicáveis (frente inverte o lado anatômico: lado esquerdo da tela = lado direito do corpo), destaque apenas do músculo selecionado.
- Lista lateral de músculos da vista; chips do músculo selecionado (nome, lado, região).
- Lista **Exercícios para <músculo>** (primário/secundário) → abre o detalhe do exercício.
- Estado "Escolha um músculo". **O botão/tela 3D foi removido em 29/12/2026.**

#### `/resgatar` — Resgatar treino
- Formulário: **Seu nome completo**, **Seu número (WhatsApp) com DDD**, **Código de acesso** (`XXXX-XXXX-XXXX`, máscara automática).
- Mensagens específicas de erro (código inválido/expirado/revogado, nome ou número não conferem, limite de tentativas).
- Sucesso: baixa o planejamento completo (datas, exercícios, aparelhos, cargas) para uso offline e leva ao Meu Treino.

#### `/(tabs)/perfil` — Perfil
- Avatar com botão de câmera, nome, e-mail, telefone, cidade, selo “Aluno LIMOVE”, botão **Editar nome e foto**.
- Card **Seu perfil de treino** (objetivo, experiência, dias/semana, duração, equipamento, restrições) com atalho **Editar** (anamnese).
- Atalhos: **Aparência, Editar anamnese, Biblioteca de exercícios, Mapa anatômico, Comunidade, Desafios, Notificações**.
- Card de privacidade/dados, botão **Sair da conta**, versão do app.

#### `/perfil-editar` — Editar perfil
- Foto atual + **Escolher foto** (galeria; upload para o bucket `avatars`) e **Remover**.
- Campos: nome completo, como quer ser chamado(a), número/WhatsApp, cidade → **Salvar perfil**.

#### `/aparencia` — Aparência
- 5 temas (LIMOVE Original, Ocean Blue, Royal Purple, Sunset Orange, Ruby Red) com miniaturas reais.
- Modo claro / escuro / automático, alto contraste, redução de movimento.
- Pré-visualização instantânea; **Aplicar tema**, **Descartar prévia**, **Restaurar padrão**.
- Na web, também sincroniza a cor da barra do navegador (`theme-color`) e o fundo ao redor do app.

#### `/notificacoes` — Notificações
- Lista de notificações (novas versões de treino, conquistas, desafios, status de conta), com marcação de leitura; ação **Marcar lidas**; skeleton e estado vazio “Tudo em dia”.

#### `/comunidade` — Comunidade
- Publicar texto (desabilitado quando o módulo Comunidade está desativado nas configurações) → **Publicar**.
- Feed de publicações (autor, tempo, conteúdo), **curtir/remover curtida**, comentar, **denunciar** (motivos) e **bloquear usuário**.
- Estados de carregamento/vazio.

#### `/desafios` — Desafios
- Criar **desafio entre amigos** (título, descrição, métrica, meta, duração em dias) → gera código de convite e opção de compartilhar.
- Entrar por **código de convite**.
- Lista de desafios (públicos e privados) com progresso/barra quando participando, botão **Participar** / **Tenho um código**, código + compartilhar para o criador.

#### `/post/[id]` — Conteúdo / Publicação
- Modo **conteúdo educativo**: título, subtítulo, corpo e aviso educativo.
- Modo **publicação da comunidade**: autor, texto, curtidas, lista de comentários e campo **Comentar**.

---

## 4. PAINEL WEB — PROPRIETÁRIA E PERSONAL TRAINER (`apps/admin`)

### 4.1 Estrutura e navegação (`components/app-shell.tsx`)
- **Sidebar** com grupos:
  - **Gestão**: Visão geral, Alunos, Treinadores (só proprietária).
  - **Treinamento**: Treinos personalizados, Modelos de treino, Periodização, Códigos de acesso.
  - **Biblioteca**: Exercícios, Aparelhos, Métodos de treinamento.
  - **Acompanhamento**: Relatórios, Comunidade, Desafios e conquistas, Conteúdos e vídeos.
  - **Sistema**: Meu perfil, Configurações.
  - Rodapé: Aparência, chip do usuário (avatar, nome, papel, **Sair**).
- Itens aparecem conforme papel/permissões (`isOwner`, `can('...')`).
- **Topbar**: título da rota, selo de papel (Proprietária/Treinador), botão Tema; em telas pequenas, botão de menu abre a sidebar.
- Bloqueios: conta suspensa/arquivada → tela de aviso; aluno tentando entrar → “Acesso restrito à equipe”.
- Tema do painel aplicado no `html`/`body` + `meta[name=theme-color]` (a barra do navegador móvel e a área acima/abaixo do topbar acompanham a cor de fundo do tema ativo).

### 4.2 Telas

| Rota | Tela | Quem acessa |
|---|---|---|
| `/login` | Login do painel | Público |
| `/redefinir-senha` | Definir nova senha (link do e-mail) | Público |
| `/` | Visão geral (dashboard) | Owner / Coach |
| `/alunos` | Lista de alunos + cadastro/edição/status | Owner; Coach com permissões |
| `/alunos/[id]` | Perfil do aluno (anamnese, calendário, treinos, histórico, evolução) | Owner; Coach vinculado |
| `/treinadores` | Treinadores, permissões e vínculos | Somente owner |
| `/treinos` | Treinos personalizados (lista + atribuição múltipla) | Owner; Coach com permissão |
| `/treinos/[id]` | Construtor de treinos | Owner; Coach criador |
| `/modelos` | Modelos de treino (lista) | Owner; Coach com permissão |
| `/modelos/[id]` | Editor de modelo | Owner; Coach com permissão |
| `/periodizacao` | Periodização (macrociclos dos alunos) | Owner; Coach com permissão |
| `/codigos` | Códigos de acesso | Owner; Coach com `can_manage_codes` |
| `/exercicios` | Catálogo de exercícios (CRUD + mídias) | Owner; Coach com `can_manage_catalog` (senão somente leitura) |
| `/aparelhos` | Catálogo de aparelhos (CRUD + ícone 3D + mídias/histórico) | Owner; Coach com `can_manage_catalog` (senão somente leitura) |
| `/metodos` | Métodos de treinamento (CRUD) | Owner; Coach com `can_manage_catalog` (senão somente leitura) |
| `/relatorios` | Relatórios por período + exportar CSV | Owner; Coach com `can_view_reports` |
| `/comunidade` | Moderação (publicações, denúncias, configurações) | Owner; Coach com `can_manage_community` |
| `/desafios` | Desafios e conquistas (CRUD) | Owner; Coach com `can_manage_challenges` (conquistas: ações só owner) |
| `/conteudos` | Conteúdos e vídeos (CRUD) | Owner; Coach com `can_manage_content` |
| `/perfil` | Meu perfil (nome, foto, contato, bio) | Owner / Coach |
| `/aparencia` | Seletor de temas (5 × claro/escuro) | Owner / Coach |
| `/configuracoes` | Configurações gerais (nome do app, módulo Comunidade, orientações) | Owner / Coach (itens sensíveis conforme permissão) |

#### `/login` e `/redefinir-senha`
- Login: e-mail e senha (Supabase Auth), link “Esqueci minha senha”, headline de apresentação.
- Redefinir senha: nova senha + confirmação a partir do link do e-mail.

#### `/` — Visão geral
- Saudação + subtítulo conforme papel; botão **Atualizar**.
- Painel destaque: treinos concluídos na semana, planejamentos ativos, alunos, próximos treinos programados, aguardando resgate; botões **Códigos** e **Novo treino** (conforme permissão).
- 4 indicadores: **Alunos vinculados** (ativos / sem treino), **Treinos em andamento** (sessões em execução / aguardando resgate), **Próximos treinos programados** (contagem + próximo), **Concluídos (8 semanas)**.
- Linha biblioteca (exercícios/aparelhos ativos) e nomes de alunos sem treino ativo.
- Gráfico de **ritmo de treinos concluídos** (8 semanas) + **Atalhos úteis** (aparelhos, modelos, alunos, relatórios, aparência).
- **Próximos treinos programados** (data, aluno com link, treino, dia).
- **Atividades recentes** (sessões: aluno, treino, quando, duração, status).

#### `/alunos` — Alunos
- Busca por nome, e-mail, telefone ou cidade; abas **Todos / Ativos / Sem treino / Suspensos / Arquivados** (com contagens).
- Tabela: aluno (avatar + nome + contato), status, **treino atual**, **última atividade**, anamnese (preenchida/pendente), objetivo, cadastro, ações.
- Ações: **Abrir**, **Editar dados** (se `can_manage_students`), **Reativar/Suspender/Arquivar** (owner).
- **Novo aluno** (se permissão): nome, e-mail, telefone, senha temporária (gerar), criação no servidor; credenciais exibidas uma vez + copiar.
- Modal **Editar dados**: nome, nome de exibição, telefone, nascimento, sexo biológico, altura, cidade.
- Modal **Suspender/Arquivar/Reativar** com motivo (visível ao aluno) — bloqueia também o acesso no Auth.

#### `/alunos/[id]` — Perfil do aluno
- Cabeçalho: nome, status, e-mail, papel; ações **Voltar**, **Atribuir treino**, Reativar/Suspender/Arquivar (owner).
- Card do perfil: avatar, nome, status, anamnese, contato; KPIs: treinos concluídos, tempo treinado, recordes atuais, último peso.
- Abas:
  - **Visão geral**: anamnese completa (objetivo, experiência, dias, duração, equipamentos, preferências, restrições, lesões, exercícios a evitar, observações), dados físicos, situação atual (treino ativo, status da conta).
  - **Programação e calendário**: calendário mensal do treino atual (navegação, hoje, concluído/pendente/programado), dia selecionado com exercícios, card **Exercícios atribuídos** com dias, datas, séries × reps, descanso; resumo de concluídos/pendentes/pausado.
  - **Treinos**: lista de atribuições (versão, frequência, duração, política de atualização, datas, notas, status) com **Pausar / Retomar / Encerrar / Revogar acesso** e modal **Atribuir treino** (programa publicado, versão, datas, política, observações, **prévia da 1ª semana**).
  - **Histórico**: tabela de sessões de musculação (data, treino, duração, status) e de cardio (data, modalidade, duração, calorias).
  - **Avaliação e Evolução**: resumo atual (peso, variação, IMC, fase ativa), gráficos com filtro de métrica/período, histórico completo de avaliações (criar/editar com preservação da versão anterior em `edit_history`, medidas, composição, observações), fases de treinamento (criar/editar/excluir), metas individuais + registro de progresso, fotografias privadas com upload por arquivo, visualização assinada, vínculo à avaliação e comparação lado a lado.

#### `/treinadores` — Treinadores (somente owner)
- Tabela: treinador (avatar/nome/e-mail/telefone), status, alunos vinculados, permissões ativas, criado em, ações.
- **Novo treinador** (nome, e-mail, senha temporária; cria papel `coach` com permissões iniciais; credenciais exibidas uma vez).
- **Editar dados** (nome, telefone).
- **Permissões**: 10 toggles — Gerenciar alunos, Criar treinos, Editar treinos, Gerenciar códigos, Ver evolução, Gerenciar catálogo, Moderar comunidade, Ver relatórios, Gerenciar conteúdos, Gerenciar desafios.
- **Alunos** (vínculos): checkboxes dos alunos ativos.
- **Suspender / Reativar / Arquivar** com motivo.

#### `/treinos` — Treinos personalizados
- Busca; abas **Todos / Publicados / Rascunhos / Arquivados** (contagens).
- Tabela: treino (nome, objetivo, nível), versão atual, status, atualizado, ações: **Editar/Visualizar**, **Atribuir a alunos**, **Duplicar**, **Arquivar/Restaurar**, **Excluir definitivamente** (owner).
- **Novo treino** → abre o construtor.
- Modal **Duplicar treino** (nome da cópia, cria rascunho independente).
- Modal **Atribuir treino a alunos**: prévia da 1ª semana (dias e exercícios com séries × reps), data de início, validade, política de atualização (imediata/confirmar), observações, seleção múltipla de alunos (selecionar todos/limpar) → cria atribuições ativas substituindo o planejamento anterior.
- Confirmações de arquivar/restaurar/excluir com textos de preservação de histórico.

#### `/treinos/[id]` — Construtor de treinos
- Cabeçalho: título (Construtor/Visualizar), resumo do programa/versão, **Voltar**, selo “Alterações não salvas / Tudo salvo”.
- **Semanas**: abas por semana; **Adicionar semana**, **Duplicar semana**, **Remover**.
- Configuração da semana: rótulo, posição do mesociclo, nome/foco, multiplicadores de volume/intensidade, início/fim, deload, notas; resumo (dias, duração, mesociclo).
- **Dias**: rótulo, título, dia da semana, **data do treino**, foco, duração estimada; **Duplicar dia**, **Remover**.
- **Blocos**: tipo (aquecimento, principal, finalizador, desaquecimento, cardio), rótulo, método, voltas/rounds, descanso, agrupamento; alertas de método x nível/supervisão; **Remover bloco**.
- **Exercícios**: seleção do catálogo, aparelho (ícone 3D), séries, reps mín/máx, tipo de carga, carga (kg), descanso, RPE alvo, cadência, observações, substituição permitida, % 1RM; mover/duplicar/remover; **Adicionar exercício**.
- **Cardio do dia**: modalidade, título, duração, zona-alvo, remover; **Adicionar cardio**.
- Card **Dados do programa**: nome, objetivo, nível, frequência semanal, duração (semanas/min), descrição, resumo da alteração; resumo (dias, exercícios, séries, blocos, volume semanal).
- Ações: **Salvar rascunho**, **Publicar nova versão** (confirmação), **Salvar 1ª semana como modelo**.
- **Versões**: timeline (versão, status rascunho/publicada/anterior, resumo, duração); aviso de que publicar não apaga sessões.

#### `/modelos` e `/modelos/[id]` — Modelos de treino
- Lista: busca, abas Ativos/Inativos/Arquivados/Todos, tabela (modelo, divisão, dias, frequência/duração, status, ações Editar/Duplicar/Arquivar-Reativar/Excluir), **Novo modelo**, modal de duplicação.
- Editor: nome, status, objetivo, nível, divisão, frequência, duração, descrição; dias (rótulo, título, foco; duplicar/remover); blocos (tipo, rótulo, método, rounds, descanso, remover); exercícios (seleção, séries, reps, carga, descanso, RPE, mover/duplicar/remover); adicionar dia/bloco/exercício; **Salvar modelo**.

#### `/periodizacao` — Periodização
- Seleção de aluno/atribuição; resumo da periodização (macrociclos/mesociclos/microciclos da versão publicada).
- **Novo macrociclo**; tabela de macrociclos; ações **Editar**, **Concluir**, **Cancelar/Reabrir**, **Excluir** (com confirmação).

#### `/codigos` — Códigos de acesso
- Indicadores: códigos ativos, resgatados, atribuições pendentes.
- **Aguardando resgate**: cartões de atribuições pendentes com **Gerar código** / **Cancelar**.
- Tabela de códigos: treino, aluno, código (mascarado; completo só na geração), status (ativo/resgatado/expirado/revogado/cancelado), resgates, validade, criado em, **Revogar**.
- Modal **Atribuir treino e gerar código**: treino publicado, versão, aluno (opcional), política, datas, validade do código (dias), observação, nome e número do aluno → gera código de uso único e mostra **Copiar código** / **Copiar mensagem de entrega**.

#### `/exercicios` — Catálogo de exercícios
- Busca, filtros por músculo e nível, abas Ativos/Inativos/Arquivados/Todos com contagens, contagem de resultados.
- Tabela: exercício (thumbnail/nome/nome alternativo), grupo principal, nível, aparelho (ícone 3D + nome), status, ações **Editar, Duplicar, Arquivar/Reativar, Excluir** (sem permissão de catálogo: “Somente leitura” e aviso).
- Modal de exercício: nome, nome original, status, descrição, grupo muscular principal, categoria, nível, padrão de movimento, mecânica, tipo de força, ilustração, tags, **prescrição padrão** (séries, reps mín/máx, descanso, tipo de carga), músculos secundários, equipamentos, posição inicial, execução, passo a passo, erros comuns, respiração, cuidados, dicas, fonte/URL/licença e **mídias** (upload/remoção).

#### `/aparelhos` — Aparelhos e equipamentos
- Busca, abas por status, tabela com ícone 3D, categoria, status e ações.
- Modal de cadastro/edição com **galeria de ícones 3D por categoria** (sugestão automática pelo nome), descrição, instruções, cuidados, tags, fabricante, músculo principal, mídias e **histórico** do aparelho.
- Exclusão segura (arquivar ou excluir com confirmação).

#### `/metodos` — Métodos de treinamento
- Busca, abas por status, tabela e CRUD (**Novo método**, editar, duplicar com slug único, arquivar/reativar, excluir).

#### `/relatorios` — Relatórios
- Filtro de período (30/90/180/365 dias), **Atualizar**, **Exportar CSV**.
- Indicadores: alunos com atividade, treinos concluídos, volume de trabalho, cardio acumulado.
- Ranking por volume e tabela detalhada por aluno (treinos, tempo, volume, cardio, último treino).

#### `/comunidade` — Moderação
- Abas **Publicações**, **Denúncias** (abertas) e **Configurações**.
- Publicações: ocultar/restaurar moderação, excluir; abrir **Comentários** da publicação e remover comentários.
- Denúncias: resolver ou ignorar.
- Estado sem permissão: aviso.

#### `/desafios` — Desafios e conquistas
- Aba **Desafios**: cartões com título, status, visibilidade, descrição, métricas, período, participantes; **Novo desafio** (título, descrição, métrica, meta, unidade, máximo de participantes, início, fim, visibilidade pública/entre amigos, status) e ações Editar/Excluir.
- Aba **Conquistas**: tabela (conquista, regra, pontos, categoria, status) com **Nova conquista**; edição/exclusão somente proprietária.

#### `/conteudos` — Conteúdos e vídeos
- Busca, filtro de status, abas por tipo (artigo, dica, vídeo) com contagens; CRUD (**Novo conteúdo**), publicar/arquivar, duplicar como inativo, excluir.

#### `/perfil` — Meu perfil (owner/coach)
- Foto (upload/remoção no bucket `avatars`), nome completo, nome de exibição, telefone/WhatsApp, cidade, bio profissional → salvar.

#### `/aparencia` — Aparência
- Theme Studio com as 5 paletas × claro/escuro, prévia instantânea, aplicar e sincronizar com a conta.

#### `/configuracoes` — Configurações
- Nome do aplicativo, **Módulo Comunidade ativado** (feed, comentários, curtidas, desafios privados), orientações da comunidade → **Salvar configurações**; informações da conta e privacidade.

### 4.3 Rotas de servidor (API)
| Rota | Função |
|---|---|
| `POST /api/admin/create-user` | Cria contas de aluno/treinador via Supabase Admin (service role só no servidor). Owner cria `coach` e `student`; coach com `can_manage_students` cria apenas `student`. Valida sessão, papel ativo e permissões. |
| `POST /api/admin/set-account-status` | Somente owner: chama a RPC `set_account_status` (perfil + notificação + auditoria) e bloqueia/desbloqueia o usuário no Supabase Auth (`ban_duration`). |
| `GET /api/health` | Verifica configuração do servidor: URL, chave pública, service role e conectividade com o Auth. |

---

## 5. MAPA MUSCULAR 2D

- O mapa muscular 2D fica dentro do app do aluno em `/anatomia` (SVG com músculos clicáveis, vistas frente/costas/lateral, lado anatômico correto e lista de exercícios por músculo).
- O visualizador 3D (`apps/anatomy-viewer`), a tela `/anatomia3d`, o botão "Ver em 3D" e a dependência `react-native-webview` foram **removidos em 29/12/2026**. Os ícones 3D de aparelhos (`equipment-3d`) não fazem parte do mapa e foram preservados.

## 6. MATRIZ DE ACESSO POR PAPEL

| Recurso | Proprietária | Personal Trainer | Aluno |
|---|---|---|---|
| App do aluno (abas/Meu Treino) | Bloqueado (tela “Use o painel de gestão”) | Bloqueado (mesma tela) | **Sim** |
| Painel web | Total | Conforme permissões | Bloqueado (“Acesso restrito à equipe”) |
| Dashboard | Todos os alunos | Alunos vinculados | — |
| Alunos | CRUD + status | Vinculados; cria/edita se `can_manage_students` | — |
| Treinadores / permissões / vínculos | Sim | Sem acesso | — |
| Treinos personalizados | CRUD completo (excluir só owner) | Cria/edita/duplica/arquiva os próprios + atribui aos vinculados | Executa o treino atribuído |
| Modelos / Periodização | Sim | Com `can_create_programs` / `can_edit_programs` | — |
| Códigos de acesso | Sim | Com `can_manage_codes`, para vinculados | Resgata |
| Biblioteca (exercícios/aparelhos/métodos) | CRUD | Com `can_manage_catalog`; senão somente leitura | Consulta exercícios ativos |
| Relatórios | Sim | Com `can_view_reports` | — |
| Comunidade (moderar) | Sim | Com `can_manage_community` | Participa (se módulo ativo) |
| Conteúdos | CRUD | Com `can_manage_content` | Lê conteúdos ativos |
| Desafios e conquistas | CRUD | Desafios com `can_manage_challenges`; conquistas só owner | Participa / cria desafio entre amigos |
| Evolução do aluno | Todos | Vinculados com `can_view_progress` | Apenas os próprios dados |
| Avaliação e Evolução (avaliações, fases, metas, fotos) | Todos | Vinculados com `can_view_progress` (ler/criar/editar) | Apenas os próprios dados; fotos via link assinado |
| Prescrição de treino (programas/modelos/periodização) | Consulta, atribui publicado, arquiva/exclui; não cria/edita/publica sem CREF verificado | Somente profissional com CREF verificado e permissão | Executa treino atribuído |
| Prescrição de dieta (planos/modelos de refeição) | Consulta o histórico; não cria/edita/publica sem CRN verificado | Sem acesso (nutrição é da nutricionista) | Consulta dieta publicada atribuída |

---

## 7. NAVEGAÇÃO, GUARDAS E SINCRONIZAÇÃO

- **Aluno**: `_layout.tsx` redireciona não autenticados para `/login`; `(tabs)/_layout.tsx` e o layout raiz bloqueiam papéis não-aluno em `(tabs)`, `sessao`, `resgatar` e `onboarding` (inclusive deep links). Conta suspensa/arquivada e onboarding pendente também são redirecionados.
- **Painel**: `AppShell` redireciona para `/login` sem sessão; conta inativa mostra bloqueio; aluno mostra “Acesso restrito à equipe”; navegação e ações respeitam papel/permissões; RLS no Supabase garante o mesmo no backend.
- **Offline (aluno)**: perfil/papéis/tema em cache por usuário; treino ativo em cache; sessão salva no dispositivo e enfileirada; sincronização automática ao reconectar (`sync_workout_batch`, idempotente); histórico local + servidor.
- **Nova versão de treino**: política `immediate` aplica ao carregar; `confirm` exige “Aplicar atualização” ou “Manter atual” no Meu Treino, preservando histórico.

---

## 8. BACKEND (resumo)

- **Autenticação/identidade**: `profiles`, `user_roles` (`owner`, `coach`, `student`), `coach_permissions`, `coach_students`, `user_settings`, `notifications`, `audit_log`, `app_settings`.
- **Biblioteca**: `muscle_groups`, `exercise_categories`, `equipment_categories`, `equipment`, `equipment_media`, `equipment_history`, `exercises`, `exercise_media`, `exercise_muscles`, `exercise_equipment`, `exercise_variations`, `training_methods`, `training_divisions`, `content_items`.
- **Treinamento**: `workout_templates` (+ dias/blocos/exercícios), `workout_programs`, `workout_program_versions`, `training_mesocycles`, `training_microcycles`, `workout_program_days` (com `scheduled_date`), `workout_program_blocks`, `workout_program_exercises`, `cardio_programs`, `training_assignments` (status, datas, política, notas), `training_cycles`.
- **Profissionais**: `coach_profiles` (CREF/conselho/UF/especialidade/verificação, migration `0021`), `nutritionist_profiles` (CRN) e regras de prescrição por registro verificado.

**Execução/evolução**: `workout_sessions`, `workout_session_exercises`, `workout_sets`, `exercise_substitutions`, `personal_records`, `body_measurements` (ampliada em `0020`: data/hora, profissional, origem, status, altura, objetivo, composição, medidas extras, histórico de edições), `cardio_sessions`, `progress_photos` (bucket privado, `assessment_id`/`uploaded_by`), `progress_reports`, `training_phases` (fases de treinamento), `evolution_goals` e `evolution_goal_updates`.
- **Social**: `posts`, `post_comments`, `post_likes`, `reports`, `blocked_users`, `challenges`, `challenge_participants`, `achievements`, `user_achievements`.
- **Buckets**: `avatars` (público), `exercise-media` / `equipment-media` (catálogo), `progress-photos` (privado, apenas dono).
- **Segurança**: RLS em todas as tabelas; aluno só vê os próprios dados; treinador só alunos vinculados e recursos com permissão; owner total; funções `is_active_user()` bloqueiam contas suspensas/arquivadas; migrations `0001`–`0020` (detalhes em `docs/PROJETO.md`).

---

## 9. WEB / PWA E CORES NO NAVEGADOR DO CELULAR

- **GitHub Pages** (`/Gynm/`): portal com links, app do aluno em `/Gynm/app/` e visualizador 3D em `/Gynm/anatomia/`.
- `app.config.js` aplica `experiments.baseUrl=/Gynm/app` quando `EXPO_BASE_URL` é definido no build (workflow do Pages).
- `404.html` com o shell do app garante rotas profundas (`/Gynm/app/inicio`, `/Gynm/app/exercicios` etc.) ao recarregar.
- **Cores do navegador**: `meta[name=theme-color]` claro (`#F4F6EE`) / escuro (`#080B08`) no HTML e atualizado dinamicamente pelo `ThemeProvider` para a cor real do tema ativo (inclui temas alternativos); `html`, `body` e `#root` recebem o mesmo fundo, então a área acima do topo (barra do navegador/status) e abaixo do app (barras/overscroll) ficam iguais ao app. No painel admin, o mesmo é feito via `viewport.themeColor` + efeito no `ThemeProvider`.
- **3D na web** usa iframe (o `react-native-webview` só existe no Android/iOS).

---

## 10. TESTES E EVIDÊNCIAS (resumo)

- **Playwright E2E: 27/27** (`docs/evidence/e2e-final.log`): admin (6), treinador (2), CRUD completo (6), CRUD padronizado (5), menu inferior (1), mobile (3), fotos privadas (1), anatomia 3D (3).
- **Vitest**: design-tokens 47/47, core 20/20.
- **Typecheck** de todos os workspaces; **builds** admin, web mobile e Android release.
- **Integração Supabase 44/44**, Edge Function 4/4, ambiente de produção 7/7, verificador 3D WebGL 11/11.
- **Emulador Pixel_8_Fresh**: menu com aba única, Meu Treino/calendário, sessão ao vivo completa, evolução, exercícios, anatomia 2D/3D, bloqueio de admin/personal no app.
- **GitHub Pages**: verificação ao vivo do portal, do app (claro/escuro, theme-color igual ao app, deep link) e do 3D via iframe.

Detalhes completos em `docs/TESTING.md`; fluxos e arquitetura em `docs/PROJETO.md`.

---

## 11. COMO ATUALIZAR E PUBLICAR

```bash
# desenvolvimento
npm install --legacy-peer-deps
npm run dev:admin      # http://localhost:3001
npm run dev:mobile     # Expo (w = web)
npm run dev:coach      # Expo do app do personal (LIMOVE Personal)

# qualidade
npm run typecheck
npm run test
npm run test:coach     # app do personal (web em http://localhost:8086)
npx playwright test --trace off
npm run test:integration

# publicar no GitHub Pages (automático)
git add -A && git commit -m "..." && git push origin main
# → .github/workflows/deploy-pages.yml compila e publica em ~1 min
```

- O painel admin **não** vai para o GitHub Pages (precisa de servidor Node para as rotas `/api/admin/*` com a chave de serviço). Deploy em Vercel/Docker conforme `docs/DEPLOYMENT.md`.
- O app do personal (`apps/coach`) também não faz parte do Pages: é distribuído como APK Android (`com.vetor.coach`) ou build web próprio (`npm run build:web -w @vetor/coach`).
- Segredos nunca entram no repositório (`git add -A` ignora `node_modules`, builds, `site`, `artifacts`, `.env*`); senhas de teste ficam apenas no `.env.e2e.local` local.

---

## 12. APP DO PERSONAL TRAINER — `apps/coach` (LIMOVE Personal)

Aplicativo separado, com identidade e nome próprios (**LIMOVE Personal**), visual LIMOVE, tema claro/escuro e os 5 temas compartilhados. Usa o mesmo Supabase do restante da plataforma (RLS/RPCs), sem expor dados de outros alunos ou da proprietária.

### 12.1 Mapa de rotas

| Rota | Tela |
|---|---|
| `/login` | Login do personal (e-mail + senha, recuperação de senha, aviso de acesso exclusivo a personal trainers cadastrados com CREF) |
| `/` (`index.tsx`) | Porteiro de papéis: sem sessão → `/login`; `coach` ativo → `/(tabs)/inicio`; aluno → “Use o aplicativo do aluno”; proprietária/nutricionista → “Use o painel de gestão” |
| `/inicio` | Painel do personal |
| `/alunos` | Alunos vinculados |
| `/treinos` | Treinos criados por mim / acompanho |
| `/codigos` | Códigos de acesso e atribuições pendentes |
| `/perfil` | Perfil, CREF e permissões |
| `/treino/[id]` | Editor/visualizador do treino (abas Geral, Semanas, Publicar; modo leitura quando sem CREF/permissão ou de outro profissional) |
| `/aluno/[id]` | Ficha do aluno |
| `/aparencia` | Aparência e acessibilidade (temas, modo escuro, alto contraste, reduzir movimento) |

### 12.2 Abas e recursos

- **Início**: saudação, cartão gradiente com CREF (badge quando verificado), botões “Novo treino” (quando pode prescrever) e “Meus alunos”, estatísticas (alunos, treinos publicados, códigos ativos ou rascunhos), avisos de CREF pendente/recusado/suspenso/sem permissão, listas dos alunos vinculados e dos treinos recentes. Botões de aparência e modo noturno.
- **Alunos**: busca por nome/e-mail/telefone; cartões com avatar, contato, situação da conta e treino ativo. Abre a **ficha do aluno** (exige vínculo; seções de execução/avaliações exigem `can_view_progress`):
  - **Dados pessoais e anamnese**: objetivo, experiência, dias/semana, restrições, lesões, observações.
  - **Treino do aluno**: atribuição ativa (nome do treino, versão vN, frequência, semanas, duração, início/validade, política de atualização, observação ao aluno, aviso de versão aguardando confirmação) com ações **Editar treino** (abre o editor para alterar exercícios, séries, repetições, datas dos dias etc. item por item e publicar nova versão), **Editar atribuição** (início, validade, política imediata/confirmar, observações), **Pausar/Retomar** e **Revogar acesso** (com confirmação; histórico de sessões preservado). Abaixo, a **estrutura do treino ativo** por semana e dia (letra, título, foco, dia da semana/data, exercícios com séries×repetições, descanso e observações, cardio) e o **histórico de atribuições** (status e datas). Sem treino ativo, mostra estado vazio com atalho para Treinos. Publicar nova versão com política imediata atualiza automaticamente o treino do aluno (trigger `publish_program_version_internal`).
  - **Execução dos treinos**: resumo (sessões concluídas, treinos concluídos na semana vs. frequência do treino, data do último treino e aviso quando o aluno está há mais de 7 dias sem registrar) e lista de sessões do aluno (título do dia, data/hora, duração, status Concluído/Em andamento/Pausado/Não concluído, volume total em kg, séries concluídas/total, esforço percebido); ao tocar, expande cada exercício com **série a série** (repetições × carga em kg, RPE/RIR, concluída ou não, observações) e a observação do aluno. Somente leitura (os registros são do aluno).
  - **Avaliações físicas**: **Nova avaliação** e **Editar avaliação** (folha inferior com data, peso, % de gordura, altura, massa magra/muscular, água corporal, 12 medidas em cm, objetivo, equipamento/método, observações técnicas e notas visíveis ao aluno). Salva como `source=professional` com profissional responsável e acrescenta entrada em `edit_history`. Cartões mostram data, origem, métricas e deltas em relação à avaliação anterior; com duas ou mais avaliações aparece o cartão **Antes e depois** (primeira → última) com as variações (verde quando melhora, vermelho quando piora, cinza para neutro).
  - **Fases de treinamento** e **Metas** (leitura).
- **Treinos**: filtros “Criados por mim / Acompanho” e “Todos / Publicados / Rascunhos”; busca; cartões com situação (Publicado · vN, Rascunho vN, Sem versão publicada) e ações Editar/Visualizar, Duplicar e Códigos. Botão “+” cria treino via `save_workout_program` (rascunho).
- **Editor do treino** (`treino/[id]`):
  - **Geral**: nome, objetivo, nível, semanas (1–52; ajusta as semanas mantendo/duplicando a anterior), frequência semanal, duração da sessão, descrição e resumo.
  - **Semanas**: chips por semana (S1 · 1d, …) + adicionar semana (copia os dias da anterior; renumera); deload; dias com letra/título/foco, data agendada AAAA-MM-DD que **deriva o dia da semana automaticamente**, estimativa de duração; editor do dia em tela cheia: blocos (aquecimento, principal, finalizador, volta à calma) com nome/rodadas/descanso, exercícios da biblioteca com séries, repetições mín/máx, descanso e observações, cardio do dia (modalidade, título, duração, observações). Remoções com confirmação.
  - **Publicar**: resumo da versão, salvar rascunho, publicar versão (com resumo da alteração e validação de conteúdo), histórico de versões e **atribuir aos alunos vinculados** (seleção múltipla, início, validade opcional, política imediata ou com confirmação, observações visíveis ao aluno). Versões já publicadas de outros profissionais ficam somente leitura; atribuição exige treino publicado.
- **Códigos**: estatísticas (ativos, resgatados, pendentes); lista de atribuições aguardando resgate com “Gerar código”/“Cancelar”; gerar código escolhendo treino publicado, versão, aluno opcional (ou “Qualquer aluno”), nome e número obrigatórios do destinatário, validade (7/15/30/90 dias ou sem validade) e nota; exibe o código completo uma única vez com botão “Compartilhar mensagem de entrega”; lista de códigos gerados com final do código, situação, validade, nota e revogação.
- **Perfil**: dados da conta, cartão CREF (conselho/registro/UF, situação, data de verificação, especialidade, bio), lista de permissões da conta (somente leitura, definidas pela proprietária), atalho de aparência e sair (com confirmação).
- **Guardas**: rotas de abas/alunos/treinos exigem papel `coach` e conta ativa; login redireciona por papel; layout raiz devolve outras contas para a tela de orientação. Escritas respeitam RLS/triggers: treinos só do criador e com CREF verificado + permissão; atribuições só para alunos vinculados (`coach_linked`); códigos exigem `can_manage_codes`.

### 12.3 Arquivos principais

- `apps/coach/app/_layout.tsx` (fontes, providers, guarda), `app/index.tsx`, `app/login.tsx`, `app/aparencia.tsx`, `app/(tabs)/_layout.tsx`, `app/(tabs)/inicio.tsx`, `app/(tabs)/alunos.tsx`, `app/(tabs)/treinos.tsx`, `app/(tabs)/codigos.tsx`, `app/(tabs)/perfil.tsx`, `app/aluno/[id].tsx`, `app/treino/[id].tsx`.
- `apps/coach/src/providers.tsx` (perfil `CoachProfile`, `coachProfile`, `canPrescribeTraining`), `src/lib/programs.ts` (carregar/salvar/criar payload do treino e derivar dia da semana), `src/lib/student-detail.ts` (ficha do aluno: atribuições, estrutura do treino ativo, sessões com séries/cargas/volume, avaliações e deltas, salvar/editar avaliação, editar/revogar atribuição), `src/lib/helpers.ts` (`councilLabel`), `src/components/ui.tsx` (`Sheet` — folha inferior com cabeçalho/rodapé fixos e miolo rolável), `src/components/assessment-sheet.tsx`, `src/components/line-chart.tsx`.
- Configuração: `apps/coach/package.json` (`@vetor/coach`), `app.json` (nome LIMOVE Personal, slug `limove-personal`, scheme `limovecoach`, `com.vetor.coach`), `app.config.js` (suporta `EXPO_BASE_URL`).
- Verificação: `scripts/verify-coach-app.mjs` (`npm run test:coach`, 34 checks na build web, incluindo ficha do aluno e CRUD de avaliação) e evidências Android do caso de uso real em `docs/evidence/real2-*.png`.
