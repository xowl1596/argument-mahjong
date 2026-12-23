import { describe, expect, it } from 'vitest'
import { ABILITIES, idsOf } from '../src/data/abilities'
import { buyProblem, createState, DEFAULT_SETTINGS, reduce, viewFor, type Rng } from '../src/game/engine'
import { outcome } from '../src/game/score'
import type { HandResult, State } from '../src/game/types'

const seeded = (seed: number): Rng => (n) => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return (seed >> 8) % n
}

function started(rng = seeded(1), settings = DEFAULT_SETTINGS): State {
  let s = createState(settings)
  for (let i = 0; i < 4; i++) s = reduce(s, { type: 'seat', seat: i, name: `P${i}`, device: i ? 'none' : 'host' })
  return reduce(s, { type: 'start' }, rng)
}
/** 공용과 무료 능력을 아무거나 골라 국 시작까지 진행한다 */
function toPlay(s: State, rng = seeded(2)): State {
  while (s.phase !== 'play') {
    if (s.publicDraw) s = reduce(s, { type: 'vote', seat: 0, id: s.publicDraw.cards[0] }, rng)
    else {
      const seat = s.players.findIndex((p) => p.draft?.cards)
      if (seat >= 0) s = reduce(s, { type: 'pick', seat, id: s.players[seat].draft!.cards![0] }, rng)
      else s = reduce(s, { type: 'ready', seat: s.players.findIndex((p) => !p.ready) }, rng)
    }
  }
  return s
}
const end = (s: State, result: HandResult, rng = seeded(3)) => reduce(s, { type: 'finishHand', result, ...outcome(s, result) }, rng)
const plain = (s: State): State => ({ ...s, publics: [] })
const win = (seat: number, han: number, fu = 30, yakuman = 0) => ({ seat, han, fu, yakuman })
const noDraw: HandResult = { kind: 'draw', tenpai: [] }

describe('능력 데이터', () => {
  it('문서와 개수가 같고 이름이 겹치지 않는다', () => {
    expect([idsOf('public').length, idsOf('silver').length, idsOf('gold').length, idsOf('prism').length]).toEqual([24, 23, 26, 16])
    expect(new Set(ABILITIES.map((a) => a.id)).size).toBe(89)
  })
})

