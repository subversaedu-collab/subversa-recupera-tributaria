# Subverta Recupera Prev — Apurador de Verbas Indenizatórias

Etapa 1: front JS responsivo por módulos/cards lazy (GitHub + Cloudflare Worker/Netlify) conversando
com Supabase/PostgreSQL. XML bruto **não** vai para o Supabase: o parser roda no
navegador e envia só agregados processados. CPF só como hash + máscara.
A entrada é por **Supabase Auth email/senha** (a senha provisória única foi
aposentada): a função de login valida no servidor e emite cookie HttpOnly
assinado; nenhuma chave do Supabase vai para o navegador.

## Estrutura

- `public/` — front estático (dashboard limpo, módulos que só populam ao clicar)
- `lib/` — lógica serverless compartilhada; `src/worker.js` expõe as rotas
  `/api/*` no Cloudflare Worker (assets estáticos de `public/` via binding
  `ASSETS`), `functions/api/` mantém as Pages Functions, `netlify/functions/`
  o Netlify e a Vercel usa `api/` direto. A chave do Supabase fica no
  servidor, nunca no navegador
- `supabase/migrations/` — schema mínimo da etapa 1 com views
  `vw_conferencia_s5001`, `vw_conferencia_s5011` e `vw_cpfs_match`
- `tests/` — teste de aceite contra os valores conferidos no Excel/DCTFWeb
- `docs/etapa1.md` — desenho e decisões da etapa

## Setup Supabase

1. Crie um projeto no Supabase.
2. Aplique as migrations em `supabase/migrations/` na ordem (SQL Editor ou
   Supabase CLI): `202612290001_schema_minimo_etapa1.sql` e depois
   `202612290002_importacao_xml.sql`.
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

## Setup Cloudflare Worker (alternativa ao Netlify, sem créditos de deploy)

O fluxo novo de **Workers & Pages → Create → Connect to Git** cria um
**Worker**, não um Pages clássico: o deploy command vem
**`npx wrangler deploy`** e é esse mesmo que deve permanecer. O
`wrangler.toml` já declara `name = "subversa-recuperacao-tributaria"`
(o Worker novo, onde as variáveis já estão cadastradas; o anterior
`subversa-recupera-tributaria` fica para trás),
`main = "src/worker.js"`, flag `nodejs_compat` (HMAC do cookie) e
`[assets]` com `directory = "./public"` e `binding = "ASSETS"`:
`/api/login`, `/api/logout`, `/api/modulo` e `/api/importar` rodam no
Worker reaproveitando `lib/`; todo o resto é servido dos assets. As
variáveis chegam como bindings (`env`), nunca ao navegador. As Pages
Functions em `functions/api/` e o Netlify continuam mantidos em paralelo.

1. Em dash.cloudflare.com, **Workers & Pages → Create → Connect to Git** e
   autorize o GitHub.
2. Selecione o repositório `subversaedu-collab/subversa-recupera-tributaria`
   (o repositório mantém esse nome), branch de produção `main`,
   project name `subversa-recuperacao-tributaria`.
3. Build command **vazio**; deploy command **`npx wrangler deploy`**
   (não trocar para `wrangler pages deploy` nem apagar).
4. Em **Settings → Variables and Secrets** do Worker, crie:
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e
   `SESSION_SECRET` (os mesmos valores do Netlify; marque como secret onde
   houver a opção). Nunca cole esses valores no chat nem no código.
5. **Deploy**. Ao terminar, abra
   `https://subversa-recuperacao-tributaria.subversaedu.workers.dev/api/login`
   e confira `configurado: true` com os três booleanos `true` (só presença,
   nenhum valor). Depois entre na raiz com email/senha do Supabase Auth.
6. Push na `main` redeploya automático, igual ao Netlify. Se trocar
   variável, faça um novo deploy para o Worker enxergar.

## Setup Vercel (alternativa)

1. Importe este repositório na Vercel (framework: Other, sem build).
2. Configure as mesmas variáveis de ambiente.
3. Deploy.

## Autenticação Supabase Auth

A tela de login pede email/senha e chama `/api/login`; a função autentica em
`SUPABASE_URL/auth/v1/token?grant_type=password` usando `SUPABASE_ANON_KEY`
só no servidor e emite um cookie HttpOnly assinado com `SESSION_SECRET`,
contendo id/email do usuário e expiração. `/api/modulo` e `/api/importar`
exigem sessão válida. A importação **não** usa token no navegador (seria
exposição): a porta é a sessão, com checagem de Origin. Logout limpa o cookie. Sem as variáveis de autenticação, a
API responde 503 e nada abre. Papéis/direitos por usuário entram depois,
sobre esta base.

