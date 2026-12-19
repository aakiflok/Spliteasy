import { useEffect, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { confirm, notify } from '../../lib/dialog';
import { Avatar, Button, Card, Chip, Field, T } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { CURRENCIES } from '../../lib/money';
import { formatPhone } from '../../lib/phone';
import { disablePush, enablePush, getPushState, pushAvailable, type PushState } from '../../lib/push';
import { colors, space } from '../../theme';

export default function AccountScreen() {
  const { profile, phone, saveProfile, signOut } = useAuth();
  const [name, setName] = useState(profile?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [push, setPush] = useState<PushState>('unsupported');
  const [pushBusy, setPushBusy] = useState(false);
  useEffect(() => {
    getPushState().then(setPush);
  }, []);
  async function togglePush(on: boolean) {
    setPushBusy(true);
    const err = on ? await enablePush() : await disablePush();
    setPush(await getPushState());
    setPushBusy(false);
    if (err) notify('Notifications', err);
  }
  const dirty = name.trim() !== (profile?.name ?? '');

  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    const e = await saveProfile({ name: name.trim() });
    setBusy(false);
    if (e) notify('Couldn’t save', e);
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space(4) }} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', marginVertical: space(4) }}>
        <Avatar name={profile?.name ?? '?'} seed={phone ?? ''} size={84} />
        <T v="h2" style={{ marginTop: space(3) }}>{profile?.name}</T>
        <T style={{ color: colors.sub }}>{formatPhone(phone ?? '')}</T>
      </View>
      <Card>
        <Field label="Name friends see" value={name} onChangeText={setName} />
        {dirty ? <Button title="Save name" onPress={save} loading={busy} style={{ marginBottom: space(4) }} /> : null}
        <T v="label">Default currency for new expenses</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {CURRENCIES.map((c) => (
            <Chip key={c} label={c} on={profile?.currency === c} onPress={() => saveProfile({ currency: c })} />
          ))}
        </View>
      </Card>
      {pushAvailable && push !== 'unsupported' ? (
        <Card style={{ marginTop: space(4) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, paddingRight: space(3) }}>
              <T style={{ fontWeight: '700' }}>Notifications on this device</T>
              <T v="small">
                {push === 'needs-install'
                  ? 'On iPhone, first add SplitEasy to your Home Screen (Share → Add to Home Screen), open it from there, then turn this on.'
                  : push === 'blocked'
                    ? 'Blocked in your browser settings. Allow notifications for this site to turn them on.'
                    : 'Get an alert when someone adds an expense, records a payment, or adds you to a group. Your own changes don’t notify you.'}
              </T>
            </View>
            {push === 'on' || push === 'off' ? (
              <Switch value={push === 'on'} onValueChange={togglePush} disabled={pushBusy} trackColor={{ true: colors.brand }} />
            ) : null}
          </View>
        </Card>
      ) : null}
      <Card style={{ marginTop: space(4) }}>
        <T v="label">How it works</T>
        <T style={{ color: colors.sub, lineHeight: 22 }}>
          Your mobile number is your account. Friends add you by number — even before you sign up — and everything they
          share with you appears here when you log in.
        </T>
      </Card>
      <Button
        title="Log out"
        kind="danger"
        icon="log-out-outline"
        style={{ marginTop: space(6) }}
        onPress={() => confirm('Log out?', '', 'Log out', true).then((ok) => { if (ok) signOut(); })}
      />
    </ScrollView>
  );
}
