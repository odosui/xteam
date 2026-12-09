// How tasks are named, ordered and described. The tasks themselves, like
// everything else on the page, come from the hub (see api.ts).
import type { Priority, Task, TaskStatus } from './api'

export type { Priority, Project, Task } from './api'
export type Status = TaskStatus

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

export const STATUS_LABEL: Record<Status, string> = {
  needs: 'Needs you',
  working: 'In progress',
  todo: 'To do',
  done: 'Done',
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 }

// among tasks that matter equally, the one waiting on you comes first
const STATUS_RANK: Record<Status, number> = { needs: 0, working: 1, todo: 2, done: 3 }

const taskNumber = (task: Task) => Number(task.id.split('-').pop())

/** Most important first; among equals, what waits on you, then the oldest. */
export function byPriority(a: Task, b: Task) {
  return (
    PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    taskNumber(a) - taskNumber(b)
  )
}

/** What a task is waiting for or doing, in a few words; nothing when it is simply waiting its turn. */
export function standing(task: Task): string | null {
  if (task.status === 'needs') {
    return task.need === 'review'
      ? 'Ready for review'
      : task.need === 'question'
        ? 'Has a question'
        : 'Failed'
  }
  return task.note
}

/** How long ago, briefly: `now`, `5m`, `3h`, `2d`. */
export function ago(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / (60 * 24))}d`
}