## Variáveis de ambiente

Veja `.env.example`. No painel Netlify (Site configuration → Environment
variables, All scopes, todos os contextos):

- `SUPABASE_URL` — URL do projeto, ex. `https://SEU-PROJETO.supabase.co`
- `SUPABASE_ANON_KEY` — chave anon, só no servidor
- `SESSION_SECRET` — valor aleatório longo para assinar o cookie
- `SUPABASE_SERVICE_ROLE_KEY` — secreta, só no servidor, para dados/importação
  depois das migrations (`IMPORT_TOKEN` não é mais necessário; pode apagar)

## Teste de aceite

```bash
npm test
```

Confere os valores de referência do Excel conferido na DCTFWeb real:
2026-06 analítica 1,384,245.92, S-5001 1,341,079.24, diferença 43,166.68,
DARF 345,467.24.

## Importar XML e carregar as danadas

1. Entre no site (Supabase Auth) e abra o módulo **Importar XML**.
2. Selecione a pasta de XMLs do eSocial e, junto, o
   **Cadastro_S1010 do Excel** (`cadastro-s1010-excel-v111.json` ou `.csv`,
   massa padrão das 470 rubricas — sem ele a analítica fica incompleta,
   porque o lote traz só parte dos S-1010). Também aceita o estado
   processado do exercício local (`estado-apurador-*.json`).
3. O parser roda no navegador: XML bruto e CPF completo nunca saem da
   máquina; sobem só agregados (CPF hash + máscara) em chunks para
   `/api/importar`, com upsert por protocolo. Reimportar não duplica.
4. Confira em **Conferência S-5001**, **Conferência S-5011** (14 colunas do
   Excel) e **CPFs_Match**. Alertas de tpValor desconhecido, rubrica sem
   cadastro e tipos ignorados ficam no módulo **Alertas**.
5. Triagem manual no módulo **Cadastro S-1010** prevalece sobre importação
   e seed. Alternativa ao cadastro pelo site: rodar
   `supabase/seed_cadastro_s1010_v111.sql` no SQL Editor (470 rubricas,
   upsert sem apagar marcação manual).

## Layout, dark mode e usuários de login

- Layout responsivo (mobile/desktop), dashboard limpo de módulos/cards, uma
  tela por cenário e registros só populam ao clicar para ver. Tabelas com
  busca, cabeçalho fixo e rolagem horizontal no celular.
- **Dark mode** com toggle no topo, persistente no navegador
  (`localStorage`); sem escolha salva, vale a preferência do sistema.
- Cadastro S-1010 com busca, edição pela linha e CRUD/triagem manual
  (mesmos campos da aba do Excel; marcação manual prevalece).
- **Usuários de login** (`/api/usuarios`): listar, criar (senha inicial
  definida pelo admin, mínimo 8 caracteres, usuário já confirmado),
  desativar/reativar e papel admin/operador, via Supabase Auth Admin
  **só no servidor** com `SUPABASE_SERVICE_ROLE_KEY`. Nenhuma chave vai ao
  navegador e a senha não é logada nem devolvida. Sessão obrigatória e
  checagem de Origin nas mutações; ninguém desativa a si mesmo.
- Papel fica em `app_metadata.apurador_papel`. **Bootstrap:** enquanto
  nenhum usuário estiver marcado como admin (e `ADMIN_EMAILS` não estiver
  configurada no painel de deploy), qualquer sessão válida gerencia — é o
  estado inicial. Marque-se como admin na tela (ou defina `ADMIN_EMAILS`)
  para travar o gerenciamento só para administradores; operador continua
  usando os demais módulos.

- **Padrão CRUD nas grades** (Rubricas e Usuários): última coluna **AÇÃO**
  com ícones — lápis editar, lupa consultar (somente leitura) e lixeira
  excluir com confirmação — todos com tooltip e `aria-label`, mais botão
  **Incluir**. Em usuários, excluir apaga o login definitivamente;
  desativar só bloqueia e pode reativar. Em rubricas, excluir remove pela
  chave ideTabRubr+codRubr+iniValid (reimportar/seed pode trazê-la de volta).
