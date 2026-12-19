import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Fab } from '../../components/Fab';
import { Summary } from '../../components/Summary';
import { Avatar, BalanceLine, Button, Empty, ListRow, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { myTotals, netByPhone } from '../../lib/balances';
import { useData } from '../../lib/data';
import { GROUP_KINDS, space } from '../../theme';

export default function GroupsScreen() {
  const { phone: me } = useAuth();
  const { groups, expenses, loading, refresh } = useData();
  const totals = useMemo(() => (me ? myTotals(me, groups, expenses) : { owed: {}, owe: {} }), [me, groups, expenses]);

  const rows = useMemo(
    () =>
      groups.map((g) => {
        const net = netByPhone(expenses.filter((e) => e.group_id === g.id));
        return { g, mine: net[me ?? ''] ?? {} };
      }),
    [groups, expenses, me],
  );

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.g.id}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
        ListHeaderComponent={<Summary totals={totals} />}
        ItemSeparatorComponent={() => <View style={s.sep} />}
        renderItem={({ item: { g, mine } }) => (
          <ListRow
            onPress={() => router.push(`/group/${g.id}`)}
            left={<Avatar name={g.name} seed={g.id} size={48} icon={GROUP_KINDS.find((k) => k.key === g.kind)?.icon} />}
            title={g.name}
            subtitle={`${g.group_members.length} ${g.group_members.length === 1 ? 'member' : 'members'}`}
            right={<BalanceLine m={mine} posLabel="you are owed" negLabel="you owe" />}
          />
        )}
        ListEmptyComponent={
          loading ? undefined : (
            <Empty
              icon="people-outline"
              title="No groups yet"
              body="Make a group for your roommates, a trip or anything you share — add people by their mobile number."
              action={<Button title="Start a new group" icon="add" onPress={() => router.push('/group/new')} />}
            />
          )
        }
        ListFooterComponent={
          groups.length ? (
            <View style={{ padding: space(4), paddingBottom: 110 }}>
              <Button title="Start a new group" icon="add" kind="secondary" onPress={() => router.push('/group/new')} />
            </View>
          ) : undefined
        }
      />
      <Fab onPress={() => router.push('/expense/new')} />
    </View>
  );
}
