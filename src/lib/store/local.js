// Demo store: everything lives in this browser, with three made-up friends so the comparison has something to show.
import * as kv from '../idb.js'
import { addDays, onBoard, parseYmd, today, weekStart } from '../dates.js'

const ME = 'me'
const FRIENDS = [
  { id: 'f-azhe', name: '阿哲', color: 'amber', rate: 0.55 },
  { id: 'f-mei', name: '小美', color: 'green', rate: 0.42 },
  { id: 'f-leo', name: 'Leo', color: 'red', rate: 0.3 },
]

// Small seeded random so the made-up history is the same on every load.
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

function seedState() {
  const now = today()
  const checkins = []
  const rand = rng(42)
  for (const f of FRIENDS) {
    for (let i = 430; i >= 1; i--) {
      if (rand() < f.rate / 1.4) checkins.push({ id: `${f.id}-${i}`, user_id: f.id, local_date: addDays(now, -i), checked_at: null, note: null, photo: null })
    }
  }
  for (let i = 430; i >= 1; i--) {
    const day = parseYmd(addDays(now, -i)).getDay()
    // A few recent ones carry a made-up location (a public spot in Taipei) so the map link can be tried.
    const spot = i <= 12 && i % 2 === 0 ? { lat: 25.0516, lng: 121.5498, accuracy_m: 20 } : {}
    if ([1, 3, 6].includes(day) ? rand() < 0.8 : rand() < 0.08) checkins.push({ id: `me-${i}`, user_id: ME, local_date: addDays(now, -i), checked_at: null, note: null, photo: null, ...spot })
  }
  const inbody = [
    { measured_on: addDays(now, -120), device: 'InBody 270（範例）', weight_kg: 78.6, smm_kg: 35.2, body_fat_kg: 15.9, pbf_pct: 20.2, bmi: 24.3, score: 76, visceral_level: 7, bmr_kcal: 1720, whr: 0.92 },
    { measured_on: addDays(now, -60), device: 'InBody 270（範例）', weight_kg: 77.1, smm_kg: 35.9, body_fat_kg: 13.8, pbf_pct: 17.9, bmi: 23.8, score: 79, visceral_level: 6, bmr_kcal: 1745, whr: 0.9 },
    { measured_on: addDays(now, -9), device: 'InBody 270（範例）', weight_kg: 76.4, smm_kg: 36.6, body_fat_kg: 12.4, pbf_pct: 16.2, bmi: 23.6, score: 82, visceral_level: 5, bmr_kcal: 1768, whr: 0.89 },
  ].map((r, i) => ({ id: `ib-${i}`, user_id: ME, photo: null, ...r }))
  // Friends have left a few reactions on your last check-ins, so you can see what arrives.
  const mineRecent = checkins.filter(c => c.user_id === ME).slice(-3)
  const reactions = mineRecent.flatMap((c, i) => [
    { checkin_id: c.id, user_id: 'f-azhe', emoji: ['💪', '👍', '🔥'][i] },
    ...(i !== 1 ? [{ checkin_id: c.id, user_id: 'f-mei', emoji: '❤️' }] : []),
    ...(i === 2 ? [{ checkin_id: c.id, user_id: 'f-leo', emoji: '🎉' }] : []),
  ])
  return {
    me: { id: ME, name: 'Kai', color: 'blue' },
    group: { id: 'demo', name: '健身小隊', invite_code: 'GYM3X7' },
    friends: FRIENDS.map(({ rate, ...f }) => f),
    checkins,
    inbody,
    reactions,
  }
}

let state
async function load() {
  if (!state) state = (await kv.get('state-v5')) || seedState()
  // Coming back another day: the two friends go again, so today's feed is never empty in the demo.
  const now = today()
  if (!state.checkins.some(c => c.user_id === 'f-azhe' && c.local_date === now)) {
    const fresh = friendsToday(now)
    state.checkins = state.checkins.filter(c => !fresh.some(f => f.user_id === c.user_id && f.local_date === c.local_date)).concat(fresh)
  }
  return state
}
async function save() { await kv.set('state-v5', state) }

const withUrl = item => ({ ...item, photo_url: item.photo ? URL.createObjectURL(item.photo) : item.demo_photo || null })

// Two friends went today, and Leo makes up yesterday, unless that was last week.
function friendsToday(day) {
  const missed = addDays(day, -1)
  return [
    { id: `f-azhe-${day}`, user_id: 'f-azhe', local_date: day, checked_at: atHour(7, 12), note: '早上腿日，深蹲 5x5', photo: null, demo_photo: demoPhoto('rack') },
    { id: `f-mei-${day}`, user_id: 'f-mei', local_date: day, checked_at: atHour(12, 40), note: '午休跑了 5 公里', photo: null, demo_photo: demoPhoto('run') },
    ...(missed >= weekStart(day) ? [{ id: `f-leo-late-${day}`, user_id: 'f-leo', local_date: missed, checked_at: atHour(9, 5), note: '昨天練背忘了打卡', photo: null, demo_photo: demoPhoto('rack') }] : []),
  ]
}

function atHour(h, m) { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString() }

