import type { Machine, Member, ModelAlias, Task } from './api'

export type Presence = 'working' | 'idle' | 'offline'

/**
 * A teammate as the interface shows one: what the hub holds about it, joined
 * with the state of the machine it lives on.
 */
export interface Teammate {
  id: string
  name: string
  /** The colour of its avatar. */
  hue: string
  model: ModelAlias
  /** Which Claude it is, for reading: "Opus 5.5". */
  modelLabel: string
  machineId: string
  machineName: string
  presence: Presence
  /** What it is up to, in a few words. */
  status: string
  /** Why it cannot work, when it cannot. */
  problem: string | null
}

export const MODELS: ModelAlias[] = ['fable', 'opus', 'sonnet', 'haiku']

export const MODEL_LABEL: Record<ModelAlias, string> = {
  fable: 'Fable',
  opus: 'Opus',
  sonnet: 'Sonnet',
  haiku: 'Haiku',
}

/** "claude-opus-5-5" as "Opus 5.5"; the kind alone until a model has answered. */
function modelLabel(member: Member) {
  const full = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-|$)/.exec(member.modelName ?? '')
  if (!full) return MODEL_LABEL[member.model]
  const kind = full[1]![0]!.toUpperCase() + full[1]!.slice(1)
  return `${kind} ${full[2]}${full[3] ? `.${full[3]}` : ''}`
}

/** Why a machine keeps its teammates from working, if it does. */
function machineTrouble(machine: Machine | undefined) {
  if (!machine) return 'Its machine is gone'
  switch (machine.state) {
    case 'ready':
      return null
    case 'setting-up':
      return `${machine.name} is being set up`
    case 'needs-login':
      return `${machine.name} needs a Claude sign-in`
    case 'unreachable':
      return `${machine.name} is unreachable`
    case 'failed':
      return `${machine.name} is not set up`
  }
}

export function teammates(members: Member[], machines: Machine[], tasks: Task[]): Teammate[] {
  return members.map((member) => {
    const machine = machines.find((m) => m.id === member.machineId)
    const trouble = machineTrouble(machine)
    const ready = !trouble && member.state === 'ready'
    const current = tasks.find((t) => t.assigneeId === member.id && t.status === 'working')
    if (current) {
      return {
        id: member.id,
        name: member.name,
        hue: member.hue,
        model: member.model,
        modelLabel: modelLabel(member),
        machineId: member.machineId,
        machineName: machine?.name ?? 'No machine',
        presence: 'working',
        status: `Working on ${current.id}`,
        problem: null,
      }
    }
    return {
      id: member.id,
      name: member.name,
      hue: member.hue,
      model: member.model,
      modelLabel: modelLabel(member),
      machineId: member.machineId,
      machineName: machine?.name ?? 'No machine',
      presence: ready ? 'idle' : 'offline',
      status: trouble ?? (member.state === 'checking' ? 'Checking in…' : ready ? 'Idle' : 'Cannot work'),
      problem: !trouble && member.state === 'failed' ? member.error : null,
    }
  })
}

const NAMES = ['Atlas', 'Juno', 'Orion', 'Nova', 'Vega', 'Lyra', 'Rigel', 'Mira']

/** A name for the next teammate that nobody has yet. */
export function spareName(members: Teammate[]) {
  const taken = new Set(members.map((m) => m.name.toLowerCase()))
  return NAMES.find((name) => !taken.has(name.toLowerCase())) ?? ''
}
