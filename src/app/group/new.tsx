import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { notify } from '../../lib/dialog';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Button, Chip, Field, T } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useData, type Contact } from '../../lib/data';
import { CURRENCIES } from '../../lib/money';
import { GROUP_KINDS, space } from '../../theme';
import type { Group } from '../../lib/balances';

export default function NewGroup() {
  const { profile } = useAuth();
  const { createGroup } = useData();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Group['kind']>('trip');
  const [currency, setCurrency] = useState(profile?.currency ?? 'CAD');
  const [people, setPeople] = useState<Contact[]>([]);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!name.trim()) return notify('Name your group');
    setBusy(true);
    const r = await createGroup(name.trim(), kind, currency, people);
    setBusy(false);
    if (r.error) return notify('Couldn’t create group', r.error);
    router.dismiss();
    router.push(`/group/${r.id}`);
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 120 }}>
      <View style={{ padding: space(4) }}>
        <Field label="Group name" value={name} onChangeText={setName} placeholder="e.g. Banff trip, 127 Burton roommates" autoFocus />
        <T v="label">Type</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {GROUP_KINDS.map((k) => (
            <Chip key={k.key} label={k.label} icon={k.icon} on={kind === k.key} onPress={() => setKind(k.key)} />
          ))}
        </View>
        <T v="label" style={{ marginTop: space(2) }}>Currency</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {CURRENCIES.map((c) => (
            <Chip key={c} label={c} on={currency === c} onPress={() => setCurrency(c)} />
          ))}
        </View>
      </View>
      <T v="h2" style={{ paddingHorizontal: space(4) }}>Members</T>
      <T v="small" style={{ paddingHorizontal: space(4), marginTop: 2 }}>You’re added automatically. People see the group when they log in with their number.</T>
      <PeoplePicker selected={people} onChange={setPeople} />
      <View style={{ padding: space(4) }}>
        <Button title={`Create group${people.length ? ` with ${people.length + 1} people` : ''}`} onPress={create} loading={busy} />
      </View>
    </ScrollView>
  );
}
