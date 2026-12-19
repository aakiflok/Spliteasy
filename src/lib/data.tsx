import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { pairwise, type Expense, type Group } from './balances';
import { fromCents, type Multi } from './money';
import { formatPhone } from './phone';
import type { SplitType } from './split';
import { supabase } from './supabase';

export type Contact = { phone: string; name: string };

export type SaveExpenseInput = {
  id?: string | null;
  groupId: string | null;
  description: string;
  amountCents: number;
  currency: string;
  paidBy: string;
  splitType: SplitType;
  category: string;
  spentOn: string; // YYYY-MM-DD
  notes?: string | null;
  isSettlement?: boolean;
  splits: { phone: string; cents: number }[];
  /** undefined = leave the saved items alone; an array (even empty) replaces them. */
  items?: { name: string; cents: number; category: string }[];
};

type DataState = {
  loading: boolean;
  error: string | null;
  groups: Group[];
  expenses: Expense[];
  contacts: Contact[];
  /** Everyone I share something with, plus my contacts (excluding me). */
  friends: string[];
  balances: Record<string, Multi>; // pairwise, positive = they owe me
  nameOf: (phone: string, opts?: { you?: boolean }) => string;
  refresh: () => Promise<void>;
  createGroup: (name: string, kind: Group['kind'], currency: string, members: Contact[]) => Promise<{ id?: string; error?: string }>;
  addMembers: (groupId: string, members: Contact[]) => Promise<string | null>;
  removeMember: (groupId: string, phone: string) => Promise<string | null>;
  renameGroup: (groupId: string, name: string) => Promise<string | null>;
  setSimplifyDebts: (groupId: string, on: boolean) => Promise<string | null>;
  deleteGroup: (groupId: string) => Promise<string | null>;
  saveContact: (c: Contact) => Promise<string | null>;
  saveExpense: (x: SaveExpenseInput) => Promise<{ id?: string; error?: string }>;
  deleteExpense: (id: string) => Promise<string | null>;
};

const Ctx = createContext<DataState | null>(null);

