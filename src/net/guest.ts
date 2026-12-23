import type { DataConnection, default as Peer } from 'peerjs'
import type { Action, State } from '../game/types'
import { openPeer, peerId, type Listener, type Session, type ToGuest, type ToHost } from './protocol'

function deviceToken(): string {
  const key = 'augment-mahjong-token'
  const token = localStorage.getItem(key) ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('')
  localStorage.setItem(key, token)
  return token
}

/** 참가자 기기. 연결이 끊기면 같은 자리로 스스로 다시 들어간다. */
export class GuestSession implements Session {
  isHost = false
  status: string | null = '방에 들어가는 중이에요'
  seats: number[] = []
  choices: { seat: number; name: string }[] | null = null
  private state: State | null = null
  private wanted?: number
  private peer?: Peer
  private conn?: DataConnection
  private seen = Date.now()
  private timer: ReturnType<typeof setInterval>
  private closed = false

  constructor(private listener: Listener, public code: string, private name: string) {
    this.connect()
    this.timer = setInterval(() => this.check(), 3000)
    document.addEventListener('visibilitychange', this.onVisible)
  }

  get joined() {
    return this.state !== null
  }
  get view() {
    return this.state!
  }

  act(action: Action) {
    if (!this.conn?.open) return this.listener.notice('연결이 끊겨 있어요. 다시 이어지면 눌러 주세요.')
    this.send({ t: 'act', action })
  }

  choose(seat: number) {
    this.wanted = seat
    this.choices = null
    this.join()
    this.listener.update()
  }

  close() {
    this.closed = true
    clearInterval(this.timer)
    document.removeEventListener('visibilitychange', this.onVisible)
    this.peer?.destroy()
  }

  private onVisible = () => document.visibilityState === 'visible' && this.check()

  private check() {
    if (Date.now() - this.seen > 12000) this.connect()
  }

  private send(m: ToHost) {
    this.conn?.send(m)
  }
  private join() {
    this.send({ t: 'join', token: deviceToken(), name: this.name, seat: this.wanted })
  }

  private connect() {
    if (this.closed) return
    this.seen = Date.now()
    this.peer?.destroy()
    if (this.state) this.setStatus('다시 연결하는 중이에요')
    const peer = openPeer()
    this.peer = peer
    peer.on('open', () => {
      const conn = peer.connect(peerId(this.code), { reliable: true })
      this.conn = conn
      conn.on('open', () => {
        this.seen = Date.now()
        this.join()
      })
      conn.on('data', (raw) => this.receive(raw as ToGuest))
      conn.on('close', () => this.peer === peer && this.setStatus('방장과 연결이 끊겼어요. 다시 연결할게요.'))
    })
    peer.on('error', (e) => {
      if (this.peer !== peer) return
      this.setStatus(
        e.type === 'peer-unavailable'
          ? '방을 찾지 못했어요. 코드가 맞는지, 방장 화면이 켜져 있는지 확인해 주세요.'
          : '연결하지 못했어요. 인터넷을 확인해 주세요.',
      )
    })
  }

  private receive(m: ToGuest) {
    this.seen = Date.now()
    if (m.t === 'ping') return this.send({ t: 'pong' })
    if (m.t === 'error') return this.listener.notice(m.message)
    if (m.t === 'choose') this.choices = m.seats
    if (m.t === 'view') {
      this.state = m.view
      this.seats = [m.seat]
      this.choices = null
    }
    this.setStatus(null)
  }

  private setStatus(status: string | null) {
    this.status = status
    this.listener.update()
  }
}
