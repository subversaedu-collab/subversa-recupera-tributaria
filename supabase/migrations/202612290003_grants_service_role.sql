-- Etapa 1, migration 3: grants para a função serverless.
-- Corrige "permission denied for table lotes_importacao" quando as tabelas
-- foram criadas pelo SQL Editor sem os privilégios esperados para a
-- service_role usada somente no servidor (Netlify Functions).
--
-- Segurança: anon/authenticated NÃO recebem acesso direto às tabelas/views.
-- O navegador fala apenas com as funções serverless autenticadas; a
-- SUPABASE_SERVICE_ROLE_KEY nunca vai para o front. RLS continua ligada.

grant usage on schema public to service_role;

-- Tabelas do apurador: leitura e escrita completas para a service_role.
grant select, insert, update, delete on table
  public.lotes_importacao,
  public.rubricas_s1010,
  public.eventos_esocial,
  public.itens_movimento,
  public.bases_s5001_tpvalor,
  public.fechamentos_s5011,
  public.alertas_importacao
to service_role;

-- Views dos módulos: somente leitura para a service_role.
grant select on table
  public.vw_conferencia_s5001,
  public.vw_conferencia_s5011,
  public.vw_cpfs_match
to service_role;

-- Sequences: o schema atual usa uuid/gen_random_uuid() e não cria sequences
-- próprias, mas concede usage/select nas que existirem no schema public
-- para não quebrar uma futura coluna serial/identity acessada no servidor.
do $$
declare
  seq record;
begin
  for seq in
    select sequence_schema, sequence_name
    from information_schema.sequences
    where sequence_schema = 'public'
  loop
    execute format(
      'grant usage, select on sequence %I.%I to service_role',
      seq.sequence_schema,
      seq.sequence_name
    );
  end loop;
end $$;

-- Fecha o acesso direto de papéis públicos às tabelas e views do apurador.
-- Não cria policies: sem policy, anon/authenticated continuam sem linhas,
-- e estes revokes também retiram privilégios de tabela eventualmente
-- concedidos por padrão na criação pelo SQL Editor.
revoke all on table
  public.lotes_importacao,
  public.rubricas_s1010,
  public.eventos_esocial,
  public.itens_movimento,
  public.bases_s5001_tpvalor,
  public.fechamentos_s5011,
  public.alertas_importacao,
  public.vw_conferencia_s5001,
  public.vw_conferencia_s5011,
  public.vw_cpfs_match
from public, anon, authenticated;

-- Mantém RLS ligada em todas as tabelas (idempotente). A service_role
-- ignora RLS por desenho do Supabase; a proteção dela é ficar só no servidor.
alter table public.lotes_importacao    enable row level security;
alter table public.rubricas_s1010      enable row level security;
alter table public.eventos_esocial     enable row level security;
alter table public.itens_movimento     enable row level security;
alter table public.bases_s5001_tpvalor enable row level security;
alter table public.fechamentos_s5011   enable row level security;
alter table public.alertas_importacao  enable row level security;
