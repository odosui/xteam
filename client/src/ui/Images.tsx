import { type ClipboardEvent, type DragEvent, useRef, useState } from 'react'
import { PaperclipIcon, XIcon } from '@primer/octicons-react'

// PICTURES
//
// What it takes to give a task pictures: a place to drop them, a way to
// paste or pick them, and a row of what is there.

/** The kinds the hub keeps, which are the kinds Claude can look at. */
const KINDS = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

/** The pictures among some files; anything else is left out. */
export const picturesIn = (files: FileList | File[] | null | undefined) =>
  Array.from(files ?? []).filter((file) => KINDS.includes(file.type))

/** The pictures pasted, if any: pass to a text box's onPaste. */
export function pasted(
  event: ClipboardEvent<HTMLElement>,
  onFiles: (files: File[]) => void,
) {
  const files = picturesIn(event.clipboardData?.files)
  if (files.length === 0) return
  event.preventDefault()
  onFiles(files)
}

// what is dragged in says it carries files, but not which, until it lands
const carriesFiles = (event: DragEvent<HTMLElement>) =>
  Array.from(event.dataTransfer?.types ?? []).includes('Files')

// A file dropped beside the place for it would otherwise be opened by the
// browser in place of the page.
let guarded = false
function guardPage() {
  if (guarded) return
  guarded = true
  for (const type of ['dragover', 'drop'] as const) {
    window.addEventListener(type, (event) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    })
  }
}

/**
 * Somewhere pictures can be dropped: the handlers to put on it, and whether
 * something is held over it now.
 */
export function useDrop(onFiles: (files: File[]) => void, enabled = true) {
  const [over, setOver] = useState(false)
  // going over a child leaves its parent: counted, so the mark holds steady
  const depth = useRef(0)
  guardPage()

  if (!enabled) return { over: false, handlers: {} }
  return {
    over,
    handlers: {
      onDragEnter: (event: DragEvent<HTMLElement>) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        depth.current += 1
        setOver(true)
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!carriesFiles(event)) return
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setOver(false)
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        depth.current = 0
        setOver(false)
        const files = picturesIn(event.dataTransfer?.files)
        if (files.length > 0) onFiles(files)
      },
    },
  }
}

/** A button that opens the file picker, for pictures. */
export function AttachButton({
  onFiles,
}: {
  onFiles: (files: File[]) => void
}) {
  const input = useRef<HTMLInputElement | null>(null)
  return (
    <>
      <button
        type="button"
        className="attach"
        onClick={() => input.current?.click()}
      >
        <PaperclipIcon size={14} />
        Attach images
        <span className="attach-hint">or drop or paste them</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={KINDS.join(',')}
        multiple
        hidden
        onChange={(event) => {
          onFiles(picturesIn(event.currentTarget.files))
          // so the same file can be picked again
          event.currentTarget.value = ''
        }}
      />
    </>
  )
}

export type Thumb = {
  key: string
  src: string
  name: string
  /** Still on its way to the hub. */
  busy?: boolean
  onRemove?: () => void
}

/** The pictures, small; each opens full size in a tab of its own. */
export function Thumbs({ items }: { items: Thumb[] }) {
  if (items.length === 0) return null
  return (
    <ul className="thumbs">
      {items.map((item) => (
        <li key={item.key} className={`thumb${item.busy ? ' is-busy' : ''}`}>
          <a href={item.src} target="_blank" rel="noreferrer" title={item.name}>
            <img src={item.src} alt={item.name} loading="lazy" />
          </a>
          {item.onRemove && (
            <button
              type="button"
              className="thumb-remove"
              aria-label={`Remove ${item.name}`}
              title="Remove"
              onClick={item.onRemove}
            >
              <XIcon size={12} />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
