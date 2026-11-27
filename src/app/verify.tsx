import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Button, T } from '../components/ui';
import { useAuth } from '../lib/auth';
import { formatPhone } from '../lib/phone';
import { colors, radius, space } from '../theme';

const LEN = 6;

export default function Verify() {
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const { verifyCode, sendCode } = useAuth();
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(30);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function submit(c = code) {
    if (c.length !== LEN || busy) return;
    setBusy(true);
    const e = await verifyCode(phone, c);
    setBusy(false);
    if (e) {
      setErr(e);
      setCode('');
    }
    // On success the root layout's guard moves to onboarding or the home tabs.
  }

  async function resend() {
    setWait(30);
    const e = await sendCode(phone);
    setErr(e);
  }

  return (
    <View style={{ flex: 1, padding: space(6) }}>
      <T v="title">Enter the code</T>
      <T style={{ color: colors.sub, marginTop: space(2) }}>Sent by SMS to {formatPhone(phone ?? '')}</T>

      <Pressable onPress={() => input.current?.focus()} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space(8) }}>
        {Array.from({ length: LEN }).map((_, i) => (
          <View
            key={i}
            style={{
              width: 48,
              height: 58,
              borderRadius: radius.md,
              borderWidth: 2,
              borderColor: i === code.length ? colors.brand : colors.line,
              backgroundColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T style={{ fontSize: 24, fontWeight: '700' }}>{code[i] ?? ''}</T>
          </View>
        ))}
      </Pressable>
      <TextInput
        ref={input}
        value={code}
        onChangeText={(v) => {
          const d = v.replace(/\D/g, '').slice(0, LEN);
          setCode(d);
          setErr(null);
          if (d.length === LEN) submit(d);
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        autoFocus
        maxLength={LEN}
        style={{ position: 'absolute', opacity: 0, height: 1, width: 1 }}
      />

      {err ? <T v="small" style={{ color: colors.danger, marginTop: space(4) }}>{err}</T> : null}
      <Button title="Verify" onPress={() => submit()} loading={busy} disabled={code.length !== LEN} style={{ marginTop: space(8) }} />
      <Button title={wait > 0 ? `Resend code in ${wait}s` : 'Resend code'} kind="ghost" disabled={wait > 0} onPress={resend} style={{ marginTop: space(2) }} />
    </View>
  );
}
