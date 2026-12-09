import { useLayoutEffect, useRef } from 'react'

/**
 * Lets the rows of a list travel to their new places when its order changes,
 * instead of jumping there: a task re-prioritised can be followed by eye.
 *
 * Pass the order as a string; give each row `ref={flip(id)}`.
 */
export function useFlip(order: string) {
  const nodes = useRef(new Map<string, HTMLElement>())
  const tops = useRef(new Map<string, number>())

  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const next = new Map<string, number>()
    nodes.current.forEach((el, id) => next.set(id, el.offsetTop))

    if (!still) {
      nodes.current.forEach((el, id) => {
        const before = tops.current.get(id)
        const after = next.get(id)!
        // new to the list, or where it was
        if (before === undefined || before === after) return
        el.animate(
          [{ transform: `translateY(${before - after}px)` }, { transform: 'none' }],
          { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        )
      })
    }
    tops.current = next
  }, [order])

  return (id: string) => (el: HTMLElement | null) => {
    if (el) nodes.current.set(id, el)
    else nodes.current.delete(id)
  }
}
