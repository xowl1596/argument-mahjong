import { useState } from 'react'
import { BANK_BONUS, SEAL, usageLimit } from '../data/abilities'
import { endHint, points, riichiCost, roundName, WINDS } from '../game/engine'
import { dealerOf } from '../game/score'
import type { Session } from '../net/protocol'
import { AbilityCard, Chips, Sheet } from './parts'
import { ResultSheet } from './ResultSheet'

export function Table({ session }: { session: Session }) {
  const s = session.view
  const [result, setResult] = useState(false)
  const [sealing, setSealing] = useState<number | null>(null)
  const hint = endHint(s)
  return (
    <div className="stack">
      <header className="round">
        <h1>{roundName(s)}</h1>
        <p>{s.honba}본장{s.settings.trackScore || s.kyotaku ? ` · 공탁 ${points(s.kyotaku)}` : ''}</p>
      </header>
      {hint && <p className="banner">{hint}</p>}
      <ScoreList session={session} riichi />
      <PublicStrip session={session} />
      {session.seats.map((seat) => {
        const p = s.players[seat]
        return (
          <section key={seat}>
            <h2>{session.seats.length > 1 ? `${p.name}의 능력` : '내 능력'}</h2>
            <div className="stack">
              {p.abilities.map((a) => {
                const limit = usageLimit(a.id)
                const left = limit ? limit.count - a.used : null
                const bonus = s.settings.trackScore ? BANK_BONUS[a.id] : undefined
                return (
                  <AbilityCard key={a.id} id={a.id} dim={a.sealed || left === 0}>
                    {a.sealed ? <span className="muted">이번 국에는 봉인됐어요</span> : (limit || bonus) && (
                      <>
                        {limit && (
                          <button disabled={left === 0} onClick={() => (a.id === SEAL ? setSealing(seat) : session.act({ type: 'use', seat, id: a.id }))}>
                            {left === 0 ? (limit.per === 'hand' ? '이번 국에 다 썼어요' : '다 썼어요') : `사용하기${limit.count > 1 ? ` (${left}번 남음)` : ''}`}
                          </button>
                        )}
                        {bonus && <button onClick={() => session.act({ type: 'bonus', seat, id: a.id })}>은행에서 {points(bonus)} 받기</button>}
                      </>
                    )}
                  </AbilityCard>
                )
              })}
            </div>
          </section>
        )
      })}
      {session.isHost && <button className="primary sticky" onClick={() => setResult(true)}>국 끝내기</button>}
      {session.isHost && <HostTools session={session} />}
      <details className="panel">
        <summary>지난 기록</summary>
        <ol className="log">{[...s.log].reverse().map((l) => <li key={l.id}>{l.text}</li>)}</ol>
      </details>
      {result && <ResultSheet session={session} onClose={() => setResult(false)} />}
      {sealing !== null && <SealSheet session={session} seat={sealing} onClose={() => setSealing(null)} />}
    </div>
  )
}

