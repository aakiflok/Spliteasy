import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, View } from 'react-native';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Fab } from '../../components/Fab';
import { Avatar, Button, Empty, T, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { involves } from '../../lib/balances';
import { useData } from '../../lib/data';
import { formatMulti, isZero } from '../../lib/money';
import { formatPhone } from '../../lib/phone';
import { colors, space } from '../../theme';

export default function FriendScreen() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const { phone: me } = useAuth();
  const { expenses, balances, nameOf, groups, refresh } = useData();
  const name = nameOf(phone);
  const bal = balances[phone] ?? {};

  const list = useMemo(() => expenses.filter((e) => involves(e, phone) && involves(e, me ?? '')), [expenses, phone, me]);
  const shared = groups.filter((g) => g.group_members.some((m) => m.phone === phone));
  const iOwe = Object.values(bal).some((v) => v < 0);

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: name }} />
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        onRefresh={refresh}
        refreshing={false}
        ItemSeparatorComponent={() => <View style={s.sep} />}
        renderItem={({ item }) => <ExpenseRow e={item} showGroup />}
        ListHeaderComponent={
          <View style={{ padding: space(4) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Avatar name={name} seed={phone} size={56} />
              <View style={{ marginLeft: space(3), flex: 1 }}>
                <T v="h2">{name}</T>
                <T v="small">{formatPhone(phone)}</T>
              </View>
            </View>
            <View style={{ marginTop: space(4) }}>
              {isZero(bal) ? (
                <T style={{ color: colors.sub, fontWeight: '600' }}>You and {name} are settled up.</T>
              ) : (
                <>
                  {formatMulti(bal, 1) ? <T style={{ color: colors.owed, fontWeight: '700', fontSize: 17 }}>{name} owes you {formatMulti(bal, 1)}</T> : null}
                  {formatMulti(bal, -1) ? <T style={{ color: colors.owe, fontWeight: '700', fontSize: 17 }}>You owe {name} {formatMulti(bal, -1)}</T> : null}
                </>
              )}
              {shared.length ? <T v="small" style={{ marginTop: 4 }}>Shared groups: {shared.map((g) => g.name).join(', ')}</T> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(4) }}>
              <Button
                title="Settle up"
                icon="cash-outline"
                kind={iOwe ? 'owe' : 'secondary'}
                disabled={isZero(bal)}
                style={{ flex: 1 }}
                onPress={() => router.push({ pathname: '/settle', params: { phone } })}
              />
            </View>
          </View>
        }
        ListEmptyComponent={<Empty icon="receipt-outline" title="No shared expenses" body={`Add an expense with ${name} to start tracking.`} />}
        ListFooterComponent={<View style={{ height: 110 }} />}
      />
      <Fab onPress={() => router.push({ pathname: '/expense/new', params: { friend: phone } })} />
    </View>
  );
}
