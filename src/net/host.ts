import type { DataConnection, default as Peer } from 'peerjs'
import { createState, reduce, RuleError, viewFor } from '../game/engine'
import { PLAYER_ACTIONS, type Action, type State } from '../game/types'
import { makeCode, openPeer, peerId, type Listener, type Session, type ToGuest, type ToHost } from './protocol'

const SAVE_KEY = 'augment-mahjong-host'
interface Save {
  code: string | null
  state: State
  /** 자리마다 연결된 기기의 토큰 */
  tokens: (string | null)[]
}

export function loadSave(): Save | null {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null')
  } catch {
    return null
  }
}

interface Link {
  conn: DataConnection
  token: string
  seat: number | null
  seen: number
}

/** 방장 기기. 게임 상태의 원본을 갖고, 각 기기에는 볼 수 있는 정보만 보낸다. */
export class HostSession implements Session {
  isHost = true
  status: string | null = null
  code: string | null
  private state: State
  private tokens: (string | null)[]
  private past: State[] = []
  private links = new Set<Link>()
  private peer?: Peer
  private timer?: ReturnType<typeof setInterval>
  private closed = false

  constructor(private listener: Listener, start: { save: Save } | { names: string[]; online: boolean }) {
    if ('save' in start) {
      ;({ code: this.code, state: this.state, tokens: this.tokens } = start.save)
      this.state.players.forEach((p) => p.device === 'remote' && (p.online = false))
    } else {
      this.code = start.online ? makeCode() : null
      this.state = createState()
      this.tokens = [null, null, null, null]
      start.names.forEach((name, seat) => {
        this.state = reduce(this.state, { type: 'seat', seat, name, device: seat === 0 ? 'host' : 'none' })
      })
    }
    if (this.code) {
      this.open()
      this.timer = setInterval(() => this.heartbeat(), 4000)
    }
    this.save()
  }

  get seats() {
    return this.state.players.flatMap((p, i) => (p.device === 'host' || p.device === 'none' ? [i] : []))
  }
  get view() {
    return viewFor(this.state, this.seats)
  }

  act(action: Action) {
    try {
      this.apply(action)
    } catch (e) {
      if (!(e instanceof RuleError)) throw e
      this.listener.notice(e.message)
    }
  }

  undo() {
    const prev = this.past.pop()
    if (!prev) return this.listener.notice('되돌릴 내용이 없어요')
    // 접속 상태는 지금 것을 유지한다
    prev.players.forEach((p, i) => {
      p.device = this.state.players[i].device
      p.online = this.state.players[i].online
      p.name = this.state.players[i].name
    })
    this.state = prev
    this.publish()
  }

  close() {
    this.closed = true
    clearInterval(this.timer)
    this.peer?.destroy()
    localStorage.removeItem(SAVE_KEY)
  }

  private apply(action: Action) {
    const next = reduce(this.state, action)
    if (action.type === 'swap') {
      const t = this.tokens
      ;[t[action.a], t[action.b]] = [t[action.b], t[action.a]]
      for (const l of this.links) l.seat = l.seat === action.a ? action.b : l.seat === action.b ? action.a : l.seat
    }
    if (action.type === 'seat' || this.state.phase === 'lobby') this.past = []
    else this.past = [...this.past.slice(-39), this.state]
    this.state = next
    this.publish()
  }

  private publish() {
    for (const l of this.links) this.sendView(l)
    this.save()
    this.listener.update()
  }

  private save() {
    const save: Save = { code: this.code, state: this.state, tokens: this.tokens }
    localStorage.setItem(SAVE_KEY, JSON.stringify(save))
  }

  private sendView(l: Link) {
    if (l.seat !== null && l.conn.open) this.send(l, { t: 'view', view: viewFor(this.state, [l.seat]), seat: l.seat })
  }
  private send(l: Link, m: ToGuest) {
    if (l.conn.open) l.conn.send(m)
  }

  private setStatus(status: string | null) {
    this.status = status
    this.listener.update()
  }

  private open() {
    if (this.closed) return
    this.setStatus('방을 여는 중이에요')
    const peer = openPeer(peerId(this.code!))
    this.peer = peer
    peer.on('open', () => this.setStatus(null))
    peer.on('connection', (conn) => this.accept(conn))
    peer.on('disconnected', () => {
      if (this.closed || peer.destroyed) return
      this.setStatus('중계 연결이 끊겨 다시 잇는 중이에요. 이미 들어온 사람은 계속할 수 있어요.')
      setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), 2000)
    })
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable' || e.type === 'webrtc') return
      this.setStatus('인터넷 연결을 확인하는 중이에요')
      if (!peer.open && !peer.destroyed && this.links.size === 0) {
        peer.destroy()
        setTimeout(() => this.open(), 4000)
      }
    })
  }

  private accept(conn: DataConnection) {
    const link: Link = { conn, token: '', seat: null, seen: Date.now() }
    this.links.add(link)
    conn.on('data', (raw) => {
      link.seen = Date.now()
      const m = raw as ToHost
      if (m?.t === 'join') this.join(link, m)
      else if (m?.t === 'act' && link.seat !== null) this.remoteAct(link, m.action)
    })
    conn.on('close', () => this.drop(link))
    conn.on('error', () => this.drop(link))
  }

  private remoteAct(link: Link, action: Action) {
    if (!(PLAYER_ACTIONS as readonly string[]).includes(action?.type)) return
    try {
      this.apply({ ...action, seat: link.seat! } as Action)
    } catch (e) {
      this.send(link, { t: 'error', message: e instanceof RuleError ? e.message : '처리하지 못했어요' })
    }
  }

  private join(link: Link, m: Extract<ToHost, { t: 'join' }>) {
    link.token = String(m.token)
    const players = this.state.players
    let seat = this.tokens.indexOf(link.token)
    const free = players.flatMap((p, i) =>
      p.device === 'empty' || p.device === 'none' || (p.device === 'remote' && !p.online) ? [i] : [],
    )
    if (seat < 0 && this.state.phase === 'lobby') seat = players.findIndex((p) => p.device === 'empty')
    if (seat < 0 && m.seat !== undefined && free.includes(m.seat)) seat = m.seat
    if (seat < 0) {
      if (free.length) this.send(link, { t: 'choose', seats: free.map((i) => ({ seat: i, name: players[i].name })) })
      else this.send(link, { t: 'error', message: '방에 빈자리가 없어요' })
      return
    }
    for (const other of this.links) if (other !== link && other.seat === seat) other.seat = null
    link.seat = seat
    this.tokens[seat] = link.token
    const name = players[seat].name || String(m.name ?? '').trim() || `손님 ${seat + 1}`
    this.apply({ type: 'seat', seat, name, device: 'remote' })
  }

  private drop(link: Link) {
    if (!this.links.delete(link) || link.seat === null || this.closed) return
    const p = this.state.players[link.seat]
    if (p.device !== 'remote') return
    p.online = false
    this.publish()
  }

  private heartbeat() {
    for (const l of this.links) {
      if (Date.now() - l.seen > 13000) {
        l.conn.close()
        this.drop(l)
      } else this.send(l, { t: 'ping' })
    }
  }
}
