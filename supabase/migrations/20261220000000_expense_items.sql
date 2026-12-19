create table if not exists public.expense_items (
  id         uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses on delete cascade,
  position   int  not null default 0,
  name       text not null check (length(trim(name)) > 0),
  amount     numeric(12,2) not null,            -- may be negative (discounts)
  category   text not null default 'general'
);
create index if not exists expense_items_expense_idx on public.expense_items (expense_id);
alter table public.expense_items enable row level security;
drop policy if exists "involved read items" on public.expense_items;
create policy "involved read items" on public.expense_items for select using (private.can_see_expense(expense_id));
-- items are written through save_expense() only

drop function if exists public.save_expense(uuid, uuid, text, numeric, text, text, text, text, date, text, boolean, jsonb);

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
  return eid;
end $$;

revoke all on function public.save_expense(uuid, uuid, text, numeric, text, text, text, text, date, text, boolean, jsonb, jsonb) from public, anon;
grant execute on function public.save_expense(uuid, uuid, text, numeric, text, text, text, text, date, text, boolean, jsonb, jsonb) to authenticated;
