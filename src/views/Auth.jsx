import { useState } from 'react'

export function Auth({ store }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setError('')
    try { await store.signIn(email.trim()); setSent(true) } catch (err) { setError(err.message || '寄信沒有成功，再試一次。') } finally { setBusy(false) }
  }

  async function google() {
    setBusy(true); setError('')
    try { await store.signInWithGoogle() } catch (err) { setError(err.message || 'Google 登入沒有成功，再試一次。'); setBusy(false) }
  }

  return (
    <main className="app-main">
      <header className="app-head"><h1>健身打卡</h1></header>
      <p className="text-lg fg-text-strong m(0)">上傳健身房照片打卡，跟朋友比誰去得多。</p>
      {sent ? (
        <div className="alert alert-success" role="status">
          <div className="alert-body">
            <p className="alert-title">登入連結寄到 {email} 了</p>
            <p className="alert-description">打開信裡的連結就會回到這裡。沒看到的話，看一下垃圾郵件。</p>
          </div>
        </div>
      ) : (
        <form className="section sheet sheet-raised" onSubmit={submit}>
          <button type="button" className="btn btn-brand btn-lg" disabled={busy} onClick={google}>用 Google 登入</button>
          <p className="text-sm fg-text-muted m(0)">或收一封登入信</p>
          <label className="field">
            Email
            <input className="input" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          </label>
          {error ? <p className="field-error" role="alert">{error}</p> : null}
          <button type="submit" className="btn btn-lg" disabled={busy}>{busy ? '寄送中…' : '寄登入連結給我'}</button>
        </form>
      )}
    </main>
  )
}

export function NamePrompt({ store, onDone }) {
  const [name, setName] = useState('')
  return (
    <main className="app-main">
      <header className="app-head"><h1>歡迎</h1></header>
      <form className="section sheet sheet-raised" onSubmit={async e => { e.preventDefault(); await store.updateProfile(name.trim()); onDone() }}>
        <label className="field">
          朋友會看到的名字
          <input className="input" required maxLength={30} value={name} onChange={e => setName(e.target.value)} placeholder="Kai" />
        </label>
        <button type="submit" className="btn btn-brand btn-lg">開始</button>
      </form>
    </main>
  )
}
