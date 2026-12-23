import {
  BANK_BONUS, FREE_RIICHI, HEAVY_RIICHI, idsOf, PHOENIX, PUBLIC_CONFLICTS, REVIVE, SEAL, TIER_NAME, usageLimit, USURP,
  type Tier,
} from '../data/abilities'
import { dealerOf, lastRound } from './score'
import type { Action, Owned, Player, Settings, State } from './types'

/** 0 이상 n 미만의 정수 */
export type Rng = (n: number) => number
export const cryptoRng: Rng = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n

export class RuleError extends Error {}
function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new RuleError(message)
}

export const DEFAULT_SETTINGS: Settings = {
  length: 'half',
  startScore: 25000,
  price: { silver: 2000, gold: 4000, prism: 8000 },
  perGame: 2,
  floor: 1000,
  trackScore: true,
}

export const WINDS = ['동', '남', '서', '북']
export const roundName = (s: State) => `${WINDS[Math.floor(s.round / 4)]}${(s.round % 4) + 1}국`
export const points = (n: number) => `${n.toLocaleString('ko-KR')}점`

const emptyPlayer = (): Player => ({
  name: '', device: 'empty', online: false, score: 0, abilities: [], bought: 0, wins: 0, riichi: null, draft: null, ready: false,
})

export function createState(settings = DEFAULT_SETTINGS): State {
  return {
    phase: 'lobby', settings, players: [0, 1, 2, 3].map(emptyPlayer), round: 0, honba: 0, kyotaku: 0, repeat: false,
    hand: 0, usurper: null, publics: [], publicDraw: null, removedPublics: [], log: [],
  }
}

const publicRounds = (s: Settings) => (s.length === 'half' ? [0, 4] : [0, 2])
const freeTier = (s: Settings, round: number): Tier | undefined =>
  (s.length === 'half' ? { 0: 'silver', 2: 'gold', 4: 'prism' } : { 0: 'silver', 1: 'gold', 2: 'prism' })[round as 0 | 2] as Tier | undefined

function draw(pool: string[], n: number, rng: Rng): string[] {
  const rest = [...pool]
  const out: string[] = []
  while (out.length < n && rest.length) out.push(rest.splice(rng(rest.length), 1)[0])
  return out
}

/** 아무도 갖지 않았고 지금 후보로 나와 있지도 않은 능력 */
export function deck(s: State, tier: Tier): string[] {
  const out = new Set(s.players.flatMap((p) => [...p.abilities.map((a) => a.id), ...(p.draft?.cards ?? [])]))
  return idsOf(tier).filter((id) => !out.has(id))
}

function publicDeck(s: State): string[] {
  const blocked = new Set([...s.publics, ...s.removedPublics, ...(s.publicDraw?.cards ?? [])])
  for (const [a, b] of PUBLIC_CONFLICTS) {
    if (s.publics.includes(a)) blocked.add(b)
    if (s.publics.includes(b)) blocked.add(a)
  }
  return idsOf('public').filter((id) => !blocked.has(id))
}

/** 친부터 차례로 후보 3장을 준다. 더미가 모자라면 앞사람이 돌려놓을 때까지 기다린다. */
function dealDrafts(s: State, rng: Rng) {
  for (let i = 0; i < 4; i++) {
    const d = s.players[(dealerOf(s) + i) % 4].draft
    if (!d || d.cards) continue
    const pool = deck(s, d.tier)
    const othersHolding = s.players.some((p) => p.draft?.tier === d.tier && p.draft.cards)
    if (pool.length >= 3 || (pool.length > 0 && !othersHolding)) d.cards = draw(pool, 3, rng)
  }
}

function say(s: State, text: string) {
  s.log.push({ id: (s.log.at(-1)?.id ?? 0) + 1, text })
  if (s.log.length > 60) s.log.shift()
}

function beginHand(s: State, rng: Rng) {
  s.hand++
  s.usurper = null
  for (const p of s.players) {
    p.riichi = null
    p.draft = null
    p.ready = false
    for (const a of p.abilities) {
      a.sealed = false
      if (usageLimit(a.id)?.per === 'hand') a.used = 0
    }
  }
  say(s, `${roundName(s)}${s.honba ? ` ${s.honba}본장` : ''} 시작`)
  if (!s.repeat && publicRounds(s.settings).includes(s.round)) {
    s.phase = 'public'
    s.publicDraw = { cards: draw(publicDeck(s), 3, rng), votes: [null, null, null, null] }
  } else enterFree(s, rng)
}

