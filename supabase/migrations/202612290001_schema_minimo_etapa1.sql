-- Apurador de Verbas Indenizatórias — schema mínimo, etapa 1 (rascunho p/ revisão)
-- Front (GitHub + Vercel) <-> Supabase/PostgreSQL.
-- Decisões do Eduardo incorporadas:
--   * XML bruto NÃO é armazenado: entra só o resultado processado do parser.
--   * Login/direitos de acesso ficam para depois do fluxo de importação.
--   * Protocolo é o índice único: reprocessar faz upsert, sem duplicar e sem
--     zerar a base antiga. S-5011: último fechamento vence.
--   * CPF só como hash + máscara. Valores numeric(14,2), nunca float.
-- NÃO aplicar sem revisão. RLS ligada e sem policy pública nesta etapa:
-- a escrita passa por função serverless com a chave no servidor.

create extension if not exists pgcrypto;

create table if not exists lotes_importacao (
  id            uuid primary key default gen_random_uuid(),
  iniciado_em   timestamptz not null default now(),
  concluido_em  timestamptz,
  status        text not null default 'processando'
                check (status in ('processando','concluido','com_alertas','erro')),
  qtd_arquivos  integer not null default 0,
  qtd_novos     integer not null default 0,
  qtd_repetidos integer not null default 0,
  qtd_substituidos integer not null default 0,
  qtd_ignorados integer not null default 0
);

create table if not exists rubricas_s1010 (
  id             uuid primary key default gen_random_uuid(),
  ide_tab_rubr   text not null,
  cod_rubr       text not null,
  ini_valid      text not null,             -- AAAA-MM, como na chave do Excel
  fim_valid      text,
  descricao      text,
  nat_rubr       text,
  tp_rubr        text,
  cod_inc_cp     text,
  triagem        text check (triagem in
                   ('PRIORITARIA','CONDICIONAL','EXCLUIR','REVISAR')),
  triagem_manual boolean not null default false,  -- marcação manual prevalece
  atualizado_em  timestamptz not null default now(),
  unique (ide_tab_rubr, cod_rubr, ini_valid)
);

create table if not exists eventos_esocial (
  id            uuid primary key default gen_random_uuid(),
  lote_id       uuid references lotes_importacao(id),
  tipo_evento   text not null,              -- S-1010/S-1200/S-2299/S-2399/S-3000/S-5001/S-5011
  protocolo     text not null,              -- nrRecibo ou nrRecArqBase (S-5001)
  competencia   text,                       -- AAAA-MM ou AAAA-13
  cpf_hash      text,                       -- chave de cruzamento
  cpf_mascarado text,                       -- exibição padrão
  vigente       boolean not null default true,
  substitui_protocolo text,                 -- cadeia de retificação/exclusão
  processado_em timestamptz not null default now(),
  unique (tipo_evento, protocolo)
);
create index if not exists ix_eventos_competencia
  on eventos_esocial (competencia) where vigente;
create index if not exists ix_eventos_cpf
  on eventos_esocial (cpf_hash, competencia) where vigente;

create table if not exists itens_movimento (
  id              uuid primary key default gen_random_uuid(),
  evento_id       uuid not null references eventos_esocial(id) on delete cascade,
  competencia     text not null,            -- perRef do demonstrativo
  cpf_hash        text not null,
  cpf_mascarado   text,
  ide_tab_rubr    text,
  cod_rubr        text,
  ini_valid_rubr  text,  -- completa a chave S-1010, sem duplicar versão
  cod_inc_cp      text,
  valor_verba     numeric(14,2) not null default 0,
  valor_tributado numeric(14,2) not null default 0
);
create index if not exists ix_itens_cpf_comp
  on itens_movimento (cpf_hash, competencia);
create index if not exists ix_itens_rubrica_comp
  on itens_movimento (ide_tab_rubr, cod_rubr, competencia);

create table if not exists bases_s5001_tpvalor (
  id          uuid primary key default gen_random_uuid(),
  evento_id   uuid not null references eventos_esocial(id) on delete cascade,
  competencia text not null,
  cpf_hash    text not null,
  tp_valor    integer not null,
  valor       numeric(14,2) not null default 0,
  conhecido   boolean not null default true,  -- false gera alerta (ex.: 33)
  unique (evento_id, tp_valor)
);
create index if not exists ix_bases_cpf_comp
  on bases_s5001_tpvalor (cpf_hash, competencia);

create table if not exists fechamentos_s5011 (
  id             uuid primary key default gen_random_uuid(),
  evento_id      uuid not null references eventos_esocial(id) on delete cascade,
  competencia    text not null,
  base_patronal  numeric(14,2),
  patronal_total numeric(14,2),
  rat_ajustado   numeric(14,2),
  terceiros      numeric(14,2),
  vr_sal_mat     numeric(14,2),
  vr_sal_pat     numeric(14,2),             -- 2027; alerta se surgir
  darf           numeric(14,2),
  vigente        boolean not null default true,
  processado_em  timestamptz not null default now()
);
-- Último fechamento vence: um único vigente por competência, nunca somar.
create unique index if not exists ux_s5011_vigente
  on fechamentos_s5011 (competencia) where vigente;

