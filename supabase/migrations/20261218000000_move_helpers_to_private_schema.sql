-- Move the RLS helper functions out of the API-exposed `public` schema.
-- `private` is not exposed by PostgREST, so these can no longer be called via /rest/v1/rpc/.
-- Policies reference functions by OID, so ALTER ... SET SCHEMA keeps them working;
-- function bodies that call the helpers by name are re-created below.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.my_phone()             set schema private;
alter function public.is_group_member(uuid)  set schema private;
alter function public.can_see_expense(uuid)  set schema private;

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
  p_spent_on date, p_notes text, p_is_settlement boolean, p_splits jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me    text := private.my_phone();
  eid   uuid := p_id;
  total numeric;
  s     jsonb;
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
