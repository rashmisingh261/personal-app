import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Inbox, Loader2, X } from 'lucide-react'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'soft' }
export function Button({ variant = 'primary', className = '', ...p }: BtnProps) {
  const styles = {
    primary: 'bg-rose-600 text-white hover:bg-rose-700',
    soft: 'bg-rose-50 text-rose-700 hover:bg-rose-100',
    ghost: 'text-stone-600 hover:bg-stone-100',
    danger: 'bg-red-600 text-white hover:bg-red-700',
  }[variant]
  return (
    <button
      {...p}
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    />
  )
}

export const inputCls = 'w-full min-h-10 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base outline-none sm:text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-200'

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-12 text-stone-500">
      <Loader2 className="h-5 w-5 animate-spin" /> {label}
    </div>
  )
}
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-white py-12 text-center">
      <Inbox className="h-8 w-8 text-stone-400" />
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-stone-500">{hint}</p>}
      {action}
    </div>
  )
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-xl border border-red-200 bg-red-50 py-8 text-center text-red-800">
      <AlertTriangle className="h-6 w-6" />
      <p className="text-sm">{message}</p>
      {onRetry && <Button variant="soft" onClick={onRetry}>Try again</Button>}
    </div>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onMouseDown={onClose}>
      <div
        role="dialog" aria-modal="true" aria-label={title}
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded p-1 hover:bg-stone-100"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-stone-200 bg-white p-4 shadow-sm ${className}`}>
      {title && <h3 className="mb-3 text-sm font-semibold text-stone-600">{title}</h3>}
      {children}
    </section>
  )
}

interface Toast { id: number; kind: 'ok' | 'err'; text: string }
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="fixed bottom-20 right-4 z-[60] flex flex-col gap-2 md:bottom-4">
        {toasts.map((t) => (
          <div key={t.id} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm text-white shadow-lg ${t.kind === 'ok' ? 'bg-emerald-600' : 'bg-red-600'}`}>
            {t.kind === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />} {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export interface TabDef { id: string; label: string; node: ReactNode }
/** Accessible tab strip; the selected tab is kept in the URL (?tab=) so views can be bookmarked / shared. */
export function Tabs({ tabs, selected, onSelect }: { tabs: TabDef[]; selected: string; onSelect: (id: string) => void }) {
  const current = tabs.find((t) => t.id === selected) ?? tabs[0]
  return (
    <div>
      <div role="tablist" aria-label="Sections" className="-mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-stone-200 px-4 md:mx-0 md:px-0">
        {tabs.map((t) => (
          <button
            key={t.id} role="tab" aria-selected={t.id === current.id} onClick={() => onSelect(t.id)}
            className={`min-h-11 shrink-0 border-b-2 px-3 text-sm font-medium ${t.id === current.id ? 'border-rose-500 text-rose-600' : 'border-transparent text-stone-500 hover:text-stone-800'}`}
          >{t.label}</button>
        ))}
      </div>
      <div role="tabpanel" key={current.id}>{current.node}</div>
    </div>
  )
}
