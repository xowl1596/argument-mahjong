import { useState } from 'react'
import { TIER_NAME, type Tier } from '../data/abilities'
import { buyProblem, points, roundName } from '../game/engine'
import type { Session } from '../net/protocol'
import { AbilityCard } from './parts'
import { HostTools, PublicStrip, ScoreList } from './Table'

/** 국을 시작하기 전: 공용 능력 → 무료 개인 능력 → 뽑기권 */
export function Setup({ session }: { session: Session }) {
  const s = session.view
  return (
    <div className="stack">
      <h1>{roundName(s)} 준비</h1>
      {s.phase === 'public' ? <PublicVote session={session} /> : <Drafts session={session} />}
      {s.phase !== 'public' && <PublicStrip session={session} />}
      <ScoreList session={session} />
      {session.isHost && <HostTools session={session} />}
    </div>
  )
}

function PublicVote({ session }: { session: Session }) {
  const s = session.view
  const draw = s.publicDraw!
  const me = session.seats[0]
  const [choice, setChoice] = useState<string | null>(null)
  const voters = s.players.flatMap((p, i) => (p.device === 'host' || p.device === 'remote' ? [i] : []))
  const solo = voters.length === 1
  const selected = choice && draw.cards.includes(choice) ? choice : draw.votes[me]
  return (
    <section className="stack">
      <p className="lead">
        네 명에게 모두 적용할 공용 능력을 함께 정해 주세요. {solo ? '합의한 카드를 고르면 돼요.' : '모두 같은 카드를 고르면 바로 정해져요.'}
      </p>
      {draw.cards.map((id) => {
        const names = voters.filter((i) => draw.votes[i] === id).map((i) => s.players[i].name)
        return (
          <AbilityCard key={id} id={id} selected={selected === id} onClick={() => {
            setChoice(id)
            if (!solo) session.act({ type: 'vote', seat: me, id })
          }}>
            {!solo && <span className="muted">{names.length ? `${names.join(', ')} 선택` : '아직 고른 사람 없음'}</span>}
            {session.isHost && <button className="quiet" onClick={() => session.act({ type: 'replacePublic', id })}>이미 쓰는 룰이라 바꾸기</button>}
          </AbilityCard>
        )
      })}
      {session.isHost && (solo ? (
        <button className="primary" disabled={!selected} onClick={() => session.act({ type: 'vote', seat: me, id: selected! })}>이 능력으로 정하기</button>
      ) : (
        <button onClick={() => session.act({ type: 'settleVote' })}>합의가 안 되면 다수결로 정하기</button>
      ))}
    </section>
  )
}

function Drafts({ session }: { session: Session }) {
  const s = session.view
  const [chosen, setChosen] = useState<string | null>(null)
  const [shown, setShown] = useState<number | null>(null)
  const mine = session.seats
  const busy = (i: number) => s.players[i].draft || (s.phase === 'shop' && !s.players[i].ready)
  const seat = mine.find((i) => busy(i) && (s.phase === 'shop' || s.players[i].draft?.cards)) ?? mine.find(busy)
  const waiting = s.players.filter((_, i) => busy(i)).map((p) => p.name)

  if (seat === undefined) return <p className="lead" role="status">{waiting.join(', ')} 님이 고르는 중이에요.</p>

  const p = s.players[seat]
  // 기기를 돌려 쓰면 다음 사람에게 넘긴 뒤에 후보를 보여 준다
  if (mine.length > 1 && shown !== seat)
    return (
      <section className="stack pass">
        <p className="lead"><strong>{p.name}</strong> 님 차례예요. 기기를 넘겨주세요.</p>
        <button className="primary" onClick={() => setShown(seat)}>{p.name} 님이 확인하기</button>
      </section>
    )

  if (p.draft) {
    if (!p.draft.cards) return <p className="lead" role="status">남은 카드가 모자라 앞사람이 고르기를 기다리고 있어요.</p>
    const cards = p.draft.cards
    const pick = chosen && cards.includes(chosen) ? chosen : null
    return (
      <section className="stack">
        <p className="lead"><strong>{p.name}</strong> 님, {TIER_NAME[p.draft.tier]} 능력 {cards.length}개 중 하나를 골라 주세요.</p>
        {cards.map((id) => <AbilityCard key={id} id={id} selected={pick === id} onClick={() => setChosen(id)} />)}
        <button className="primary sticky" disabled={!pick} onClick={() => {
          session.act({ type: 'pick', seat, id: pick! })
          setShown(null)
        }}>{pick ? `'${pick}' 갖기` : '카드를 골라 주세요'}</button>
      </section>
    )
  }

  const left = s.settings.perGame - p.bought
  return (
    <section className="stack">
      <p className="lead"><strong>{p.name}</strong> 님, 능력 뽑기권을 살까요? {left > 0 ? `앞으로 ${left}장 더 살 수 있어요.` : '더 살 수 없어요.'}</p>
      <div className="tickets">
        {(['silver', 'gold', 'prism'] as Tier[]).map((tier) => {
          const problem = buyProblem(s, seat, tier)
          return (
            <button key={tier} className={`ticket ${tier}`} disabled={!!problem} onClick={() => session.act({ type: 'buy', seat, tier })}>
              <strong>{TIER_NAME[tier]}</strong>
              <span>{points(s.settings.price[tier])}</span>
              {problem && left > 0 && <small>{problem}</small>}
            </button>
          )
        })}
      </div>
      {!s.settings.trackScore && <p className="hint">산 만큼 점봉을 은행에 내 주세요.</p>}
      <button className="primary" onClick={() => {
        session.act({ type: 'ready', seat })
        setShown(null)
      }}>사지 않고 넘어가기</button>
    </section>
  )
}
