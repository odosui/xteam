import { RUN_SECONDS } from '../config.ts'
import { noteUsage } from '../machines/usage.ts'
import { findMachine, findProject, findTask } from '../store.ts'
import { keepShots } from '../tasks/images.ts'
import type { Machine, Need, Task } from '../types.ts'
import { log } from './log.ts'
import { inTurn, onMachine } from './machine.ts'
import { publish } from './publish.ts'
import { fail, sleep, touch } from './state.ts'
import { wake } from './wake.ts'

// FOLLOWING A RUN
//
// The run goes on in its container whether anybody watches or not. The hub
// looks in every few seconds, reads what the agent has said and done since,
// and when the run is over works out how it went and hands the task to you.

const LOOK_EVERY_MS = 3000

const following = new Set<string>()

type Ending = { is_error?: boolean; result?: string; session_id?: string; num_turns?: number }

/** A thing the agent did, in a line. */
function describe(tool: string, input: Record<string, unknown>) {
  const text = (value: unknown) => String(value ?? '').split('\n')[0]!.slice(0, 200)
  switch (tool) {
    case 'Bash':
      return `$ ${text(input.command)}`
    case 'Read':
      return `Read ${text(input.file_path)}`
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return `${tool === 'Write' ? 'Wrote' : 'Edited'} ${text(input.file_path ?? input.notebook_path)}`
    case 'Grep':
    case 'Glob':
      return `Searched for ${text(input.pattern)}`
    case 'WebFetch':
      return `Fetched ${text(input.url)}`
    case 'WebSearch':
      return `Searched the web for ${text(input.query)}`
    case 'Task':
    case 'Agent':
      return `Handed off: ${text(input.description)}`
    default:
      return tool
  }
}

/** Watch a run until it ends, however long that takes and whatever gets in the way. */
export async function follow(task: Task) {
  if (following.has(task.id)) return
  following.add(task.id)
  let ending: Ending | null = null
  let silent = 0
  try {
    while (true) {
      await sleep(LOOK_EVERY_MS)
      if (findTask(task.id) !== task || task.status !== 'working') return
      const machine = task.machineId ? findMachine(task.machineId) : undefined
      if (!machine) return fail(task, 'Its machine is gone.')

      const look = await onMachine(machine, task, 'task-poll', {
        vars: { XTEAM_OFFSET: String(task.offset) },
        timeoutMs: 45_000,
      })
      if (findTask(task.id) !== task || task.status !== 'working') return
      if (look.code !== 0) {
        // the run goes on without us; so does the looking
        if (++silent === 5) touch(task, { note: `Lost touch with ${machine.name}. Still trying.` })
        await sleep(Math.min(silent, 10) * LOOK_EVERY_MS)
        continue
      }
      silent = 0

      let note: string | null = null
      for (const line of look.out) {
        let event: Record<string, any>
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        if (event.session_id && !task.sessionId) task.sessionId = event.session_id
        if (event.type === 'assistant') {
          for (const part of event.message?.content ?? []) {
            if (part.type === 'text' && part.text?.trim()) {
              log(task, 'say', part.text.trim())
              note = part.text.trim().split('\n')[0]!.replace(/^STATUS: \w+$/, '').slice(0, 140) || note
            } else if (part.type === 'tool_use') {
              const did = describe(part.name, part.input ?? {})
              log(task, 'do', did)
              note = did.slice(0, 140)
            }
          }
        } else if (event.type === 'rate_limit_event') {
          noteUsage(machine, event.rate_limit_info)
        } else if (event.type === 'result') {
          ending = event
        }
      }
      const next = Number(look.facts.next ?? task.offset)
      const read = next > task.offset
      if (read || note) touch(task, { offset: next, ...(note ? { note } : {}) })

      // ended, and nothing left of the transcript to read
      if (look.facts.state !== 'running' && !read) {
        return await finish(task, machine, ending, look.facts)
      }
    }
  } finally {
    following.delete(task.id)
  }
}

