import type { Tier } from '../data/abilities'

export type Phase = 'lobby' | 'public' | 'free' | 'shop' | 'play' | 'end'

export interface Settings {
  length: 'half' | 'east'
  startScore: number
  price: Record<Tier, number>
  /** 게임 전체에서 살 수 있는 뽑기권 수 */
  perGame: number
  /** 뽑기권을 산 뒤 남아야 하는 점수 */
  floor: number
  /** 끄면 점수는 실물 점봉으로만 관리한다 */
  trackScore: boolean
}

export interface Owned {
  id: string
  used: number
  sealed: boolean
  /** 모두 고를 때까지 다른 사람에게 숨긴다 */
  fresh: boolean
  /** 능력 봉인: 마지막으로 고른 사람과 그때의 국 번호 */
  lastTarget?: { seat: number; hand: number }
}

export interface Draft {
  tier: Tier
  /** null이면 더미가 모자라 순서를 기다리는 중 */
  cards: string[] | null
}

export interface Player {
  name: string
  /** host: 방장 기기, remote: 자기 폰, none: 폰 없음(방장이 대신 조작), empty: 빈자리 */
  device: 'host' | 'remote' | 'none' | 'empty'
  online: boolean
  score: number
  abilities: Owned[]
  bought: number
  wins: number
  riichi: number | null
  draft: Draft | null
  /** 이번 국의 뽑기권 구매를 마쳤는지 */
  ready: boolean
}

export interface State {
  phase: Phase
  settings: Settings
  players: Player[]
  /** 0 = 동1국 … 7 = 남4국 */
  round: number
  honba: number
  kyotaku: number
  /** 연장된 국인지 */
  repeat: boolean
  /** 지금까지 시작한 국의 수(연장 포함) */
  hand: number
  usurper: number | null
  publics: string[]
  publicDraw: { cards: string[]; votes: (string | null)[] } | null
  /** 이미 쓰는 룰이라 뺀 공용 능력 */
  removedPublics: string[]
  log: { id: number; text: string }[]
}

export interface Win {
  seat: number
  /** 1~13. 13은 헤아림 역만 */
  han: number
  fu: number
  /** 역만이면 배수(1 = 역만, 2 = 더블역만), 아니면 0 */
  yakuman: number
}

export type HandResult =
  | { kind: 'ron'; loser: number; wins: Win[] }
  | { kind: 'tsumo'; win: Win }
  | { kind: 'draw'; tenpai: number[] }
  | { kind: 'abort' }
  | { kind: 'manual' }

export type Action =
  | { type: 'settings'; settings: Settings }
  | { type: 'seat'; seat: number; name: string; device: Player['device'] }
  | { type: 'swap'; a: number; b: number }
  | { type: 'start' }
  | { type: 'vote'; seat: number; id: string }
  | { type: 'settleVote' }
  | { type: 'replacePublic'; id: string }
  | { type: 'pick'; seat: number; id: string }
  | { type: 'buy'; seat: number; tier: Tier }
  | { type: 'ready'; seat: number }
  | { type: 'use'; seat: number; id: string; target?: { seat: number; id: string } }
  | { type: 'bonus'; seat: number; id: string }
  | { type: 'riichi'; seat: number }
  | { type: 'transfer'; from: number | null; to: number | null; amount: number }
  | { type: 'finishHand'; result: HandResult; deltas: number[]; repeat: boolean; honba: number }
  | { type: 'endGame' }
  | { type: 'newGame' }

/** 다른 사람의 폰에서 보낼 수 있는 행동. 모두 자기 자리에만 쓸 수 있다. */
export const PLAYER_ACTIONS = ['vote', 'pick', 'buy', 'ready', 'use', 'bonus', 'riichi'] as const
