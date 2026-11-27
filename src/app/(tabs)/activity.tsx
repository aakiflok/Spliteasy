import { useMemo } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { ExpenseRow } from '../../components/ExpenseRow';
import { Empty, s } from '../../components/ui';
import { useData } from '../../lib/data';

export default function ActivityScreen() {
  const { expenses, loading, refresh } = useData();
  const recent = useMemo(() => [...expenses].sort((a, b) => b.created_at.localeCompare(a.created_at)), [expenses]);

  return (
    <FlatList
      data={recent}
      keyExtractor={(e) => e.id}
      refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
      ItemSeparatorComponent={() => <View style={s.sep} />}
      renderItem={({ item }) => <ExpenseRow e={item} showGroup />}
      ListEmptyComponent={loading ? undefined : <Empty icon="pulse-outline" title="Nothing here yet" body="Expenses and payments you’re part of will show up here, newest first." />}
    />
  );
}
