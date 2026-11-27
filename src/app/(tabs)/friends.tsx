import { router } from 'expo-router';
import { FlatList, RefreshControl, View } from 'react-native';
import { Fab } from '../../components/Fab';
import { Summary } from '../../components/Summary';
import { Avatar, BalanceLine, Button, Empty, ListRow, s } from '../../components/ui';
import { useData } from '../../lib/data';
import { formatPhone } from '../../lib/phone';
import { space } from '../../theme';

export default function FriendsScreen() {
  const { friends, balances, nameOf, loading, refresh } = useData();

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={friends}
        keyExtractor={(p) => p}
        refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
        ListHeaderComponent={<Summary balances={balances} />}
        ItemSeparatorComponent={() => <View style={s.sep} />}
        renderItem={({ item: p }) => (
          <ListRow
            onPress={() => router.push({ pathname: '/friend/[phone]', params: { phone: p } })}
            left={<Avatar name={nameOf(p)} seed={p} size={48} />}
            title={nameOf(p)}
            subtitle={formatPhone(p)}
            right={<BalanceLine m={balances[p] ?? {}} />}
          />
        )}
        ListEmptyComponent={
          loading ? undefined : (
            <Empty
              icon="person-add-outline"
              title="No friends yet"
              body="Add friends by mobile number or from your contacts. They don’t need the app to be added."
              action={<Button title="Add friends" icon="person-add-outline" onPress={() => router.push('/friend/add')} />}
            />
          )
        }
        ListFooterComponent={
          friends.length ? (
            <View style={{ padding: space(4), paddingBottom: 110 }}>
              <Button title="Add more friends" icon="person-add-outline" kind="secondary" onPress={() => router.push('/friend/add')} />
            </View>
          ) : undefined
        }
      />
      <Fab onPress={() => router.push('/expense/new')} />
    </View>
  );
}
