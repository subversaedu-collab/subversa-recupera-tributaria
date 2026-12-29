# Subverta Recupera Prev — Apurador de Verbas Indenizatórias

Etapa 1: front JS responsivo por módulos/cards lazy (GitHub + Netlify) conversando
com Supabase/PostgreSQL. XML bruto **não** vai para o Supabase: o parser roda no
navegador e envia só agregados processados. CPF só como hash + máscara.
A entrada é por **Supabase Auth email/senha** (a senha provisória única foi
aposentada): a função de login valida no servidor e emite cookie HttpOnly
assinado; nenhuma chave do Supabase vai para o navegador.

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
3. Crie o usuário de entrada em Authentication → Users → Add user: email e
   senha, marcando **Auto Confirm User** (sem confirmação por email). Pode ser
   um email interno, não precisa ser caixa real nesta etapa.
4. Copie a URL do projeto e as chaves `anon` e `service_role` para as
   variáveis do Netlify (nunca commite chave nem cole no chat; veja
   `.env.example`).

## Setup Netlify (principal)

1. No Netlify, Add new site → Import an existing project → GitHub e selecione
   este repositório. O `netlify.toml` já define publish `public` e as funções.
2. Em Site configuration → Environment variables, configure as variáveis abaixo.
3. Deploy. O front chama `/api/*`; as Netlify Functions falam com o Supabase.

## Setup Vercel (alternativa)

1. Importe este repositório na Vercel (framework: Other, sem build).
2. Configure as mesmas variáveis de ambiente.
3. Deploy.

## Autenticação Supabase Auth

A tela de login pede email/senha e chama `/api/login`; a função autentica em
`SUPABASE_URL/auth/v1/token?grant_type=password` usando `SUPABASE_ANON_KEY`
só no servidor e emite um cookie HttpOnly assinado com `SESSION_SECRET`,
contendo id/email do usuário e expiração. `/api/modulo` e `/api/importar`
exigem sessão válida; a importação continua exigindo também o
`IMPORT_TOKEN`. Logout limpa o cookie. Sem as variáveis de autenticação, a
API responde 503 e nada abre. Papéis/direitos por usuário entram depois,
sobre esta base.

## Variáveis de ambiente

Veja `.env.example`. No painel Netlify (Site configuration → Environment
variables, All scopes, todos os contextos):

- `SUPABASE_URL` — URL do projeto, ex. `https://SEU-PROJETO.supabase.co`
- `SUPABASE_ANON_KEY` — chave anon, só no servidor
- `SESSION_SECRET` — valor aleatório longo para assinar o cookie
- `SUPABASE_SERVICE_ROLE_KEY` — secreta, só para dados/importação depois
  da migration
- `IMPORT_TOKEN` — token simples da etapa 1 para a rota de importação

## Teste de aceite

```bash
npm test
```

Confere os valores de referência do Excel conferido na DCTFWeb real:
2026-06 analítica 1,384,245.92, S-5001 1,341,079.24, diferença 43,166.68,
DARF 345,467.24.
