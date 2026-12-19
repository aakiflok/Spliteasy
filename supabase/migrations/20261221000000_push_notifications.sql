-- Web push notifications: who is subscribed, the server's keys, and the hooks that fire them.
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
