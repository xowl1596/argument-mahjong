import { useCallback, useEffect, useRef, useState } from 'react'
import { ABILITIES, TIER_NAME, type Ability } from '../data/abilities'
import rules from '../data/rules.json'
import { GuestSession } from '../net/guest'
import { HostSession, loadSave } from '../net/host'
import { cleanCode, CODE_LENGTH, type Listener, type Session } from '../net/protocol'
import { Lobby } from './Lobby'
import { AbilityCard, Sheet } from './parts'
import { Setup } from './Setup'
import { End, Table } from './Table'

const codeFromUrl = () => cleanCode(new URLSearchParams(location.hash.slice(1)).get('join') ?? '')

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [, redraw] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [book, setBook] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const listener = useRef<Listener>({
    update: () => redraw((n) => n + 1),
    notice: (message) => {
      setNotice(message)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setNotice(null), 4000)
    },
  }).current

  useWakeLock(session !== null)

  const leave = useCallback(() => {
    session?.close()
    setSession(null)
    if (location.hash) history.replaceState(null, '', location.pathname + location.search)
  }, [session])

  let screen
  if (!session) screen = <Home open={setSession} listener={listener} />
  else if (session instanceof GuestSession && !session.joined) screen = <Joining session={session} leave={leave} />
  else {
    const { phase } = session.view
    if (phase === 'lobby') screen = <Lobby session={session} leave={leave} />
    else if (phase === 'end') screen = <End session={session} leave={leave} />
    else if (phase === 'play') screen = <Table session={session} />
    else screen = <Setup session={session} />
  }

  return (
    <>
      <div className="topbar">
        <span className="brand">증강 마작</span>
        {session?.code && <span className="code-small">방 {session.code}</span>}
        <button className="quiet" onClick={() => setBook(true)}>능력과 규칙</button>
      </div>
      {session?.status && !(session instanceof GuestSession && !session.joined) && <p className="banner" role="status">{session.status}</p>}
      <main>{screen}</main>
      {book && <Book onClose={() => setBook(false)} />}
      <div className="toast" role="alert">{notice && <span>{notice}</span>}</div>
    </>
  )
}

function Home({ open, listener }: { open: (s: Session) => void; listener: Listener }) {
  const invited = codeFromUrl()
  const [name, setName] = useState('')
  const [code, setCode] = useState(invited)
  const [names, setNames] = useState<string[] | null>(null)
  const saved = loadSave()
  const myName = name.trim()

  if (names)
    return (
      <form className="stack" onSubmit={(e) => {
        e.preventDefault()
        open(new HostSession(listener, { names: names.map((n, i) => n.trim() || `${i + 1}번`), online: false }))
      }}>
        <h1>네 명의 이름</h1>
        <p className="lead">첫 친부터 앉은 순서(동, 남, 서, 북)대로 적어 주세요.</p>
        {names.map((n, i) => (
          <label key={i} className="field">
            <span className="field-label">{'동남서북'[i]}</span>
            <input value={n} maxLength={10} placeholder={`${i + 1}번`} onChange={(e) => setNames(names.map((old, k) => (k === i ? e.target.value : old)))} />
          </label>
        ))}
        <button className="primary">자리 정하기</button>
        <button type="button" className="quiet" onClick={() => setNames(null)}>뒤로</button>
      </form>
    )

  return (
    <div className="stack">
      <h1>{invited ? '초대받은 방에 들어가기' : '탁자에 둘러앉아 능력을 나눠요'}</h1>
      {saved && saved.state.phase !== 'end' && !invited && (
        <button className="primary" onClick={() => open(new HostSession(listener, { save: saved }))}>
          하던 게임 이어서 하기{saved.code ? ` (방 ${saved.code})` : ''}
        </button>
      )}
      <label className="field">
        <span className="field-label">내 이름</span>
        <input value={name} maxLength={10} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
      </label>
      <form className="join" onSubmit={(e) => {
        e.preventDefault()
        open(new GuestSession(listener, code, myName))
      }}>
        <label className="field">
          <span className="field-label">방 코드</span>
          <input className="code-input" value={code} autoCapitalize="characters" autoComplete="off" onChange={(e) => setCode(cleanCode(e.target.value))} />
        </label>
        <button className={invited ? 'primary' : ''} disabled={!myName || code.length !== CODE_LENGTH}>들어가기</button>
      </form>
      {!invited && (
        <>
          <button className={saved ? '' : 'primary'} disabled={!myName} onClick={() => open(new HostSession(listener, { names: [myName], online: true }))}>
            방 만들기
          </button>
          <button onClick={() => setNames([myName, '', '', ''])}>한 기기로 넷이 쓰기</button>
          <p className="hint">이름을 적고 방을 만들면 나머지 세 명이 자기 폰으로 들어와요. 한 기기로 쓰면 인터넷 없이도 돼요.</p>
        </>
      )}
    </div>
  )
}

function Joining({ session, leave }: { session: GuestSession; leave: () => void }) {
  return (
    <div className="stack">
      <h1>방 {session.code}</h1>
      {session.choices ? (
        <>
          <p className="lead">이미 시작한 게임이에요. 내 자리를 골라 주세요.</p>
          {session.choices.map((c) => (
            <button key={c.seat} onClick={() => session.choose(c.seat)}>{c.name || `${c.seat + 1}번 자리`}</button>
          ))}
        </>
      ) : (
        <p className="lead" role="status">{session.status ?? '자리를 기다리는 중이에요'}</p>
      )}
      <button className="quiet" onClick={leave}>나가기</button>
    </div>
  )
}

function Book({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Ability['tier'] | 'rules'>('public')
  const tabs = [...(['public', 'silver', 'gold', 'prism'] as const).map((t) => [t, TIER_NAME[t]] as const), ['rules', '규칙'] as const]
  return (
    <Sheet title="능력과 규칙" onClose={onClose}>
      <div className="tabs">
        {tabs.map(([t, label]) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{label}</button>
        ))}
      </div>
      {tab === 'rules'
        ? rules.map((r) => (
            <section key={r.title} className="rules">
              <h3>{r.title}</h3>
              <ul>{r.items.map((x) => <li key={x}>{x}</li>)}</ul>
            </section>
          ))
        : ABILITIES.filter((a) => a.tier === tab).map((a) => <AbilityCard key={a.id} id={a.id} />)}
    </Sheet>
  )
}

/** 게임 중에는 화면이 꺼지지 않게 한다. 지원하지 않는 브라우저에서는 아무 일도 하지 않는다. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let gone = false
    const request = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then((l) => (gone ? void l.release() : (lock = l)), () => {})
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [on])
}
