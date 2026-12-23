// All dates the app compares are local calendar days written as YYYY-MM-DD.
export const pad = n => String(n).padStart(2, '0')
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => ymd(new Date())
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d) }

/** Monday of the week that holds the day. */
export const weekStart = s => { const d = parseYmd(s); const back = (d.getDay() + 6) % 7; d.setDate(d.getDate() - back); return ymd(d) }
/** The local day a check-in was posted, which is later than its own day when it was made up. */
export const postedDay = c => (c.checked_at ? ymd(new Date(c.checked_at)) : null)
export const isMadeUp = c => !!c.checked_at && postedDay(c) > c.local_date
/** On the group's board today: made for today, or a missed day posted today. */
export const onBoard = (c, now = today()) => c.local_date === now || postedDay(c) === now
export const monthStart = s => s.slice(0, 8) + '01'
export const yearStart = s => s.slice(0, 5) + '01-01'

export const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000)

const weekdays = ['日', '一', '二', '三', '四', '五', '六']
export const formatDay = s => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}（${weekdays[d.getDay()]}）` }
export const formatShort = s => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}` }
export const formatTime = iso => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
