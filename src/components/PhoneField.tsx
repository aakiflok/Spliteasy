import { useState } from 'react';
import { FlatList, Modal, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COUNTRIES, type Country } from '../lib/phone';
import { colors, radius, space } from '../theme';
import { Icon, T, s } from './ui';

export function PhoneField({
  country,
  onCountry,
  value,
  onChangeText,
  autoFocus,
  onSubmitEditing,
}: {
  country: Country;
  onCountry: (c: Country) => void;
  value: string;
  onChangeText: (v: string) => void;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ flexDirection: 'row' }}>
      <Pressable
        accessibilityLabel="Choose country code"
        onPress={() => setOpen(true)}
        style={[s.input, { flexDirection: 'row', alignItems: 'center', marginRight: space(2), paddingHorizontal: space(3) }]}
      >
        <T style={{ fontWeight: '700' }}>{country.code}</T>
        <T style={{ color: colors.sub, marginLeft: 6 }}>{country.dial}</T>
        <Icon name="chevron-down" size={16} color={colors.sub} />
      </Pressable>
      <TextInput
        style={[s.input, { flex: 1, minWidth: 0 }]}
        value={value}
        onChangeText={onChangeText}
        placeholder="Mobile number"
        placeholderTextColor={colors.faint}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        autoFocus={autoFocus}
        returnKeyType="done"
        onSubmitEditing={onSubmitEditing}
      />
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space(4) }}>
            <T v="h2">Country code</T>
            <Pressable onPress={() => setOpen(false)} hitSlop={12}>
              <Icon name="close" size={26} />
            </Pressable>
          </View>
          <FlatList
            data={COUNTRIES}
            keyExtractor={(c) => c.code}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onCountry(item);
                  setOpen(false);
                }}
                style={{ flexDirection: 'row', justifyContent: 'space-between', padding: space(4), backgroundColor: '#fff', borderBottomWidth: 1, borderColor: colors.line }}
              >
                <T>{item.name}</T>
                <T style={{ color: colors.sub }}>{item.dial}</T>
              </Pressable>
            )}
            ListFooterComponent={
              <T v="small" style={{ padding: space(4), borderRadius: radius.md }}>
                Not listed? Type the full number starting with + and your country code.
              </T>
            }
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}
