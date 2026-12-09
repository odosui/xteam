import { useEffect, useState } from 'react'
import type {
  GitHubStatus,
  HubEvent,
  LogEntry,
  Machine,
  Member,
  NewMachine,
  NewMember,
  NewProject,
  NewTask,
  Project,
  Task,
} from '../../server/src/types.ts'

export type {
  GitHubStatus,
  LogEntry,
  Need,
  NewProject,
  Priority,
  Project,
  ProjectRepo,
  Task,
  TaskPull,
  TaskStatus,
  Login,
  Machine,
  MachineState,
  Member,
  ModelAlias,
  NewMachine,
  NewMember,
  Step,
  StepId,
} from '../../server/src/types.ts'

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined && method === 'GET' ? {} : { 'content-type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    })
  } catch {
    throw new Error('The hub is not answering.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error ?? 'The hub is not answering.')
  return data
}

export const hub = {
  addMachine: (machine: NewMachine) => call<Machine>('POST', '/machines', machine),
  updateMachine: (id: string, machine: NewMachine) =>
    call<Machine>('PATCH', `/machines/${id}`, machine),
  removeMachine: (id: string) => call('DELETE', `/machines/${id}`),
  setup: (id: string) => call('POST', `/machines/${id}/setup`),
  check: (id: string) => call('POST', `/machines/${id}/check`),
  login: (id: string) => call('POST', `/machines/${id}/login`),
  loginCode: (id: string, code: string) => call('POST', `/machines/${id}/login/code`, { code }),
  loginToken: (id: string, token: string) => call('POST', `/machines/${id}/login/token`, { token }),
  loginCancel: (id: string) => call('POST', `/machines/${id}/login/cancel`),
  addMember: (member: NewMember) => call<Member>('POST', '/members', member),
  updateMember: (id: string, member: Partial<NewMember>) =>
    call<Member>('PATCH', `/members/${id}`, member),
  removeMember: (id: string) => call('DELETE', `/members/${id}`),
  checkMember: (id: string) => call('POST', `/members/${id}/check`),

  addProject: (project: NewProject) => call<Project>('POST', '/projects', project),
  updateProject: (id: string, project: NewProject) =>
    call<Project>('PATCH', `/projects/${id}`, project),
  removeProject: (id: string) => call('DELETE', `/projects/${id}`),

  addTask: (task: NewTask) => call<Task>('POST', '/tasks', task),
  updateTask: (id: string, task: Partial<NewTask>) => call<Task>('PATCH', `/tasks/${id}`, task),
  removeTask: (id: string) => call('DELETE', `/tasks/${id}`),
  acceptTask: (id: string) => call('POST', `/tasks/${id}/accept`),
  sendBackTask: (id: string, comment: string) =>
    call('POST', `/tasks/${id}/send-back`, { comment }),
  stopTask: (id: string) => call('POST', `/tasks/${id}/stop`),
  publishTask: (id: string) => call('POST', `/tasks/${id}/publish`),
  taskLog: (id: string) => call<LogEntry[]>('GET', `/tasks/${id}/log`),

  connectGitHub: (token: string) => call<GitHubStatus>('POST', '/github', { token }),
  disconnectGitHub: () => call<GitHubStatus>('DELETE', '/github'),
}

/**
 * What the hub knows — machines, team, projects and tasks — kept current: it sends
 * every change down one stream. `online` is null until the first answer,
 * then whether the hub is there.
 */
export function useHub() {
  const [machines, setMachines] = useState<Machine[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [github, setGitHub] = useState<GitHubStatus>({ connected: false, login: null })
  const [online, setOnline] = useState<boolean | null>(null)

  useEffect(() => {
    let source: EventSource | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    const connect = () => {
      source = new EventSource('/api/events')
      source.onmessage = (message) => {
        const event = JSON.parse(message.data) as HubEvent
        setOnline(true)
        if (event.type === 'machines') {
          setMachines(event.machines)
        } else if (event.type === 'members') {
          setMembers(event.members)
        } else if (event.type === 'projects') {
          setProjects(event.projects)
        } else if (event.type === 'tasks') {
          setTasks(event.tasks)
        } else if (event.type === 'github') {
          setGitHub(event.github)
        } else if (event.type === 'machine') {
          setMachines((all) =>
            all.some((m) => m.id === event.machine.id)
              ? all.map((m) => (m.id === event.machine.id ? event.machine : m))
              : [...all, event.machine],
          )
        } else {
          setMachines((all) => all.filter((m) => m.id !== event.id))
        }
      }
      // a stream that fails on a bad answer is not retried by the browser,
      // so every failure is retried here
      source.onerror = () => {
        source?.close()
        setOnline(false)
        if (!stopped) retry = setTimeout(connect, 2000)
      }
    }
    connect()

    return () => {
      stopped = true
      clearTimeout(retry)
      source?.close()
    }
  }, [])

  return { machines, members, projects, tasks, github, online }
}

/** Which page is open, from the address: `#/machines`, or the tasks. */
export function useRoute() {
  const read = () => (window.location.hash.startsWith('#/machines') ? 'machines' : 'tasks')
  const [route, setRoute] = useState<'tasks' | 'machines'>(read)
  useEffect(() => {
    const onChange = () => setRoute(read())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