function enterFree(s: State, rng: Rng) {
  const tier = freeTier(s.settings, s.round)
  if (s.repeat || !tier) return enterShop(s)
  s.phase = 'free'
  for (const p of s.players) p.draft = { tier, cards: null }
  dealDrafts(s, rng)
}

function enterShop(s: State) {
  reveal(s)
  s.phase = s.repeat || s.round === 0 || s.settings.perGame === 0 ? 'play' : 'shop'
}

function reveal(s: State) {
  for (const p of s.players)
    for (const a of p.abilities)
      if (a.fresh) {
        a.fresh = false
        say(s, `${p.name}: '${a.id}' 획득`)
      }
}

function choosePublic(s: State, id: string, rng: Rng) {
  s.publics.push(id)
  s.publicDraw = null
  say(s, `공용 능력 '${id}' 적용`)
  enterFree(s, rng)
}

export function buyProblem(s: State, seat: number, tier: Tier): string | null {
  const p = s.players[seat]
  if (s.phase !== 'shop' || p.ready || p.draft) return '지금은 살 수 없어요'
  if (p.bought >= s.settings.perGame) return `게임에서 ${s.settings.perGame}장까지만 살 수 있어요`
  if (s.settings.trackScore && p.score - s.settings.price[tier] < s.settings.floor) return `산 뒤에 ${points(s.settings.floor)} 이상 남아야 해요`
  if (deck(s, tier).length === 0 && !s.players.some((o) => o.draft?.tier === tier)) return '남은 능력이 없어요'
  return null
}

export function riichiCost(s: State, seat: number): number {
  const has = (p: Player, id: string) => p.abilities.some((a) => a.id === id && !a.sealed && !a.fresh)
  const own = has(s.players[seat], FREE_RIICHI) ? 0 : 1000
  return own + (s.players.some((p, i) => i !== seat && has(p, HEAVY_RIICHI)) ? 1000 : 0)
}

const owned = (s: State, seat: number, id: string): Owned => {
  const a = s.players[seat].abilities.find((x) => x.id === id)
  need(a, '가지고 있지 않은 능력이에요')
  need(!a.sealed, '이번 국에는 봉인된 능력이에요')
  return a
}

