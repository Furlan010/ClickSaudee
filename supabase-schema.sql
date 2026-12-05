-- ClickSaúde | Schema inicial para Supabase (PostgreSQL)
-- Execute no SQL Editor do projeto. Não armazene sintomas, diagnósticos,
-- alergias, medicamentos ou prontuário nestas tabelas comerciais.

create extension if not exists pgcrypto;

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{10,13}$'),
  email text null check (email is null or char_length(email) <= 254),
  request_type text not null check (char_length(request_type) between 2 and 120),
  contact_preference text not null default 'Tanto faz' check (contact_preference in ('WhatsApp','Atendimento pelo site','Tanto faz')),
  source text not null default 'site' check (char_length(source) <= 80),
  status text not null default 'novo' check (status in ('novo','aguardando_atendimento','em_atendimento','respondido','encerrado')),
  consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  visitor_name text null check (visitor_name is null or char_length(visitor_name) <= 120),
  visitor_phone text null check (visitor_phone is null or visitor_phone ~ '^[0-9]{10,13}$'),
  channel text not null default 'site' check (channel in ('site','whatsapp')),
  source text not null default 'site' check (char_length(source) <= 120),
  status text not null default 'novo' check (status in ('novo','aguardando_atendimento','em_atendimento','respondido','encerrado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender text not null check (sender in ('visitor','assistant','team')),
  content text not null check (char_length(content) between 1 and 1200),
  created_at timestamptz not null default now()
);

create table if not exists public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  event_type text not null check (char_length(event_type) <= 80),
  content text not null check (char_length(content) between 1 and 1200),
  created_at timestamptz not null default now()
);

create index if not exists leads_created_at_idx on public.leads(created_at desc);
create index if not exists leads_status_idx on public.leads(status);
create index if not exists leads_phone_idx on public.leads(phone);
create index if not exists conversations_created_at_idx on public.conversations(created_at desc);
create index if not exists conversations_status_idx on public.conversations(status);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at);
create index if not exists lead_events_lead_created_idx on public.lead_events(lead_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists leads_set_updated_at on public.leads;
create trigger leads_set_updated_at before update on public.leads for each row execute function public.set_updated_at();
drop trigger if exists conversations_set_updated_at on public.conversations;
create trigger conversations_set_updated_at before update on public.conversations for each row execute function public.set_updated_at();

alter table public.leads enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.lead_events enable row level security;

-- Visitantes podem criar apenas contatos e conversas. Somente equipe com
-- app_metadata.role=admin pode ler ou alterar dados operacionais.
drop policy if exists leads_public_insert on public.leads;
create policy leads_public_insert on public.leads for insert to anon, authenticated
with check (status = 'novo' and source in ('site','smartflow','formulario_tradicional') and consent_at <= now() and consent_at > now() - interval '10 minutes');
drop policy if exists leads_admin_all on public.leads;
create policy leads_admin_all on public.leads for all to authenticated
using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

drop policy if exists conversations_public_insert on public.conversations;
create policy conversations_public_insert on public.conversations for insert to anon, authenticated
with check (status = 'novo' and channel in ('site','whatsapp'));
drop policy if exists conversations_admin_all on public.conversations;
create policy conversations_admin_all on public.conversations for all to authenticated
using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

drop policy if exists messages_public_insert on public.messages;
create policy messages_public_insert on public.messages for insert to anon, authenticated
with check (sender in ('visitor','assistant') and exists (
  select 1 from public.conversations c where c.id = conversation_id and c.status <> 'encerrado'
));
drop policy if exists messages_admin_all on public.messages;
create policy messages_admin_all on public.messages for all to authenticated
using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

drop policy if exists lead_events_admin_all on public.lead_events;
create policy lead_events_admin_all on public.lead_events for all to authenticated
using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

-- Privilégios mínimos para Data API; RLS continua sendo a barreira por linha.
grant usage on schema public to anon, authenticated;
grant insert on public.leads, public.conversations, public.messages to anon, authenticated;
grant select, update, insert, delete on public.leads, public.conversations, public.messages, public.lead_events to authenticated;

-- Ative Realtime para leads, conversations e messages no painel Supabase.
-- Depois de criar o usuário da equipe em Authentication, promova-o manualmente:
-- update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data,'{}'::jsonb) || '{"role":"admin"}'::jsonb where email = 'EMAIL_DA_EQUIPE';
-- O usuário deve sair e entrar novamente para receber o claim atualizado.

-- Publicação Realtime para atualização do painel (idempotente).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='leads') then alter publication supabase_realtime add table public.leads; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='conversations') then alter publication supabase_realtime add table public.conversations; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then alter publication supabase_realtime add table public.messages; end if;
end $$;
