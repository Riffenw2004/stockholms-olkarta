-- KEEPER core schema.
--
-- Rules that hold for every table here:
--   * Every row has exactly one owner (user_id) and row level security is on.
--   * Links between rows are composite foreign keys that include user_id, so a
--     row can never point at something another person owns.
--   * Dates people read off a receipt are `date`, never timestamps. A return
--     deadline is a calendar day and has no time zone.

create type public.purchase_category as enum
  ('clothing', 'electronics', 'home', 'travel', 'fitness', 'vehicles', 'other');
create type public.document_category as enum
  ('receipt', 'invoice', 'warranty', 'travel', 'insurance', 'manual', 'other');
create type public.return_progress as enum
  ('not_started', 'initiated', 'shipped', 'refund_pending', 'refunded');
create type public.billing_cycle as enum ('weekly', 'monthly', 'yearly');
create type public.subscription_category as enum
  ('streaming', 'music', 'software', 'storage', 'fitness', 'news', 'gaming', 'insurance', 'other');
create type public.entry_source as enum ('manual', 'scan');

create domain public.currency_code as text check (value ~ '^[A-Z]{3}$');

create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Profile and reminder preferences ------------------------------------------

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  currency public.currency_code not null default 'SEK',
  remind_return_days smallint not null default 7 check (remind_return_days between 1 and 60),
  remind_warranty_days smallint not null default 30 check (remind_warranty_days between 1 and 180),
  remind_payment_days smallint not null default 3 check (remind_payment_days between 0 and 30),
  remind_document_days smallint not null default 30 check (remind_document_days between 1 and 180),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Archive -------------------------------------------------------------------

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  category public.document_category not null default 'other',
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  expires_on date,
  notes text not null default '' check (char_length(notes) <= 4000),
  purchase_id uuid,
  warranty_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- The file has to live in its owner's folder.
  check (storage_path like user_id::text || '/%')
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_name text not null check (char_length(product_name) between 1 and 200),
  category public.purchase_category not null default 'other',
  store text not null default '' check (char_length(store) <= 120),
  price numeric(12, 2) not null check (price >= 0),
  currency public.currency_code not null,
  purchase_date date not null,
  -- Only ever a date the owner typed or explicitly accepted.
  return_deadline date,
  vat_amount numeric(12, 2) check (vat_amount >= 0),
  receipt_reference text not null default '' check (char_length(receipt_reference) <= 120),
  -- Several purchases can come from one receipt.
  receipt_id uuid,
  image_path text,
  notes text not null default '' check (char_length(notes) <= 4000),
  source public.entry_source not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (receipt_id, user_id) references public.documents (id, user_id)
    on delete set null (receipt_id),
  check (image_path is null or image_path like user_id::text || '/%'),
  check (return_deadline is null or return_deadline >= purchase_date)
);

create table public.returns (
  purchase_id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  progress public.return_progress not null default 'not_started',
  instructions text not null default '' check (char_length(instructions) <= 4000),
  carrier text not null default '' check (char_length(carrier) <= 120),
  tracking_number text not null default '' check (char_length(tracking_number) <= 120),
  refund_amount numeric(12, 2) check (refund_amount >= 0),
  refunded_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (purchase_id, user_id) references public.purchases (id, user_id) on delete cascade
);

create table public.warranties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  purchase_id uuid,
  product_name text not null check (char_length(product_name) between 1 and 200),
  manufacturer text not null default '' check (char_length(manufacturer) <= 120),
  starts_on date not null,
  duration_months smallint check (duration_months between 1 and 600),
  expires_on date not null,
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (purchase_id, user_id) references public.purchases (id, user_id) on delete cascade,
  check (expires_on >= starts_on)
);

alter table public.documents
  add foreign key (purchase_id, user_id) references public.purchases (id, user_id)
    on delete set null (purchase_id),
  add foreign key (warranty_id, user_id) references public.warranties (id, user_id)
    on delete set null (warranty_id);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  category public.subscription_category not null default 'other',
  price numeric(12, 2) not null check (price >= 0),
  currency public.currency_code not null,
  billing_cycle public.billing_cycle not null default 'monthly',
  -- Any real payment date. Later payments are worked out from it.
  next_payment_date date not null,
  trial_ends_on date,
  cancelled_on date,
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Notifications are worked out from the data above. Only "read" is stored.
create table public.notification_reads (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) <= 200),
  read_at timestamptz not null default now(),
  primary key (user_id, key)
);

create index on public.documents (user_id, created_at desc);
create index on public.documents (purchase_id, user_id);
create index on public.documents (warranty_id, user_id);
create index on public.purchases (user_id, purchase_date desc);
create index on public.purchases (receipt_id, user_id);
create index on public.warranties (user_id, expires_on);
create index on public.warranties (purchase_id, user_id);
create index on public.returns (user_id);
create index on public.subscriptions (user_id);

-- Row level security: owners only, signed in only ----------------------------

do $$
declare t text;
begin
  foreach t in array array['profiles', 'documents', 'purchases', 'returns',
                           'warranties', 'subscriptions', 'notification_reads'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy "Owner only" on public.%I for all to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    if t <> 'notification_reads' then
      execute format('create trigger touch before update on public.%I
        for each row execute function public.touch_updated_at()', t);
    end if;
  end loop;
end $$;

-- Daily AI allowance ---------------------------------------------------------
-- Nobody can read or change this table directly; the function below is the only way in.

create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('scan', 'ask')),
  day date not null default current_date,
  count integer not null default 0,
  primary key (user_id, kind, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant all on public.ai_usage to service_role;

-- Takes one from today's allowance. False means it is used up.
create function public.use_ai_allowance(p_user uuid, p_kind text, p_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  insert into public.ai_usage as u (user_id, kind, count) values (p_user, p_kind, 1)
  on conflict (user_id, kind, day) do update set count = u.count + 1 where u.count < p_limit
  returning count into used;
  return used is not null and used <= p_limit;
end $$;
revoke execute on function public.use_ai_allowance(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.use_ai_allowance(uuid, text, integer) to service_role;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Private file storage: <user id>/<anything> ----------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vault', 'vault', false, 20971520, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp'
]);

create policy "Vault: read own" on storage.objects for select to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Vault: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Vault: change own" on storage.objects for update to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Vault: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'vault' and (storage.foldername(name))[1] = (select auth.uid())::text);
