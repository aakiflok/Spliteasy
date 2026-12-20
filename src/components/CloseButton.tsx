import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { colors } from '../theme';
import { T } from './ui';

/** "Cancel" for full-screen forms. Goes back, or home if the form was opened directly from a link. */
export function CloseButton({ label = 'Cancel' }: { label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={{ paddingHorizontal: 4, minHeight: 44, justifyContent: 'center' }}
    >
      <T style={{ color: colors.brandDark, fontWeight: '600' }}>{label}</T>
    </Pressable>
  );
}
