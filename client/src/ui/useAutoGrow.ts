import { useLayoutEffect, useState } from 'react'

/**
 * A text box as tall as what is written in it — wrapped lines included —
 * from its `rows` up to `maxRows` lines; past that it scrolls. Give the
 * returned ref to the textarea, and what is in it as `value`. It is sized
 * when it appears, too, for a box that is shown only when wanted.
 */
export function useAutoGrow(value: string, maxRows = 20) {
  const [el, ref] = useState<HTMLTextAreaElement | null>(null)

  useLayoutEffect(() => {
    if (!el) return
    const fit = () => {
      const style = getComputedStyle(el)
      const line = parseFloat(style.lineHeight) || 20
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
      const borders = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)
      // let it fall back to its rows, so what it needs can be measured
      el.style.height = 'auto'
      const most = line * maxRows + padding
      el.style.height = `${Math.min(el.scrollHeight, most) + borders}px`
      el.style.overflowY = el.scrollHeight > most ? 'auto' : 'hidden'
    }
    fit()
    // a change of width changes where the lines wrap
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      fit()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [el, value, maxRows])

  return ref
}
