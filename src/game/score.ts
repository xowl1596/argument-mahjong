import type { HandResult, State, Win } from './types'

const up100 = (n: number) => Math.ceil(n / 100) * 100

/** 자가 론 기준 배수를 곱하기 전의 기본점 */
export function basePoints({ han, fu, yakuman }: Pick<Win, 'han' | 'fu' | 'yakuman'>): number {
  if (yakuman > 0) return 8000 * yakuman
  if (han >= 13) return 8000
  if (han >= 11) return 6000
  if (han >= 8) return 4000
  if (han >= 6) return 3000
  if (han >= 5) return 2000
  return Math.min(2000, fu * 2 ** (han + 2))
}

export const dealerOf = (s: State) => s.usurper ?? s.round % 4
export const lastRound = (s: State) => (s.settings.length === 'half' ? 7 : 3)

export interface Outcome {
  deltas: number[]
  repeat: boolean
  honba: number
}

/** 화료·유국 결과로 점수 이동과 다음 국을 계산한다. 능력 효과는 방장이 따로 고친다. */
export function outcome(s: State, r: HandResult): Outcome {
  const deltas = [0, 0, 0, 0]
  const dealer = dealerOf(s)
  const honbaEach = s.publics.includes('두둑한 본장') ? 500 : 100
  let dealerStays = false
  let honbaGrows = false

  if (r.kind === 'ron') {
    // 본장과 공탁은 쏜 사람의 다음 차례부터 가장 가까운 화료자가 받는다
    const order = [...r.wins].sort((a, b) => ((a.seat - r.loser + 4) % 4) - ((b.seat - r.loser + 4) % 4))
    order.forEach((w, i) => {
      const pay = up100(basePoints(w) * (w.seat === dealer ? 6 : 4)) + (i === 0 ? s.honba * honbaEach * 3 : 0)
      deltas[w.seat] += pay + (i === 0 ? s.kyotaku : 0)
      deltas[r.loser] -= pay
      if (w.seat === dealer) dealerStays = true
    })
    honbaGrows = dealerStays
  } else if (r.kind === 'tsumo') {
    const { win } = r
    const base = basePoints(win)
    for (let seat = 0; seat < 4; seat++) {
      if (seat === win.seat) continue
      const pay = up100(base * (win.seat === dealer || seat === dealer ? 2 : 1)) + s.honba * honbaEach
      deltas[seat] -= pay
      deltas[win.seat] += pay
    }
    deltas[win.seat] += s.kyotaku
    dealerStays = honbaGrows = win.seat === dealer
  } else if (r.kind === 'draw') {
    const n = r.tenpai.length
    if (n > 0 && n < 4) {
      for (let seat = 0; seat < 4; seat++) deltas[seat] = r.tenpai.includes(seat) ? 3000 / n : -3000 / (4 - n)
    }
    dealerStays = r.tenpai.includes(dealer)
    honbaGrows = true
  } else if (r.kind === 'abort') {
    dealerStays = honbaGrows = true
  }

  const noRepeat = s.publics.includes('연장 금지')
  if (noRepeat || s.usurper !== null) dealerStays = false
  if (noRepeat || (s.usurper !== null && r.kind !== 'draw' && r.kind !== 'abort')) honbaGrows = false
  return { deltas, repeat: dealerStays, honba: honbaGrows ? s.honba + 1 : 0 }
}
