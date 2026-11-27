import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Chip, Field, T } from '../components/ui';
import { useAuth } from '../lib/auth';
import { CURRENCIES } from '../lib/money';
import { formatPhone } from '../lib/phone';
import { colors, space } from '../theme';

export default function Onboarding() {
  const { phone, saveProfile, signOut } = useAuth();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('CAD');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim()) return setErr('Tell your friends who you are');
    setBusy(true);
    const e = await saveProfile({ name: name.trim(), currency });
    setBusy(false);
    if (e) setErr(e);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: space(6) }} keyboardShouldPersistTaps="handled">
        <T v="title">Welcome!</T>
        <T style={{ color: colors.sub, marginTop: space(2), marginBottom: space(6) }}>
          Signed in as {formatPhone(phone ?? '')}. Anything friends already added under this number will show up for you.
        </T>
        <Field label="Your name" value={name} onChangeText={(v) => (setName(v), setErr(null))} placeholder="e.g. Aakif" autoFocus error={err} returnKeyType="done" onSubmitEditing={save} />
        <T v="label">Default currency</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {CURRENCIES.map((c) => (
            <Chip key={c} label={c} on={currency === c} onPress={() => setCurrency(c)} />
          ))}
        </View>
        <Button title="Get started" onPress={save} loading={busy} style={{ marginTop: space(6) }} />
        <Button title="Use a different number" kind="ghost" onPress={signOut} style={{ marginTop: space(2) }} />
      </ScrollView>
    </SafeAreaView>
  );
}
