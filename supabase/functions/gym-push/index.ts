// Sends phone notifications for what the signed-in person just did (a photo or a reaction).
// GET returns the public key a phone needs to subscribe. POST sends whatever is still unsent.
// The database decides who gets what; this function only claims those rows and delivers them.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Only the browsers' own push services, so a made-up address can't make this server call elsewhere.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/]
export function isPushHost(endpoint: string) {
  try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some(h => h.test(u.hostname)) } catch { return false }
}

const taipeiToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date())

type Row = { kind: string, emoji: string, for_day: string, checkin_id: string, actor_name: string, endpoint: string, p256dh: string, auth: string }

export function message(row: Row, today = taipeiToday()) {
  const [, m, d] = row.for_day.split('-').map(Number)
  const day = row.for_day === today ? '今天' : `${m}/${d} `
  return row.kind === 'reaction'
    ? { title: `${row.actor_name} 按了 ${row.emoji}`, body: `在你${day}的打卡`, tag: `reaction-${row.checkin_id}`, tab: 'checkin' }
    : { title: `${row.actor_name} 發了新照片`, body: row.for_day === today ? '今天的打卡，去看看' : `補打 ${m}/${d} 的卡，去看看`, tag: `photo-${row.checkin_id}`, tab: 'checkin' }
}

export async function handle(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  let { data: keys, error } = await admin.rpc('gym_push_keys')
  if (!error && !keys?.length) {
    const made = webpush.generateVAPIDKeys()
    ;({ data: keys, error } = await admin.rpc('gym_push_keys', { new_public: made.publicKey, new_private: made.privateKey }))
  }
  if (error || !keys?.length) { console.error('keys', error?.message); return reply({ error: 'keys unavailable' }, 500) }
  const { public_key, private_key } = keys[0]
  if (req.method === 'GET') return reply({ publicKey: public_key })
  if (req.method !== 'POST') return reply({ error: 'method' }, 405)

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  const { data: who } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!who.user) return reply({ error: 'not signed in' }, 401)

  const { data: rows, error: claimError } = await admin.rpc('gym_claim_pushes', { actor: who.user.id })
  if (claimError) { console.error('claim', claimError.message); return reply({ error: 'claim failed' }, 500) }

  const results = await Promise.all((rows as Row[]).filter(r => isPushHost(r.endpoint)).map(async row => {
    try {
      const d = webpush.generateRequestDetails(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        JSON.stringify(message(row)),
        { vapidDetails: { subject: 'https://gym.hellokai07.com', publicKey: public_key, privateKey: private_key }, TTL: 43200, urgency: 'high' },
      )
      const headers = new Headers(d.headers as Record<string, string>)
      headers.delete('Content-Length')
      const res = await fetch(d.endpoint, { method: 'POST', headers, body: new Uint8Array(d.body), redirect: 'error', signal: AbortSignal.timeout(10000) })
      // The phone removed the app or turned notifications off.
      if (res.status === 404 || res.status === 410) await admin.from('gym_push_subscriptions').delete().eq('endpoint', row.endpoint)
      if (!res.ok) console.error('push', new URL(row.endpoint).hostname, res.status, (await res.text()).slice(0, 200))
      return res.ok
    } catch (err) { console.error('push', String(err)); return false }
  }))
  return reply({ sent: results.filter(Boolean).length, of: results.length })
}

if (import.meta.main) Deno.serve(handle)