/** 원본을 바꾸지 않고 다음 상태를 돌려준다. 규칙에 어긋나면 RuleError를 던진다. */
export function reduce(prev: State, a: Action, rng: Rng = cryptoRng): State {
  const s: State = structuredClone(prev)
  const track = s.settings.trackScore
  switch (a.type) {
    case 'settings':
      need(s.phase === 'lobby', '게임 중에는 설정을 바꿀 수 없어요')
      s.settings = a.settings
      break
    case 'seat': {
      const p = s.players[a.seat]
      p.name = a.name.trim().slice(0, 10)
      p.device = a.device
      p.online = a.device !== 'empty'
      break
    }
    case 'swap':
      need(s.phase === 'lobby', '게임 중에는 자리를 바꿀 수 없어요')
      ;[s.players[a.a], s.players[a.b]] = [s.players[a.b], s.players[a.a]]
      break
    case 'start':
      need(s.phase === 'lobby', '이미 시작했어요')
      need(s.players.every((p) => p.device !== 'empty' && p.name), '네 자리를 모두 채워 주세요')
      for (const p of s.players) p.score = s.settings.startScore
      beginHand(s, rng)
      break
    case 'vote': {
      need(s.publicDraw && s.publicDraw.cards.includes(a.id), '지금은 고를 수 없어요')
      s.publicDraw.votes[a.seat] = a.id
      // 폰이 없는 사람은 말로 합의에 참여한다
      const votes = s.publicDraw.votes.filter((_, i) => ['host', 'remote'].includes(s.players[i].device))
      if (votes.every((v) => v === a.id)) choosePublic(s, a.id, rng)
      break
    }
    case 'settleVote': {
      need(s.publicDraw, '지금은 정할 수 없어요')
      const votes = s.publicDraw.votes
      const count = (id: string) => votes.filter((v) => v === id).length
      const max = Math.max(...s.publicDraw.cards.map(count))
      need(max > 0, '먼저 한 명 이상 골라 주세요')
      const top = s.publicDraw.cards.filter((id) => count(id) === max)
      choosePublic(s, top[rng(top.length)], rng)
      break
    }
    case 'replacePublic': {
      const d = s.publicDraw
      need(d && d.cards.includes(a.id), '지금은 바꿀 수 없어요')
      const next = draw(publicDeck(s), 1, rng)[0]
      need(next, '남은 공용 능력이 없어요')
      d.cards[d.cards.indexOf(a.id)] = next
      d.votes = d.votes.map((v) => (v === a.id ? null : v))
      s.removedPublics.push(a.id)
      break
    }
    case 'pick': {
      const p = s.players[a.seat]
      need(p.draft?.cards?.includes(a.id), '고를 수 없는 능력이에요')
      p.abilities.push({ id: a.id, used: 0, sealed: false, fresh: true })
      p.draft = null
      if (s.phase === 'shop') p.ready = true
      dealDrafts(s, rng)
      if (s.players.some((x) => x.draft)) break
      if (s.phase === 'free') enterShop(s)
      else if (s.players.every((x) => x.ready)) {
        reveal(s)
        s.phase = 'play'
      }
      break
    }
    case 'buy': {
      const problem = buyProblem(s, a.seat, a.tier)
      need(!problem, problem ?? '')
      const p = s.players[a.seat]
      if (track) p.score -= s.settings.price[a.tier]
      p.bought++
      p.draft = { tier: a.tier, cards: null }
      say(s, `${p.name}: ${TIER_NAME[a.tier]} 뽑기권 구매 (${points(s.settings.price[a.tier])})`)
      dealDrafts(s, rng)
      break
    }
    case 'ready': {
      const p = s.players[a.seat]
      need(s.phase === 'shop' && !p.draft, '지금은 넘길 수 없어요')
      p.ready = true
      if (s.players.every((x) => x.ready)) {
        reveal(s)
        s.phase = 'play'
      }
      break
    }
    case 'use': {
      need(s.phase === 'play', '국이 진행 중일 때만 쓸 수 있어요')
      const p = s.players[a.seat]
      const o = owned(s, a.seat, a.id)
      const limit = usageLimit(a.id)
      need(limit, '상시 능력은 사용 표시가 필요 없어요')
      need(o.used < limit.count, '이미 다 쓴 능력이에요')
      if (a.id === SEAL) {
        need(a.target && a.target.seat !== a.seat, '봉인할 능력을 골라 주세요')
        need(!(o.lastTarget?.seat === a.target.seat && o.lastTarget.hand === s.hand - 1), '같은 사람을 두 국 연속으로 고를 수 없어요')
        const t = s.players[a.target.seat].abilities.find((x) => x.id === a.target!.id)
        need(t, '가지고 있지 않은 능력이에요')
        t.sealed = true
        o.lastTarget = { seat: a.target.seat, hand: s.hand }
        say(s, `${p.name}: ${s.players[a.target.seat].name}의 '${t.id}' 봉인`)
      } else say(s, `${p.name}: '${a.id}' 사용`)
      if (a.id === USURP) {
        need(s.usurper === null && dealerOf(s) !== a.seat, '지금은 친이 될 수 없어요')
        s.usurper = a.seat
        if (track) p.score -= 3000
        s.kyotaku += 3000
      }
      if (track && a.id === REVIVE) p.score += 8000
      if (track && a.id === PHOENIX) p.score = 15000
      o.used++
      break
    }
    case 'bonus': {
      owned(s, a.seat, a.id)
      const amount = BANK_BONUS[a.id]
      need(s.phase === 'play' && track && amount, '지금은 받을 수 없어요')
      s.players[a.seat].score += amount
      say(s, `${s.players[a.seat].name}: '${a.id}'로 은행에서 ${points(amount)}`)
      break
    }
    case 'riichi': {
      need(s.phase === 'play', '국이 진행 중일 때만 할 수 있어요')
      const p = s.players[a.seat]
      if (p.riichi !== null) {
        if (track) p.score += p.riichi
        s.kyotaku -= p.riichi
        p.riichi = null
        say(s, `${p.name}: 리치 취소`)
      } else {
        const cost = riichiCost(s, a.seat)
        need(!track || p.score >= cost, '리치봉을 낼 점수가 모자라요')
        if (track) p.score -= cost
        s.kyotaku += cost
        p.riichi = cost
        say(s, `${p.name}: 리치${cost ? '' : ' (리치봉 없음)'}`)
      }
      break
    }
    case 'transfer': {
      need(Number.isInteger(a.amount) && a.amount > 0 && a.from !== a.to, '점수를 확인해 주세요')
      if (a.from !== null) s.players[a.from].score -= a.amount
      if (a.to !== null) s.players[a.to].score += a.amount
      const who = (x: number | null) => (x === null ? '은행' : s.players[x].name)
      say(s, `${who(a.from)} → ${who(a.to)} ${points(a.amount)}`)
      break
    }
    case 'finishHand': {
      need(s.phase === 'play', '진행 중인 국이 없어요')
      const r = a.result
      const winners = r.kind === 'ron' ? r.wins.map((w) => w.seat) : r.kind === 'tsumo' ? [r.win.seat] : []
      need(r.kind !== 'ron' || (winners.length > 0 && !winners.includes(r.loser)), '화료한 사람을 확인해 주세요')
      winners.forEach((w) => s.players[w].wins++)
      if (winners.length) s.kyotaku = 0
      if (track) s.players.forEach((p, i) => (p.score += a.deltas[i]))
      const names = winners.map((w) => s.players[w].name).join(', ')
      say(s, { ron: `${names} 론`, tsumo: `${names} 쯔모`, draw: '황패유국', abort: '도중유국', manual: '국 종료' }[r.kind])
      s.repeat = a.repeat
      s.honba = a.honba
      if (!a.repeat) {
        if (s.round >= lastRound(s)) {
          finish(s)
          break
        }
        s.round++
      }
      beginHand(s, rng)
      break
    }
    case 'endGame':
      need(s.phase !== 'lobby' && s.phase !== 'end', '진행 중인 게임이 없어요')
      finish(s)
      break
    case 'newGame': {
      const fresh = createState(s.settings)
      fresh.players = s.players.map((p) => ({ ...emptyPlayer(), name: p.name, device: p.device, online: p.online }))
      return fresh
    }
  }
  return s
}

