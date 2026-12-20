import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Fab } from '../../components/Fab';
import { Avatar, Button, Empty, Icon, T, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { groupTransfers, netByPhone } from '../../lib/balances';
import { useData } from '../../lib/data';
import { formatMulti, isZero, money } from '../../lib/money';
import { GROUP_KINDS, colors, space } from '../../theme';

const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { phone: me } = useAuth();
  const { groups, expenses, nameOf, refresh } = useData();
  const g = groups.find((x) => x.id === id);

  const list = useMemo(() => expenses.filter((e) => e.group_id === id), [expenses, id]);
  const net = useMemo(() => netByPhone(list), [list]);
  const transfers = useMemo(() => groupTransfers(list, g?.simplify_debts ?? true), [list, g?.simplify_debts]);
  const mine = transfers.filter((t) => t.from === me || t.to === me);
  const sections = useMemo(() => {
    const by = new Map<string, typeof list>();
    for (const e of list) {
      const k = MONTH.format(new Date(e.spent_on + 'T12:00:00'));
      by.set(k, [...(by.get(k) ?? []), e]);
    }
    return [...by.entries()].map(([title, data]) => ({ title, data }));
  }, [list]);

  if (!g) {
    return <Empty icon="alert-circle-outline" title="Group not found" body="You may have been removed from it." />;
  }
  const myNet = net[me ?? ''] ?? {};

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: g.name,
          headerRight: () => (
            <Pressable hitSlop={12} onPress={() => router.push({ pathname: '/group/settings', params: { id } })} style={{ paddingHorizontal: space(2), minHeight: 44, justifyContent: 'center' }} accessibilityLabel="Group settings">
              <Icon name="settings-outline" color={colors.brandDark} />
            </Pressable>
          ),
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(e) => e.id}
        onRefresh={refresh}
        refreshing={false}
        stickySectionHeadersEnabled={false}
        ItemSeparatorComponent={() => <View style={s.sep} />}
        renderSectionHeader={({ section }) => <T v="label" style={{ paddingHorizontal: space(4), paddingTop: space(5), paddingBottom: space(2), marginBottom: 0 }}>{section.title}</T>}
        renderItem={({ item }) => <ExpenseRow e={item} />}
        ListHeaderComponent={
          <View style={{ padding: space(4), paddingBottom: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Avatar name={g.name} seed={g.id} size={56} icon={GROUP_KINDS.find((k) => k.key === g.kind)?.icon} />
              <View style={{ marginLeft: space(3), flex: 1 }}>
                <T v="h2">{g.name}</T>
                <T v="small">{g.group_members.map((m) => nameOf(m.phone)).join(', ')}</T>
              </View>
            </View>

            <View style={{ marginTop: space(4) }}>
              {isZero(myNet) ? (
                <T style={{ color: colors.sub, fontWeight: '600' }}>You are all settled up in this group.</T>
              ) : (
                <>
                  {formatMulti(myNet, 1) ? <T style={{ color: colors.owed, fontWeight: '700', fontSize: 17 }}>You are owed {formatMulti(myNet, 1)} overall</T> : null}
                  {formatMulti(myNet, -1) ? <T style={{ color: colors.owe, fontWeight: '700', fontSize: 17 }}>You owe {formatMulti(myNet, -1)} overall</T> : null}
                </>
              )}
              {mine.map((t, i) => (
                <T key={i} v="small" style={{ marginTop: 4, color: t.to === me ? colors.owed : colors.owe }}>
                  {t.to === me ? `${nameOf(t.from)} owes you ${money(t.cents, t.currency)}` : `You owe ${nameOf(t.to)} ${money(t.cents, t.currency)}`}
                </T>
              ))}
              {transfers.length > mine.length ? (
                <T v="small" style={{ marginTop: 4, color: colors.faint }}>
                  + {transfers.length - mine.length} other {transfers.length - mine.length === 1 ? 'balance' : 'balances'} between members
                </T>
              ) : null}
            </View>

            <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
              <Button title="Settle up" kind={mine.some((t) => t.from === me) ? 'owe' : 'secondary'} icon="cash-outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/settle', params: { groupId: id } })} />
              <Button title="Members" kind="secondary" icon="person-add-outline" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/group/settings', params: { id } })} />
            </View>
          </View>
        }
        ListEmptyComponent={
          <Empty
            icon="receipt-outline"
            title="No expenses yet"
            body={g.group_members.length < 2 ? 'Add members by mobile number, then add your first expense.' : 'Tap “Add expense” to split your first bill.'}
          />
        }
        ListFooterComponent={<View style={{ height: 110 }} />}
      />
      <Fab onPress={() => router.push({ pathname: '/expense/new', params: { groupId: id } })} />
    </View>
  );
}
