/** Push notifications are only offered on the website for now (see push.web.ts). */
export type PushState = 'unsupported' | 'needs-install' | 'blocked' | 'off' | 'on';
export const pushAvailable = false;
export async function getPushState(): Promise<PushState> {
  return 'unsupported';
}
export async function enablePush(): Promise<string | null> {
  return 'Notifications are only available on the website for now.';
}
export async function disablePush(): Promise<string | null> {
  return null;
}
