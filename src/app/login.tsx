import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PhoneField } from '../components/PhoneField';
import { Button, Icon, T } from '../components/ui';
import { useAuth } from '../lib/auth';
import { COUNTRIES, toE164 } from '../lib/phone';
import { colors, space } from '../theme';

export default function Login() {
  const { sendCode } = useAuth();
  const [country, setCountry] = useState(COUNTRIES[0]);
  const [num, setNum] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go() {
    const phone = toE164(num, country.code);
    if (!phone) return setErr('Enter a valid mobile number');
    setBusy(true);
    const e = await sendCode(phone);
    setBusy(false);
    if (e) return setErr(e);
    router.push({ pathname: '/verify', params: { phone } });
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.brand }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: space(6) }}>
          <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="git-compare-outline" size={34} color={colors.brand} />
          </View>
          <T v="title" style={{ color: '#fff', fontSize: 40, marginTop: space(6) }}>SplitEasy</T>
          <T style={{ color: '#DDF3EC', fontSize: 18, marginTop: space(2), lineHeight: 26 }}>
            Share bills with friends using just their mobile number.
          </T>
        </View>
        <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: space(6), paddingBottom: space(10) }}>
          <T v="h2">Your mobile number</T>
          <T style={{ color: colors.sub, marginTop: 4, marginBottom: space(4) }}>We’ll text you a 6-digit code to sign in.</T>
          <PhoneField country={country} onCountry={setCountry} value={num} onChangeText={(v) => (setNum(v), setErr(null))} onSubmitEditing={go} />
          {err ? <T v="small" style={{ color: colors.danger, marginTop: 8 }}>{err}</T> : null}
          <Button title="Send code" onPress={go} loading={busy} style={{ marginTop: space(5) }} />
          <T v="small" style={{ textAlign: 'center', marginTop: space(4), color: colors.faint }}>Standard SMS rates may apply.</T>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
