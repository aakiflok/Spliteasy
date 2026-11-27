import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { confirm, notify } from '../../lib/dialog';
import { Avatar, Button, Card, Empty, Icon, T, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useData } from '../../lib/data';
import { money } from '../../lib/money';
import { CATEGORIES, colors, space } from '../../theme';

const DATE = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });

export default function ExpenseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { phone: me } = useAuth();
  const { expenses, groups, nameOf, deleteExpense } = useData();
  const e = expenses.find((x) => x.id === id);
  if (!e) return <Empty icon="receipt-outline" title="Expense not found" body="It may have been deleted." />;

  const cents = Math.round(e.amount * 100);
  const cat = CATEGORIES.find((c) => c.key === e.category) ?? CATEGORIES[0];
  const group = groups.find((g) => g.id === e.group_id);

  function confirmDelete() {
    confirm(e!.is_settlement ? 'Delete this payment?' : 'Delete this expense?', 'Balances will update for everyone involved.', 'Delete', true).then(async (ok) => {
      if (!ok) return;
      const err = await deleteExpense(e!.id);
      if (err) notify('Couldn’t delete', err);
      else router.back();
    });
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: 60 }}>
      <Stack.Screen options={{ title: e.is_settlement ? 'Payment' : 'Expense' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 60, height: 60, borderRadius: 14, backgroundColor: e.is_settlement ? colors.brandSoft : '#EEF1F0', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={e.is_settlement ? 'cash-outline' : cat.icon} size={30} color={e.is_settlement ? colors.brand : colors.sub} />
        </View>
        <View style={{ marginLeft: space(3), flex: 1 }}>
          <T v="h2">{e.description}</T>
          <T style={{ fontSize: 28, fontWeight: '800', marginTop: 2 }}>{money(cents, e.currency)}</T>
        </View>
      </View>
      <T v="small" style={{ marginTop: space(3) }}>
        {DATE.format(new Date(e.spent_on + 'T12:00:00'))}
        {group ? ` · ${group.name}` : ' · no group'}
        {!e.is_settlement ? ` · ${cat.label}` : ''}
      </T>

      <Card style={{ marginTop: space(4), padding: 0, overflow: 'hidden' }}>
        <View style={s.listRow}>
          <Avatar name={nameOf(e.paid_by, { you: false })} seed={e.paid_by} size={38} />
          <T style={{ marginLeft: space(3), fontWeight: '700', flex: 1 }}>
            {nameOf(e.paid_by)} paid {money(cents, e.currency)}
          </T>
        </View>
        {e.expense_splits.map((x) => (
          <View key={x.phone}>
            <View style={s.sep} />
            <View style={[s.listRow, { paddingLeft: space(8) }]}>
              <Avatar name={nameOf(x.phone, { you: false })} seed={x.phone} size={30} />
              <T style={{ marginLeft: space(3), flex: 1 }}>
                {e.is_settlement
                  ? `${nameOf(x.phone)} received ${money(Math.round(x.share * 100), e.currency)}`
                  : `${nameOf(x.phone)} ${x.phone === me ? 'owe' : 'owes'} ${money(Math.round(x.share * 100), e.currency)}`}
              </T>
            </View>
          </View>
        ))}
      </Card>

      {e.notes ? (
        <Card style={{ marginTop: space(4) }}>
          <T v="label">Notes</T>
          <T>{e.notes}</T>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(6) }}>
        {!e.is_settlement ? (
          <Button title="Edit" icon="create-outline" kind="secondary" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/expense/new', params: { id: e.id } })} />
        ) : null}
        <Button title="Delete" icon="trash-outline" kind="danger" style={{ flex: 1 }} onPress={confirmDelete} />
      </View>
    </ScrollView>
  );
}
