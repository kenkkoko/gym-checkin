import { useState } from 'react'
import CopyIcon from '@master/icons-react/native/16/soft/copy'
import { Avatar } from '../components/Avatar.jsx'

export function Friends({ store, me, group, checkins, reload }) {
  const total = id => checkins.filter(c => c.user_id === id).length
  return (
    <>
      <header className="app-head">
        <h1>朋友</h1>
        <p>{group ? `${group.members.length} 人` : '還沒有群組'}</p>
      </header>

      {store.mode === 'demo' ? (
        <div className="alert" role="note">
          <div className="alert-body">
            <p className="alert-title">這是試玩版</p>
            <p className="alert-description">阿哲、小美和 Leo 是假的朋友，資料只存在這個瀏覽器。接上 Supabase 後才能邀請真的朋友。</p>
          </div>
          <button type="button" className="btn btn-xs" onClick={async () => { await store.reset(); await reload() }}>重來</button>
        </div>
      ) : null}

      {group ? <Group group={group} me={me} total={total} /> : <Start store={store} reload={reload} />}

      <Profile store={store} me={me} reload={reload} />
    </>
  )
}

function Group({ group, me, total }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(group.invite_code); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the code is on screen to read */ }
  }
  return (
    <>
      <section className="section sheet sheet-raised" aria-labelledby="invite-title">
        <h2 id="invite-title">{group.name}的邀請碼</h2>
        <div className="flex items-center justify-between gap-md">
          <span className="invite-code num">{group.invite_code}</span>
          <button type="button" className="btn btn-sm" onClick={copy}><CopyIcon className="icon" aria-hidden="true" />{copied ? '複製好了' : '複製'}</button>
        </div>
        <p className="text-sm fg-text-muted m(0)">朋友登入後，在這頁輸入邀請碼就會加入，最多 8 人。</p>
      </section>
      <section className="section sheet sheet-raised" aria-labelledby="members-title">
        <h2 id="members-title">成員</h2>
        <ul className="list">
          {group.members.map(m => (
            <li className="list-row" key={m.id}>
              <span className="list-media"><Avatar member={m} /></span>
              <div className="list-body">
                <p className="list-title">{m.name}{m.id === me.id ? '（你）' : ''}</p>
              </div>
              <span className="list-end">總共 {total(m.id)} 次</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function Start({ store, reload }) {
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = fn => async e => {
    e.preventDefault(); setBusy(true); setError('')
    try { await fn(); await reload() } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <>
      <form className="section sheet sheet-raised" onSubmit={run(() => store.joinGroup(code))} aria-labelledby="join-title">
        <h2 id="join-title">加入朋友的群組</h2>
        <label className="field">
          邀請碼
          <input className="input" required maxLength={6} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="例如 GYM3X7" autoCapitalize="characters" />
        </label>
        <div className="actions"><button type="submit" className="btn btn-primary" disabled={busy}>加入</button></div>
      </form>
      <form className="section sheet sheet-raised" onSubmit={run(() => store.createGroup(name.trim()))} aria-labelledby="create-title">
        <h2 id="create-title">或自己開一個</h2>
        <label className="field">
          群組名稱
          <input className="input" required maxLength={40} value={name} onChange={e => setName(e.target.value)} placeholder="健身小隊" />
        </label>
        <div className="actions"><button type="submit" className="btn" disabled={busy}>建立群組</button></div>
      </form>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </>
  )
}

function Profile({ store, me, reload }) {
  const [name, setName] = useState(me.name)
  const [saved, setSaved] = useState(false)
  async function save(e) {
    e.preventDefault()
    await store.updateProfile(name.trim())
    setSaved(true)
    await reload()
  }
  return (
    <form className="section sheet sheet-raised" onSubmit={save} aria-labelledby="profile-title">
      <h2 id="profile-title">你的名字</h2>
      <label className="field">
        朋友會看到的名字
        <input className="input" required maxLength={30} value={name} onChange={e => { setName(e.target.value); setSaved(false) }} />
      </label>
      <div className="actions">
        {store.mode === 'live' ? <button type="button" className="btn btn-quiet" onClick={() => store.signOut()}>登出</button> : null}
        <button type="submit" className="btn" disabled={name.trim() === me.name}>{saved ? '改好了' : '儲存'}</button>
      </div>
    </form>
  )
}
