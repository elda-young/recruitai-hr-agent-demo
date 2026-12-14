import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { scoreClass } from '../api'

export function PageHead({ title, sub, acts }: { title: string; sub?: ReactNode; acts?: ReactNode }) {
  return (
    <div className="phead">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {acts && <div className="acts">{acts}</div>}
    </div>
  )
}

export function Loading({ text = '正在加载演示数据…' }: { text?: string }) {
  return <div className="loading"><i />{text}</div>
}

export function ErrBox({ msg, retry }: { msg: string; retry?: () => void }) {
  return (
    <div className="errbox mt16">
      <b>加载失败</b>
      <p>{msg}</p>
      {retry && <button className="btn mt12" onClick={retry}>重试</button>}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  )
}

export function Chip({ tone = 'grey', children }: { tone?: 'grey' | 'green' | 'amber' | 'red' | 'blue' | 'solid'; children: ReactNode }) {
  return <span className={`chip ${tone}`}>{children}</span>
}

export function Score({ value }: { value?: number | null }) {
  return <span className={`score ${scoreClass(value)}`}>{value == null ? '—' : value}</span>
}

const STAGE_TONE: Record<string, string> = {
  resume_screen: 'screen', phone_screen: 'screen',
  interview_1: 'interview', interview_2: 'interview', interview_3: 'interview', hr_interview: 'interview',
  offer: 'offer', onboarding: 'offer', hired: 'hired', rejected: 'reject', withdrawn: 'reject',
}

export function StageTag({ stage, label }: { stage: string; label?: string }) {
  const tone = STAGE_TONE[stage] || 'screen'
  return <span className={`stg ${tone}`}><i />{label || stage}</span>
}

export function Drawer({ open, onClose, eyebrow, title, sub, children, footer, wide }: {
  open: boolean
  onClose: () => void
  eyebrow?: ReactNode
  title: ReactNode
  sub?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    if (open) window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <>
      <div className="scrim on" onClick={onClose} />
      <aside className={`drawer on ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="dh">
          <div>
            {eyebrow && <div className="ey">{eyebrow}</div>}
            <h3>{title}</h3>
            {sub && <div className="s">{sub}</div>}
          </div>
          <button className="x" onClick={onClose} aria-label="关闭">×</button>
        </div>
        <div className="dbody">{children}</div>
        {footer && <div className="dfoot">{footer}</div>}
      </aside>
    </>
  )
}

export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  if (!open) return null
  return (
    <>
      <div className="scrim on" onClick={onClose} />
      <div className={`modal on ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="mh">{title}</div>
        <div className="mb">{children}</div>
        {footer && <div className="mf">{footer}</div>}
      </div>
    </>
  )
}

type ToastFn = (msg: string) => void
const ToastCtx = createContext<ToastFn>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastHost({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState('')
  const [visible, setVisible] = useState(false)
  const push = useCallback((m: string) => {
    setMsg(m)
    setVisible(true)
    window.clearTimeout((push as any)._t)
    ;(push as any)._t = window.setTimeout(() => setVisible(false), 2600)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className={`toast ${visible ? 'on' : ''}`}>{msg}</div>
    </ToastCtx.Provider>
  )
}

export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v], i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{k}</dt><dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
