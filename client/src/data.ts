// Everything the interface shows, made up. Nothing here talks to a hub or a
// runner yet: this file stands in for both, and is the shape they will fill.

export type Priority = 'high' | 'medium' | 'low'

/**
 * Where a task stands. `needs` is waiting on the human. `suggested` is not a
 * task yet: an agent proposed it, and it joins the list only once accepted.
 */
export type Status = 'needs' | 'working' | 'todo' | 'done' | 'suggested'

export type Presence = 'working' | 'idle' | 'offline'

/** A teammate: one Claude instance running somewhere. */
export interface Member {
  id: string
  name: string
  /** Which Claude it is. */
  model: string
  /** The machine it runs on, and what it runs in there. */
  machine: string
  runtime: 'docker' | 'podman' | 'host'
  presence: Presence
  /** The colour of its avatar. */
  hue: string
}

export interface Project {
  id: string
  /** The prefix of its task numbers. */
  key: string
  name: string
  description: string
  path: string
  branch: string
}

export interface Task {
  /** The project's key and a number: `XT-12`. */
  id: string
  projectId: string
  title: string
  status: Status
  /** Every task has one. Only a suggestion can still be waiting for it. */
  priority: Priority | null
  assigneeId: string | null
  /** For a suggestion: the teammate who proposed it. */
  suggestedBy?: string
  /** What is happening to it right now, or why it was suggested. */
  note?: string
  /** How long ago it last changed. */
  updated: string
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

/** What a task gets when nobody has said how much it matters. */
export const DEFAULT_PRIORITY: Priority = 'medium'

export const STATUS_LABEL: Record<Status, string> = {
  needs: 'Needs you',
  working: 'In progress',
  todo: 'To do',
  done: 'Done',
  suggested: 'Suggested',
}

export const MEMBERS: Member[] = [
  {
    id: 'atlas',
    name: 'Atlas',
    model: 'Opus 5.5',
    machine: 'mac-studio',
    runtime: 'docker',
    presence: 'working',
    hue: '#6e56cf',
  },
  {
    id: 'juno',
    name: 'Juno',
    model: 'Fable 5.2',
    machine: 'macbook-pro',
    runtime: 'podman',
    presence: 'working',
    hue: '#e93d82',
  },
  {
    id: 'orion',
    name: 'Orion',
    model: 'Sonnet 5.5',
    machine: 'hetzner-fsn1',
    runtime: 'docker',
    presence: 'working',
    hue: '#12a594',
  },
  {
    id: 'nova',
    name: 'Nova',
    model: 'Haiku 5.5',
    machine: 'buildbox',
    runtime: 'docker',
    presence: 'idle',
    hue: '#c08a00',
  },
  {
    id: 'vega',
    name: 'Vega',
    model: 'Sonnet 5.5',
    machine: 'nuc-garage',
    runtime: 'podman',
    presence: 'offline',
    hue: '#6b7280',
  },
]

export const PROJECTS: Project[] = [
  {
    id: 'xteam',
    key: 'XT',
    name: 'xteam',
    description: 'A control room for Claude agents running across machines.',
    path: '~/projects/xteam',
    branch: 'main',
  },
  {
    id: 'frontpage',
    key: 'FP',
    name: 'frontpage',
    description: 'An AI-powered news aggregator.',
    path: '~/projects/frontpage',
    branch: 'main',
  },
]

export const TASKS: Task[] = [
  {
    id: 'XT-1',
    projectId: 'xteam',
    title: 'Agree on the architecture: hub, runners, sessions',
    status: 'done',
    priority: 'high',
    assigneeId: 'atlas',
    updated: '2d',
  },
  {
    id: 'XT-2',
    projectId: 'xteam',
    title: 'Borrow the visual language from frontpage',
    status: 'done',
    priority: 'medium',
    assigneeId: 'juno',
    updated: '1h',
  },
  {
    id: 'XT-3',
    projectId: 'xteam',
    title: 'Task board: projects, tasks, priority and assignee',
    status: 'working',
    priority: 'medium',
    assigneeId: 'juno',
    note: 'Laying out the task list',
    updated: '12m',
  },
  {
    id: 'XT-4',
    projectId: 'xteam',
    title: 'Scaffold the hub: API, WebSocket and SQLite',
    status: 'working',
    priority: 'high',
    assigneeId: 'atlas',
    note: 'Writing the event log schema',
    updated: '38m',
  },
  {
    id: 'XT-5',
    projectId: 'xteam',
    title: 'Runner daemon that dials out to the hub',
    status: 'needs',
    priority: 'high',
    assigneeId: 'orion',
    note: 'Asks: one binary, or a Node package?',
    updated: '4m',
  },
  {
    id: 'XT-6',
    projectId: 'xteam',
    title: 'One typed protocol shared by hub, runner and UI',
    status: 'needs',
    priority: 'medium',
    assigneeId: 'atlas',
    note: 'Ready for review · +412 −36',
    updated: '25m',
  },
  {
    id: 'XT-7',
    projectId: 'xteam',
    title: 'Run an Agent SDK session inside a Docker container',
    status: 'working',
    priority: 'high',
    assigneeId: 'orion',
    note: 'Building the base image',
    updated: '1h',
  },
  {
    id: 'XT-8',
    projectId: 'xteam',
    title: 'Stream transcript events with sequence numbers',
    status: 'todo',
    priority: 'high',
    assigneeId: null,
    updated: '3h',
  },
  {
    id: 'XT-9',
    projectId: 'xteam',
    title: 'Approval round-trip: ask, inbox, allow or deny',
    status: 'todo',
    priority: 'medium',
    assigneeId: null,
    updated: '3h',
  },
  {
    id: 'XT-10',
    projectId: 'xteam',
    title: '“Always allow” rules scoped to an agent, a project or a machine',
    status: 'todo',
    priority: 'medium',
    assigneeId: null,
    updated: '3h',
  },
  {
    id: 'XT-11',
    projectId: 'xteam',
    title: 'Enrol a second machine with a one-time token',
    status: 'todo',
    priority: 'medium',
    assigneeId: 'vega',
    note: 'Queued until Vega is back',
    updated: '2h',
  },
  {
    id: 'XT-12',
    projectId: 'xteam',
    title: 'Podman support in the runner',
    status: 'todo',
    priority: 'low',
    assigneeId: 'vega',
    note: 'Queued until Vega is back',
    updated: '2h',
  },
  {
    id: 'XT-13',
    projectId: 'xteam',
    title: 'A git worktree per task, handed off as a pull request',
    status: 'todo',
    priority: 'low',
    assigneeId: null,
    updated: '3h',
  },
  {
    id: 'XT-14',
    projectId: 'xteam',
    title: 'Budgets and timeouts per task',
    status: 'todo',
    priority: 'low',
    assigneeId: null,
    updated: '3h',
  },
  {
    id: 'XT-15',
    projectId: 'xteam',
    title: 'Audit log: why was this allowed?',
    status: 'todo',
    priority: 'low',
    assigneeId: null,
    updated: '3h',
  },

  {
    id: 'xteam-s1',
    projectId: 'xteam',
    title: 'Heartbeat from each runner, so a dead machine shows as offline',
    status: 'suggested',
    priority: null,
    assigneeId: null,
    suggestedBy: 'orion',
    note: 'Came up while building the runner',
    updated: '20m',
  },
  {
    id: 'xteam-s2',
    projectId: 'xteam',
    title: 'Redact secrets from transcripts before they reach the hub',
    status: 'suggested',
    priority: null,
    assigneeId: null,
    suggestedBy: 'atlas',
    note: 'Noticed while writing the event log schema',
    updated: '35m',
  },
  {
    id: 'xteam-s3',
    projectId: 'xteam',
    title: 'Keyboard shortcuts for the task board',
    status: 'suggested',
    priority: null,
    assigneeId: null,
    suggestedBy: 'juno',
    note: 'Would make triage faster',
    updated: '8m',
  },

  {
    id: 'FP-1',
    projectId: 'frontpage',
    title: 'Fix the flaky notes end-to-end spec',
    status: 'needs',
    priority: 'high',
    assigneeId: 'nova',
    note: 'Ready for review · +58 −12',
    updated: '40m',
  },
  {
    id: 'FP-2',
    projectId: 'frontpage',
    title: 'Upgrade Vite and the Preact preset',
    status: 'todo',
    priority: 'medium',
    assigneeId: null,
    updated: '1d',
  },
  {
    id: 'FP-3',
    projectId: 'frontpage',
    title: 'Trim the dependency tree of the server',
    status: 'todo',
    priority: 'low',
    assigneeId: null,
    updated: '1d',
  },
  {
    id: 'FP-4',
    projectId: 'frontpage',
    title: 'Tidy the README',
    status: 'done',
    priority: 'low',
    assigneeId: 'nova',
    updated: '2d',
  },
  {
    id: 'frontpage-s1',
    projectId: 'frontpage',
    title: 'Add a healthcheck to the Docker image',
    status: 'suggested',
    priority: null,
    assigneeId: null,
    suggestedBy: 'nova',
    note: 'Noticed while running the end-to-end specs',
    updated: '1h',
  },
]

const PRIORITY_RANK: Record<Priority, number> = {
  high: 0,
  medium: 1,
  low: 2,
}

const rank = (task: Task) => (task.priority ? PRIORITY_RANK[task.priority] : 3)

// among tasks that matter equally, the one waiting on you comes first
const STATUS_RANK: Record<Status, number> = {
  needs: 0,
  working: 1,
  todo: 2,
  done: 3,
  suggested: 4,
}

const taskNumber = (task: Task) => Number(task.id.split('-')[1])

/** Most important first; among equals, what waits on you, then the oldest. */
export function byPriority(a: Task, b: Task) {
  return (
    rank(a) - rank(b) ||
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    taskNumber(a) - taskNumber(b)
  )
}

/** The id the next task of a project takes. */
export function nextTaskId(project: Project, tasks: Task[]) {
  const last = tasks
    .filter((t) => t.projectId === project.id && t.status !== 'suggested')
    .reduce((max, t) => Math.max(max, taskNumber(t)), 0)
  return `${project.key}-${last + 1}`
}
