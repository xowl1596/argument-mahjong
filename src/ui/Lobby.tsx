import qrcode from 'qrcode-generator'
import { useMemo, useState } from 'react'
import { TIER_NAME, type Tier } from '../data/abilities'
import { WINDS } from '../game/engine'
import type { Settings } from '../game/types'
import type { Session } from '../net/protocol'
import { Chips } from './parts'

export function Lobby({ session, leave }: { session: Session; leave: () => void }) {
  const { players, settings } = session.view
  const full = players.every((p) => p.device !== 'empty')
  return (
    <div className="stack">
      {session.isHost && session.code && <Invite code={session.code} />}
      <section>
        <h2>자리</h2>
        <p className="hint">동이 첫 친이에요. 실제로 앉은 순서와 맞춰 주세요.</p>
        <ol className="seats">
          {players.map((p, i) => (
            <li key={i}>
              <span className="tile">{WINDS[i]}</span>
              {p.device === 'empty' ? (
                session.isHost ? <AddPlayer onAdd={(name) => session.act({ type: 'seat', seat: i, name, device: 'none' })} /> : <span className="muted">비어 있음</span>
              ) : (
                <span className="grow">
                  <strong>{p.name}</strong>
                  <small>{{ host: '방장', remote: p.online ? '접속 중' : '연결 끊김', none: '폰 없이 참가', empty: '' }[p.device]}</small>
                </span>
              )}
              {session.isHost && p.device === 'none' && session.code && (
                <button className="quiet" onClick={() => session.act({ type: 'seat', seat: i, name: '', device: 'empty' })}>빼기</button>
              )}
              {session.isHost && i > 0 && (
                <button className="quiet" aria-label={`${WINDS[i]} 자리를 위로`} onClick={() => session.act({ type: 'swap', a: i, b: i - 1 })}>↑</button>
              )}
            </li>
          ))}
        </ol>
      </section>
      {session.isHost ? (
        <>
          <SettingsForm value={settings} onChange={(s) => session.act({ type: 'settings', settings: s })} />
          <button className="primary" disabled={!full} onClick={() => session.act({ type: 'start' })}>
            {full ? '게임 시작' : '네 자리가 모두 차면 시작할 수 있어요'}
          </button>
        </>
      ) : (
        <p className="lead">방장이 게임을 시작하면 화면이 바뀌어요.</p>
      )}
      <button className="quiet" onClick={leave}>방 나가기</button>
    </div>
  )
}

function Invite({ code }: { code: string }) {
  const url = `${location.origin}${location.pathname}#join=${code}`
  // 파일로 연 화면의 주소는 다른 폰에서 열 수 없다
  const shareable = location.protocol.startsWith('http')
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(url)
    qr.make()
    return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true })
  }, [url])
  return (
    <section className="invite">
      <div>
        <span className="field-label">방 코드</span>
        <p className="code">{code}</p>
        <p className="hint">
          {shareable ? '폰 카메라로 QR을 찍거나, 같은 주소에서 코드를 입력하면 들어와요.' : '파일로 연 화면이라 QR을 쓸 수 없어요. 다른 폰에서도 이 앱을 연 뒤 코드를 입력해 주세요.'}
        </p>
      </div>
      {shareable && <div className="qr" role="img" aria-label="방 초대 QR 코드" dangerouslySetInnerHTML={{ __html: svg }} />}
    </section>
  )
}

function AddPlayer({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <form className="add" onSubmit={(e) => {
      e.preventDefault()
      if (name.trim()) onAdd(name)
    }}>
      <input aria-label="폰 없이 참가할 사람 이름" placeholder="기다리는 중" value={name} maxLength={10} onChange={(e) => setName(e.target.value)} />
      <button disabled={!name.trim()}>폰 없이 추가</button>
    </form>
  )
}

function SettingsForm({ value: s, onChange }: { value: Settings; onChange: (s: Settings) => void }) {
  const number = (label: string, v: number, step: number, set: (n: number) => Settings) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <input type="number" inputMode="numeric" min={0} step={step} value={v} onChange={(e) => onChange(set(Math.max(0, Math.round(Number(e.target.value) || 0))))} />
    </label>
  )
  return (
    <details className="panel">
      <summary>게임 설정</summary>
      <Chips label="길이" options={[{ value: 'half', label: '반장전' }, { value: 'east', label: '동풍전' }]} isOn={(v) => s.length === v} onPick={(length) => onChange({ ...s, length })} />
      <Chips label="점수 관리" options={[{ value: 'app', label: '앱에서' }, { value: 'sticks', label: '점봉으로만' }]} isOn={(v) => s.trackScore === (v === 'app')} onPick={(v) => onChange({ ...s, trackScore: v === 'app' })} />
      <div className="grid">
        {number('시작 점수', s.startScore, 1000, (startScore) => ({ ...s, startScore }))}
        {(['silver', 'gold', 'prism'] as Tier[]).map((t) => (
          <div key={t}>{number(`${TIER_NAME[t]} 뽑기권`, s.price[t], 500, (n) => ({ ...s, price: { ...s.price, [t]: n } }))}</div>
        ))}
        {number('뽑기권 최대 장수', s.perGame, 1, (perGame) => ({ ...s, perGame }))}
        {number('사고 남길 점수', s.floor, 500, (floor) => ({ ...s, floor }))}
      </div>
    </details>
  )
}