// A flat drawing in place of a friend's photo, since the demo has no real pictures.
function demoPhoto(kind) {
  const ink = '#1f2a14', volt = '#d9f84a', floor = '#c9ccd3', wall = '#e6e8ec'
  const scene = kind === 'rack'
    ? `<rect x="250" y="120" width="14" height="300" fill="${ink}"/><rect x="536" y="120" width="14" height="300" fill="${ink}"/>
       <rect x="150" y="196" width="500" height="10" rx="5" fill="#6b7078"/>
       <rect x="176" y="150" width="34" height="102" rx="8" fill="${volt}"/><rect x="214" y="166" width="22" height="70" rx="6" fill="${ink}"/>
       <rect x="590" y="150" width="34" height="102" rx="8" fill="${volt}"/><rect x="564" y="166" width="22" height="70" rx="6" fill="${ink}"/>`
    : `<rect x="180" y="300" width="440" height="60" rx="30" fill="${ink}"/><rect x="200" y="312" width="400" height="36" rx="18" fill="#3a4130"/>
       <rect x="540" y="170" width="16" height="140" fill="${ink}"/><rect x="500" y="150" width="110" height="40" rx="10" fill="${ink}"/>
       <rect x="514" y="160" width="60" height="20" rx="5" fill="${volt}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="${wall}"/><rect y="380" width="800" height="120" fill="${floor}"/>${scene}</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

// Group mates' check-ins only show their photo and note on the day they were posted, as in the real version.
const forViewer = c => c.user_id === ME || onBoard(c)
  ? c
  : { id: c.id, user_id: c.user_id, local_date: c.local_date, checked_at: null, note: null, photo: null }

export function createLocalStore() {
  return {
    mode: 'demo',
    async getSession() { return { user: { id: ME } } },
    onAuth() { return () => {} },
    async signIn() {},
    async signInWithGoogle() {},
    async signOut() {},
    async listNotices() {
      const s = await load()
      const read = new Set(s.read || [])
      const photos = s.checkins.filter(c => c.user_id !== ME && onBoard(c) && (c.photo || c.demo_photo))
        .map(c => ({ id: `p-${c.id}`, actor_id: c.user_id, checkin_id: c.id, kind: 'photo', emoji: '', for_day: c.local_date, created_at: c.checked_at }))
      const got = (s.reactions || []).filter(r => r.user_id !== ME).map(r => {
        const c = s.checkins.find(x => x.id === r.checkin_id)
        return c && { id: `r-${c.id}-${r.user_id}-${r.emoji}`, actor_id: r.user_id, checkin_id: c.id, kind: 'reaction', emoji: r.emoji, for_day: c.local_date, created_at: new Date(parseYmd(c.local_date).getTime() + 20 * 3600000).toISOString() }
      }).filter(Boolean)
      return [...photos, ...got].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30).map(n => ({ ...n, read_at: read.has(n.id) ? n.created_at : null }))
    },
    async readNotices() { const ids = (await this.listNotices()).map(n => n.id); state.read = ids; await save() },
    async getMe() { const me = (await load()).me; return { goal: 3, ...me } },
    async updateProfile(name) { await load(); state.me = { ...state.me, name }; await save() },
    async updateGoal(goal) { await load(); state.me = { ...state.me, goal }; await save() },
    async getGroup() {
      const s = await load()
      if (!s.group) return null
      return { ...s.group, members: [s.me, ...s.friends] }
    },
    async createGroup(name) { await load(); state.group = { id: 'demo', name, invite_code: 'GYM3X7' }; await save() },
    async joinGroup() { throw new Error('試玩版不能加入別人的群組，正式版才可以。') },
    async listCheckins() { return (await load()).checkins.map(forViewer).map(withUrl) },
    async listReactions() {
      const s = await load()
      const visible = new Set(s.checkins.filter(c => c.user_id === ME || onBoard(c)).map(c => c.id))
      return (s.reactions || []).filter(r => visible.has(r.checkin_id))
    },
    async setReaction(checkin_id, emoji, on) {
      const s = await load()
      const c = s.checkins.find(x => x.id === checkin_id)
      if (!c || c.user_id === ME || !onBoard(c)) throw new Error('只能在朋友今天貼出來的打卡下按表情。')
      const rest = (s.reactions || []).filter(r => !(r.checkin_id === checkin_id && r.user_id === ME && r.emoji === emoji))
      state.reactions = on ? [...rest, { checkin_id, user_id: ME, emoji }] : rest
      await save()
    },
    async addCheckin({ photo, note, local_date, location }) {
      await load()
      if (state.checkins.some(c => c.user_id === ME && c.local_date === local_date)) throw new Error('這天已經打過卡了。')
      state.checkins.push({ id: `me-${Date.now()}`, user_id: ME, local_date, checked_at: new Date().toISOString(), note: note || null, photo: photo || null, lat: location?.lat ?? null, lng: location?.lng ?? null, accuracy_m: location?.accuracy ?? null })
      await save()
    },
    async addCheckinPhoto(checkin, photo) {
      await load()
      state.checkins = state.checkins.map(c => (c.id === checkin.id ? { ...c, photo } : c))
      await save()
    },
    async deleteCheckin(id) {
      await load()
      state.checkins = state.checkins.filter(c => c.id !== id)
      state.reactions = (state.reactions || []).filter(r => r.checkin_id !== id)
      await save()
    },
    async listInbody() { return [...(await load()).inbody].sort((a, b) => a.measured_on.localeCompare(b.measured_on)).map(withUrl) },
    async addInbody(record, photo) {
      await load()
      state.inbody.push({ id: `ib-${Date.now()}`, user_id: ME, photo: photo || null, ...record })
      await save()
    },
    async deleteInbody(id) { await load(); state.inbody = state.inbody.filter(r => r.id !== id); await save() },
    async shrinkOldPhotos() { return 0 },
    async reset() { state = seedState(); await save() },
  }
}