function finish(s: State) {
  s.phase = 'end'
  s.publicDraw = null
  if (s.publics.includes('야키토리') && s.settings.trackScore) {
    const losers = s.players.map((p, i) => (p.wins === 0 ? i : -1)).filter((i) => i >= 0)
    for (const l of losers) {
      s.players.forEach((p, i) => (p.score += i === l ? -9000 : 3000))
      say(s, `${s.players[l].name}: 야키토리 벌점 ${points(9000)}`)
    }
  }
  say(s, '게임 종료')
}

/** 해당 자리에 보여도 되는 정보만 남긴다. 아직 공개 전인 능력은 id가 빈 문자열이 된다. */
export function viewFor(s: State, seats: number[]): State {
  const v = structuredClone(s)
  v.players.forEach((p, i) => {
    if (seats.includes(i)) return
    if (p.draft?.cards) p.draft.cards = p.draft.cards.map(() => '')
    for (const a of p.abilities) if (a.fresh) a.id = ''
  })
  return v
}

/** 게임을 끝낼 조건이 됐으면 이유를 알려 준다. 끝낼지는 방장이 정한다. */
export function endHint(s: State): string | null {
  if (!s.settings.trackScore || s.phase === 'end' || s.phase === 'lobby') return null
  const low = s.players.find((p) => p.score < 0)
  if (low) return `${low.name}의 점수가 0점 아래예요. '기사회생'이나 '불사조'가 없으면 게임을 끝내세요.`
  const top = s.players.find((p) => p.score >= 40000)
  if (top && s.publics.includes('결승선') && s.hand > 1) return `'결승선': ${top.name}의 점수가 40,000점 이상이에요.`
  return null
}

