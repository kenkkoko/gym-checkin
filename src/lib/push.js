// Phone notifications through Web Push. On iPhone this only exists once the site is on the home screen.
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isApple = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const installed = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

const bytes = key => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const parts = sub => { const j = sub.toJSON(); return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth } }
const current = async () => (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) || null

/** 'demo' | 'install' | 'unsupported' | 'denied' | 'off' | 'on' */
export async function pushState(store) {
  if (store.mode === 'demo') return 'demo'
  if (!supported()) return isApple() && !installed() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  return Notification.permission === 'granted' && await current() ? 'on' : 'off'
}

export async function turnOnPush(store) {
  // Asked first, while the tap still counts: iPhone refuses the question otherwise.
  if (await Notification.requestPermission() !== 'granted') throw new Error('手機沒有允許通知。')
  await navigator.serviceWorker.register('/sw.js')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(await store.pushKey()) })
  await store.savePush(parts(sub))
}

export async function turnOffPush(store) {
  if (store.mode === 'demo' || !supported()) return
  const sub = await current()
  if (!sub) return
  await store.dropPush(sub.endpoint)
  await sub.unsubscribe()
}

/** On opening: this phone, if it has push on, belongs to whoever is signed in now. */
export async function refreshPush(store) {
  if (store.mode === 'demo' || !supported() || Notification.permission !== 'granted') return
  const sub = await current()
  if (!sub) return
  await navigator.serviceWorker.register('/sw.js')
  await store.savePush(parts(sub))
}
