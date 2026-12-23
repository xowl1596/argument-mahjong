import Peer from 'peerjs'
import type { Action, State } from '../game/types'

export type ToHost =
  | { t: 'join'; token: string; name: string; seat?: number }
  | { t: 'act'; action: Action }
  | { t: 'pong' }

export type ToGuest =
  | { t: 'view'; view: State; seat: number }
  /** 게임이 이미 시작돼 어느 자리로 돌아갈지 골라야 할 때 */
  | { t: 'choose'; seats: { seat: number; name: string }[] }
  | { t: 'error'; message: string }
  | { t: 'ping' }

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6
export const makeCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (n) => LETTERS[n % LETTERS.length]).join('')
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
export const peerId = (code: string) => `augment-mahjong-${code}`

/**
 * 폰끼리 직접 연결한다(WebRTC). 처음 서로를 찾을 때만 PeerJS의 공개 중계를 쓴다.
 * 다른 중계를 쓰려면 빌드할 때 VITE_PEER_HOST와 VITE_PEER_PORT를 넣는다.
 */
export function openPeer(id?: string): Peer {
  const host = import.meta.env.VITE_PEER_HOST as string | undefined
  const options = host ? { host, port: Number(import.meta.env.VITE_PEER_PORT), path: '/', secure: false } : {}
  return id ? new Peer(id, options) : new Peer(options)
}

export interface Session {
  view: State
  isHost: boolean
  /** 이 기기에서 조작하는 자리 */
  seats: number[]
  code: string | null
  status: string | null
  act(action: Action): void
  undo?(): void
  close(): void
}

export interface Listener {
  update(): void
  notice(message: string): void
}
