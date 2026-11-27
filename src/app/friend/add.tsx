import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { PeoplePicker } from '../../components/PeoplePicker';
import { Button, T } from '../../components/ui';
import { useData, type Contact } from '../../lib/data';
import { space } from '../../theme';

export default function AddFriends() {
  const { saveContact, friends } = useData();
  const [people, setPeople] = useState<Contact[]>([]);
  const [busy, setBusy] = useState(false);

  async function done() {
    setBusy(true);
    for (const p of people) await saveContact(p);
    setBusy(false);
    router.back();
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 60 }}>
      <T style={{ padding: space(4), paddingBottom: 0 }}>
        Add people by mobile number. They’ll see shared expenses as soon as they sign in with that number.
      </T>
      <PeoplePicker selected={people} onChange={setPeople} exclude={friends} />
      <View style={{ padding: space(4) }}>
        <Button title={people.length ? `Save ${people.length} ${people.length === 1 ? 'friend' : 'friends'}` : 'Done'} onPress={done} loading={busy} />
      </View>
    </ScrollView>
  );
}
