-- ============================================================================
-- CLICKSAÚDE — SCHEMA, ÍNDICES, AUDITORIA E POLÍTICAS RLS (POSTGRESQL / SUPABASE)
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'attendant' check (role in ('admin', 'attendant')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(trim(full_name)) >= 2),
  phone text not null check (char_length(trim(phone)) >= 10),
  need_option text not null check (
    need_option in (
      'Quero informações sobre consultas.',
      'Quero iniciar uma consulta.',
      'Tenho dúvidas sobre os serviços.',
      'Preciso de ajuda com um atendimento existente.',
      'Outro assunto.'
    )
  ),
  preferred_channel text not null check (
    preferred_channel in ('WhatsApp', 'Atendimento pelo site', 'Tanto faz')
  ),
  source_channel text not null default 'web_form' check (
    source_channel in ('web_form', 'traditional_form', 'web_chat', 'whatsapp')
  ),
  origin_page text not null default '/',
  form_mode text not null default 'stepped' check (form_mode in ('stepped', 'traditional', 'chat')),
  status text not null default 'Novo contato' check (
    status in (
      'Novo contato',
      'Aguardando atendimento',
      'Em atendimento',
      'Respondido',
      'Encerrado'
    )
  ),
  lgpd_consent boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  visitor_name text,
  visitor_phone text,
  channel text not null default 'site' check (channel in ('site', 'whatsapp')),
  origin text not null default '/',
  status text not null default 'Novo contato' check (
    status in (
      'Novo contato',
      'Aguardando atendimento',
      'Em atendimento',
      'Respondido',
      'Encerrado'
    )
  ),
  is_new boolean not null default true,
  last_message text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('visitor', 'assistant', 'staff', 'system')),
  sender_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.contact_preferences (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  channel text not null check (channel in ('WhatsApp', 'Atendimento pelo site', 'Tanto faz')),
  whatsapp_opted_in boolean not null default false,
  consent_timestamp timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_leads_created_at on public.leads (created_at desc);
create index if not exists idx_leads_status on public.leads (status);
create index if not exists idx_leads_phone on public.leads (phone);
create index if not exists idx_conversations_last_msg on public.conversations (last_message_at desc);
create index if not exists idx_conversations_status on public.conversations (status);
create index if not exists idx_messages_conversation_created on public.messages (conversation_id, created_at asc);
create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_leads_updated_at on public.leads;
create trigger trg_leads_updated_at
before update on public.leads
for each row execute function public.set_updated_at();

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
before update on public.conversations
for each row execute function public.set_updated_at();

create or replace function public.sync_conversation_last_message()
returns trigger
language plpgsql
as $$
begin
  update public.conversations
  set
    last_message = left(new.body, 240),
    last_message_at = new.created_at,
    updated_at = now()
  where id = new.conversation_id;
  return new;
end;
$$;

drop trigger if exists trg_messages_sync_conversation on public.messages;
create trigger trg_messages_sync_conversation
after insert on public.messages
for each row execute function public.sync_conversation_last_message();

create or replace function public.is_authorized_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.active = true
      and p.role in ('admin', 'attendant')
  );
$$;

alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.contact_preferences enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "profiles_select_own_or_staff" on public.profiles;
create policy "profiles_select_own_or_staff"
on public.profiles for select
to authenticated
using (id = auth.uid() or public.is_authorized_staff());

drop policy if exists "leads_public_insert" on public.leads;
create policy "leads_public_insert"
on public.leads for insert
to anon, authenticated
with check (
  status = 'Novo contato'
  and lgpd_consent = true
  and char_length(trim(full_name)) >= 2
  and char_length(trim(phone)) >= 10
);

drop policy if exists "leads_staff_select" on public.leads;
create policy "leads_staff_select"
on public.leads for select
to authenticated
using (public.is_authorized_staff());

drop policy if exists "leads_staff_update" on public.leads;
create policy "leads_staff_update"
on public.leads for update
to authenticated
using (public.is_authorized_staff())
with check (public.is_authorized_staff());

drop policy if exists "conversations_public_insert" on public.conversations;
create policy "conversations_public_insert"
on public.conversations for insert
to anon, authenticated
with check (status = 'Novo contato');

drop policy if exists "conversations_staff_select" on public.conversations;
create policy "conversations_staff_select"
on public.conversations for select
to authenticated
using (public.is_authorized_staff());

drop policy if exists "conversations_staff_update" on public.conversations;
create policy "conversations_staff_update"
on public.conversations for update
to authenticated
using (public.is_authorized_staff())
with check (public.is_authorized_staff());

drop policy if exists "messages_public_insert" on public.messages;
create policy "messages_public_insert"
on public.messages for insert
to anon, authenticated
with check (sender_type in ('visitor', 'assistant'));

drop policy if exists "messages_staff_select" on public.messages;
create policy "messages_staff_select"
on public.messages for select
to authenticated
using (public.is_authorized_staff());

drop policy if exists "messages_staff_insert" on public.messages;
create policy "messages_staff_insert"
on public.messages for insert
to authenticated
with check (public.is_authorized_staff());

drop policy if exists "contact_prefs_public_insert" on public.contact_preferences;
create policy "contact_prefs_public_insert"
on public.contact_preferences for insert
to anon, authenticated
with check (true);

drop policy if exists "contact_prefs_staff_select" on public.contact_preferences;
create policy "contact_prefs_staff_select"
on public.contact_preferences for select
to authenticated
using (public.is_authorized_staff());

drop policy if exists "audit_logs_staff_select" on public.audit_logs;
create policy "audit_logs_staff_select"
on public.audit_logs for select
to authenticated
using (public.is_authorized_staff());

drop policy if exists "audit_logs_staff_insert" on public.audit_logs;
create policy "audit_logs_staff_insert"
on public.audit_logs for insert
to authenticated
with check (public.is_authorized_staff());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.leads;
    alter publication supabase_realtime add table public.conversations;
    alter publication supabase_realtime add table public.messages;
  end if;
exception when others then
  null;
end;
$$;
