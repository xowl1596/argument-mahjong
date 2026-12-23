import { useEffect, useRef, type ReactNode } from 'react'
import { ability, TIER_NAME, type Ability } from '../data/abilities'

export function AbilityCard({ id, children, selected, onClick, dim }: {
  id: string
  children?: ReactNode
  selected?: boolean
  dim?: boolean
  onClick?: () => void
}) {
  const a = ability(id)
  const body = (
    <>
      <span className="card-top">
        <strong>{a.name}</strong>
        <small>{labels(a)}</small>
      </span>
      <span className="card-text">{a.text}</span>
    </>
  )
  return (
    <article className={`card ${a.tier}`} data-selected={selected || undefined} data-dim={dim || undefined}>
      {onClick ? (
        <button className="card-body" aria-pressed={selected} onClick={onClick}>{body}</button>
      ) : (
        <div className="card-body">{body}</div>
      )}
      {children && <div className="card-actions">{children}</div>}
    </article>
  )
}

const labels = (a: Ability) =>
  [TIER_NAME[a.tier], a.kind, a.usage, a.value && a.value !== '-' ? a.value : null].filter(Boolean).join(' · ')

/** 아래에서 올라오는 창. 닫기, Esc, 바깥 누르기를 모두 지원한다. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="sheet-in">
        <header>
          <h2>{title}</h2>
          <button className="quiet" onClick={() => ref.current?.close()}>닫기</button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Chips<T extends string | number>({ options, isOn, onPick, label }: {
  options: { value: T; label: string }[]
  isOn: (v: T) => boolean
  onPick: (v: T) => void
  label: string
}) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      <div className="chips">
        {options.map((o) => (
          <button key={o.value} aria-pressed={isOn(o.value)} onClick={() => onPick(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  )
}
