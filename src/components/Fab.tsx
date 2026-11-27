import { Pressable, Text } from 'react-native';
import { colors, space } from '../theme';
import { Icon } from './ui';

export function Fab({ onPress, label = 'Add expense' }: { onPress: () => void; label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        right: space(4),
        bottom: space(5),
        backgroundColor: colors.brand,
        borderRadius: 30,
        paddingHorizontal: space(5),
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        opacity: pressed ? 0.9 : 1,
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 5,
      })}
    >
      <Icon name="receipt-outline" color="#fff" size={20} />
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16, marginLeft: 8 }}>{label}</Text>
    </Pressable>
  );
}
