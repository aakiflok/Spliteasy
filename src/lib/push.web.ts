import { supabase } from './supabase';

export type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on';
export const pushAvailable = true;

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function currentSub(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function getPushState(): Promise<PushState> {
  // iPhones only allow web push once the site is added to the Home Screen.
  if (!supported()) return isIOS() && !isInstalled() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return (await currentSub()) ? 'on' : 'off';
}

const toBytes = (b64: string) => {
  const raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Asks permission, subscribes this browser, and tells the server. Returns an error message or null. */
export async function enablePush(): Promise<string | null> {
  try {
    if (!supported()) return 'This browser can’t show notifications.';
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return 'Notifications are blocked. Allow them for this site in your browser settings, then try again.';
    const { data, error } = await supabase.functions.invoke('push', { body: { action: 'key' } });
    const key = (data as { key?: string } | null)?.key;
    if (error || !key) return 'Couldn’t set up notifications. Check your connection and try again.';
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) }));
    const j = sub.toJSON();
    if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return 'Couldn’t set up notifications on this browser.';
    const { error: e2 } = await supabase.rpc('register_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    return e2 ? e2.message : null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Couldn’t turn notifications on.';
  }
}

export async function disablePush(): Promise<string | null> {
  try {
    const sub = await currentSub();
    if (sub) {
      await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      await sub.unsubscribe();
    }
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Couldn’t turn notifications off.';
  }
}
