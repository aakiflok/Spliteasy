// Sends web-push notifications. Called by the database (x-push-secret) when an expense, payment or
// group invite involves someone, and by the app (action: "key") to get the public signing key.
// The signing key is created on first use and kept in public.push_config (server-only, no policies).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const SITE = 'https://spliteasy-psi.vercel.app';
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function config() {
  const { data } = await db.from('push_config').select('*').eq('id', 1).single();
  if (data?.vapid_public && data?.vapid_private) return data;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const pub = new Uint8Array([4, ...unb64(jwk.x!), ...unb64(jwk.y!)]);
  // Only fill it in if nobody else did first, so two simultaneous first calls agree on one key.
  await db.from('push_config').update({ vapid_public: b64(pub), vapid_private: jwk.d! }).eq('id', 1).is('vapid_public', null);
  return (await db.from('push_config').select('*').eq('id', 1).single()).data!;
}

const fmt = (n: number, cur: string) => {
  try { return new Intl.NumberFormat('en-CA', { style: 'currency', currency: cur }).format(n); } catch { return `${n.toFixed(2)} ${cur}`; }
};

async function nameOf(phone: string): Promise<string> {
  const { data: p } = await db.from('profiles').select('name').eq('phone', phone).maybeSingle();
  if (p?.name) return p.name;
  const { data: m } = await db.from('group_members').select('name').eq('phone', phone).limit(1).maybeSingle();
  return m?.name || phone;
}

type Msg = { to: string; title: string; body: string; url: string; tag: string };

async function messages(b: { kind: string; expense_id?: string; actor: string; group_id?: string; member?: string }): Promise<Msg[]> {
  const actor = await nameOf(b.actor);
  if (b.kind === 'group') {
    const { data: g } = await db.from('groups').select('name').eq('id', b.group_id!).single();
    if (!g || !b.member) return [];
    return [{ to: b.member, title: `${actor} added you to ${g.name}`, body: 'Open SplitEasy to see the group.', url: `/group/${b.group_id}`, tag: `group-${b.group_id}` }];
  }
  const { data: e } = await db.from('expenses').select('*, expense_splits(*)').eq('id', b.expense_id!).single();
  if (!e) return [];
  let where = '';
  if (e.group_id) {
    const { data: g } = await db.from('groups').select('name').eq('id', e.group_id).single();
    where = g ? ` · ${g.name}` : '';
  }
  const total = fmt(Number(e.amount), e.currency);
  const people = new Set<string>([e.paid_by, ...e.expense_splits.map((s: { phone: string }) => s.phone)]);
  people.delete(b.actor);
  const out: Msg[] = [];
  for (const to of people) {
    const share = e.expense_splits.find((s: { phone: string }) => s.phone === to)?.share;
    let title: string;
    let body: string;
    if (b.kind === 'payment') {
      if (e.paid_by === b.actor) { title = `${actor} paid you ${total}`; body = `Recorded as a payment${where}`; }
      else if (e.paid_by === to) { title = `${actor} recorded your ${total} payment`; body = `Balances updated${where}`; }
      else { title = `${actor} recorded a ${total} payment`; body = `Balances updated${where}`; }
    } else {
      const verb = b.kind === 'edit' ? 'updated' : 'added';
      title = `${actor} ${verb} ${e.description}`;
      body = share != null && Number(share) > 0
        ? `${total}${where} · your share ${fmt(Number(share), e.currency)}`
        : `${total}${where}`;
    }
    out.push({ to, title, body, url: `/expense/${e.id}`, tag: `expense-${e.id}` });
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json({});
  let b: Record<string, string>;
  try { b = await req.json(); } catch { return json({ error: 'bad request' }, 400); }
  const cfg = await config();

  if (b.action === 'key') return json({ key: cfg.vapid_public });
  if (req.headers.get('x-push-secret') !== cfg.webhook_secret) return json({ error: 'forbidden' }, 403);

  webpush.setVapidDetails(SITE, cfg.vapid_public, cfg.vapid_private);
  const msgs = await messages(b as never);
  let sent = 0;
  for (const m of msgs) {
    const { data: prof } = await db.from('profiles').select('id').eq('phone', m.to).maybeSingle();
    if (!prof) continue;
    const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', prof.id);
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag }), { TTL: 86400 });
        sent++;
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id);
        else console.error('push failed', code);
      }
    }
  }
  return json({ sent });
});
