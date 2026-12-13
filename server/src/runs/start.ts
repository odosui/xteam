import { RUN_SECONDS, WAKE_MS } from '../config.ts'
import { agentOf } from '../agents/catalog.ts'
import { checkMachine, signedIn } from '../machines/setup.ts'
import { allMembers, allTasks, findMachine, findMember, findProject, findTask } from '../store.ts'
import { imagesScript } from '../tasks/images.ts'
import type { Machine, Member, Task } from '../types.ts'
import { cleanUp, stop } from './decisions.ts'
import { follow } from './follow.ts'
import { log } from './log.ts'
import { inTurn, onMachine } from './machine.ts'
import { type BaseMove, firstPrompt, nextPrompt } from './prompts.ts'
import { fail, now, touch } from './state.ts'
import { wake, whenWoken } from './wake.ts'

// STARTING
//
// A teammate who is up and has nothing running takes the most important
// task waiting for them. One thing at a time each.

const starting = new Set<string>()
// a task that could not be started is left alone until then
const notBefore = new Map<string, number>()

const RANK = { high: 0, medium: 1, low: 2 }
const number = (task: Task) => Number(task.id.split('-').at(-1))

function tick() {
  // a task whose teammate has left is nobody's
  for (const task of allTasks()) {
    if (task.assigneeId && !findMember(task.assigneeId)) {
      if (task.status === 'working') void stop(task)
      touch(task, { assigneeId: null })
    }
  }
  for (const member of allMembers()) {
    if (member.state !== 'ready') continue
    const machine = findMachine(member.machineId)
    if (machine?.state !== 'ready') continue
    if (!signedIn(machine, agentOf(member))) continue
    const theirs = allTasks().filter((t) => t.assigneeId === member.id)
    // one thing at a time
    if (theirs.some((t) => t.status === 'working')) continue
    const next = theirs
      .filter((t) => t.status === 'todo' && (notBefore.get(t.id) ?? 0) <= Date.now())
      .sort((a, b) => RANK[a.priority] - RANK[b.priority] || number(a) - number(b))[0]
    if (next && !starting.has(next.id)) void start(next, member, machine)
  }
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')

async function start(task: Task, member: Member, machine: Machine) {
  const project = findProject(task.projectId)
  if (!project) return
  starting.add(task.id)
  try {
    // a workspace on another machine is another teammate's leftovers; the
    // branch on GitHub, if there is one, is what carries the work across
    const moved = task.machineId !== null && task.machineId !== machine.id
    if (moved) {
      void cleanUp(task)
      task.unpushed = []
    }
    // nor can one agent carry on another's conversation
    const agent = agentOf(member)
    const resume = moved || agentOf(task) !== agent ? null : task.sessionId
    task.branch ??= `xteam/${[task.id.toLowerCase(), slug(task.title)].filter(Boolean).join('-')}`

    touch(task, {
      status: 'working',
      need: null,
      note: 'Getting the workspace ready',
      machineId: machine.id,
      sessionId: resume,
      agent,
      startedAt: now(),
      offset: 0,
      runs: task.runs + 1,
    })
    if (task.reply?.comment) log(task, 'you', task.reply.comment)
    log(task, 'hub', `${member.name} ${task.runs > 1 ? 'picked this up again' : 'picked this up'} on ${machine.name}.`)

    const prepared = await inTurn(machine, () =>
      onMachine(machine, task, 'task-prepare', {
        token: true,
        timeoutMs: 20 * 60_000,
      }),
    )
    if (findTask(task.id) !== task || task.status !== 'working') return
    if (prepared.unreachable) {
      // nothing was started: it waits, and is tried again
      notBefore.set(task.id, Date.now() + WAKE_MS)
      touch(task, {
        status: 'todo',
        runs: task.runs - 1,
        startedAt: null,
        note: `${machine.name} could not be reached. Trying again in a while.`,
      })
      void checkMachine(machine.id)
      return
    }
    if (prepared.code !== 0) return fail(task, prepared.error)

    // the base branches that moved on since this workspace last saw them
    const moves: BaseMove[] = []
    for (const line of prepared.out) {
      const base = /^::base (\S+) (\d+)$/.exec(line)
      const stale = /^::stale (\S+)$/.exec(line)
      const repo = project.repos.find((r) => r.dir === (base ?? stale)?.[1])
      if (!repo) continue
      if (base) moves.push({ ...repo, commits: Number(base[2]) })
      else log(task, 'hub', `${repo.base} of ${repo.repo} has moved on, but could not be brought into the workspace.`)
    }
    for (const move of moves) {
      log(task, 'hub', `${move.base} of ${move.repo} has ${move.commits === 1 ? '1 new commit' : `${move.commits} new commits`}; asked to merge them in.`)
    }

    // every run gets the pictures as they are now, whether or not it is
    // told about them
    const pictures = await onMachine(machine, task, 'task-images', {
      tail: imagesScript(task),
      timeoutMs: 10 * 60_000,
    })
    if (findTask(task.id) !== task || task.status !== 'working') return
    if (pictures.code !== 0) return fail(task, pictures.error)

    const prompt = resume ? nextPrompt(task, agent, moves) : firstPrompt(task, project, member, moves)

    const started = await onMachine(machine, task, 'task-start', {
      vars: {
        XTEAM_PROMPT_B64: Buffer.from(prompt).toString('base64'),
        XTEAM_AUTHOR: `${member.name} (xteam)`,
        XTEAM_EMAIL: `${slug(member.name) || 'agent'}@xteam.invalid`,
        XTEAM_AGENT: agent,
        XTEAM_MODEL: member.model,
        XTEAM_RESUME: resume ?? '',
        XTEAM_TIMEOUT: String(RUN_SECONDS),
      },
      timeoutMs: 60_000,
    })
    if (findTask(task.id) !== task || task.status !== 'working') return
    if (started.code !== 0) return fail(task, started.error)

    for (const image of task.images) image.sent = true
    touch(task, { note: 'Starting', reply: null, error: null, notice: null })
    void follow(task)
  } finally {
    starting.delete(task.id)
  }
}

/** When the hub starts: pick up the runs that went on without it, and look for work. */
export function resumeRuns() {
  for (const task of allTasks()) {
    if (task.status === 'working') void follow(task)
  }
  whenWoken(tick)
  setInterval(tick, WAKE_MS)
  wake()
}
