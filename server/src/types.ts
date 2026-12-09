// What the hub and the UI say to each other. Imported by both, so it holds
// types only: nothing here may reach for Node or the browser.

/** The stages of setting a machine up, in order. */
export type StepId = 'connect' | 'docker' | 'image' | 'login' | 'runner' | 'verify'

/** `waiting` is a step that cannot go on without the person at the UI. */
export type StepState = 'pending' | 'running' | 'done' | 'failed' | 'waiting'

export interface Step {
  id: StepId
  state: StepState
  /** One line on how it went. */
  detail?: string
  error?: string
  /** What the machine printed while it ran. */
  log: string[]
}

export type MachineState =
  | 'setting-up'
  | 'needs-login'
  | 'ready'
  | 'failed'
  | 'unreachable'

/** A Claude login in progress on a machine. Never stored. */
export interface Login {
  state: 'starting' | 'awaiting-code' | 'checking' | 'failed'
  /** The page to sign in on. */
  url?: string
  error?: string
}

/**
 * Somewhere agents run: anything that answers SSH. The hub knows nothing
 * else about it — a container on this laptop and a rented server are the
 * same thing here.
 */
export interface Machine {
  id: string
  name: string
  host: string
  /** Left to SSH's own configuration when null. */
  port: number | null
  user: string | null
  identityFile: string | null
  state: MachineState
  /** True while the hub is running something on it. */
  busy: boolean
  /** What the machine has told the hub about itself: os, arch, docker… */
  facts: Record<string, string>
  steps: Step[]
  login: Login | null
  addedAt: string
  checkedAt: string | null
}

/** The names Claude Code takes for "the latest model of this kind". */
export type ModelAlias = 'fable' | 'opus' | 'sonnet' | 'haiku'

export type MemberState = 'checking' | 'ready' | 'failed'

/**
 * A teammate: a Claude of one kind, on one machine. It is `ready` once that
 * model has answered a question from that machine — until then it is only a
 * name.
 */
export interface Member {
  id: string
  name: string
  machineId: string
  model: ModelAlias
  /** The colour of its avatar. */
  hue: string
  state: MemberState
  /** The model that actually answered, by its full name. */
  modelName: string | null
  /** Why it could not answer, when it could not. */
  error: string | null
  addedAt: string
  checkedAt: string | null
}

export interface NewMember {
  name: string
  machineId: string
  model: ModelAlias
}

export interface NewMachine {
  name: string
  host: string
  port?: number | null
  user?: string | null
  identityFile?: string | null
}

export type HubEvent =
  | { type: 'machines'; machines: Machine[] }
  | { type: 'machine'; machine: Machine }
  | { type: 'removed'; id: string }
  | { type: 'members'; members: Member[] }
