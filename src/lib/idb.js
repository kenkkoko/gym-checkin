// A tiny key-value store on IndexedDB, falling back to memory where the page may not keep data.
const memory = new Map()
let dbPromise

function open() {
  if (!dbPromise) {
    dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open('gym-checkin-demo', 1)
        req.onupgradeneeded = () => req.result.createObjectStore('kv')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(null)
      } catch { resolve(null) }
    })
  }
  return dbPromise
}

export async function get(key) {
  const db = await open()
  if (!db) return memory.get(key)
  return new Promise(resolve => {
    const req = db.transaction('kv').objectStore('kv').get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(memory.get(key))
  })
}

export async function set(key, value) {
  memory.set(key, value)
  const db = await open()
  if (!db) return
  await new Promise(resolve => {
    const tx = db.transaction('kv', 'readwrite')
    tx.objectStore('kv').put(value, key)
    tx.oncomplete = tx.onerror = () => resolve()
  })
}
