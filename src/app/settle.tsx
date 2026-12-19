import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { notify } from '../lib/dialog';
import { Avatar, Button, Empty, Icon, T, s } from '../components/ui';
import { useAuth } from '../lib/auth';
import { groupTransfers, type Transfer } from '../lib/balances';
import { useData } from '../lib/data';
import { money, toCents } from '../lib/money';
import { colors, space } from '../theme';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function SettleUp() {
  const { groupId, phone } = useLocalSearchParams<{ groupId?: string; phone?: string }>();
  const { phone: me } = useAuth();
  const { expenses, balances, nameOf, saveExpense, groups } = useData();
  const group = groups.find((g) => g.id === groupId);

  const options: Transfer[] = useMemo(() => {
    if (groupId) {
      const all = groupTransfers(
        expenses.filter((e) => e.group_id === groupId),
        group?.simplify_debts ?? true,
      );
      return [...all.filter((t) => t.from === me || t.to === me), ...all.filter((t) => t.from !== me && t.to !== me)];
    }
    if (phone && me) {
      return Object.entries(balances[phone] ?? {}).map(([currency, v]) =>
        v > 0 ? { from: phone, to: me, cents: v, currency } : { from: me, to: phone, cents: -v, currency },
      );
    }
    return [];
  }, [groupId, group, phone, me, expenses, balances]);

  const [pick, setPick] = useState(0);
  const chosen = options[Math.min(pick, Math.max(options.length - 1, 0))];
  const [amount, setAmount] = useState(chosen ? (chosen.cents / 100).toFixed(2) : '');
  const [busy, setBusy] = useState(false);

  function choose(i: number) {
    setPick(i);
    setAmount((options[i].cents / 100).toFixed(2));
  }

  if (!options.length) {
    return <Empty icon="checkmark-done-circle-outline" title="All settled up" body="There’s nothing to pay back here." />;
  }

  async function record() {
    const cents = toCents(amount);
    if (!Number.isFinite(cents) || cents <= 0) return notify('Enter an amount');
    setBusy(true);
    const r = await saveExpense({
      groupId: groupId ?? null,
      description: 'Payment',
      amountCents: cents,
      currency: chosen.currency,
      paidBy: chosen.from,
      splitType: 'exact',
      category: 'general',
      spentOn: iso(new Date()),
      isSettlement: true,
      splits: [{ phone: chosen.to, cents }],
    });
    setBusy(false);
    if (r.error) return notify('Couldn’t record payment', r.error);
    router.back();
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <T v="label" style={{ padding: space(4), paddingBottom: space(2), marginBottom: 0 }}>
        {group ? `Suggested payments in ${group.name}` : `Balance with ${nameOf(phone ?? '')}`}
      </T>
      {options.map((t, i) => (
        <View key={`${t.from}-${t.to}-${t.currency}`}>
          {i ? <View style={s.sep} /> : null}
          <Pressable onPress={() => choose(i)} style={[s.listRow, pick === i ? { backgroundColor: colors.brandSoft } : null]}>
            <Avatar name={nameOf(t.from, { you: false })} seed={t.from} size={36} />
            <Icon name="arrow-forward" size={18} color={colors.faint} />
            <Avatar name={nameOf(t.to, { you: false })} seed={t.to} size={36} />
            <T style={{ flex: 1, marginLeft: space(3) }}>
              <T style={{ fontWeight: '700' }}>{nameOf(t.from)}</T> {t.from === me ? 'pay' : 'pays'} <T style={{ fontWeight: '700' }}>{nameOf(t.to)}</T>
            </T>
            <T style={{ fontWeight: '700', color: t.from === me ? colors.owe : t.to === me ? colors.owed : colors.ink }}>{money(t.cents, t.currency)}</T>
          </Pressable>
        </View>
      ))}

      <View style={{ alignItems: 'center', padding: space(6) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar name={nameOf(chosen.from, { you: false })} seed={chosen.from} size={64} />
          <Icon name="arrow-forward" size={28} color={colors.brand} />
          <Avatar name={nameOf(chosen.to, { you: false })} seed={chosen.to} size={64} />
        </View>
        <T style={{ marginTop: space(3), color: colors.sub }}>
          {nameOf(chosen.from)} paid {nameOf(chosen.to)}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space(3) }}>
          <T style={{ fontSize: 22, fontWeight: '700', marginRight: 8, color: colors.sub }}>{chosen.currency}</T>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={[s.input, { fontSize: 30, fontWeight: '800', minWidth: 160, textAlign: 'center' }]} />
        </View>
        <T v="small" style={{ marginTop: space(3), textAlign: 'center' }}>
          This records a cash, e-Transfer or UPI payment you made outside the app.
        </T>
      </View>
      <View style={{ paddingHorizontal: space(4) }}>
        <Button title="Record payment" icon="checkmark" onPress={record} loading={busy} />
      </View>
    </ScrollView>
  );
}
