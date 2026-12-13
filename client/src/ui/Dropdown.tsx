import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { CheckIcon } from '@primer/octicons-react'
import { usePresence } from './usePresence'

type TriggerProps = {
  onClick: () => void
  'aria-haspopup': 'menu'
  'aria-expanded': boolean
}

type Props = {
  /** Which edge of the control the menu hangs from. */
  align?: 'left' | 'right'
  className?: string
  /** Names the menu for a screen reader, and heads it for everyone else. */
  label: string
  /** For a menu of actions, which says what it is without a heading. */
  hideLabel?: boolean
  /** The control. Spread the props it is handed onto its button. */
  trigger: (props: TriggerProps) => ReactNode
  /** The items. Call `close` once one has been picked. */
  children: (close: () => void) => ReactNode
}

/**
 * A control and the menu it opens.
 *
 * The menu closes on a click anywhere else, on Escape, and when an item calls
 * `close`. It opens upward when there is no room under the control, and
 * moves sideways rather than run off the side of the screen. Arrow
 * keys walk the items; opening puts focus on the one already chosen.
 */
export function Dropdown({
  align = 'left',
  className,
  label,
  hideLabel,
  trigger,
  children,
}: Props) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  // how far it moves sideways to stay on screen, on a narrow one
  const [shift, setShift] = useState(0)
  const anchor = useRef<HTMLDivElement | null>(null)
  const menu = useRef<HTMLDivElement | null>(null)
  const { mounted, shown } = usePresence(open)

  // back to the control, so the keyboard carries on from where it was
  const close = () => {
    setOpen(false)
    anchor.current?.querySelector<HTMLElement>('[aria-haspopup]')?.focus()
  }

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!anchor.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // measured once the menu is in the page and before it is seen: which way
  // it opens, and which item holds focus
  useLayoutEffect(() => {
    const el = menu.current
    if (!open || !mounted || !el || !anchor.current) return
    const rect = anchor.current.getBoundingClientRect()
    const room = el.offsetHeight + 16
    setUp(window.innerHeight - rect.bottom < room && rect.top > room)
    // where it would be unmoved, then what keeps it 8px inside both edges
    const box = el.getBoundingClientRect()
    const left = box.left - shift
    const right = box.right - shift
    const edge = 8
    const width = document.documentElement.clientWidth
    if (right > width - edge) setShift(Math.max(edge - left, width - edge - right))
    else if (left < edge) setShift(edge - left)
    else setShift(0)
    const first =
      el.querySelector<HTMLElement>('[aria-checked="true"]') ??
      el.querySelector<HTMLElement>('[role^="menuitem"]')
    first?.focus({ preventScroll: true })
  }, [open, mounted])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(
      menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [],
    )
    const at = items.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(at + step + items.length) % items.length]?.focus()
  }

  return (
    <div className={`dropdown${className ? ` ${className}` : ''}`} ref={anchor}>
      {trigger({
        onClick: () => setOpen((was) => !was),
        'aria-haspopup': 'menu',
        'aria-expanded': open,
      })}
      {mounted && (
        <div
          ref={menu}
          className={`menu is-${align}${up ? ' is-up' : ''}${
            shown ? ' is-shown' : ''
          }`}
          style={{ translate: shift ? `${Math.round(shift)}px 0` : undefined }}
          role="menu"
          aria-label={label}
          onKeyDown={onKeyDown}
        >
          {!hideLabel && (
            <div className="menu-label" aria-hidden="true">
              {label}
            </div>
          )}
          {children(close)}
        </div>
      )}
    </div>
  )
}

type ItemProps = {
  checked: boolean
  onSelect: () => void
  children: ReactNode
  /** Sits at the right end, before the tick. */
  hint?: ReactNode
}

/** One choice out of several: the chosen one carries a tick. */
export function MenuItem({ checked, onSelect, children, hint }: ItemProps) {
  return (
    <button
      type="button"
      className="menu-item"
      role="menuitemradio"
      aria-checked={checked}
      onClick={onSelect}
    >
      {children}
      {(hint || checked) && (
        <span className="menu-item-end">
          {hint && <span className="menu-item-hint">{hint}</span>}
          {checked && <CheckIcon size={14} className="menu-item-check" />}
        </span>
      )}
    </button>
  )
}

type ActionProps = {
  onSelect: () => void
  children: ReactNode
  danger?: boolean
  disabled?: boolean
}

/** Something to do, rather than one of several to pick. */
export function MenuAction({ onSelect, children, danger, disabled }: ActionProps) {
  return (
    <button
      type="button"
      className={`menu-item${danger ? ' is-danger' : ''}`}
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
    >
      {children}
    </button>
  )
}
