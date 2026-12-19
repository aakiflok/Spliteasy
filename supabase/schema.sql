-- =====================================================================
-- SplitEasy (Splitwise-style) — Supabase schema
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
--
-- Identity model: every person is identified by their mobile number in
-- E.164 format (e.g. +14165551234). People can be added to groups and
-- expenses BEFORE they sign up; when they later log in with that number
-- (SMS OTP), they automatically see everything they're part of.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users on delete cascade,
  phone      text unique not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  name       text not null default '',
  currency   text not null default 'CAD',
  created_at timestamptz not null default now()
);

-- Private address book: names *you* use for phone numbers.
create table if not exists public.contacts (
  owner_id   uuid not null references auth.users on delete cascade default auth.uid(),
  phone      text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  name       text not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, phone)
);

create table if not exists public.groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  kind       text not null default 'other' check (kind in ('trip','home','couple','other')),
  currency   text not null default 'CAD',
  simplify_debts boolean not null default true, -- suggest fewest payments (Splitwise "Simplify group debts")
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.groups add column if not exists simplify_debts boolean not null default true;

create table if not exists public.group_members (
  group_id  uuid not null references public.groups on delete cascade,
  phone     text not null check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  name      text not null,
  added_by  uuid references auth.users on delete set null default auth.uid(),
  joined_at timestamptz not null default now(),
  primary key (group_id, phone)
);
create index if not exists group_members_phone_idx on public.group_members (phone);

