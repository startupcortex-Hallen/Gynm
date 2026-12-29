# Implantação em produção — LIMOVE

## Variáveis obrigatórias do painel (Next.js)

Configure no provedor (Vercel, Docker, EasyPanel, VPS etc.) — nunca em arquivos versionados:

| Variável | Onde é usada | Observação |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | navegador + servidor | URL pública do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | navegador + servidor | chave publishable; segura para o cliente |
| `SUPABASE_SERVICE_ROLE_KEY` | **somente servidor** | obrigatória para `/api/admin/*`, `/api/subscriptions/*`, webhook InfinitePay e health check; nunca usar prefixo `NEXT_PUBLIC_` |
| `INFINITEPAY_HANDLE` | **somente servidor** | InfiniteTag sem `$`. Sem ela o checkout responde 503 (integração não configurada) |
| `INFINITEPAY_API_KEY` | **somente servidor** | opcional (começa com `inchk_`); necessária para `single_payment`/`valid_until` nas `options` do link |
| `INFINITEPAY_WEBHOOK_URL` | **somente servidor** | URL HTTPS pública do webhook; padrão `<APP_URL>/api/webhooks/infinitepay` |
| `APP_URL` | **somente servidor** | URL pública do painel (retorno padrão e composição do webhook) |

No app (`apps/mobile`), configure `EXPO_PUBLIC_API_URL` com a URL pública do painel para o checkout/verificação de assinaturas.

As rotas server-side usam `SUPABASE_SERVICE_ROLE_KEY` em `app/api/admin/*`, `app/api/subscriptions/*` e `app/api/webhooks/infinitepay`. O código não faz `import` dessas rotas em componentes cliente; o Next só inclui no bundle do navegador variáveis `NEXT_PUBLIC_*`. A API Key da InfinitePay nunca é enviada ao navegador nem ao aplicativo.

**InfinitePay — particularidades oficiais:** o Checkout Integrado não tem sandbox (teste com valor mínimo real e estorne depois), não tem assinatura de webhook (sempre reconfirme em `/payment_check`) e **não possui cobrança recorrente** (renovações são novas cobranças avulsas). Configure `webhook_url` no checkout (a rota já envia) e garanta que o domínio seja HTTPS público e estável.

### Vercel

1. Importe o repositório ou faça deploy de `apps/admin` como projeto Next.js (Root Directory `apps/admin`, Install Command `npm install --legacy-peer-deps`, Build Command `npm run build`).
2. Em **Settings → Environment Variables**, cadastre as três variáveis acima para Production/Preview/Development.
3. Faça o deploy e acesse `GET /api/health` — deve responder `200` com `"ok": true` e `"serverServiceKey": true`.
4. Nunca marque a chave de serviço como pública nem a coloque em `NEXT_PUBLIC_*`.

### Docker / VPS

```dockerfile
FROM node:24-bookworm AS build
WORKDIR /app
COPY . .
RUN npm install --legacy-peer-deps && npm run build -w @vetor/admin
FROM node:24-bookworm
WORKDIR /app
COPY --from=build /app .
ENV NODE_ENV=production
EXPOSE 3001
CMD ["npm", "run", "start", "-w", "@vetor/admin"]
```

Passe `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `INFINITEPAY_HANDLE`, `INFINITEPAY_API_KEY`, `INFINITEPAY_WEBHOOK_URL` e `APP_URL` como variáveis de ambiente do container. O `next start` lê essas variáveis em runtime; não é necessário reconstruir a imagem ao trocar a chave de serviço. Ao publicar o app web no GitHub Pages, configure a variável de repositório `LIMOVE_API_URL` com a URL pública deste painel para habilitar o checkout no PWA.

### Validação local antes do deploy

```bash
npm run build -w @vetor/admin
node scripts/verify-production-env.mjs
```

O script confirma presença das variáveis, verifica se a chave de serviço não está no bundle do cliente e se as rotas server-side existem. Com o servidor de produção local:

```bash
npm run start -w @vetor/admin          # porta 3001
curl http://localhost:3001/api/health
```

## Mobile (EAS / build nativo)

Variáveis no `apps/mobile/.env` ou em `eas.json` → `build.*.env`:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Perfis sugeridos em `eas.json` (`development`, `preview`, `production`). O build local de release Android é feito com `npx expo prebuild --platform android` e `gradlew assembleRelease` (ver `docs/TESTING.md`).



> **Mapa 3D removido (29/12/2026):** não há mais `apps/anatomy-viewer`, `EXPO_PUBLIC_ANATOMY_URL` nem publicação em `/Gynm/anatomia/`. O mapa muscular 2D está embutido no app do aluno (/anatomia).
