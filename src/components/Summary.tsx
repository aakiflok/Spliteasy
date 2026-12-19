import { View } from 'react-native';
import { addMulti, formatMulti, isZero, type Multi } from '../lib/money';
import { colors, radius, space } from '../theme';
import { T } from './ui';

/** Totals card: "You are owed $X · You owe $Y". */
export function Summary({ balances, totals }: { balances?: Record<string, Multi>; totals?: { owed: Multi; owe: Multi } }) {
  const owed: Multi = { ...totals?.owed };
  const owe: Multi = { ...totals?.owe };
  if (!totals) {
    for (const m of Object.values(balances ?? {})) {
      for (const [cur, v] of Object.entries(m)) {
        if (v > 0) addMulti(owed, cur, v);
        else addMulti(owe, cur, v);
      }
    }
  }
  const net: Multi = { ...owed };
  for (const [cur, v] of Object.entries(owe)) addMulti(net, cur, v);

  return (
    <View style={{ backgroundColor: colors.card, margin: space(4), borderRadius: radius.lg, padding: space(5), borderWidth: 1, borderColor: colors.line }}>
      <T v="small">Overall</T>
      <T v="h2" style={{ marginTop: 2, color: isZero(net) ? colors.ink : Object.values(net).some((v) => v > 0) ? colors.owed : colors.owe }}>
        {isZero(owed) && isZero(owe) ? 'You’re all settled up' : isZero(owe) ? `You are owed ${formatMulti(owed, 1)}` : isZero(owed) ? `You owe ${formatMulti(owe, -1)}` : 'Mixed balances'}
      </T>
      {!isZero(owed) && !isZero(owe) ? (
        <View style={{ flexDirection: 'row', marginTop: space(3), gap: space(4) }}>
          <View style={{ flex: 1 }}>
            <T v="small">You are owed</T>
            <T style={{ color: colors.owed, fontWeight: '700' }}>{formatMulti(owed, 1)}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T v="small">You owe</T>
            <T style={{ color: colors.owe, fontWeight: '700' }}>{formatMulti(owe, -1)}</T>
          </View>
        </View>
      ) : null}
    </View>
  );
}