create table if not exists public.expenses (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid references public.groups on delete cascade, -- null = friend expense
  description   text not null check (length(trim(description)) > 0),
  amount        numeric(12,2) not null check (amount > 0),
  currency      text not null default 'CAD',
  paid_by       text not null,               -- phone of payer
  split_type    text not null default 'equal' check (split_type in ('equal','exact','percent','shares')),
  category      text not null default 'general',
  is_settlement boolean not null default false,
  spent_on      date not null default current_date,
  notes         text,
  created_by    uuid references auth.users on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists expenses_group_idx on public.expenses (group_id);
create index if not exists expenses_paid_by_idx on public.expenses (paid_by);

create table if not exists public.expense_splits (
  expense_id uuid not null references public.expenses on delete cascade,
  phone      text not null,
  share      numeric(12,2) not null check (share >= 0), -- amount this person owes
  primary key (expense_id, phone)
);
create index if not exists expense_splits_phone_idx on public.expense_splits (phone);

create table if not exists public.expense_items (
  id         uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses on delete cascade,
  position   int  not null default 0,
  name       text not null check (length(trim(name)) > 0),
  amount     numeric(12,2) not null,            -- may be negative (discounts)
  category   text not null default 'general'
);
create index if not exists expense_items_expense_idx on public.expense_items (expense_id);

-- ---------------------------------------------------------------------
-- Helper functions (security definer so policies don't recurse).
-- They live in the `private` schema, which PostgREST does not expose, so they
-- can't be called as /rest/v1/rpc/... — only RLS policies and the RPCs use them.
-- ---------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.my_phone()
returns text language sql stable security definer set search_path = '' as $$
  select case
           when u.phone is null or u.phone = '' then null
           when left(u.phone, 1) = '+' then u.phone
           else '+' || u.phone
         end
  from auth.users u where u.id = auth.uid()
$$;

create or replace function private.is_group_member(gid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = gid and m.phone = private.my_phone()
  )
$$;

create or replace function private.can_see_expense(eid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.expenses e
    where e.id = eid and (
      (e.group_id is not null and private.is_group_member(e.group_id))
      or e.paid_by = private.my_phone()
      or exists (select 1 from public.expense_splits s
                 where s.expense_id = e.id and s.phone = private.my_phone())
    )
  )
$$;

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.contacts       enable row level security;
alter table public.groups         enable row level security;
alter table public.group_members  enable row level security;
alter table public.expenses       enable row level security;
alter table public.expense_splits enable row level security;

drop policy if exists "own profile read"   on public.profiles;
drop policy if exists "own profile insert" on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "own profile read"   on public.profiles for select using (id = auth.uid());
create policy "own profile insert" on public.profiles for insert with check (id = auth.uid() and phone = private.my_phone());
create policy "own profile update" on public.profiles for update using (id = auth.uid()) with check (phone = private.my_phone());

drop policy if exists "own contacts" on public.contacts;
create policy "own contacts" on public.contacts for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "members read group"   on public.groups;
drop policy if exists "members update group" on public.groups;
drop policy if exists "creator deletes group" on public.groups;
create policy "members read group"    on public.groups for select using (private.is_group_member(id));
create policy "members update group"  on public.groups for update using (private.is_group_member(id));
create policy "creator deletes group" on public.groups for delete using (created_by = auth.uid());
-- groups are inserted through create_group() only

drop policy if exists "members read members"   on public.group_members;
drop policy if exists "members add members"    on public.group_members;
drop policy if exists "members update members" on public.group_members;
drop policy if exists "members remove members" on public.group_members;
create policy "members read members"   on public.group_members for select using (private.is_group_member(group_id));
create policy "members add members"    on public.group_members for insert with check (private.is_group_member(group_id));
create policy "members update members" on public.group_members for update using (private.is_group_member(group_id));
create policy "members remove members" on public.group_members for delete using (private.is_group_member(group_id));

drop policy if exists "involved read expense"   on public.expenses;
drop policy if exists "involved delete expense" on public.expenses;
create policy "involved read expense"   on public.expenses for select using (private.can_see_expense(id));
create policy "involved delete expense" on public.expenses for delete using (private.can_see_expense(id));
-- expenses are inserted/updated through save_expense() only

drop policy if exists "involved read splits" on public.expense_splits;
create policy "involved read splits" on public.expense_splits for select using (private.can_see_expense(expense_id));

alter table public.expense_items enable row level security;
drop policy if exists "involved read items" on public.expense_items;
create policy "involved read items" on public.expense_items for select using (private.can_see_expense(expense_id));
-- items are written through save_expense() only

-- ---------------------------------------------------------------------
-- Web push notifications: who is subscribed, the server's keys, and the hooks that fire them.
-- ---------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;

create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "own subscriptions read"   on public.push_subscriptions;
drop policy if exists "own subscriptions delete" on public.push_subscriptions;
create policy "own subscriptions read"   on public.push_subscriptions for select using (user_id = auth.uid());
create policy "own subscriptions delete" on public.push_subscriptions for delete using (user_id = auth.uid());
-- subscriptions are written through register_push() only

-- Server-only settings (the push signing key and the secret the database uses to call the push function).
-- RLS is on with no policies and no grants, so only the service role / database owner can read it.
create table if not exists public.push_config (
  id             int primary key default 1 check (id = 1),
  vapid_public   text,
  vapid_private  text,
  webhook_secret text not null default encode(extensions.gen_random_bytes(24), 'hex')
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;
insert into public.push_config (id) values (1) on conflict do nothing;

create or replace function public.register_push(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 2000 then raise exception 'Bad endpoint'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
revoke all on function public.register_push(text, text, text) from public, anon;
grant execute on function public.register_push(text, text, text) to authenticated;

-- Tells the push function something happened. It never blocks or breaks the save if sending fails.
create or replace function private.push_notify(p_kind text, p_expense uuid, p_actor text, p_group uuid default null, p_member text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare secret text;
begin
  select webhook_secret into secret from public.push_config where id = 1;
  perform net.http_post(
    url := 'https://mlikowhvvrgwbvwojtdq.supabase.co/functions/v1/push',
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', secret),
    body := jsonb_build_object('kind', p_kind, 'expense_id', p_expense, 'actor', p_actor, 'group_id', p_group, 'member', p_member),
    timeout_milliseconds := 5000
  );
exception when others then null;
end $$;
revoke all on function private.push_notify(text, uuid, text, uuid, text) from public, anon, authenticated;

create or replace function private.on_member_added() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor text;
begin
  select phone into actor from public.profiles where id = new.added_by;
  if actor is not null and actor <> new.phone then
    perform private.push_notify('group', null, actor, new.group_id, new.phone);
  end if;
  return new;
end $$;
revoke all on function private.on_member_added() from public, anon, authenticated;
drop trigger if exists group_member_added on public.group_members;
create trigger group_member_added after insert on public.group_members
  for each row execute function private.on_member_added();

-- save_expense now notifies the people involved.

-- ---------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------
create or replace function public.create_group(
  p_name text, p_kind text, p_currency text, p_members jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me   text := private.my_phone();
  gid  uuid;
  myname text;
  m    jsonb;
begin
  if me is null then raise exception 'Not signed in with a phone number'; end if;
  select coalesce(nullif(name, ''), 'Me') into myname from public.profiles where id = auth.uid();

  insert into public.groups (name, kind, currency, created_by)
  values (trim(p_name), coalesce(p_kind, 'other'), coalesce(p_currency, 'CAD'), auth.uid())
  returning id into gid;

  insert into public.group_members (group_id, phone, name, added_by)
  values (gid, me, coalesce(myname, 'Me'), auth.uid());

  for m in select * from jsonb_array_elements(coalesce(p_members, '[]'::jsonb)) loop
    insert into public.group_members (group_id, phone, name, added_by)
    values (gid, m->>'phone', coalesce(nullif(trim(m->>'name'), ''), m->>'phone'), auth.uid())
    on conflict do nothing;
  end loop;
  return gid;
end $$;

create or replace function public.save_expense(
  p_id uuid, p_group_id uuid, p_description text, p_amount numeric,
  p_currency text, p_paid_by text, p_split_type text, p_category text,
  p_spent_on date, p_notes text, p_is_settlement boolean, p_splits jsonb,
  p_items jsonb default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me    text := private.my_phone();
  eid   uuid := p_id;
  total numeric;
  s     jsonb;
  it    jsonb;
  pos   int := 0;
  bad   text;
begin
  if me is null then raise exception 'Not signed in with a phone number'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than 0'; end if;
  if jsonb_array_length(coalesce(p_splits, '[]'::jsonb)) = 0 then raise exception 'Add at least one person to split with'; end if;

  select coalesce(sum((x->>'share')::numeric), 0) into total from jsonb_array_elements(p_splits) x;
  if abs(total - p_amount) > 0.01 then
    raise exception 'Split total (%) does not match amount (%)', total, p_amount;
  end if;

  if p_group_id is not null then
    if not private.is_group_member(p_group_id) then raise exception 'You are not in this group'; end if;
    select ph into bad from (
      select p_paid_by as ph union select x->>'phone' from jsonb_array_elements(p_splits) x
    ) q where not exists (select 1 from public.group_members m where m.group_id = p_group_id and m.phone = q.ph) limit 1;
    if bad is not null then raise exception '% is not a member of this group', bad; end if;
  else
    if p_paid_by <> me and not exists (select 1 from jsonb_array_elements(p_splits) x where x->>'phone' = me) then
      raise exception 'You must be part of the expense';
    end if;
  end if;

  if eid is not null then
    if not private.can_see_expense(eid) then raise exception 'Expense not found'; end if;
    update public.expenses set
      group_id = p_group_id, description = trim(p_description), amount = p_amount,
      currency = coalesce(p_currency, currency), paid_by = p_paid_by,
      split_type = coalesce(p_split_type, 'equal'), category = coalesce(p_category, 'general'),
      spent_on = coalesce(p_spent_on, spent_on), notes = p_notes,
      is_settlement = coalesce(p_is_settlement, false), updated_at = now()
    where id = eid;
    delete from public.expense_splits where expense_id = eid;
  else
    insert into public.expenses (group_id, description, amount, currency, paid_by, split_type,
                                 category, spent_on, notes, is_settlement, created_by)
    values (p_group_id, trim(p_description), p_amount, coalesce(p_currency, 'CAD'), p_paid_by,
            coalesce(p_split_type, 'equal'), coalesce(p_category, 'general'),
            coalesce(p_spent_on, current_date), p_notes, coalesce(p_is_settlement, false), auth.uid())
    returning id into eid;
  end if;

  for s in select * from jsonb_array_elements(p_splits) loop
    insert into public.expense_splits (expense_id, phone, share)
    values (eid, s->>'phone', (s->>'share')::numeric);
  end loop;

  -- Receipt line items: null = leave as they are; an array (even empty) replaces them.
  if p_items is not null then
    if jsonb_typeof(p_items) <> 'array' then raise exception 'Items must be a list'; end if;
    if jsonb_array_length(p_items) > 200 then raise exception 'Too many items (max 200)'; end if;
    delete from public.expense_items where expense_id = eid;
    for it in select * from jsonb_array_elements(p_items) loop
      pos := pos + 1;
      insert into public.expense_items (expense_id, position, name, amount, category)
      values (eid, pos, left(coalesce(nullif(trim(it->>'name'), ''), 'Item'), 120),
              round((it->>'amount')::numeric, 2), coalesce(nullif(trim(it->>'category'), ''), 'general'));
    end loop;
  end if;
  perform private.push_notify(case when p_is_settlement then 'payment' when p_id is null then 'expense' else 'edit' end, eid, me);
  return eid;
end $$;

-- Display names that people set for themselves — only for numbers you share a group/expense with.
create or replace function public.lookup_names(p_phones text[])
returns table (phone text, name text) language sql stable security definer set search_path = '' as $$
  select p.phone, p.name from public.profiles p
  where p.phone = any(p_phones) and p.name <> '' and (
    exists (select 1 from public.group_members a
            join public.group_members b on a.group_id = b.group_id
            where a.phone = private.my_phone() and b.phone = p.phone)
    or exists (select 1 from public.expenses e
               left join public.expense_splits s on s.expense_id = e.id
               where private.can_see_expense(e.id) and (s.phone = p.phone or e.paid_by = p.phone))
  )
$$;

revoke all on function public.create_group(text, text, text, jsonb) from public, anon;
revoke all on function public.save_expense(uuid, uuid, text, numeric, text, text, text, text, date, text, boolean, jsonb, jsonb) from public, anon;
revoke all on function public.lookup_names(text[]) from public, anon;
revoke all on function private.my_phone() from public, anon;
revoke all on function private.is_group_member(uuid) from public, anon;
revoke all on function private.can_see_expense(uuid) from public, anon;
grant execute on function public.create_group(text, text, text, jsonb) to authenticated;
grant execute on function public.save_expense(uuid, uuid, text, numeric, text, text, text, text, date, text, boolean, jsonb, jsonb) to authenticated;
grant execute on function public.lookup_names(text[]) to authenticated;
grant execute on function private.my_phone() to authenticated;
grant execute on function private.is_group_member(uuid) to authenticated;
grant execute on function private.can_see_expense(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Realtime (live updates when friends add expenses)
-- ---------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.expenses, public.group_members, public.groups;
exception when others then null; end $$;
