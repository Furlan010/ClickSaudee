-- CLICKSAÚDE | Supabase PostgreSQL
-- Execute no SQL Editor do projeto Supabase.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  phone text not null check (char_length(phone) between 10 and 30),
  email text,
  need text not null check (char_length(need) between 2 and 240),
  contact_preference text not null check (contact_preference in ('WhatsApp','Atendimento pelo site','Tanto faz')),
  source text not null default 'site',
  status text not null default 'novo' check (status in ('novo','aguardando','em_atendimento','respondido','encerrado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  visitor_name text,
  visitor_phone text,
  channel text not null default 'site' check (channel in ('site','whatsapp')),
  status text not null default 'novo' check (status in ('novo','aguardando','em_atendimento','respondido','encerrado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('visitor','staff')),
  content text not null check (char_length(content) between 1 and 1500),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists leads_created_at_idx on public.leads(created_at desc);
create index if not exists leads_status_idx on public.leads(status);
create index if not exists conversations_created_at_idx on public.conversations(created_at desc);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at);

create or replace function public.is_clicksaude_admin()
returns boolean language sql stable security definer
set search_path = public
as $$ select exists(select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true); $$;

alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "admin read own profile" on public.profiles;
create policy "admin read own profile" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists "public create leads" on public.leads;
create policy "public create leads" on public.leads for insert to anon, authenticated with check (status = 'novo');
drop policy if exists "admin manage leads" on public.leads;
create policy "admin manage leads" on public.leads for all to authenticated using (public.is_clicksaude_admin()) with check (public.is_clicksaude_admin());

drop policy if exists "public create conversations" on public.conversations;
create policy "public create conversations" on public.conversations for insert to anon, authenticated with check (status = 'novo');
drop policy if exists "admin manage conversations" on public.conversations;
create policy "admin manage conversations" on public.conversations for all to authenticated using (public.is_clicksaude_admin()) with check (public.is_clicksaude_admin());

drop policy if exists "public create visitor messages" on public.messages;
create policy "public create visitor messages" on public.messages for insert to anon, authenticated
with check (sender_type = 'visitor');
drop policy if exists "admin read and reply messages" on public.messages;
create policy "admin read and reply messages" on public.messages for all to authenticated
using (public.is_clicksaude_admin()) with check (public.is_clicksaude_admin());

drop policy if exists "admin audit logs" on public.audit_logs;
create policy "admin audit logs" on public.audit_logs for all to authenticated
using (public.is_clicksaude_admin()) with check (public.is_clicksaude_admin());


-- RPCs públicas: gravam e retornam apenas o identificador da conversa criada.
-- Assim não é necessário liberar leitura pública da tabela de leads.
create or replace function public.create_lead_request(
  p_name text, p_phone text, p_email text, p_need text,
  p_preference text, p_source text default 'site'
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_lead uuid; v_conversation uuid;
begin
  if length(trim(coalesce(p_name,''))) < 2 or length(regexp_replace(coalesce(p_phone,''), '\D','','g')) < 10 then
    raise exception 'Informe nome e telefone válidos';
  end if;
  if p_preference not in ('WhatsApp','Atendimento pelo site','Tanto faz') then
    raise exception 'Preferência de contato inválida';
  end if;
  insert into public.leads(name,phone,email,need,contact_preference,source,status)
  values (trim(p_name),trim(p_phone),nullif(trim(p_email),''),trim(p_need),p_preference,coalesce(p_source,'site'),'novo')
  returning id into v_lead;
  insert into public.conversations(lead_id,visitor_name,visitor_phone,channel,status)
  values(v_lead,trim(p_name),trim(p_phone),'site','novo') returning id into v_conversation;
  return v_conversation;
end; $$;

create or replace function public.create_chat_conversation(p_name text default null, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
  insert into public.conversations(visitor_name,visitor_phone,channel,status)
  values(nullif(trim(coalesce(p_name,'')),''),nullif(trim(coalesce(p_phone,'')),''),'site','novo')
  returning id into v_id;
  return v_id;
end; $$;

revoke all on function public.create_lead_request(text,text,text,text,text,text) from public;
grant execute on function public.create_lead_request(text,text,text,text,text,text) to anon, authenticated;
revoke all on function public.create_chat_conversation(text,text) from public;
grant execute on function public.create_chat_conversation(text,text) to anon, authenticated;

-- Habilite Realtime para leads e conversations no Dashboard > Database > Replication.
-- Crie o usuário em Authentication > Users e então promova-o manualmente:
-- insert into public.profiles (id, display_name, is_admin)
-- select id, 'Administrador ClickSaúde', true
-- from auth.users where email = 'SEU_EMAIL_ADMIN';
