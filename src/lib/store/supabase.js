// The real store: Supabase auth, tables prefixed gym_, and the private gym-photos bucket.
import { createClient } from '@supabase/supabase-js'
import { turnOffPush } from '../push.js'
import { CHECKIN_PHOTO, INBODY_PHOTO, compressImage } from '../image.js'

const BUCKET = 'gym-photos'

export function createSupabaseStore(url, key) {
  const sb = createClient(url, key)
  const uid = async () => (await sb.auth.getUser()).data.user?.id

  async function signed(paths) {
    const list = paths.filter(Boolean)
    if (!list.length) return new Map()
    const { data } = await sb.storage.from(BUCKET).createSignedUrls(list, 3600)
    return new Map((data || []).map(d => [d.path, d.signedUrl]))
  }

  // Asks the server to send phone notifications for what was just done. The action itself is already saved, so a failure here is silent.
  const tellFriends = () => { sb.functions.invoke('gym-push', { method: 'POST' }).catch(() => {}) }

  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data }

  return {
    mode: 'live',
    async getSession() { return (await sb.auth.getSession()).data.session },
    onAuth(cb) { const { data } = sb.auth.onAuthStateChange((_e, session) => cb(session)); return () => data.subscription.unsubscribe() },
    async signIn(email) {
      check(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } }))
    },
    async signInWithGoogle() {
      check(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }))
    },
    async signOut() {
      // This phone stops getting this person's notifications.
      await turnOffPush(this).catch(() => {})
      await sb.auth.signOut()
    },
    async listNotices() {
      return check(await sb.from('gym_notifications').select('id, actor_id, checkin_id, kind, emoji, for_day, created_at, read_at').order('created_at', { ascending: false }).limit(30))
    },
    async readNotices() {
      const id = await uid()
      check(await sb.from('gym_notifications').update({ read_at: new Date().toISOString() }).eq('user_id', id).is('read_at', null))
    },
    async pushKey() {
      const { data, error } = await sb.functions.invoke('gym-push', { method: 'GET' })
      if (error || !data?.publicKey) throw new Error('通知服務連不上，等一下再試。')
      return data.publicKey
    },
    async savePush({ endpoint, p256dh, auth }) { check(await sb.rpc('gym_save_push', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth })) },
    async dropPush(endpoint) { check(await sb.rpc('gym_drop_push', { p_endpoint: endpoint })) },

    async getMe() {
      const id = await uid()
      const profile = check(await sb.from('gym_profiles').select('id, display_name, weekly_goal').eq('id', id).maybeSingle())
      const member = check(await sb.from('gym_group_members').select('color').eq('user_id', id).limit(1).maybeSingle())
      return profile ? { id, name: profile.display_name, color: member?.color || 'blue', goal: profile.weekly_goal } : { id, name: '', color: 'blue', goal: 3, needsName: true }
    },
    async updateProfile(name) {
      const id = await uid()
      check(await sb.from('gym_profiles').upsert({ id, display_name: name }))
    },

    async updateGoal(goal) {
      const id = await uid()
      check(await sb.from('gym_profiles').update({ weekly_goal: goal }).eq('id', id))
    },
    async getGroup() {
      const id = await uid()
      const mine = check(await sb.from('gym_group_members').select('group_id').eq('user_id', id).order('joined_at').limit(1).maybeSingle())
      if (!mine) return null
      const group = check(await sb.from('gym_groups').select('id, name, invite_code').eq('id', mine.group_id).single())
      const rows = check(await sb.from('gym_group_members').select('user_id, color').eq('group_id', group.id))
      const profiles = check(await sb.from('gym_profiles').select('id, display_name').in('id', rows.map(r => r.user_id)))
      const names = new Map(profiles.map(p => [p.id, p.display_name]))
      return { ...group, members: rows.map(r => ({ id: r.user_id, name: names.get(r.user_id) || '新朋友', color: r.color })) }
    },
    async createGroup(name) { check(await sb.rpc('gym_create_group', { group_name: name })) },
    async joinGroup(code) {
      const { error } = await sb.rpc('gym_join_group', { code })
      if (error) throw new Error(/not found/.test(error.message) ? '找不到這個邀請碼。' : /full/.test(error.message) ? '這個群組已經滿 8 人了。' : error.message)
    },

    // Your own check-ins come whole; group mates' come through gym_group_checkins,
    // which only carries the photo and note of what was posted today.
    async listCheckins() {
      const id = await uid()
      const [own, mates] = await Promise.all([
        sb.from('gym_checkins').select('id, user_id, local_date, checked_at, note, photo_path, lat, lng, accuracy_m').eq('user_id', id).order('local_date'),
        sb.rpc('gym_group_checkins'),
      ])
      const rows = [...check(own), ...check(mates)].sort((a, b) => a.local_date.localeCompare(b.local_date))
      const urls = await signed(rows.map(r => r.photo_path))
      return rows.map(r => ({ ...r, photo_url: urls.get(r.photo_path) || null }))
    },
    async listReactions() {
      return check(await sb.from('gym_reactions').select('checkin_id, user_id, emoji').order('created_at'))
    },
    async setReaction(checkin_id, emoji, on) {
      if (on) {
        const { error } = await sb.from('gym_reactions').insert({ checkin_id, emoji })
        if (error && error.code !== '23505') throw new Error(error.code === '42501' ? '只能在朋友今天貼出來的打卡下按表情。' : error.message)
        tellFriends()
      } else {
        const id = await uid()
        check(await sb.from('gym_reactions').delete().match({ checkin_id, emoji, user_id: id }))
      }
    },
    async addCheckin({ photo, note, local_date, location }) {
      const id = await uid()
      const path = photo ? `${id}/checkins/${local_date}-${crypto.randomUUID().slice(0, 8)}.jpg` : null
      if (photo) check(await sb.storage.from(BUCKET).upload(path, photo, { contentType: 'image/jpeg' }))
      const { error } = await sb.from('gym_checkins').insert({
        local_date, note: note || null, photo_path: path,
        lat: location?.lat ?? null, lng: location?.lng ?? null, accuracy_m: location?.accuracy ?? null,
      })
      if (error) {
        if (path) await sb.storage.from(BUCKET).remove([path])
        throw new Error(error.code === '23505' ? '這天已經打過卡了。' : error.code === '42501' ? '只能打這週的卡，這天已經過了。' : error.message)
      }
      if (photo) tellFriends()
    },
    async addCheckinPhoto(checkin, photo) {
      const id = await uid()
      const path = `${id}/checkins/${checkin.local_date}-${crypto.randomUUID().slice(0, 8)}.jpg`
      check(await sb.storage.from(BUCKET).upload(path, photo, { contentType: 'image/jpeg' }))
      const { data, error } = await sb.from('gym_checkins').update({ photo_path: path }).eq('id', checkin.id).select('id')
      if (error || !data.length) {
        await sb.storage.from(BUCKET).remove([path])
        throw new Error(error?.message || '這次打卡不能再補照片了。')
      }
      tellFriends()
    },
    async deleteCheckin(id) {
      const row = check(await sb.from('gym_checkins').delete().eq('id', id).select('photo_path').single())
      if (row?.photo_path) await sb.storage.from(BUCKET).remove([row.photo_path])
    },

    async listInbody() {
      const rows = check(await sb.from('gym_inbody').select('*').order('measured_on'))
      const urls = await signed(rows.map(r => r.photo_path))
      return rows.map(r => ({ ...r, photo_url: urls.get(r.photo_path) || null }))
    },
    async addInbody(record, photo) {
      const id = await uid()
      let photo_path = null
      if (photo) {
        photo_path = `${id}/inbody/${record.measured_on}-${crypto.randomUUID().slice(0, 8)}.jpg`
        check(await sb.storage.from(BUCKET).upload(photo_path, photo, { contentType: 'image/jpeg' }))
      }
      check(await sb.from('gym_inbody').insert({ ...record, photo_path }))
    },
    /**
     * Photos saved before the smaller setting, or from an old copy of the app, get shrunk in place.
     * Each person can only rewrite their own folder, so this runs for the signed-in person's photos.
     * Only files clearly over the limit are touched, and a file is replaced only if it gets at least 20% smaller.
     */
    async shrinkOldPhotos() {
      const id = await uid()
      if (!id) return 0
      let done = 0
      for (const [folder, setting] of [['checkins', CHECKIN_PHOTO], ['inbody', INBODY_PHOTO]]) {
        const { data: files } = await sb.storage.from(BUCKET).list(`${id}/${folder}`, { limit: 1000 })
        for (const f of files || []) {
          const size = f.metadata?.size || 0
          if (size <= setting.maxBytes * 1.25) continue
          const path = `${id}/${folder}/${f.name}`
          try {
            const { data: original } = await sb.storage.from(BUCKET).download(path)
            if (!original) continue
            const smaller = await compressImage(original, setting)
            if (smaller.size > size * 0.8) continue
            const { error } = await sb.storage.from(BUCKET).upload(path, smaller, { contentType: 'image/jpeg', upsert: true })
            if (!error) done++
          } catch { /* leave this one as it is and try again next time */ }
        }
      }
      return done
    },
    async deleteInbody(id) {
      const row = check(await sb.from('gym_inbody').delete().eq('id', id).select('photo_path').single())
      if (row?.photo_path) await sb.storage.from(BUCKET).remove([row.photo_path])
    },

  }
}
