import { Contact as DeviceContact } from 'expo-contacts';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { choose, notify } from '../lib/dialog';
import { useAuth } from '../lib/auth';
import { useData, type Contact } from '../lib/data';
import { COUNTRIES, formatPhone, toE164 } from '../lib/phone';
import { colors, space } from '../theme';
import { PhoneField } from './PhoneField';
import { Avatar, Button, Field, Icon, T, s } from './ui';

const canPickContacts = Platform.OS !== 'web' || (typeof navigator !== 'undefined' && 'contacts' in navigator);

/** Pick people by mobile number: existing friends, a typed number, or the phone's address book. */
export function PeoplePicker({
  selected,
  onChange,
  exclude = [],
}: {
  selected: Contact[];
  onChange: (next: Contact[]) => void;
  exclude?: string[];
}) {
  const { friends, nameOf, saveContact } = useData();
  const { phone: me } = useAuth();
  const [country, setCountry] = useState(COUNTRIES[0]);
  const [num, setNum] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const has = (p: string) => selected.some((x) => x.phone === p);
  const toggle = (c: Contact) => onChange(has(c.phone) ? selected.filter((x) => x.phone !== c.phone) : [...selected, c]);

  async function addTyped() {
    const e164 = toE164(num, country.code);
    if (!e164) return setErr('That doesn’t look like a valid mobile number');
    if (e164 === me) return setErr('That’s your own number');
    const nm = name.trim() || formatPhone(e164);
    if (name.trim()) await saveContact({ phone: e164, name: nm });
    if (!has(e164)) onChange([...selected, { phone: e164, name: nm }]);
    setNum('');
    setName('');
    setErr(null);
    setAdding(false);
  }

  /** Returns {name, numbers[]} from the native picker, or from the browser Contact Picker API (Android Chrome). */
  async function pickContact(): Promise<{ name: string; numbers: string[] } | null> {
    if (Platform.OS === 'web') {
      const nav = navigator as Navigator & { contacts?: { select: (p: string[], o: object) => Promise<{ name?: string[]; tel?: string[] }[]> } };
      const [c] = (await nav.contacts!.select(['name', 'tel'], { multiple: false })) ?? [];
      return c ? { name: c.name?.[0] ?? '', numbers: c.tel ?? [] } : null;
    }
    const picked = await DeviceContact.presentPicker();
    if (!picked) return null;
    const [phones, fullName] = await Promise.all([picked.getPhones(), picked.getFullName()]);
    return { name: fullName ?? '', numbers: phones.map((p) => p.number ?? '') };
  }

  async function fromContacts() {
    try {
      const picked = await pickContact();
      if (!picked) return;
      const numbers = [...new Set(picked.numbers.map((n) => toE164(n, country.code)).filter((x): x is string => !!x))];
      if (!numbers.length) return notify('No mobile number', 'That contact has no valid phone number.');
      const i = await choose(`Which number for ${picked.name || 'this contact'}?`, numbers.map(formatPhone));
      if (i === null) return;
      const e164 = numbers[i];
      const nm = picked.name.trim() || formatPhone(e164);
      saveContact({ phone: e164, name: nm });
      if (!has(e164) && e164 !== me) onChange([...selected, { phone: e164, name: nm }]);
    } catch {
      notify('Contacts unavailable', 'Allow contacts access in Settings, or type the number instead.');
    }
  }

  const list = friends.filter((p) => !exclude.includes(p));

  return (
    <View>
      {selected.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space(4), paddingTop: space(2) }}>
          {selected.map((c) => (
            <Pressable key={c.phone} onPress={() => toggle(c)} style={[s.chip, { backgroundColor: colors.brandSoft, borderColor: colors.brandSoft }]}>
              <T style={{ fontWeight: '600', color: colors.brandDark }}>{c.name}</T>
              <Icon name="close" size={14} color={colors.brandDark} />
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', paddingHorizontal: space(4), gap: space(2), marginTop: space(2) }}>
        <Button title="Add by number" icon="keypad-outline" kind="secondary" onPress={() => setAdding((a) => !a)} style={{ flex: 1 }} />
        {canPickContacts ? <Button title="From contacts" icon="person-add-outline" kind="secondary" onPress={fromContacts} style={{ flex: 1 }} /> : null}
      </View>

      {adding ? (
        <View style={{ padding: space(4) }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Sofia" autoFocus />
          <T v="label">Mobile number</T>
          <PhoneField country={country} onCountry={setCountry} value={num} onChangeText={(v) => (setNum(v), setErr(null))} onSubmitEditing={addTyped} />
          {err ? <T v="small" style={{ color: colors.danger, marginTop: 6 }}>{err}</T> : null}
          <Button title="Add person" onPress={addTyped} style={{ marginTop: space(3) }} />
        </View>
      ) : null}

      {list.length ? (
        <View style={{ marginTop: space(4) }}>
          <T v="label" style={{ paddingHorizontal: space(4) }}>Friends</T>
          {list.map((p) => {
            const nm = nameOf(p);
            const on = has(p);
            return (
              <Pressable key={p} onPress={() => toggle({ phone: p, name: nm })} style={s.listRow}>
                <Avatar name={nm} seed={p} size={36} />
                <View style={{ flex: 1, marginLeft: space(3) }}>
                  <T style={{ fontWeight: '600' }}>{nm}</T>
                  <T v="small">{formatPhone(p)}</T>
                </View>
                <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={on ? colors.brand : colors.faint} />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