type Cache = { groups: Group[]; expenses: Expense[]; contacts: Contact[]; names: Record<string, string> };
const cacheKey = (uid: string) => `spliteasy:data:${uid}`;
async function loadCache(uid: string): Promise<Cache | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(uid));
    return raw ? (JSON.parse(raw) as Cache) : null;
  } catch {
    return null;
  }
}
function saveCache(uid: string, c: Cache) {
  AsyncStorage.setItem(cacheKey(uid), JSON.stringify(c)).catch(() => {});
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { session, phone: me, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [profileNames, setProfileNames] = useState<Record<string, string>>({});
  const inflight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (!session) return;
    if (inflight.current) return inflight.current;
    const run = (async () => {
      const [g, e, c] = await Promise.all([
        supabase.from('groups').select('*, group_members(*)').order('created_at', { ascending: false }),
        supabase.from('expenses').select('*, expense_splits(*), expense_items(*)').order('spent_on', { ascending: false }).order('created_at', { ascending: false }).limit(2000),
        supabase.from('contacts').select('phone, name').order('name'),
      ]);
      const err = g.error ?? e.error ?? c.error;
      setError(err ? err.message : null);
      const gs = (g.data as Group[]) ?? [];
      const es = ((e.data as Expense[]) ?? []).map((x) => (x.expense_items?.length ? { ...x, expense_items: [...x.expense_items].sort((a, b) => a.position - b.position) } : x));
      setGroups(gs);
      setExpenses(es);
      setContacts((c.data as Contact[]) ?? []);

      const phones = new Set<string>();
      gs.forEach((x) => x.group_members.forEach((m) => phones.add(m.phone)));
      es.forEach((x) => {
        phones.add(x.paid_by);
        x.expense_splits.forEach((s) => phones.add(s.phone));
      });
      const map: Record<string, string> = {};
      if (phones.size) {
        const { data } = await supabase.rpc('lookup_names', { p_phones: [...phones] });
        (data as { phone: string; name: string }[] | null)?.forEach((r) => (map[r.phone] = r.name));
        setProfileNames(map);
      }
      if (!err) saveCache(session.user.id, { groups: gs, expenses: es, contacts: (c.data as Contact[]) ?? [], names: map });
      setLoading(false);
    })();
    inflight.current = run;
    try {
      await run;
    } finally {
      inflight.current = null;
    }
  }, [session]);

  // Initial load + live updates from friends.
  useEffect(() => {
    if (!session) return; // provider is re-keyed per user, so state starts fresh
    // Show the copy saved on this device straight away (works offline), then fetch fresh data.
    loadCache(session.user.id).then((c) => {
      if (!c || !inflight.current) return;
      setGroups(c.groups);
      setExpenses(c.expenses);
      setContacts(c.contacts);
      setProfileNames(c.names);
      setLoading(false);
    });
    refresh();
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(refresh, 400);
    };
    const ch = supabase
      .channel('live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, soon)
      .subscribe();
    return () => {
      clearTimeout(t);
      supabase.removeChannel(ch);
    };
  }, [session, refresh]);

  const memberNames = useMemo(() => {
    const m: Record<string, string> = {};
    groups.forEach((g) => g.group_members.forEach((x) => (m[x.phone] ??= x.name)));
    return m;
  }, [groups]);

  const contactNames = useMemo(() => Object.fromEntries(contacts.map((c) => [c.phone, c.name])), [contacts]);

  const nameOf = useCallback(
    (p: string, opts?: { you?: boolean }) => {
      if (p === me && opts?.you !== false) return 'You';
      if (p === me) return profile?.name || 'You';
      return contactNames[p] || profileNames[p] || memberNames[p] || formatPhone(p);
    },
    [me, profile, contactNames, profileNames, memberNames],
  );

  const balances = useMemo(() => (me ? pairwise(me, expenses) : {}), [me, expenses]);

  const friends = useMemo(() => {
    const s = new Set<string>();
    contacts.forEach((c) => s.add(c.phone));
    groups.forEach((g) => g.group_members.forEach((m) => s.add(m.phone)));
    expenses.forEach((e) => {
      s.add(e.paid_by);
      e.expense_splits.forEach((x) => s.add(x.phone));
    });
    if (me) s.delete(me);
    return [...s].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  }, [contacts, groups, expenses, me, nameOf]);

  const value = useMemo<DataState>(
    () => ({
      loading,
      error,
      groups,
      expenses,
      contacts,
      friends,
      balances,
      nameOf,
      refresh,
      async createGroup(name, kind, currency, members) {
        const { data, error: err } = await supabase.rpc('create_group', {
          p_name: name,
          p_kind: kind,
          p_currency: currency,
          p_members: members.filter((m) => m.phone !== me),
        });
        if (err) return { error: err.message };
        await refresh();
        return { id: data as string };
      },
      async addMembers(groupId, members) {
        const rows = members.filter((m) => m.phone !== me).map((m) => ({ group_id: groupId, phone: m.phone, name: m.name }));
        if (!rows.length) return null;
        const { error: err } = await supabase.from('group_members').upsert(rows, { onConflict: 'group_id,phone', ignoreDuplicates: true });
        await refresh();
        return err?.message ?? null;
      },
      async removeMember(groupId, p) {
        const { error: err } = await supabase.from('group_members').delete().eq('group_id', groupId).eq('phone', p);
        await refresh();
        return err?.message ?? null;
      },
      async renameGroup(groupId, name) {
        const { error: err } = await supabase.from('groups').update({ name }).eq('id', groupId);
        await refresh();
        return err?.message ?? null;
      },
      async setSimplifyDebts(groupId, on) {
        // Flip it on screen straight away, then save; a failed save is rolled back by the refresh below.
        setGroups((gs) => gs.map((x) => (x.id === groupId ? { ...x, simplify_debts: on } : x)));
        const { data, error: err } = await supabase.from('groups').update({ simplify_debts: on }).eq('id', groupId).select('id');
        const saved = !err && (data?.length ?? 0) > 0;
        // Let any refresh that started before the save finish, so its older data can't overwrite the change.
        await inflight.current?.catch(() => {});
        await refresh();
        return err?.message ?? (saved ? null : 'Couldn’t save this setting. Only group members can change it.');
      },
      async deleteGroup(groupId) {
        const { error: err } = await supabase.from('groups').delete().eq('id', groupId);
        await refresh();
        return err?.message ?? null;
      },
      async saveContact(ct) {
        const { error: err } = await supabase.from('contacts').upsert({ owner_id: session?.user.id, phone: ct.phone, name: ct.name });
        await refresh();
        return err?.message ?? null;
      },
      async saveExpense(x) {
        const { data, error: err } = await supabase.rpc('save_expense', {
          p_id: x.id ?? null,
          p_group_id: x.groupId,
          p_description: x.description,
          p_amount: fromCents(x.amountCents),
          p_currency: x.currency,
          p_paid_by: x.paidBy,
          p_split_type: x.splitType,
          p_category: x.category,
          p_spent_on: x.spentOn,
          p_notes: x.notes ?? null,
          p_is_settlement: !!x.isSettlement,
          p_splits: x.splits.map((s) => ({ phone: s.phone, share: fromCents(s.cents) })),
          p_items: x.items ? x.items.map((i) => ({ name: i.name, amount: fromCents(i.cents), category: i.category })) : null,
        });
        if (err) return { error: err.message };
        await refresh();
        return { id: data as string };
      },
      async deleteExpense(id) {
        const { error: err } = await supabase.from('expenses').delete().eq('id', id);
        await refresh();
        return err?.message ?? null;
      },
    }),
    [loading, error, groups, expenses, contacts, friends, balances, nameOf, refresh, me, session],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useData must be inside DataProvider');
  return v;
}