create table if not exists alertas_importacao (
  id         uuid primary key default gen_random_uuid(),
  lote_id    uuid references lotes_importacao(id),
  tipo       text not null,   -- tpvalor_desconhecido/rubrica_sem_cadastro/...
  detalhe    text,
  resolvido  boolean not null default false,
  criado_em  timestamptz not null default now()
);
create index if not exists ix_alertas_abertos
  on alertas_importacao (lote_id) where not resolvido;

-- Views por módulo: o front busca só ao clicar no card (lazy, como as abas).
create or replace view vw_conferencia_s5001 as
with analitica as (
  select i.competencia, i.cpf_hash, max(i.cpf_mascarado) as cpf_mascarado,
         sum(i.valor_verba) as valor_verba,
         sum(i.valor_tributado) filter
           (where i.cod_inc_cp in ('11','12','13','14','21','22'))
           as base_inss_analitica
  from itens_movimento i
  join eventos_esocial e on e.id = i.evento_id and e.vigente
  group by i.competencia, i.cpf_hash
),
s5001 as (
  select b.competencia, b.cpf_hash,
         sum(b.valor) filter (where b.tp_valor between 11 and 14)
           as base_inss_s5001,
         sum(b.valor) filter (where b.tp_valor between 21 and 24)
           as inss_segurado_s5001
  from bases_s5001_tpvalor b
  join eventos_esocial e on e.id = b.evento_id and e.vigente
  group by b.competencia, b.cpf_hash
)
select coalesce(a.competencia, s.competencia) as competencia,
       a.cpf_mascarado,
       coalesce(a.valor_verba, 0)          as valor_verba,
       coalesce(a.base_inss_analitica, 0)  as base_inss_analitica,
       coalesce(s.base_inss_s5001, 0)      as base_inss_s5001,
       coalesce(a.base_inss_analitica, 0)
         - coalesce(s.base_inss_s5001, 0)  as diferenca,
       coalesce(s.inss_segurado_s5001, 0)  as inss_segurado_s5001
from analitica a
full join s5001 s
  on s.competencia = a.competencia and s.cpf_hash = a.cpf_hash;

create or replace view vw_conferencia_s5011 as
select f.competencia, f.base_patronal, f.patronal_total, f.rat_ajustado,
       f.terceiros, f.vr_sal_mat, f.vr_sal_pat, f.darf, f.vigente
from fechamentos_s5011 f
join eventos_esocial e on e.id = f.evento_id and e.vigente;

-- Crédito provado: match 1% + candidata sem maternidade (21/22 fora).
-- Join interno por cpf_hash; a view expõe só a máscara.
create or replace view vw_cpfs_match as
with analitica as (
  select i.competencia, i.cpf_hash, max(i.cpf_mascarado) as cpf_mascarado,
         sum(i.valor_verba) as valor_verba,
         sum(i.valor_tributado) filter
           (where i.cod_inc_cp in ('11','12','13','14','21','22'))
           as base_inss_analitica
  from itens_movimento i
  join eventos_esocial e on e.id = i.evento_id and e.vigente
  group by i.competencia, i.cpf_hash
),
s5001 as (
  select b.competencia, b.cpf_hash,
         sum(b.valor) filter (where b.tp_valor between 11 and 14)
           as base_inss_s5001
  from bases_s5001_tpvalor b
  join eventos_esocial e on e.id = b.evento_id and e.vigente
  group by b.competencia, b.cpf_hash
),
candidata as (
  select i.competencia, i.cpf_hash,
         sum(i.valor_tributado) as base_candidata_credito
  from itens_movimento i
  join eventos_esocial e on e.id = i.evento_id and e.vigente
  join rubricas_s1010 r
    on r.ide_tab_rubr = i.ide_tab_rubr and r.cod_rubr = i.cod_rubr
   and r.ini_valid = i.ini_valid_rubr
  where r.triagem in ('PRIORITARIA','CONDICIONAL')
    and i.cod_inc_cp in ('11','12','13','14')
  group by i.competencia, i.cpf_hash
)
select a.competencia, a.cpf_mascarado, a.valor_verba,
       a.base_inss_analitica as base_efetivamente_tributada,
       s.base_inss_s5001,
       a.base_inss_analitica - s.base_inss_s5001 as diferenca,
       c.base_candidata_credito,
       round(c.base_candidata_credito * 0.21, 2) as credito_potencial_cpf
from analitica a
join s5001 s
  on s.competencia = a.competencia and s.cpf_hash = a.cpf_hash
join candidata c
  on c.competencia = a.competencia and c.cpf_hash = a.cpf_hash
where c.base_candidata_credito > 0
  and s.base_inss_s5001 > 0
  and abs(a.base_inss_analitica - s.base_inss_s5001)
      <= s.base_inss_s5001 * 0.01;

alter table lotes_importacao    enable row level security;
alter table rubricas_s1010      enable row level security;
alter table eventos_esocial     enable row level security;
alter table itens_movimento     enable row level security;
alter table bases_s5001_tpvalor enable row level security;
alter table fechamentos_s5011   enable row level security;
alter table alertas_importacao  enable row level security;
-- Sem policies públicas na etapa 1. Login/RLS por papel: etapa seguinte.
