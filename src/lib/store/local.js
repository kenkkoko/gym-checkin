// Demo store: everything lives in this browser, with three made-up friends so the comparison has something to show.
import * as kv from '../idb.js'
import { addDays, parseYmd, today } from '../dates.js'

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
  return {
    me: { id: ME, name: 'Kai', color: 'blue' },
    group: { id: 'demo', name: '健身小隊', invite_code: 'GYM3X7' },
    friends: FRIENDS.map(({ rate, ...f }) => f),
    checkins,
    inbody,
  }
}

let state
async function load() {
  if (!state) state = (await kv.get('state-v3')) || seedState()
  return state
}
async function save() { await kv.set('state-v3', state) }

const withUrl = item => ({ ...item, photo_url: item.photo ? URL.createObjectURL(item.photo) : null })

export function createLocalStore() {
  return {
    mode: 'demo',
    async getSession() { return { user: { id: ME } } },
    onAuth() { return () => {} },
    async signIn() {},
    async signInWithGoogle() {},
    async signOut() {},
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
    async listCheckins() { return (await load()).checkins.map(withUrl) },
    async addCheckin({ photo, note, local_date, location }) {
      await load()
      if (state.checkins.some(c => c.user_id === ME && c.local_date === local_date)) throw new Error('今天已經打過卡了。')
      state.checkins.push({ id: `me-${Date.now()}`, user_id: ME, local_date, checked_at: new Date().toISOString(), note: note || null, photo: photo || null, lat: location?.lat ?? null, lng: location?.lng ?? null, accuracy_m: location?.accuracy ?? null })
      await save()
    },
    async deleteCheckin(id) { await load(); state.checkins = state.checkins.filter(c => c.id !== id); await save() },
    async listInbody() { return [...(await load()).inbody].sort((a, b) => a.measured_on.localeCompare(b.measured_on)).map(withUrl) },
    async addInbody(record, photo) {
      await load()
      state.inbody.push({ id: `ib-${Date.now()}`, user_id: ME, photo: photo || null, ...record })
      await save()
    },
    async deleteInbody(id) { await load(); state.inbody = state.inbody.filter(r => r.id !== id); await save() },
    async reset() { state = seedState(); await save() },
  }
}

