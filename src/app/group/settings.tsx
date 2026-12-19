import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { confirm, notify } from '../../lib/dialog';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Avatar, Button, Field, Icon, T, s } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { netByPhone } from '../../lib/balances';
import { useData, type Contact } from '../../lib/data';
import { formatMulti, isZero } from '../../lib/money';
import { formatPhone } from '../../lib/phone';
import { colors, space } from '../../theme';

export default function GroupSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { phone: me, session } = useAuth();
  const { groups, expenses, nameOf, addMembers, removeMember, renameGroup, setSimplifyDebts, deleteGroup } = useData();
  const g = groups.find((x) => x.id === id);
  const [name, setName] = useState(g?.name ?? '');
  const [adding, setAdding] = useState<Contact[]>([]);
  const [busy, setBusy] = useState(false);
  const net = useMemo(() => netByPhone(expenses.filter((e) => e.group_id === id)), [expenses, id]);

  if (!g) return null;
  const existing = g.group_members.map((m) => m.phone);

  async function add() {
    setBusy(true);
    const e = await addMembers(g!.id, adding);
    setBusy(false);
    if (e) return notify('Couldn’t add', e);
    setAdding([]);
  }

  function remove(p: string) {
    if (!isZero(net[p] ?? {})) {
      return notify('Settle up first', `${nameOf(p)} still has a balance of ${formatMulti(net[p] ?? {})} in this group.`);
    }
    const leaving = p === me;
    confirm(leaving ? 'Leave group?' : `Remove ${nameOf(p)}?`, '', leaving ? 'Leave' : 'Remove', true).then(async (ok) => {
      if (!ok) return;
      const e = await removeMember(g!.id, p);
      if (e) notify('Couldn’t remove', e);
      else if (leaving) router.dismissAll();
    });
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 60 }}>
      <View style={{ padding: space(4) }}>
        <Field label="Group name" value={name} onChangeText={setName} />
        {name.trim() && name.trim() !== g.name ? <Button title="Save name" onPress={() => renameGroup(g.id, name.trim())} /> : null}
      </View>

      <View style={[s.listRow, { marginBottom: space(2) }]}>
        <View style={{ flex: 1, paddingRight: space(3) }}>
          <T style={{ fontWeight: '600' }}>Simplify group debts</T>
          <T v="small">
            {(g.simplify_debts ?? true)
              ? 'Combines debts to reduce the number of payments, e.g. if A owes B and B owes C, A pays C.'
              : 'Off: each person pays back the people they owe directly.'}
          </T>
        </View>
        <Switch
          value={g.simplify_debts ?? true}
          onValueChange={async (on) => {
            const e = await setSimplifyDebts(g.id, on);
            if (e) notify('Couldn’t change setting', e);
          }}
          trackColor={{ true: colors.brand }}
          accessibilityLabel="Simplify group debts"
        />
      </View>

      <T v="label" style={{ paddingHorizontal: space(4) }}>Members ({g.group_members.length})</T>
      {g.group_members.map((m, i) => (
        <View key={m.phone}>
          {i ? <View style={s.sep} /> : null}
          <View style={s.listRow}>
            <Avatar name={nameOf(m.phone, { you: false })} seed={m.phone} size={40} />
            <View style={{ flex: 1, marginLeft: space(3) }}>
              <T style={{ fontWeight: '600' }}>{nameOf(m.phone)}</T>
              <T v="small">{formatPhone(m.phone)}</T>
            </View>
            <Pressable hitSlop={10} onPress={() => remove(m.phone)} accessibilityLabel={m.phone === me ? 'Leave group' : 'Remove member'}>
              <Icon name={m.phone === me ? 'exit-outline' : 'remove-circle-outline'} color={colors.danger} />
            </Pressable>
          </View>
        </View>
      ))}

      <T v="h2" style={{ paddingHorizontal: space(4), marginTop: space(6) }}>Add people</T>
      <PeoplePicker selected={adding} onChange={setAdding} exclude={existing} />
      {adding.length ? (
        <View style={{ padding: space(4) }}>
          <Button title={`Add ${adding.length} to group`} onPress={add} loading={busy} />
        </View>
      ) : null}

      {g.created_by === session?.user.id ? (
        <View style={{ padding: space(4), marginTop: space(6) }}>
          <Button
            title="Delete group"
            kind="danger"
            icon="trash-outline"
            onPress={() =>
              confirm('Delete group?', 'This deletes the group and all its expenses for everyone.', 'Delete', true).then(async (ok) => {
                if (!ok) return;
                const e = await deleteGroup(g.id);
                if (e) notify('Couldn’t delete', e);
                else router.dismissAll();
              })
            }
          />
        </View>
      ) : null}
    </ScrollView>
  );
}
