# Subverta Recupera Prev — Apurador de Verbas Indenizatórias

Etapa 1: front JS responsivo por módulos/cards lazy (GitHub + Netlify) conversando
com Supabase/PostgreSQL. XML bruto **não** vai para o Supabase: o parser roda no
navegador e envia só agregados processados. CPF só como hash + máscara.
Login de verdade e direitos de acesso entram depois do fluxo de importação
funcionar; antes do deploy, por desencargo, a entrada é protegida por uma
**senha provisória única** (`APP_PASSWORD` no painel Netlify, nunca no código).

## Estrutura

- `public/` — front estático (dashboard limpo, módulos que só populam ao clicar)
- `api/` — lógica serverless compartilhada; `netlify/functions/` expõe as rotas
  `/api/*` no Netlify e a Vercel usa `api/` direto. A chave do Supabase fica no servidor,
  nunca no navegador
- `supabase/migrations/` — schema mínimo da etapa 1 com views
  `vw_conferencia_s5001`, `vw_conferencia_s5011` e `vw_cpfs_match`
- `tests/` — teste de aceite contra os valores conferidos no Excel/DCTFWeb
- `docs/etapa1.md` — desenho e decisões da etapa

## Setup Supabase

1. Crie um projeto no Supabase.
2. Aplique a migration em `supabase/migrations/` (SQL Editor ou Supabase CLI).
3. Copie a URL do projeto e a chave `service_role` para as variáveis do Netlify
   (nunca commite a chave; veja `.env.example`).

## Setup Netlify (principal)

1. No Netlify, Add new site → Import an existing project → GitHub e selecione
   este repositório. O `netlify.toml` já define publish `public` e as funções.
2. Em Site configuration → Environment variables, configure as variáveis abaixo.
3. Deploy. O front chama `/api/*`; as Netlify Functions falam com o Supabase.

## Setup Vercel (alternativa)

1. Importe este repositório na Vercel (framework: Other, sem build).
2. Configure as mesmas variáveis de ambiente.
3. Deploy.

## Senha provisória de entrada

Antes de publicar, configure no Netlify (Site configuration → Environment variables):

- `APP_PASSWORD` — senha única de entrada, escolhida por você. Sem ela, a
  API responde 503 e nada abre; com ela, a tela de login emite um cookie
  HttpOnly assinado (HMAC, 12h) e `/api/modulo` e `/api/importar` exigem
  sessão válida. A importação continua exigindo também o `IMPORT_TOKEN`.
- `SESSION_SECRET` (opcional, recomendado) — segredo de assinatura do
  cookie. Sem ele, a assinatura deriva da própria `APP_PASSWORD` e trocar
  a senha invalida as sessões; com ele, troque também o `SESSION_SECRET`
  para derrubar sessões antigas.

É uma porta provisória, não o login definitivo: sem usuários nem papéis.
Os arquivos estáticos do front são públicos, mas nenhum dado sai da API
sem sessão.

## Variáveis de ambiente

Veja `.env.example`. Obrigatórias no servidor:

- `APP_PASSWORD` (senha provisória de entrada, só no painel Netlify)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (secreta, só no painel Netlify)
- `IMPORT_TOKEN` (token simples da etapa 1 para a rota de importação)

## Teste de aceite

```bash
npm test
```

Confere os valores de referência do Excel conferido na DCTFWeb real:
2026-06 analítica 1,384,245.92, S-5001 1,341,079.24, diferença 43,166.68,
DARF 345,467.24.
