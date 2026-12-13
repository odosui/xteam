import { useState } from 'react'
import { STATUS_LABEL, type Status, type Task } from './data'

const DAYS = 14

// the parts of the open bar, in the order work moves through them backwards:
// what waits on you first
const OPEN: Status[] = ['needs', 'working', 'todo']

type Props = { tasks: Task[] }

/**
 * A project's tasks at a glance: what is open, split by where it stands, and
 * how many were done on each of the last two weeks' days.
 */
export function TaskChart({ tasks }: Props) {
  const [hovered, setHovered] = useState<number | null>(null)

  const open = OPEN.map((status) => ({
    status,
    count: tasks.filter((t) => t.status === status).length,
  }))
  const openTotal = open.reduce((sum, part) => sum + part.count, 0)

  const days = lastDays(DAYS)
  // a task is done when you accept it, and nothing changes it after that, so
  // its last change is when it was done
  const done = days.map(
    (day) =>
      tasks.filter((t) => t.status === 'done' && sameDay(new Date(t.updatedAt), day)).length,
  )
  const doneTotal = done.reduce((sum, n) => sum + n, 0)
  // a quiet fortnight should look quiet: one task is not a full column
  const top = Math.max(3, ...done)

  const day = hovered === null ? null : days[hovered]!

  return (
    <section className="task-chart" aria-label="Tasks">
      <div className="side-head">
        <span className="side-label">Open</span>
        <span className="side-figure">{openTotal}</span>
      </div>
      {openTotal === 0 ? (
        <p className="task-chart-empty">Nothing open.</p>
      ) : (
        <>
          <div
            className="status-bar"
            role="img"
            aria-label={open.map((p) => `${STATUS_LABEL[p.status]}: ${p.count}`).join(', ')}
          >
            {open
              .filter((p) => p.count > 0)
              .map((p) => (
                <span key={p.status} className={`is-${p.status}`} style={{ flexGrow: p.count }} />
              ))}
          </div>
          <ul className="status-legend">
            {open.map((p) => (
              <li key={p.status} className={`is-${p.status}`}>
                <span className="status-legend-dot" aria-hidden="true" />
                {STATUS_LABEL[p.status]}
                <b>{p.count}</b>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="side-head task-chart-done">
        <span className="side-label">
          {day ? dayName(day) : 'Done in the last 2 weeks'}
        </span>
        <span className="side-figure">{hovered === null ? doneTotal : done[hovered]}</span>
      </div>
      <div
        className="done-columns"
        role="img"
        aria-label={`Done in the last 2 weeks: ${doneTotal}`}
        onMouseLeave={() => setHovered(null)}
      >
        {done.map((count, at) => (
          <span
            key={at}
            className={`done-column${hovered === at ? ' is-hovered' : ''}`}
            onMouseEnter={() => setHovered(at)}
          >
            <span
              className={count ? 'done-bar' : 'done-bar is-empty'}
              style={count ? { height: `${(count / top) * 100}%` } : undefined}
            />
          </span>
        ))}
      </div>
      <div className="done-axis" aria-hidden="true">
        <span>{shortDate(days[0]!)}</span>
        <span>Today</span>
      </div>
    </section>
  )
}

/** The starts of the last `n` days, today last. */
function lastDays(n: number) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Array.from({ length: n }, (_, at) => {
    const day = new Date(today)
    day.setDate(today.getDate() - (n - 1 - at))
    return day
  })
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

const shortDate = (day: Date) => day.toLocaleDateString([], { month: 'short', day: 'numeric' })

/** "Today", "Yesterday", or "Tue, Dec 9". */
function dayName(day: Date) {
  const ago = Math.round((lastDays(1)[0]!.getTime() - day.getTime()) / 86_400_000)
  if (ago === 0) return 'Done today'
  if (ago === 1) return 'Done yesterday'
  return `Done ${day.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}`
}
