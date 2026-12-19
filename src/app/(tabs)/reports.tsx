import { useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { Card, Chip, Empty, Icon, Section, Segmented, T, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useData } from '../../lib/data';
import { money } from '../../lib/money';
import { buildReport, periodRange, spendCurrencies, type Period, type Slice } from '../../lib/reports';
import { CATEGORIES, colors, space } from '../../theme';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'month', label: 'This month' },
  { key: 'last', label: 'Last month' },
  { key: '3m', label: '3 months' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'All time' },
];

const MONTH = new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit' });
const monthLabel = (ym: string) => MONTH.format(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1));
const title = (x: string) => x.replace(/\b\w/g, (c) => c.toUpperCase());

function Bars({ rows, total, currency, label, icon }: { rows: Slice[]; total: number; currency: string; label: (k: string) => string; icon?: (k: string) => string }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.cents)), 1);
  return (
    <Card style={{ padding: space(3) }}>
      {rows.map((r, i) => (
        <View key={r.key} style={{ marginTop: i ? space(3) : 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {icon ? <Icon name={icon(r.key)} size={18} color={colors.sub} /> : null}
            <T style={{ flex: 1, marginLeft: icon ? space(2) : 0, fontWeight: '600' }} numberOfLines={1}>{label(r.key)}</T>
            <T style={{ fontWeight: '700' }}>{money(r.cents, currency)}</T>
            <T v="small" style={{ width: 44, textAlign: 'right' }}>{total ? `${Math.round((r.cents / total) * 100)}%` : ''}</T>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.line, marginTop: 6, overflow: 'hidden' }}>
            <View style={{ height: 8, width: `${Math.max(2, (Math.abs(r.cents) / max) * 100)}%`, backgroundColor: colors.brand }} />
          </View>
        </View>
      ))}
    </Card>
  );
}

export default function ReportsScreen() {
  const { phone: me } = useAuth();
  const { expenses, loading } = useData();
  const [period, setPeriod] = useState<Period>('month');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [pickedCurrency, setPickedCurrency] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const currencies = useMemo(() => spendCurrencies(expenses), [expenses]);
  const currency = pickedCurrency && currencies.includes(pickedCurrency) ? pickedCurrency : currencies[0] ?? 'CAD';
  const report = useMemo(
    () => buildReport(expenses, { me: me ?? '', currency, scope, ...periodRange(period) }),
    [expenses, me, currency, scope, period],
  );
  const q = query.trim().toLowerCase();
  const matches = q ? report.items.filter((i) => i.name.toLowerCase().includes(q)) : report.items.slice(0, 15);
  const matchTotal = matches.reduce((a, i) => a + i.cents, 0);
  const catOf = (k: string) => CATEGORIES.find((c) => c.key === k) ?? CATEGORIES[0];

  if (!loading && !expenses.some((e) => !e.is_settlement)) {
    return <Empty icon="bar-chart-outline" title="No spending yet" body="Add expenses (scan a receipt to capture every row) and your reports will show up here." />;
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {PERIODS.map((p) => (
          <Chip key={p.key} label={p.label} on={period === p.key} onPress={() => setPeriod(p.key)} />
        ))}
      </ScrollView>
      <View style={{ marginTop: space(2) }}>
        <Segmented value={scope} onChange={setScope} options={[{ key: 'all', label: 'Everything spent' }, { key: 'mine', label: 'My share' }]} />
      </View>
      {currencies.length > 1 ? (
        <View style={{ flexDirection: 'row', marginTop: space(2) }}>
          {currencies.map((c) => (
            <Chip key={c} label={c} on={currency === c} onPress={() => setPickedCurrency(c)} />
          ))}
        </View>
      ) : null}

      <Card style={{ marginTop: space(3), padding: space(4) }}>
        <T v="label">{scope === 'all' ? 'Total spent' : 'My share of spending'}</T>
        <T style={{ fontSize: 32, fontWeight: '800' }}>{money(report.totalCents, currency)}</T>
        <T v="small">
          {report.expenseCount} expense{report.expenseCount === 1 ? '' : 's'}
          {report.totalCents > 0 ? ` · ${Math.round(report.itemizedShare * 100)}% broken down by receipt row` : ''}
        </T>
      </Card>

      {report.totalCents === 0 ? (
        <T v="small" style={{ marginTop: space(4), textAlign: 'center' }}>Nothing spent in this period.</T>
      ) : (
        <>
          <Section title="By category" />
          <Bars rows={report.byCategory} total={report.totalCents} currency={currency} label={(k) => catOf(k).label} icon={(k) => catOf(k).icon} />

          {report.byMonth.length > 1 ? (
            <>
              <Section title="By month" />
              <Bars rows={report.byMonth.slice(-12)} total={report.totalCents} currency={currency} label={monthLabel} />
            </>
          ) : null}

          <Section title="Top shops & bills" />
          <Bars rows={report.byShop.slice(0, 8)} total={report.totalCents} currency={currency} label={title} />

          <Section title="Items" />
          {report.items.length ? (
            <>
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search items, e.g. milk"
                placeholderTextColor={colors.faint}
                style={[s.input, { minHeight: 44, marginBottom: space(2) }]}
              />
              {q ? (
                <T v="small" style={{ marginBottom: space(2) }}>
                  {matches.length ? `${matches.length} item${matches.length === 1 ? '' : 's'} match · ${money(matchTotal, currency)} in total` : 'No items match.'}
                </T>
              ) : null}
              {matches.length ? (
                <Card style={{ padding: 0, overflow: 'hidden' }}>
                  {matches.map((i, idx) => (
                    <View key={i.name.toLowerCase()}>
                      {idx ? <View style={s.sep} /> : null}
                      <View style={s.listRow}>
                        <T style={{ flex: 1 }} numberOfLines={1}>{i.name}</T>
                        <T v="small" style={{ marginRight: space(3) }}>×{i.count}</T>
                        <T style={{ fontWeight: '700' }}>{money(i.cents, currency)}</T>
                      </View>
                    </View>
                  ))}
                </Card>
              ) : null}
            </>
          ) : (
            <T v="small">No receipt rows in this period yet. Scan a receipt, or tap “Add item” on an expense, to see item-level spending.</T>
          )}
        </>
      )}
    </ScrollView>
  );
}
