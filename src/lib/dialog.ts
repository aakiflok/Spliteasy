import { Alert, Platform } from 'react-native';

/**
 * Dialogs that work on Android, iOS and the web/PWA.
 * React Native's Alert is a no-op for buttons on web, so the browser's own dialogs are used there.
 */
const web = Platform.OS === 'web';

export function notify(title: string, message?: string) {
  if (web) window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}

export function confirm(title: string, message = '', okLabel = 'OK', destructive = false): Promise<boolean> {
  if (web) return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: okLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) }),
  );
}

/** Pick one of several labels; resolves the index or null. */
export function choose(title: string, labels: string[]): Promise<number | null> {
  if (labels.length === 1) return Promise.resolve(0);
  if (web) {
    const answer = window.prompt(`${title}\n\n${labels.map((l, i) => `${i + 1}. ${l}`).join('\n')}\n\nType a number:`, '1');
    const n = Number(answer);
    return Promise.resolve(Number.isInteger(n) && n >= 1 && n <= labels.length ? n - 1 : null);
  }
  return new Promise((resolve) =>
    Alert.alert(title, '', [
      ...labels.slice(0, 4).map((text, i) => ({ text, onPress: () => resolve(i) })),
      { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve(null) },
    ]),
  );
}
