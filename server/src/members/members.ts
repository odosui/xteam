import { randomBytes } from 'node:crypto'
import { wake } from '../runs/wake.ts'
import { agentOf } from '../agents/catalog.ts'
import { askAgent, onSetUp } from '../machines/setup.ts'
import { addMember, allMembers, findMachine, findMember, membersChanged } from '../store.ts'
import type { AgentKind, Member, NewMember } from '../types.ts'

// avatars: handed out in this order, so the first few teammates never share
const HUES = [
  '#6e56cf',
  '#e93d82',
  '#12a594',
  '#c08a00',
  '#3e63dd',
  '#e5484d',
  '#30a46c',
  '#8e4ec6',
]

export function createMember(fields: NewMember & { agent: AgentKind }): Member {
  const taken = new Set(allMembers().map((m) => m.hue))
  const member: Member = {
    id: randomBytes(5).toString('hex'),
    ...fields,
    hue: HUES.find((hue) => !taken.has(hue)) ?? HUES[allMembers().length % HUES.length]!,
    state: 'checking',
    modelName: null,
    error: null,
    addedAt: new Date().toISOString(),
    checkedAt: null,
  }
  addMember(member)
  void checkMember(member.id)
  return member
}

// a machine set up again — signed in to another agent, say — may now be
// able to run the teammates that could not work there before
onSetUp((machine) => {
  for (const member of allMembers()) {
    if (member.machineId === machine.id && member.state === 'failed') void checkMember(member.id)
  }
})

// a check that was overtaken — the teammate was changed or checked again
// while it ran — must not write its answer
const latest = new Map<string, number>()

/**
 * Find out whether a teammate can work: ask its model one short question
 * from its machine. Whatever comes back is its state.
 */
export async function checkMember(id: string) {
  const member = findMember(id)
  if (!member) return
  const run = (latest.get(id) ?? 0) + 1
  latest.set(id, run)

  Object.assign(member, { state: 'checking', error: null } satisfies Partial<Member>)
  membersChanged()

  const machine = findMachine(member.machineId)
  const result =
    machine?.state === 'ready'
      ? await askAgent(machine, agentOf(member), member.model)
      : { ok: false as const, error: `${machine?.name ?? 'Its machine'} is not ready.` }

  if (latest.get(id) !== run || findMember(id) !== member) return
  if (result.ok) {
    Object.assign(member, { state: 'ready', modelName: result.modelName } satisfies Partial<Member>)
  } else {
    Object.assign(member, { state: 'failed', error: result.error } satisfies Partial<Member>)
  }
  member.checkedAt = new Date().toISOString()
  membersChanged()
  // somebody who can work now may have work waiting
  wake()
}
