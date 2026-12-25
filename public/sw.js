// Shows phone notifications. It stores nothing and never touches page loading.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('push', e => {
  let m = {}
  try { m = e.data.json() } catch { /* shown with the plain title below */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title || '健身打卡有新動態', { body: m.body || '', tag: m.tag, renotify: !!m.tag, icon: '/icon-192.png', data: { tab: m.tab || 'checkin' } }),
    self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage('gym-news'))),
  ]))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const tab = e.notification.data?.tab || 'checkin'
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    if (list[0]) { list[0].postMessage({ open: tab }); return list[0].focus() }
    return self.clients.openWindow(`/#${tab}`)
  }))
})
