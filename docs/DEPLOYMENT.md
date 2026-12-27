# Implantação em produção — VETOR

## Variáveis obrigatórias do painel (Next.js)

Configure no provedor (Vercel, Docker, EasyPanel, VPS etc.) — nunca em arquivos versionados:

| Variável | Onde é usada | Observação |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | navegador + servidor | URL pública do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | navegador + servidor | chave publishable; segura para o cliente |
| `SUPABASE_SERVICE_ROLE_KEY` | **somente servidor** | obrigatória para `/api/admin/create-user`, `/api/admin/set-account-status` e para o health check; nunca usar prefixo `NEXT_PUBLIC_` |

As rotas server-side usam `SUPABASE_SERVICE_ROLE_KEY` apenas em `app/api/admin/*/route.ts`. O código não faz `import` dessas rotas em componentes cliente; o Next só inclui no bundle do navegador variáveis `NEXT_PUBLIC_*`.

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

Passe `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY` como variáveis de ambiente do container. O `next start` lê essas variáveis em runtime; não é necessário reconstruir a imagem ao trocar a chave de serviço.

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
- `EXPO_PUBLIC_ANATOMY_URL` (opcional; URL pública do `apps/anatomy-viewer`)

Perfis sugeridos em `eas.json` (`development`, `preview`, `production`). O build local de release Android é feito com `npx expo prebuild --platform android` e `gradlew assembleRelease` (ver `docs/TESTING.md`).

## Visualizador 3D

`apps/anatomy-viewer` é estático (`npm run build -w @vetor/anatomy-viewer` → `dist/`). Publique em qualquer hospedagem estática (Vercel, Netlify, Cloudflare Pages, Storage público) e informe a URL em `EXPO_PUBLIC_ANATOMY_URL`. Os modelos GLB são carregados do pacote `open-anatomy-3d` via CDN; para uso totalmente autocontido, hospede os GLB e passe `modelUrls` no visualizador.
