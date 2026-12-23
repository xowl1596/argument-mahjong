import list from './abilities.json'

export type Tier = 'silver' | 'gold' | 'prism'
export interface Ability {
  id: string
  name: string
  tier: Tier | 'public'
  /** 공용: 로컬 역/규칙, 개인: 공격/방어/패 조작/견제 */
  kind: string
  /** 공용 로컬 역의 판수 */
  value?: string
  /** 개인 능력의 사용 횟수: 상시, 국 1회, 게임 2회 … */
  usage?: string
  text: string
}

export const ABILITIES = list as Ability[]
const byId = new Map(ABILITIES.map((a) => [a.id, a]))
export const ability = (id: string) => byId.get(id)!
export const idsOf = (tier: Ability['tier']) => ABILITIES.filter((a) => a.tier === tier).map((a) => a.id)

export const TIER_NAME = { silver: '실버', gold: '골드', prism: '프리즘', public: '공용' } as const

/** 사용 횟수 제한. 상시 능력은 null */
export function usageLimit(id: string): { per: 'hand' | 'game'; count: number } | null {
  const m = /^(국|게임) (\d+)회$/.exec(ability(id).usage ?? '')
  return m ? { per: m[1] === '국' ? 'hand' : 'game', count: Number(m[2]) } : null
}

/** 함께 적용할 수 없는 공용 능력 */
export const PUBLIC_CONFLICTS: [string, string][] = [
  ['흉내만관', '흉내역만'],
  ['연장 금지', '두둑한 본장'],
]

/** 조건이 맞을 때 은행에서 받는 점수. 버튼 한 번으로 받는다. */
export const BANK_BONUS: Record<string, number> = {
  '티끌 모아': 1500,
  응급처치: 1000,
  '꼴찌 수당': 1000,
  '팝콘 가져와': 1000,
  '승자 맞히기': 1500,
  '텐파이 장인': 2000,
}

export const SEAL = '능력 봉인'
export const USURP = '왕위를 계승하는 중입니다'
export const REVIVE = '기사회생'
export const PHOENIX = '불사조'
export const FREE_RIICHI = '외상 리치'
export const HEAVY_RIICHI = '무거운 리치'
