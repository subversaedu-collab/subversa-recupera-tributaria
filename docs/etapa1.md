# Apurador — retomada do back-end (29/12/2026)

Bom dia de trabalho, sem atropelar etapa: o exercício local cumpriu o papel dele.
Provou os números contra o Excel e a DCTFWeb real (2026-06: analítica
R$ 1.384.245,92, DARF R$ 345.467,24) e achou o limite dele — a quota do
armazenamento do navegador. A causa raiz foi sua, Eduardo: overflow recusando
gravar. Então a etapa de hoje não é “consertar o navegador”, é tirar a massa
de dentro dele.

## O que muda em relação ao diagrama de ontem

O diagrama do Supabase continua como referência, mas três correções suas
entram antes de qualquer código:

1. **XML bruto não vai para o Supabase.** O parser continua onde já funciona
   (no navegador, na importação) e manda para o banco só o resultado
   processado: eventos por protocolo, itens agregados, bases S-5001 por
   tpValor, fechamentos S-5011 e alertas. Nada de arquivo XML guardado.
2. **Login e direitos de acesso só depois do fluxo de importação funcionar.**
   Nesta etapa, nada de tela de usuário nem painel de assinantes — isso é a
   segunda etapa, aproveitando a ideia do demo.
3. **Front em módulos/cards, registros só ao clicar** (desenho aprovado por
   você): a tela inicial não popula tudo, cada módulo busca a sua view quando
   abre. No banco, isso vira view/GROUP BY por módulo, não tabela crua no front.

## Etapa 1 — front e back-end conversando (só isso)

- **GitHub** como repositório, **Vercel** compilando o front, **Supabase**
  (PostgreSQL) atrás — o caminho que você definiu.
- Schema mínimo em `001_schema_minimo_etapa1.sql`, para sua revisão de DBA
  antes de aplicar em qualquer projeto:
  - `lotes_importacao` — cada carga, com contadores (novos, repetidos,
    substituídos, ignorados, alertas);
  - `rubricas_s1010` — chave do Excel (`ideTabRubr|codRubr|iniValid`),
    triagem preservada entre cargas e marcação manual prevalecendo;
  - `eventos_esocial` — **protocolo como índice único**
    (`UNIQUE(tipo_evento, protocolo)`), reprocessar faz upsert sem duplicar
    e sem zerar a base antiga; excluído/retificado sai de `vigente`;
  - `itens_movimento` — S-1200/S-2299/S-2399 agregados por competência do
    `perRef`, CPF só como hash + máscara;
  - `bases_s5001_tpvalor` — quebra completa por tpValor, incluindo
    desconhecido (alerta, nunca silêncio; tpValor 33/vrSalPat já no radar);
  - `fechamentos_s5011` — **último fechamento vence**, com índice único
    parcial garantindo um só vigente por competência; substituído fica
    visível, nunca somado;
  - `alertas_importacao` — tpValor/rubrica desconhecidos e afins.
- Views que o front lê, uma por módulo:
  - `vw_conferencia_s5001` — analítica (codIncCP 11–14, 21, 22, total
    encontrado) × S-5001, diferença honesta;
  - `vw_conferencia_s5011` — só o fechamento vigente entra;
  - `vw_cpfs_match` — crédito provado: match com tolerância de 1% e base
    candidata PRIORITARIA/CONDICIONAL **sem maternidade** (21/22 fora da
    patronal, Nota Técnica 20/2020), crédito = candidata × 21%.
- **Teste de aceite da etapa 1** (o mesmo norte de sempre, o mais próximo da
  realidade): importar a massa baseinicial pelo front novo e bater com o
  Excel nos pontos já conferidos — 2026-06 analítica R$ 1.384.245,92 e DARF
  R$ 345.467,24; 2026-10 DARF R$ 392.883,84. Quem declara que populou é o
  seu teste, não a minha simulação.
- A contadora segue dando as cargas no xlsm enquanto isso; o Excel
  monousuário continua sendo o cenário de reserva. Nada muda para ela hoje.

## Um cuidado de desenho, para você decidir como DBA

“Sem login nesta etapa” não pode virar “escrita aberta na internet”: mesmo
com CPF em hash + máscara, é dado de prova. Minha sugestão: nesta etapa o
front grava através de uma função serverless na Vercel segurando a chave do
Supabase no servidor (nunca no navegador), e o acesso fica só no preview
protegido. Quando o fluxo fechar, entra o login de verdade e o RLS por papel
do diagrama. Se preferir outro caminho, o schema não muda — muda só quem
segura a chave.

## Decisão de hoje (uma só)

Como você quer começar?

1. **Eu crio a estrutura local** (repositório pronto: front em módulos +
   migration do schema mínimo) e você conecta GitHub/Supabase quando quiser;
2. **Você me passa o acesso** ao GitHub/Supabase que quer usar e eu já monto
   direto lá;
3. **Hoje só revisão do desenho mínimo**, sem codar — você olha o SQL com
   calma e a gente fecha a etapa antes de construir.

Sem pressa de responder: a pausa de ontem era para descansar a memória,
não para trocar o localStorage por cobrança rsrs.

## Senha provisória antes do deploy (29/12/2026)

Por desencargo, antes de publicar entra uma senha única provisória:
`APP_PASSWORD` nas variáveis da Vercel (nunca no código nem no chat),
tela de login simples, cookie de sessão HttpOnly assinado com HMAC
(`SESSION_SECRET` opcional; sem ele, a assinatura deriva da própria
senha e trocá-la invalida as sessões). `/api/modulo` e `/api/importar`
exigem sessão válida — a importação mantém também o `IMPORT_TOKEN`.
Sem `APP_PASSWORD` configurada, a API responde 503 e nada abre.
Não substitui o login definitivo com usuários e papéis da etapa 2.


## Pivot: Supabase Auth no lugar da senha provisória (29/12/2026)

A senha única provisória (`APP_PASSWORD`) foi aposentada antes de virar
custo: a entrada passa a ser Supabase Auth email/senha, que é o objetivo
final. A tela chama `/api/login`; a função valida em
`/auth/v1/token?grant_type=password` com `SUPABASE_ANON_KEY` só no
servidor e emite cookie HttpOnly assinado (`SESSION_SECRET`) com
id/email e expiração. `/api/modulo` e `/api/importar` exigem sessão
válida (importar mantém também o `IMPORT_TOKEN`); logout limpa o cookie.
Usuário criado no painel Supabase em Authentication → Users → Add user,
com Auto Confirm User, sem confirmação por email. Variáveis Netlify:
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SESSION_SECRET` e, para
dados/importação depois da migration, `SUPABASE_SERVICE_ROLE_KEY` e
`IMPORT_TOKEN`. Papéis e direitos por usuário ficam para a etapa seguinte,
sobre esta base.
