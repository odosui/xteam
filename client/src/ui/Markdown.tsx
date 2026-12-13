import type { ReactNode } from 'react'

/**
 * Where a picture an agent points at is, if it is one the hub has: anything
 * else is shown as its description and never fetched.
 */
export type PictureSource = (src: string) => string | undefined

/**
 * What an agent wrote, shown the way it meant it: paragraphs, lists, code,
 * emphasis, and its own pictures. Only that much of Markdown — and built as
 * elements, never as HTML, so nothing an agent writes can become markup.
 */
export function Markdown({
  text,
  picture = () => undefined,
}: {
  text: string
  picture?: PictureSource
}) {
  const inline = (line: string) => inlineOf(line, picture)
  const blocks: ReactNode[] = []
  const lines = text.replace(/\r/g, '').split('\n')
  let at = 0
  while (at < lines.length) {
    const line = lines[at]!
    if (!line.trim()) {
      at++
    } else if (line.trim().startsWith('```')) {
      const code: string[] = []
      at++
      while (at < lines.length && !lines[at]!.trim().startsWith('```')) code.push(lines[at++]!)
      at++
      blocks.push(<pre key={blocks.length}>{code.join('\n')}</pre>)
    } else if (/^\s*([-*]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line)
      const items: string[] = []
      while (at < lines.length && lines[at]!.trim()) {
        const item = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/.exec(lines[at]!)
        if (item) items.push(item[1]!)
        // a line that carries an item on
        else if (items.length > 0) items[items.length - 1] += ` ${lines[at]!.trim()}`
        at++
      }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(
        <List key={blocks.length}>
          {items.map((item, n) => (
            <li key={n}>{inline(item)}</li>
          ))}
        </List>,
      )
    } else if (/^#{1,6}\s/.test(line)) {
      blocks.push(<h4 key={blocks.length}>{inline(line.replace(/^#+\s*/, ''))}</h4>)
      at++
    } else {
      const para: string[] = []
      while (
        at < lines.length &&
        lines[at]!.trim() &&
        !/^\s*([-*]|\d+[.)])\s+|^#{1,6}\s|^\s*```/.test(lines[at]!)
      ) {
        para.push(lines[at++]!.trim())
      }
      blocks.push(<p key={blocks.length}>{inline(para.join(' '))}</p>)
    }
  }
  return <div className="prose">{blocks}</div>
}

/** Code, bold, pictures and links within a line. */
function inlineOf(text: string, picture: PictureSource): ReactNode[] {
  const parts: ReactNode[] = []
  const marks =
    /`([^`]+)`|\*\*([^*]+)\*\*|!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g
  let last = 0
  for (let found = marks.exec(text); found; found = marks.exec(text)) {
    if (found.index > last) parts.push(text.slice(last, found.index))
    if (found[1] !== undefined) parts.push(<code key={found.index}>{found[1]}</code>)
    else if (found[2] !== undefined) parts.push(<b key={found.index}>{found[2]}</b>)
    else if (found[4] !== undefined) {
      const src = picture(found[4])
      parts.push(
        src ? (
          <a key={found.index} className="prose-picture" href={src} target="_blank" rel="noreferrer">
            <img src={src} alt={found[3]} title={found[3] || undefined} loading="lazy" />
          </a>
        ) : (
          <i key={found.index}>{found[3] ? `(picture: ${found[3]})` : '(picture)'}</i>
        ),
      )
    } else {
      parts.push(
        <a key={found.index} href={found[6]} target="_blank" rel="noreferrer">
          {found[5]}
        </a>,
      )
    }
    last = found.index + found[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}
