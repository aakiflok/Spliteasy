import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { confirm, notify } from '../../lib/dialog';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Avatar, Button, Chip, Field, Icon, Segmented, T, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useData, type Contact } from '../../lib/data';
import { CURRENCIES, money, toCents } from '../../lib/money';
import { canScanReceipts, pickReceiptPhoto, scanReceipt, toFormFields } from '../../lib/receipt';
import { computeSplits, type SplitType } from '../../lib/split';
import { CATEGORIES, colors, radius, space } from '../../theme';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const yesterday = () => iso(new Date(Date.now() - 864e5));

export default function AddExpense() {
  const params = useLocalSearchParams<{ groupId?: string; friend?: string; id?: string }>();
  const { phone: me, profile } = useAuth();
  const { groups, expenses, nameOf, saveExpense } = useData();
  const editing = params.id ? expenses.find((e) => e.id === params.id) : undefined;

  const [groupId, setGroupId] = useState<string | null>(editing?.group_id ?? params.groupId ?? null);
  const group = groups.find((g) => g.id === groupId);
  const [people, setPeople] = useState<Contact[]>(() => {
    if (editing && !editing.group_id) {
      const ph = new Set([editing.paid_by, ...editing.expense_splits.map((x) => x.phone)]);
      ph.delete(me ?? '');
      return [...ph].map((p) => ({ phone: p, name: nameOf(p) }));
    }
    return params.friend ? [{ phone: params.friend, name: nameOf(params.friend) }] : [];
  });
  const [picking, setPicking] = useState(false);

  const [description, setDescription] = useState(editing?.description ?? '');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [currency, setCurrency] = useState(editing?.currency ?? group?.currency ?? profile?.currency ?? 'CAD');
  const [category, setCategory] = useState(editing?.category ?? 'general');
  const [spentOn, setSpentOn] = useState(editing?.spent_on ?? today());
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [paidBy, setPaidBy] = useState(editing?.paid_by ?? me ?? '');
  const [splitType, setSplitType] = useState<SplitType>(editing ? (editing.split_type === 'equal' ? 'equal' : 'exact') : 'equal');
  const [excluded, setExcluded] = useState<Set<string>>(() => {
    if (!editing || editing.split_type !== 'equal') return new Set();
    const inSplit = new Set(editing.expense_splits.map((x) => x.phone));
    const everyone = editing.group_id ? groups.find((g) => g.id === editing.group_id)?.group_members.map((m) => m.phone) ?? [] : [];
    return new Set(everyone.filter((p) => !inSplit.has(p)));
  });
  const [values, setValues] = useState<Record<string, string>>(() => {
    if (!editing || editing.split_type === 'equal') return {};
    // Re-derive inputs from stored shares (shares/percent become exact amounts on edit).
    return Object.fromEntries(editing.expense_splits.map((x) => [x.phone, String(x.share)]));
  });
  type Row = { name: string; amount: string; category: string };
  const [items, setItems] = useState<Row[]>(() =>
    (editing?.expense_items ?? []).map((i) => ({ name: i.name, amount: i.amount.toFixed(2), category: i.category })),
  );
  const [busy, setBusy] = useState(false);

  // Leaving with typed-in details (or a scanned receipt) asks first, so one stray tap doesn't lose them.
  const dirty = !editing && (description.trim() !== '' || amount.trim() !== '' || notes.trim() !== '' || items.length > 0);
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(dirty && !leaving, ({ repeat }) => {
    confirm('Discard this expense?', 'What you entered will be lost.', 'Discard', true).then((ok) => {
      if (ok) {
        setLeaving(true);
        setTimeout(repeat, 0); // let the screen stop blocking first
      }
    });
  });
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');

  async function scan(source: 'camera' | 'library') {
    const photo = await pickReceiptPhoto(source);
    if (!photo) return;
    if ('error' in photo) return notify('Couldn’t get the photo', photo.error);
    setScanning(true);
    setScanStatus('Reading receipt…');
    const r = await scanReceipt(photo.uri, currency, (f, label) =>
      setScanStatus(label.includes('loading') ? 'Getting the receipt reader ready (first time only)…' : `Reading receipt… ${Math.round(f * 100)}%`),
    );
    setScanning(false);
    if (r.error || !r.receipt) return notify('Couldn’t read that receipt', r.error);
    if (!r.receipt.is_receipt) return notify('That doesn’t look like a receipt', 'Try a clearer photo, or fill it in by hand.');
    const f = toFormFields(r.receipt, CURRENCIES);
    if (f.description && !description.trim()) setDescription(f.description);
    if (f.amount && !(items.length && Number(f.amount) < Number(amount || 0))) setAmount(f.amount);
    if (f.currency) setCurrency(f.currency);
    if (f.category) setCategory(f.category);
    if (f.spentOn) setSpentOn(f.spentOn);
    if (f.items?.length) {
      const rows = f.items.map((i) => ({ name: i.name, amount: (i.cents / 100).toFixed(2), category: i.category }));
      // A second photo (e.g. the other half of a long receipt) adds to the list; Cancel replaces it instead.
      const add = items.length > 0 && (await confirm('Add these rows to your list?', `You already have ${items.length} row${items.length === 1 ? '' : 's'}. OK adds this photo’s rows to them (good for the second half of a long receipt). Cancel replaces your list with this photo’s rows.`, 'Add rows'));
      setItems(add ? [...items, ...rows] : rows);
    }
    if (!f.amount) notify('Couldn’t read the total', 'Please type the amount in.');
    else if (!f.items?.length) notify('Total filled in', 'Couldn’t read the individual rows. You can add them by hand below if you want.');
  }

  const participants = useMemo(() => {
    if (group) return group.group_members.map((m) => m.phone);
    return [me ?? '', ...people.map((p) => p.phone)].filter(Boolean);
  }, [group, people, me]);

  const payer = participants.includes(paidBy) ? paidBy : (me ?? participants[0] ?? '');

  const totalCents = toCents(amount);
  const itemRows = items.map((i) => ({ ...i, cents: toCents(i.amount) }));
  const itemsSum = itemRows.reduce((a, i) => a + (Number.isFinite(i.cents) ? i.cents : 0), 0);
  const itemsDiff = Number.isFinite(totalCents) && totalCents > 0 ? totalCents - itemsSum : null;
  const patchItem = (idx: number, patch: Partial<Row>) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  const included = splitType === 'equal' ? participants.filter((p) => !excluded.has(p)) : participants;
  const result = computeSplits(totalCents, included, splitType, values);
  const shareOf = (p: string) => (result.ok ? result.splits.find((x) => x.phone === p)?.cents ?? 0 : 0);

  const status = (() => {
    if (!Number.isFinite(totalCents) || totalCents <= 0) return '';
    if (!result.ok) return result.error;
    if (splitType === 'equal') return `${money(Math.floor(totalCents / Math.max(included.length, 1)), currency)}/person · ${included.length} people`;
    return 'Adds up ✓';
  })();

  async function save() {
    if (!description.trim()) return notify('Add a description');
    if (participants.length < 2) return notify('Add someone to split with', 'Choose a group or add a friend by mobile number.');
    if (!result.ok) return notify('Check the split', result.error);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(spentOn)) return notify('Date should look like 2026-11-27');
    const bad = itemRows.find((i) => i.amount.trim() && !Number.isFinite(i.cents));
    if (bad) return notify('Check the items', `“${bad.name || 'An item'}” has an amount that isn’t a number.`);
    const itemsPayload =
      items.length || editing?.expense_items?.length
        ? itemRows
            .filter((i) => i.name.trim() || (Number.isFinite(i.cents) && i.cents !== 0))
            .filter((i) => Number.isFinite(i.cents) && i.cents !== 0)
            .map((i) => ({ name: i.name.trim() || 'Item', cents: i.cents, category: i.category }))
        : undefined;
    setBusy(true);
    const r = await saveExpense({
      id: editing?.id,
      groupId,
      description: description.trim(),
      amountCents: totalCents,
      currency,
      paidBy: payer,
      splitType,
      category,
      spentOn,
      notes: notes.trim() || null,
      splits: result.splits,
      items: itemsPayload,
    });
    setBusy(false);
    if (r.error) return notify('Couldn’t save', r.error);
    setLeaving(true);
    setTimeout(() => router.back(), 0);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen
        options={{
          title: editing ? 'Edit expense' : 'Add expense',
          headerRight: () => (
            <Pressable onPress={save} hitSlop={10} disabled={busy} style={{ paddingHorizontal: space(2), minHeight: 44, justifyContent: 'center' }}>
              <T style={{ color: colors.brandDark, fontWeight: '700' }}>Save</T>
            </Pressable>
          ),
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 80 }}>
        {/* Who */}
        <T v="label" style={{ paddingHorizontal: space(4), paddingTop: space(4) }}>With you and</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space(4) }}>
          <Chip label="Friends (no group)" icon="person-outline" on={!groupId} onPress={() => setGroupId(null)} />
          {groups.map((g) => (
            <Chip key={g.id} label={g.name} icon="people-outline" on={groupId === g.id} onPress={() => (setGroupId(g.id), !editing && setCurrency(g.currency))} />
          ))}
        </ScrollView>
        {!groupId ? (
          <View>
            {!picking ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space(4) }}>
                {people.map((p) => (
                  <Chip key={p.phone} label={p.name} on onPress={() => setPeople(people.filter((x) => x.phone !== p.phone))} />
                ))}
                <Chip label={people.length ? 'Add more' : 'Choose friends'} icon="add" onPress={() => setPicking(true)} />
              </View>
            ) : (
              <>
                <PeoplePicker selected={people} onChange={setPeople} />
                <View style={{ paddingHorizontal: space(4), marginTop: space(2) }}>
                  <Button title="Done choosing" kind="secondary" onPress={() => setPicking(false)} />
                </View>
              </>
            )}
          </View>
        ) : null}

        {/* What */}
        <View style={{ padding: space(4) }}>
          {!editing && canScanReceipts ? (
            <View style={{ marginBottom: space(4) }}>
              <T v="label">Scan a receipt</T>
              <View style={{ flexDirection: 'row', gap: space(2) }}>
                <Button title="Camera" icon="camera-outline" kind="secondary" style={{ flex: 1 }} onPress={() => scan('camera')} loading={scanning} disabled={scanning} />
                <Button title="Gallery" icon="image-outline" kind="secondary" style={{ flex: 1 }} onPress={() => scan('library')} disabled={scanning} />
              </View>
              <T v="small" style={{ marginTop: 6 }}>
                {scanning ? scanStatus : 'Fills in the shop, total, date and each row for you to check. Long or crumpled receipt? Lay it flat, fill the frame, and scan it in two halves. The photo stays on your device and isn’t saved.'}
              </T>
            </View>
          ) : null}
          <Field label="Description" value={description} onChangeText={setDescription} placeholder="e.g. Dinner at Pai" />
          <T v="label">Amount</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space(4) }}>
            <Pressable
              onPress={() => setCurrency(CURRENCIES[(CURRENCIES.indexOf(currency as (typeof CURRENCIES)[number]) + 1) % CURRENCIES.length])}
              style={[s.input, { justifyContent: 'center', marginRight: space(2), paddingHorizontal: space(3) }]}
              accessibilityLabel="Change currency"
            >
              <T style={{ fontWeight: '700' }}>{currency}</T>
            </Pressable>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              placeholder="0.00"
              placeholderTextColor={colors.faint}
              keyboardType="decimal-pad"
              style={[s.input, { flex: 1, minWidth: 0, fontSize: 28, fontWeight: '700', minHeight: 60 }]}
            />
          </View>

          <T v="label">Category</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: space(2) }}>
            {CATEGORIES.map((c) => (
              <Chip key={c.key} label={c.label} icon={c.icon as never} on={category === c.key} onPress={() => setCategory(c.key)} />
            ))}
          </ScrollView>

          <T v="label">Paid by</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: space(2) }}>
            {participants.map((p) => (
              <Chip key={p} label={nameOf(p)} on={payer === p} onPress={() => setPaidBy(p)} />
            ))}
          </View>

          <T v="label">Split</T>
          <Segmented
            value={splitType}
            onChange={setSplitType}
            options={[
              { key: 'equal', label: 'Equally' },
              { key: 'exact', label: 'Amounts' },
              { key: 'percent', label: '%' },
              { key: 'shares', label: 'Shares' },
            ]}
          />
        </View>

        <View style={{ padding: space(4), paddingBottom: space(2) }}>
          <T v="label">Items (optional)</T>
          <T v="small" style={{ marginBottom: space(2) }}>
            Every row of the receipt, so Reports can show where each dollar went. Tap the icon to change an item’s category.
          </T>
          {items.map((it, idx) => {
            const cat = CATEGORIES.find((c) => c.key === it.category) ?? CATEGORIES[0];
            return (
              <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space(2) }}>
                <Pressable
                  accessibilityLabel={`Category: ${cat.label}. Tap to change`}
                  onPress={() => patchItem(idx, { category: CATEGORIES[(CATEGORIES.indexOf(cat) + 1) % CATEGORIES.length].key })}
                  style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name={cat.icon} size={22} color={colors.sub} />
                </Pressable>
                <TextInput
                  value={it.name}
                  onChangeText={(v) => patchItem(idx, { name: v })}
                  placeholder="Item"
                  placeholderTextColor={colors.faint}
                  style={[s.input, { flex: 1, minWidth: 0, minHeight: 44 }]}
                />
                <TextInput
                  value={it.amount}
                  onChangeText={(v) => patchItem(idx, { amount: v })}
                  placeholder="0.00"
                  placeholderTextColor={colors.faint}
                  keyboardType="numbers-and-punctuation"
                  style={[s.input, { width: 86, minHeight: 44, marginLeft: space(2), textAlign: 'right' }]}
                />
                <Pressable accessibilityLabel="Remove item" hitSlop={8} onPress={() => setItems((xs) => xs.filter((_, i) => i !== idx))} style={{ width: 36, alignItems: 'center' }}>
                  <Icon name="close-circle" size={22} color={colors.faint} />
                </Pressable>
              </View>
            );
          })}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
            <Chip label="Add item" icon="add" onPress={() => setItems((xs) => [...xs, { name: '', amount: '', category }])} />
            {items.length && itemsDiff !== null ? (
              itemsDiff === 0 ? (
                <T v="small" style={{ color: colors.brandDark, fontWeight: '600' }}>Items add up to the total ✓</T>
              ) : (
                <Pressable onPress={() => setAmount((itemsSum / 100).toFixed(2))} hitSlop={6}>
                  <T v="small" style={{ color: colors.owe, fontWeight: '600' }}>
                    Items total {money(itemsSum, currency)}, {money(Math.abs(itemsDiff), currency)} {itemsDiff > 0 ? 'less' : 'more'} than the amount. Tap to use the items total.
                  </T>
                </Pressable>
              )
            ) : null}
          </View>
        </View>

        <View style={{ backgroundColor: colors.card, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line }}>
          {participants.map((p, i) => {
            const on = !excluded.has(p);
            return (
              <View key={p}>
                {i ? <View style={s.sep} /> : null}
                <View style={[s.listRow, { minHeight: 58 }]}>
                  <Avatar name={nameOf(p, { you: false })} seed={p} size={34} />
                  <T style={{ flex: 1, marginLeft: space(3), fontWeight: '600' }} numberOfLines={1}>{nameOf(p)}</T>
                  {splitType === 'equal' ? (
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        const n = new Set(excluded);
                        if (on) n.add(p);
                        else n.delete(p);
                        setExcluded(n);
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center' }}
                    >
                      <T style={{ color: colors.sub, marginRight: 8 }}>{on && result.ok ? money(shareOf(p), currency) : ''}</T>
                      <Icon name={on ? 'checkbox' : 'square-outline'} color={on ? colors.brand : colors.faint} size={26} />
                    </Pressable>
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {splitType !== 'exact' && result.ok ? <T v="small" style={{ marginRight: 8 }}>{money(shareOf(p), currency)}</T> : null}
                      <TextInput
                        value={values[p] ?? ''}
                        onChangeText={(v) => setValues({ ...values, [p]: v })}
                        placeholder={splitType === 'exact' ? '0.00' : splitType === 'percent' ? '0 %' : '0'}
                        placeholderTextColor={colors.faint}
                        keyboardType="decimal-pad"
                        style={[s.input, { width: 96, minHeight: 42, textAlign: 'right', borderRadius: radius.sm }]}
                      />
                    </View>
                  )}
                </View>
              </View>
            );
          })}
        </View>
        {status ? (
          <T v="small" style={{ paddingHorizontal: space(4), paddingTop: space(2), color: result.ok ? colors.brandDark : colors.owe, fontWeight: '600' }}>{status}</T>
        ) : null}

        <View style={{ padding: space(4) }}>
          <T v="label">Date</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
            <Chip label="Today" on={spentOn === today()} onPress={() => setSpentOn(today())} />
            <Chip label="Yesterday" on={spentOn === yesterday()} onPress={() => setSpentOn(yesterday())} />
            <TextInput value={spentOn} onChangeText={setSpentOn} placeholder="YYYY-MM-DD" style={[s.input, { minHeight: 42, width: 140, marginBottom: 8 }]} />
          </View>
          <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" multiline style={{ minHeight: 70, paddingTop: 12 }} />
          <Button title={editing ? 'Save changes' : 'Save expense'} onPress={save} loading={busy} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
