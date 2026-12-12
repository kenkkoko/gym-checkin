// Where a check-in was made. Read only when the person ticks the box, rounded to about 10 metres.

export function readLocation() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('這個瀏覽器拿不到位置。'))
    navigator.geolocation.getCurrentPosition(
      pos => resolve({
        lat: Math.round(pos.coords.latitude * 1e4) / 1e4,
        lng: Math.round(pos.coords.longitude * 1e4) / 1e4,
        accuracy: Math.max(10, Math.round(pos.coords.accuracy)),
      }),
      err => reject(new Error(err.code === 1 ? '你沒有允許讀取位置，這次就不附地點。' : '找不到位置，這次就不附地點。')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    )
  })
}

export const mapsUrl = ({ lat, lng }) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