describe('진행', () => {
  it('동1국은 공용, 실버 순이고 뽑기권은 없다', () => {
    let s = started()
    expect(s.phase).toBe('public')
    expect(s.publicDraw!.cards).toHaveLength(3)
    s = reduce(s, { type: 'vote', seat: 0, id: s.publicDraw!.cards[1] }, seeded(5))
    expect(s.phase).toBe('free')
    expect(new Set(s.players.flatMap((p) => p.draft!.cards!)).size).toBe(12)
    s = toPlay(s)
    expect(s.players.every((p) => p.abilities.length === 1 && idsOf('silver').includes(p.abilities[0].id))).toBe(true)
  })

  it('반장전 내내 등급과 공용 공개 시점이 규칙과 같다', () => {
    let s = started()
    const seen: string[] = []
    while (s.phase !== 'end') {
      const tag: string[] = []
      while (s.phase !== 'play') {
        const name = s.phase === 'free' ? s.players.find((p) => p.draft)!.draft!.tier : s.phase
        if (tag.at(-1) !== name) tag.push(name)
        const seat = s.players.findIndex((p) => p.draft?.cards)
        if (s.publicDraw) s = reduce(s, { type: 'vote', seat: 0, id: s.publicDraw.cards[0] }, seeded(s.hand))
        else if (seat >= 0) s = reduce(s, { type: 'pick', seat, id: s.players[seat].draft!.cards![0] }, seeded(s.hand))
        else s = reduce(s, { type: 'ready', seat: s.players.findIndex((p) => !p.ready) })
      }
      seen.push(tag.join('+'))
      s = end(s, noDraw)
    }
    expect(seen).toEqual(['public+silver', 'shop', 'gold+shop', 'shop', 'public+prism+shop', 'shop', 'shop', 'shop'])
    expect(s.publics).toHaveLength(2)
  })

  it('모두가 프리즘을 살 수 있는 만큼 사도 더미가 모자라지 않고 겹치지 않는다', () => {
    for (let seed = 1; seed < 30; seed++) {
      const rng = seeded(seed)
      let s = started(rng, { ...DEFAULT_SETTINGS, startScore: 100000 })
      while (s.round < 6) {
        while (s.phase !== 'play') {
          const seat = s.players.findIndex((p) => p.draft?.cards)
          const buyer = s.players.findIndex((_, i) => !buyProblem(s, i, 'prism'))
          if (s.publicDraw) s = reduce(s, { type: 'vote', seat: 0, id: s.publicDraw.cards[0] }, rng)
          else if (buyer >= 0) s = reduce(s, { type: 'buy', seat: buyer, tier: 'prism' }, rng)
          else if (seat >= 0) s = reduce(s, { type: 'pick', seat, id: s.players[seat].draft!.cards![0] }, rng)
          else s = reduce(s, { type: 'ready', seat: s.players.findIndex((p) => !p.ready) })
        }
        s = end(s, noDraw, rng)
      }
      const all = s.players.flatMap((p) => p.abilities.map((a) => a.id))
      expect(all).toHaveLength(20)
      expect(new Set(all).size).toBe(20)
    }
  })

  it('연장된 국에는 능력도 뽑기권도 없다', () => {
    let s = plain(toPlay(started()))
    s = end(s, { kind: 'tsumo', win: win(0, 1) })
    expect([s.phase, s.round, s.honba, s.repeat]).toEqual(['play', 0, 1, true])
  })

  it('뽑기권은 점수를 내고, 남는 점수와 횟수 제한을 지킨다', () => {
    let s = plain(toPlay(started()))
    s = end(s, noDraw)
    expect(s.phase).toBe('shop')
    s.players[1].score = 8500
    expect(buyProblem(s, 1, 'prism')).toContain('1,000점')
    s = reduce(s, { type: 'buy', seat: 1, tier: 'gold' })
    expect(s.players[1].score).toBe(4500)
    expect(() => reduce(s, { type: 'buy', seat: 1, tier: 'silver' })).toThrow()
    s = reduce(s, { type: 'pick', seat: 1, id: s.players[1].draft!.cards![0] })
    expect(() => reduce(s, { type: 'buy', seat: 1, tier: 'silver' })).toThrow()
    s.players[2].bought = 2
    expect(buyProblem(s, 2, 'silver')).toContain('2장')
  })

  it('다른 사람의 후보와 아직 공개 전인 능력은 숨긴다', () => {
    let s = started()
    s = reduce(s, { type: 'vote', seat: 0, id: s.publicDraw!.cards[0] })
    s = reduce(s, { type: 'pick', seat: 2, id: s.players[2].draft!.cards![0] })
    const v = viewFor(s, [1])
    expect(v.players[0].draft!.cards).toEqual(['', '', ''])
    expect(v.players[1].draft!.cards).toEqual(s.players[1].draft!.cards)
    expect(v.players[2].abilities[0].id).toBe('')
  })

  it('함께 쓸 수 없는 공용 능력은 후보로 나오지 않는다', () => {
    for (let seed = 1; seed < 200; seed++) {
      let s = toPlay(started(seeded(seed)))
      s = { ...s, publics: ['흉내만관', '연장 금지'], round: 3, repeat: false }
      s = end(s, noDraw, seeded(seed))
      expect(s.publicDraw!.cards).not.toContain('흉내역만')
      expect(s.publicDraw!.cards).not.toContain('두둑한 본장')
    }
  })
})

describe('점수', () => {
  const base = () => plain(toPlay(started()))
  it('론', () => {
    expect(outcome(base(), { kind: 'ron', loser: 0, wins: [win(1, 2)] }).deltas).toEqual([-2000, 2000, 0, 0])
    expect(outcome(base(), { kind: 'ron', loser: 1, wins: [win(0, 3)] }).deltas).toEqual([5800, -5800, 0, 0])
    expect(outcome(base(), { kind: 'ron', loser: 1, wins: [win(2, 4)] }).deltas).toEqual([0, -7700, 7700, 0])
    expect(outcome(base(), { kind: 'ron', loser: 1, wins: [win(2, 0, 0, 2)] }).deltas).toEqual([0, -64000, 64000, 0])
  })
  it('쯔모', () => {
    expect(outcome(base(), { kind: 'tsumo', win: win(1, 4, 20) }).deltas).toEqual([-2600, 5200, -1300, -1300])
    expect(outcome(base(), { kind: 'tsumo', win: win(0, 5) }).deltas).toEqual([12000, -4000, -4000, -4000])
  })
  it('더블론은 가까운 사람이 본장과 공탁을 받는다', () => {
    const s = { ...base(), honba: 2, kyotaku: 2000 }
    expect(outcome(s, { kind: 'ron', loser: 2, wins: [win(1, 1), win(3, 1)] }).deltas).toEqual([0, 1000, -2600, 3600])
  })
  it("'두둑한 본장'과 '연장 금지'", () => {
    const s = { ...base(), honba: 1, publics: ['두둑한 본장'] }
    expect(outcome(s, { kind: 'tsumo', win: win(1, 1) }).deltas).toEqual([-1000, 2600, -800, -800])
    expect(outcome({ ...base(), publics: ['연장 금지'] }, { kind: 'draw', tenpai: [0] })).toEqual({ deltas: [3000, -1000, -1000, -1000], repeat: false, honba: 0 })
  })
  it('유국에 친이 노텐이면 본장이 쌓이고 다음 국으로 간다', () => {
    expect(outcome(base(), { kind: 'draw', tenpai: [1, 2] })).toEqual({ deltas: [-1500, 1500, 1500, -1500], repeat: false, honba: 1 })
  })
})