/** A run is over: work out how it went, bring its commits out, and hand the task to you. */
async function finish(
  task: Task,
  machine: Machine,
  ending: Ending | null,
  facts: Record<string, string>,
) {
  const project = findProject(task.projectId)
  const seconds = task.startedAt ? Math.round((Date.now() - Date.parse(task.startedAt)) / 1000) : 0
  const took = seconds >= 90 ? `${Math.round(seconds / 60)} minutes` : `${seconds} seconds`
  if (ending?.session_id) task.sessionId = ending.session_id

  let need: Need
  let error: string | null = null
  let summary = task.summary
  if (!ending) {
    need = 'failed'
    error =
      facts.state === 'lost'
        ? 'The run disappeared from the machine before it finished.'
        : facts.exit === '124'
          ? `It ran out of time: runs are stopped after ${Math.round(RUN_SECONDS / 60)} minutes.`
          : facts.stderr || `Claude stopped without an answer (exit ${facts.exit ?? '?'}).`
    // a session that cannot be picked up again is not tried a second time
    if (facts.exit !== '124' && /session|conversation/i.test(error)) task.sessionId = null
  } else if (ending.is_error) {
    need = 'failed'
    error = ending.result?.trim() || 'Claude ended the run with an error.'
  } else {
    const said = (ending.result ?? '').trim()
    const status = /^STATUS:\s*(done|question)\s*$/im.exec(said)
    need = status?.[1]?.toLowerCase() === 'question' ? 'question' : 'review'
    summary = said.replace(/^STATUS:\s*(done|question)\s*$/im, '').trim() || said
  }
  touch(task, { note: 'Collecting the work' })

  // what was committed, whatever way the run ended
  let notice: string | null = null
  if (project && project.repos.length > 0) {
    const collected = await inTurn(machine, () => onMachine(machine, task, 'task-collect'))
    if (collected.code === 0) {
      const uncommitted: string[] = []
      const unpushed: string[] = []
      for (const line of collected.out) {
        const repo = /^::repo (\S+) (\d+) (\d+) (\S+)$/.exec(line)
        if (!repo) continue
        const [, dir, commits, dirty, head] = repo as unknown as [string, string, string, string, string]
        if (Number(commits) > 0) task.heads[dir] = head
        if (Number(commits) > 0 && task.pushed[dir] !== head) unpushed.push(dir)
        if (Number(dirty) > 0) uncommitted.push(`${dirty} in ${dir}`)
      }
      task.unpushed = unpushed
      if (uncommitted.length > 0) {
        notice = `Changed files were left uncommitted, and are not part of the result: ${uncommitted.join(', ')}.`
      }
    } else if (!error) {
      error = collected.error
    }
  }

  // the pictures that go with what it said; a failed run said nothing new,
  // so the last ones stay
  if (need !== 'failed') {
    const shots = await onMachine(machine, task, 'task-shots', { timeoutMs: 5 * 60_000 })
    if (shots.code === 0) {
      const refused = keepShots(task, shots.out)
      if (refused.length > 0) {
        notice = [notice, `Left out of /shots, as not pictures or too big: ${refused.join(', ')}.`]
          .filter(Boolean)
          .join(' ')
      }
    } else {
      notice = [notice, `Its pictures could not be brought over: ${shots.error}`].filter(Boolean).join(' ')
    }
  }

  log(
    task,
    'hub',
    need === 'failed'
      ? `Failed after ${took}: ${error}`
      : `Finished in ${took}${ending?.num_turns ? `, ${ending.num_turns} turns` : ''}.`,
  )
  touch(task, {
    status: 'needs',
    need,
    summary,
    error,
    notice,
    note: null,
    startedAt: null,
  })

  // finished work goes to GitHub; a question or a failure keeps its commits
  // on the machine until there is something to review
  if (need === 'review' && task.unpushed.length > 0) await publish(task)
  wake()
}
