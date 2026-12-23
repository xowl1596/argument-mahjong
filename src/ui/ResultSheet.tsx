import { useState } from 'react'
import { points } from '../game/engine'
import { outcome } from '../game/score'
import type { HandResult, Win } from '../game/types'
import type { Session } from '../net/protocol'
import { Chips, Sheet } from './parts'

const KINDS = [
  { value: 'ron', label: '론' },
  { value: 'tsumo', label: '쯔모' },
  { value: 'draw', label: '황패유국' },
  { value: 'abort', label: '도중유국' },
  { value: 'manual', label: '직접 입력' },
] as const
type Kind = (typeof KINDS)[number]['value']

const HANDS: { label: string; han: number; yakuman: number }[] = [
  ...[1, 2, 3, 4].map((han) => ({ label: `${han}판`, han, yakuman: 0 })),
  { label: '만관', han: 5, yakuman: 0 },
  { label: '하네만', han: 6, yakuman: 0 },
  { label: '배만', han: 8, yakuman: 0 },
  { label: '삼배만', han: 11, yakuman: 0 },
  { label: '역만', han: 13, yakuman: 1 },
  { label: '더블역만', han: 13, yakuman: 2 },
  { label: '트리플역만', han: 13, yakuman: 3 },
]
const FU = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110]

/** 방장이 국의 결과를 입력한다. 계산된 점수는 능력에 맞춰 고칠 수 있다. */
export function ResultSheet({ session, onClose }: { session: Session; onClose: () => void }) {
  const s = session.view
  const track = s.settings.trackScore
  const seats = s.players.map((p, i) => ({ value: i, label: p.name }))
  const [kind, setKind] = useState<Kind>('ron')
  const [wins, setWins] = useState<Win[]>([])
  const [loser, setLoser] = useState<number | null>(null)
  const [tenpai, setTenpai] = useState<number[]>([])
  const [edited, setEdited] = useState<Record<number, string>>({})
  const [repeatChoice, setRepeat] = useState<boolean | null>(null)

  // 입력이 바뀌면 손으로 고친 값은 버리고 다시 계산한다
  const change = (f: () => void) => {
    f()
    setEdited({})
    setRepeat(null)
  }

  let result: HandResult | null = null
  if (kind === 'ron') result = wins.length && loser !== null && !wins.some((w) => w.seat === loser) ? { kind, loser, wins } : null
  else if (kind === 'tsumo') result = wins.length === 1 ? { kind, win: wins[0] } : null
  else if (kind === 'draw') result = { kind, tenpai }
  else result = { kind }

  const out = result && outcome(s, result)
  const deltas = out?.deltas.map((d, i) => (edited[i] === undefined ? d : Math.round(Number(edited[i]) || 0)))
  const repeat = repeatChoice ?? out?.repeat ?? false

  const toggleWinner = (seat: number) =>
    change(() => {
      const fresh: Win = { seat, han: 1, fu: 30, yakuman: 0 }
      if (wins.some((w) => w.seat === seat)) setWins(wins.filter((w) => w.seat !== seat))
      else setWins(kind === 'tsumo' ? [fresh] : [...wins, fresh].slice(-3))
    })
  const setWin = (seat: number, patch: Partial<Win>) => change(() => setWins(wins.map((w) => (w.seat === seat ? { ...w, ...patch } : w))))

  return (
    <Sheet title="국 끝내기" onClose={onClose}>
      <Chips label="결과" options={[...KINDS]} isOn={(v) => v === kind} onPick={(v) => change(() => {
        setKind(v)
        setWins([])
      })} />
      {(kind === 'ron' || kind === 'tsumo') && (
        <Chips label={kind === 'ron' ? '화료한 사람 (여러 명 가능)' : '화료한 사람'} options={seats} isOn={(v) => wins.some((w) => w.seat === v)} onPick={toggleWinner} />
      )}
      {kind === 'ron' && <Chips label="쏘인 사람" options={seats.filter((o) => !wins.some((w) => w.seat === o.value))} isOn={(v) => v === loser} onPick={(v) => change(() => setLoser(v))} />}
      {track && (kind === 'ron' || kind === 'tsumo') && wins.map((w) => (
        <div key={w.seat} className="panel">
          <Chips label={`${s.players[w.seat].name}의 점수`} options={HANDS.map((h) => ({ value: h.label, label: h.label }))}
            isOn={(v) => HANDS.some((h) => h.label === v && h.han === w.han && h.yakuman === w.yakuman)}
            onPick={(v) => setWin(w.seat, HANDS.filter((h) => h.label === v).map(({ han, yakuman }) => ({ han, yakuman }))[0])} />
          {w.han <= 4 && <Chips label="부수" options={FU.map((f) => ({ value: f, label: `${f}부` }))} isOn={(v) => v === w.fu} onPick={(fu) => setWin(w.seat, { fu })} />}
        </div>
      ))}
      {kind === 'draw' && <Chips label="텐파이한 사람" options={seats} isOn={(v) => tenpai.includes(v)} onPick={(v) => change(() => setTenpai(tenpai.includes(v) ? tenpai.filter((t) => t !== v) : [...tenpai, v]))} />}

      {out && deltas ? (
        <>
          {track && (
            <div className="deltas">
              <span className="field-label">점수 변화 (능력이 있으면 고쳐 주세요)</span>
              {s.players.map((p, i) => (
                <label key={i}>
                  <span className="grow">{p.name}</span>
                  <input type="text" inputMode="text" aria-label={`${p.name} 점수 변화`} value={edited[i] ?? String(out.deltas[i])} onChange={(e) => setEdited({ ...edited, [i]: e.target.value.replace(/[^\d-]/g, '') })} />
                  <span className="after">{points(p.score + deltas[i])}</span>
                </label>
              ))}
            </div>
          )}
          <Chips label="다음" options={[{ value: 'next', label: '다음 국으로' }, { value: 'repeat', label: '친 연장' }]} isOn={(v) => repeat === (v === 'repeat')} onPick={(v) => setRepeat(v === 'repeat')} />
          <button className="primary" onClick={() => {
            const honba = repeat === out.repeat ? out.honba : repeat ? s.honba + 1 : 0
            session.act({ type: 'finishHand', result: result!, deltas, repeat, honba })
            onClose()
          }}>확정하기</button>
        </>
      ) : (
        <p className="hint">{kind === 'ron' ? '화료한 사람과 쏘인 사람을 골라 주세요.' : '화료한 사람을 골라 주세요.'}</p>
      )}
    </Sheet>
  )
}