describe('능력 사용', () => {
  const withAbility = (seat: number, id: string) => {
    const s = plain(toPlay(started()))
    s.players.forEach((p) => (p.abilities = []))
    s.players[seat].abilities = [{ id, used: 0, sealed: false, fresh: false }]
    return s
  }
  it('국 1회 능력은 다음 국에 돌아오고 게임 1회 능력은 돌아오지 않는다', () => {
    let s = withAbility(1, '대청소')
    s = reduce(s, { type: 'use', seat: 1, id: '대청소' })
    expect(() => reduce(s, { type: 'use', seat: 1, id: '대청소' })).toThrow()
    s = end(s, { kind: 'abort' })
    expect(s.players[1].abilities[0].used).toBe(0)
    let g = withAbility(1, '기사회생')
    g.players[1].score = -500
    g = end(reduce(g, { type: 'use', seat: 1, id: '기사회생' }), { kind: 'abort' })
    expect([g.players[1].score, g.players[1].abilities[0].used]).toEqual([7500, 1])
  })
  it('친을 빼앗으면 연장 없이 원래 친의 다음 사람으로 넘어간다', () => {
    let s = withAbility(2, '왕위를 계승하는 중입니다')
    s = reduce(s, { type: 'use', seat: 2, id: '왕위를 계승하는 중입니다' })
    expect([s.usurper, s.kyotaku, s.players[2].score]).toEqual([2, 3000, 22000])
    const o = outcome(s, { kind: 'tsumo', win: win(2, 5) })
    expect(o).toEqual({ deltas: [-4000, -4000, 15000, -4000], repeat: false, honba: 0 })
    s = end(s, { kind: 'tsumo', win: win(2, 5) })
    expect([s.round, s.usurper, s.kyotaku]).toEqual([1, null, 0])
  })
  it('봉인된 능력은 그 국에만 쓸 수 없다', () => {
    let s = withAbility(1, '대청소')
    s.players[0].abilities = [{ id: '능력 봉인', used: 0, sealed: false, fresh: false }]
    const seal = { type: 'use', seat: 0, id: '능력 봉인', target: { seat: 1, id: '대청소' } } as const
    s = reduce(s, seal)
    expect(() => reduce(s, { type: 'use', seat: 1, id: '대청소' })).toThrow('봉인')
    s = end(s, { kind: 'abort' })
    expect(s.players[1].abilities[0].sealed).toBe(false)
    expect(() => reduce(s, seal)).toThrow('두 국 연속')
  })
  it('리치봉은 외상 리치와 무거운 리치를 반영한다', () => {
    let s = withAbility(1, '외상 리치')
    s.players[2].abilities = [{ id: '무거운 리치', used: 0, sealed: false, fresh: false }]
    s = reduce(s, { type: 'riichi', seat: 1 })
    s = reduce(s, { type: 'riichi', seat: 2 })
    s = reduce(s, { type: 'riichi', seat: 3 })
    expect([s.players.map((p) => p.score), s.kyotaku]).toEqual([[25000, 24000, 24000, 23000], 4000])
    s = reduce(s, { type: 'riichi', seat: 3 })
    expect([s.players[3].score, s.kyotaku]).toEqual([25000, 2000])
  })
  it('야키토리는 게임이 끝날 때 계산한다', () => {
    let s = { ...plain(toPlay(started())), publics: ['야키토리'] }
    s.players[0].wins = s.players[1].wins = s.players[2].wins = 1
    s = reduce(s, { type: 'endGame' })
    expect(s.players.map((p) => p.score)).toEqual([28000, 28000, 28000, 16000])
  })
})
