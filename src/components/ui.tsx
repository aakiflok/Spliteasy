import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { formatMulti, isZero, type Multi } from '../lib/money';
import { avatarColor, colors, radius, space } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 22, color = colors.ink }: { name: IconName | string; size?: number; color?: string }) => (
  <Ionicons name={name as IconName} size={size} color={color} />
);

export function T({
  children,
  style,
  v = 'body',
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  v?: 'title' | 'h2' | 'body' | 'sub' | 'small' | 'label';
  numberOfLines?: number;
}) {
  return (
    <Text style={[s[v], style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'owe';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = { primary: colors.brand, secondary: colors.brandSoft, ghost: 'transparent', danger: '#FBE9E7', owe: colors.owe }[kind];
  const fg = { primary: '#fff', secondary: colors.brandDark, ghost: colors.brandDark, danger: colors.danger, owe: '#fff' }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={s.row}>
          {icon ? <Icon name={icon} size={18} color={fg} /> : null}
          <Text style={[s.btnText, { color: fg }, icon ? { marginLeft: 8 } : null]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field({ label, error, style, ...rest }: TextInputProps & { label?: string; error?: string | null }) {
  return (
    <View style={{ marginBottom: space(4) }}>
      {label ? <T v="label">{label}</T> : null}
      <TextInput placeholderTextColor={colors.faint} style={[s.input, error ? { borderColor: colors.danger } : null, style]} {...rest} />
      {error ? <T v="small" style={{ color: colors.danger, marginTop: 4 }}>{error}</T> : null}
    </View>
  );
}

export function Avatar({ name, seed, size = 40, icon }: { name: string; seed: string; size?: number; icon?: IconName }) {
  const initials = name
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  const bg = avatarColor(seed);
  return (
    <View style={{ width: size, height: size, borderRadius: icon ? size * 0.3 : size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      {icon ? (
        <Icon name={icon} size={size * 0.5} color="#fff" />
      ) : (
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials || '#'}</Text>
      )}
    </View>
  );
}

/** "owes you $12" / "you owe $8" / "settled up" */
export function BalanceLine({
  m,
  align = 'right',
  zero = 'settled up',
  posLabel = 'owes you',
  negLabel = 'you owe',
}: {
  m: Multi;
  align?: 'left' | 'right';
  zero?: string;
  posLabel?: string;
  negLabel?: string;
}) {
  if (isZero(m)) return <T v="small" style={{ color: colors.faint, textAlign: align }}>{zero}</T>;
  const pos = formatMulti(m, 1);
  const neg = formatMulti(m, -1);
  return (
    <View style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start' }}>
      {pos ? (
        <>
          <T v="small" style={{ color: colors.owed }}>{posLabel}</T>
          <T style={{ color: colors.owed, fontWeight: '700' }}>{pos}</T>
        </>
      ) : null}
      {neg ? (
        <>
          <T v="small" style={{ color: colors.owe }}>{negLabel}</T>
          <T style={{ color: colors.owe, fontWeight: '700' }}>{neg}</T>
        </>
      ) : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function ListRow({
  left,
  title,
  subtitle,
  right,
  onPress,
}: {
  left?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.listRow, pressed && onPress ? { backgroundColor: '#F0F3F2' } : null]}>
      {left ? <View style={{ marginRight: space(3) }}>{left}</View> : null}
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontWeight: '600' }}>{title}</T>
        {subtitle ? <T v="small" numberOfLines={2} style={{ color: colors.sub, marginTop: 2 }}>{subtitle}</T> : null}
      </View>
      {right ? <View style={{ marginLeft: space(2) }}>{right}</View> : null}
    </Pressable>
  );
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', padding: space(10) }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space(4) }}>
        <Icon name={icon} size={34} color={colors.brand} />
      </View>
      <T v="h2" style={{ textAlign: 'center' }}>{title}</T>
      {body ? <T style={{ color: colors.sub, textAlign: 'center', marginTop: space(2) }}>{body}</T> : null}
      {action ? <View style={{ marginTop: space(5), alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={s.seg}>
      {options.map((o) => (
        <Pressable key={o.key} onPress={() => onChange(o.key)} style={[s.segItem, value === o.key ? s.segOn : null]}>
          <Text style={{ fontWeight: '600', fontSize: 13, color: value === o.key ? colors.brandDark : colors.sub }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, on ? { backgroundColor: colors.brand, borderColor: colors.brand } : null]}>
      {icon ? <Icon name={icon} size={15} color={on ? '#fff' : colors.sub} /> : null}
      <Text style={{ color: on ? '#fff' : colors.ink, fontWeight: '600', marginLeft: icon ? 6 : 0 }}>{label}</Text>
    </Pressable>
  );
}

export const Section = ({ title, right }: { title: string; right?: ReactNode }) => (
  <View style={[s.row, { justifyContent: 'space-between', paddingHorizontal: space(4), paddingTop: space(5), paddingBottom: space(2) }]}>
    <T v="label" style={{ marginBottom: 0 }}>{title}</T>
    {right}
  </View>
);

export const s = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  h2: { fontSize: 19, fontWeight: '700', color: colors.ink },
  body: { fontSize: 16, color: colors.ink },
  sub: { fontSize: 15, color: colors.sub },
  small: { fontSize: 13, color: colors.sub },
  label: { fontSize: 13, fontWeight: '700', color: colors.sub, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center' },
  btn: { minHeight: 50, borderRadius: radius.md, paddingHorizontal: space(5), alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 16, fontWeight: '700' },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: '#fff',
    paddingHorizontal: space(4),
    fontSize: 16,
    color: colors.ink,
  },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space(4), borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), backgroundColor: colors.card, minHeight: 64 },
  seg: { flexDirection: 'row', backgroundColor: '#ECEFEE', borderRadius: radius.md, padding: 3 },
  segItem: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: radius.sm },
  segOn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  chip: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9, marginRight: 8, marginBottom: 8 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: space(4) + 52 },
});
