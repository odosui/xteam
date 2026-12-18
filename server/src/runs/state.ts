import { tasksChanged } from '../store.ts'
import type { Task } from '../types.ts'
import { log } from './log.ts'

// HOW A TASK GETS DONE
//
// (The pieces: start.ts starts runs, follow.ts watches them and ends them,
// publish.ts takes the work to GitHub, decisions.ts is what you can do
// about a task. This file is the little they all share.)
//
// A task with somebody's name on it and nothing in its way is started: the
// hub makes a workspace for it on that teammate's machine, with the
// project's repositories checked out on a branch of the task's own, and
// starts the teammate's agent there — Claude Code or Codex (see agents/) —
// headless, in a container. The container runs
// whether or not the hub stays connected; the hub looks in every few seconds
// and reads what the agent has said and done since.
//
// When the run ends, the hub takes the commits out of the workspace, pushes
// the branch and opens a pull request — the agent itself has no way to reach
// GitHub — and hands the task to you: to review, to answer, or to decide
// about a failure. Only you can call it done.

export const now = () => new Date().toISOString()
export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Change a task, and say that it changed. */
export function touch(task: Task, patch: Partial<Task> = {}) {
  Object.assign(task, patch, { updatedAt: now() })
  tasksChanged()
}

/** A run that could not go on: the task waits for you, with the reason. */
export function fail(task: Task, error: string) {
  log(task, 'hub', `Failed: ${error}`)
  touch(task, { status: 'needs', need: 'failed', error, note: null, startedAt: null })
}