export function ScoreList({ session, riichi }: { session: Session; riichi?: boolean }) {
  const s = session.view
  const [open, setOpen] = useState<string | null>(null)
  const dealer = dealerOf(s)
  return (
    <>
      <ul className="scores">
        {s.players.map((p, i) => (
          <li key={i} data-dealer={i === dealer || undefined}>
            <span className="tile">{WINDS[(i - dealer + 4) % 4]}</span>
            <span className="who">
              <strong>{p.name}</strong>
              {p.device === 'remote' && !p.online && (
                session.isHost
                  ? <button className="quiet small" onClick={() => session.act({ type: 'seat', seat: i, name: p.name, device: 'none' })}>연결 끊김, 대신 조작하기</button>
                  : <small>연결 끊김</small>
              )}
            </span>
            {s.settings.trackScore && <span className="score" data-minus={p.score < 0 || undefined}>{p.score.toLocaleString('ko-KR')}</span>}
            {riichi && (session.seats.includes(i) ? (
              <button className="riichi" aria-pressed={p.riichi !== null} onClick={() => session.act({ type: 'riichi', seat: i })}>
                {p.riichi !== null ? '리치 중' : riichiCost(s, i) === 1000 ? '리치' : `리치 ${riichiCost(s, i).toLocaleString('ko-KR')}`}
              </button>
            ) : p.riichi !== null && <span className="riichi-on">리치 중</span>)}
            {p.abilities.length > 0 && (
              <span className="owned">
                {p.abilities.map((a, k) => a.id === '' ? <span key={k} className="chip">공개 전</span> : (
                  <button key={k} className="chip" data-sealed={a.sealed || undefined} onClick={() => setOpen(a.id)}>{a.id}</button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      {open && <Sheet title="능력 설명" onClose={() => setOpen(null)}><AbilityCard id={open} /></Sheet>}
    </>
  )
}

export function PublicStrip({ session }: { session: Session }) {
  const { publics } = session.view
  if (!publics.length) return null
  return (
    <section>
      <h2>공용 능력</h2>
      <div className="stack">{publics.map((id) => <AbilityCard key={id} id={id} />)}</div>
    </section>
  )
}

function SealSheet({ session, seat, onClose }: { session: Session; seat: number; onClose: () => void }) {
  return (
    <Sheet title="봉인할 능력 고르기" onClose={onClose}>
      {session.view.players.map((p, i) => i !== seat && (
        <Chips key={i} label={p.name} options={p.abilities.map((a) => ({ value: a.id, label: a.id }))} isOn={() => false} onPick={(id) => {
          session.act({ type: 'use', seat, id: SEAL, target: { seat: i, id } })
          onClose()
        }} />
      ))}
    </Sheet>
  )
}

export function HostTools({ session }: { session: Session }) {
  const s = session.view
  const [open, setOpen] = useState<'transfer' | 'end' | null>(null)
  return (
    <div className="tools">
      <button className="quiet" onClick={() => session.undo?.()}>되돌리기</button>
      {s.settings.trackScore && <button className="quiet" onClick={() => setOpen('transfer')}>점수 옮기기</button>}
      <button className="quiet" onClick={() => setOpen('end')}>게임 끝내기</button>
      {open === 'transfer' && <TransferSheet session={session} onClose={() => setOpen(null)} />}
      {open === 'end' && (
        <Sheet title="게임을 끝낼까요?" onClose={() => setOpen(null)}>
          <p className="lead">지금 점수로 순위를 정해요. 잘못 눌렀다면 끝난 뒤에도 되돌릴 수 있어요.</p>
          <button className="primary" onClick={() => session.act({ type: 'endGame' })}>게임 끝내기</button>
        </Sheet>
      )}
    </div>
  )
}

function TransferSheet({ session, onClose }: { session: Session; onClose: () => void }) {
  const BANK = -1
  const options = [...session.view.players.map((p, i) => ({ value: i, label: p.name })), { value: BANK, label: '은행' }]
  const [from, setFrom] = useState(BANK)
  const [to, setTo] = useState(0)
  const [amount, setAmount] = useState(1000)
  return (
    <Sheet title="점수 옮기기" onClose={onClose}>
      <p className="hint">능력 때문에 점수를 주고받을 때 써요.</p>
      <Chips label="내는 쪽" options={options} isOn={(v) => v === from} onPick={setFrom} />
      <Chips label="받는 쪽" options={options} isOn={(v) => v === to} onPick={setTo} />
      <label className="field">
        <span className="field-label">점수</span>
        <input type="number" inputMode="numeric" min={100} step={100} value={amount || ''} onChange={(e) => setAmount(Math.round(Number(e.target.value)))} />
      </label>
      <button className="primary" disabled={from === to || !(amount > 0)} onClick={() => {
        session.act({ type: 'transfer', from: from === BANK ? null : from, to: to === BANK ? null : to, amount })
        onClose()
      }}>옮기기</button>
    </Sheet>
  )
}

export function End({ session, leave }: { session: Session; leave: () => void }) {
  const s = session.view
  // 동점이면 첫 친에 가까운 사람이 앞선다
  const ranking = s.players.map((p, i) => ({ p, i })).sort((a, b) => b.p.score - a.p.score || a.i - b.i)
  return (
    <div className="stack">
      <h1>게임 종료</h1>
      <ol className="ranking">
        {ranking.map(({ p, i }, rank) => (
          <li key={i}>
            {s.settings.trackScore && <span className="tile">{rank + 1}</span>}
            <span className="grow"><strong>{p.name}</strong><small>{p.abilities.map((a) => a.id).join(', ')}</small></span>
            {s.settings.trackScore && <span className="score">{p.score.toLocaleString('ko-KR')}</span>}
          </li>
        ))}
      </ol>
      {s.kyotaku > 0 && <p className="hint">가져가지 않은 공탁이 {points(s.kyotaku)} 남았어요.</p>}
      {session.isHost && <button className="primary" onClick={() => session.act({ type: 'newGame' })}>같은 사람들과 다시 하기</button>}
      {session.isHost && <button className="quiet" onClick={() => session.undo?.()}>되돌리기</button>}
      <button className="quiet" onClick={leave}>나가기</button>
    </div>
  )
}
