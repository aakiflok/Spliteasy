import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useAuth } from '../lib/auth';
import { myImpact, type Expense } from '../lib/balances';
import { useData } from '../lib/data';
import { money } from '../lib/money';
import { CATEGORIES, colors, radius, space } from '../theme';
import { Icon, T } from './ui';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ExpenseRow({ e, showGroup }: { e: Expense; showGroup?: boolean }) {
  const { phone: me } = useAuth();
  const { nameOf, groups } = useData();
  const [, m, d] = e.spent_on.split('-');
  const cat = CATEGORIES.find((c) => c.key === e.category) ?? CATEGORIES[0];
  const impact = myImpact(e, me ?? '');
  const groupName = showGroup && e.group_id ? groups.find((g) => g.id === e.group_id)?.name : null;

  let sub: string;
  let right: { label: string; value: string; color: string } | null = null;
  if (e.is_settlement) {
    const to = e.expense_splits[0]?.phone ?? '';
    sub = `${nameOf(e.paid_by)} paid ${nameOf(to)} ${money(Math.round(e.amount * 100), e.currency)}`;
  } else {
    sub = `${nameOf(e.paid_by)} paid ${money(Math.round(e.amount * 100), e.currency)}`;
    if (impact.net > 0) right = { label: 'you lent', value: money(impact.net, e.currency), color: colors.owed };
    else if (impact.net < 0) right = { label: 'you borrowed', value: money(impact.net, e.currency), color: colors.owe };
    else right = { label: impact.paid || impact.share ? 'even' : 'not involved', value: '', color: colors.faint };
  }
  if (groupName) sub += ` · ${groupName}`;

  return (
    <Pressable onPress={() => router.push(`/expense/${e.id}`)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), backgroundColor: pressed ? '#F0F3F2' : colors.card }]}>
      <View style={{ width: 34, alignItems: 'center' }}>
        <T v="small" style={{ fontSize: 11 }}>{MONTHS[Number(m) - 1]}</T>
        <T style={{ fontWeight: '700' }}>{Number(d)}</T>
      </View>
      <View style={{ width: 42, height: 42, borderRadius: radius.sm, backgroundColor: e.is_settlement ? colors.brandSoft : '#EEF1F0', alignItems: 'center', justifyContent: 'center', marginHorizontal: space(3) }}>
        <Icon name={e.is_settlement ? 'cash-outline' : cat.icon} size={22} color={e.is_settlement ? colors.brand : colors.sub} />
      </View>
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontWeight: '600' }}>{e.description}</T>
        <T v="small" numberOfLines={1}>{sub}</T>
      </View>
      {right ? (
        <View style={{ alignItems: 'flex-end', marginLeft: space(2) }}>
          <T v="small" style={{ color: right.color, fontSize: 12 }}>{right.label}</T>
          {right.value ? <T style={{ color: right.color, fontWeight: '700' }}>{right.value}</T> : null}
        </View>
      ) : null}
    </Pressable>
  );
}
