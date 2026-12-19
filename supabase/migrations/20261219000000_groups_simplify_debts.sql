-- Per-group "Simplify group debts" switch (default on, like Splitwise).
alter table public.groups add column if not exists simplify_debts boolean not null default true;
