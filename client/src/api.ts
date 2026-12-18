import { useEffect, useState } from 'react'
import type {
  AgentKind,
  HubEvent,
  Integration,
  IntegrationKindInfo,
  LogEntry,
  Machine,
  Member,
  NewMachine,
  NewIntegration,
  NewMember,
  NewProject,
  NewTask,
  Project,
  Task,
  TaskImage,
} from '../../server/src/types.ts'

export type {
  AgentKind,
  ModelChoice,
  Integration,
  IntegrationField,
  IntegrationKindInfo,
  NewIntegration,
  TaskSource,
  LogEntry,
  Need,
  NewProject,
  Priority,
  Project,
  ProjectRepo,
  Task,
  TaskImage,
  TaskPull,
  TaskStatus,
  Login,
  Usage,
  UsageWindow,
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
  if (response.status === 401 && path !== '/session') signedOut()
  if (!response.ok) throw new Error(data.error ?? 'The hub is not answering.')
  return data
}

/** Send a picture to the hub as it is, rather than as JSON. */
async function upload<T>(path: string, file: File): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method: 'POST',
      headers: { 'content-type': file.type, 'x-file-name': encodeURIComponent(file.name) },
      body: file,
    })
  } catch {
    throw new Error('The hub is not answering.')
  }
  const data = await response.json().catch(() => ({}))
  if (response.status === 401) signedOut()
  if (!response.ok) throw new Error(data.error ?? 'The hub is not answering.')
  return data
}

// WHO IS SIGNED IN
//
// The hub asks for an account once it has one. A session that ends while
// the page is open — it ran out, or the password changed — turns the page
// back to signing in, wherever it is noticed.

type Session = { user: string | null; required: boolean }

const SIGNED_OUT = 'xteam:signed-out'
const signedOut = () => window.dispatchEvent(new Event(SIGNED_OUT))

/** Ask the hub who this is; say so if the answer is nobody, and somebody is needed. */
async function checkSession() {
  const session = await call<Session>('GET', '/session')
  if (session.required && !session.user) signedOut()
  return session
}

/**
 * The session, once the hub has said: null until then. `needed` is whether
 * the page has to sign in before it can show anything.
 */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let retry: ReturnType<typeof setTimeout> | undefined
    const ask = () =>
      checkSession().then(
        (answer) => {
          setOffline(false)
          setSession(answer)
        },
        () => {
          setOffline(true)
          retry = setTimeout(ask, 2000)
        },
      )
    void ask()
    const onSignedOut = () => setSession((s) => ({ required: true, ...s, user: null }))
    window.addEventListener(SIGNED_OUT, onSignedOut)
    return () => {
      clearTimeout(retry)
      window.removeEventListener(SIGNED_OUT, onSignedOut)
    }
  }, [])

  return {
    session,
    offline,
    needed: !!session && session.required && !session.user,
    signIn: async (name: string, password: string) =>
      setSession(await call<Session>('POST', '/session', { name, password })),
    signOut: async () => {
      setSession(await call<Session>('DELETE', '/session'))
    },
  }
}

export const hub = {
  addMachine: (machine: NewMachine) => call<Machine>('POST', '/machines', machine),
  updateMachine: (id: string, machine: NewMachine) =>
    call<Machine>('PATCH', `/machines/${id}`, machine),
  removeMachine: (id: string) => call('DELETE', `/machines/${id}`),
  setup: (id: string) => call('POST', `/machines/${id}/setup`),
  check: (id: string) => call('POST', `/machines/${id}/check`),
  checkUsage: (id: string) => call('POST', `/machines/${id}/usage`),
  login: (id: string, agent: AgentKind) => call('POST', `/machines/${id}/login`, { agent }),
  loginCode: (id: string, code: string) => call('POST', `/machines/${id}/login/code`, { code }),
  loginToken: (id: string, agent: AgentKind, token: string) =>
    call('POST', `/machines/${id}/login/token`, { agent, token }),
  loginCancel: (id: string) => call('POST', `/machines/${id}/login/cancel`),
  addMember: (member: NewMember) => call<Member>('POST', '/members', member),
  updateMember: (id: string, member: Partial<NewMember>) =>
    call<Member>('PATCH', `/members/${id}`, member),
  removeMember: (id: string) => call('DELETE', `/members/${id}`),
  checkMember: (id: string) => call('POST', `/members/${id}/check`),

  addProject: (project: NewProject) => call<Project>('POST', '/projects', project),
  updateProject: (id: string, project: Partial<NewProject>) =>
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
  addTaskImage: (id: string, file: File) => upload<TaskImage>(`/tasks/${id}/images`, file),
  removeTaskImage: (id: string, imageId: string) =>
    call('DELETE', `/tasks/${id}/images/${imageId}`),
  integrationKinds: () => call<IntegrationKindInfo[]>('GET', '/integrations/kinds'),
  addIntegration: (integration: NewIntegration) =>
    call<Integration>('POST', '/integrations', integration),
  updateIntegration: (id: string, integration: Partial<NewIntegration>) =>
    call<Integration>('PATCH', `/integrations/${id}`, integration),
  removeIntegration: (id: string) => call('DELETE', `/integrations/${id}`),
  syncIntegration: (id: string) => call('POST', `/integrations/${id}/sync`),
  taskImageUrl: (id: string, imageId: string) => `/api/tasks/${id}/images/${imageId}`,
  taskShotUrl: (id: string, shotId: string) => `/api/tasks/${id}/shots/${shotId}`,
}

/**
 * What the hub knows — machines, team, projects, tasks and integrations — kept current: it sends
 * every change down one stream. `online` is null until the first answer,
 * then whether the hub is there.
 */
export function useHub() {
  const [machines, setMachines] = useState<Machine[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [integrations, setIntegrations] = useState<Integration[]>([])
  const [online, setOnline] = useState<boolean | null>(null)

  useEffect(() => {
    let source: EventSource | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    // when the stream last said anything, a beat included
    let heard = Date.now()

    const connect = () => {
      clearTimeout(retry)
      source?.close()
      heard = Date.now()
      source = new EventSource('/api/events')
      source.addEventListener('beat', () => {
        heard = Date.now()
      })
      source.onmessage = (message) => {
        heard = Date.now()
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
        } else if (event.type === 'integrations') {
          setIntegrations(event.integrations)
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
        // a stream does not say why it failed: a session that ended is one reason
        checkSession().catch(() => {})
        if (!stopped) retry = setTimeout(connect, 2000)
      }
    }
    connect()

    // A stream can also stop without failing: a phone puts the page to sleep
    // or changes networks, a proxy lets go of it, the page comes back from
    // the browser's back-forward cache. It still looks open, and the page
    // goes on showing what was true when it last heard. The hub beats every
    // 15 seconds (server.ts), so a stream quiet for longer than that is
    // opened again: checked now and then, and whenever the page is back.
    const QUIET_MS = 40_000
    const BACK_MS = 20_000
    const reopenIfQuiet = (after: number) => {
      if (!stopped && Date.now() - heard > after) connect()
    }
    const watch = setInterval(() => reopenIfQuiet(QUIET_MS), 5_000)
    const onBack = () => {
      if (document.visibilityState === 'visible') reopenIfQuiet(BACK_MS)
    }
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) connect()
    }
    const onOnline = () => connect()
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('online', onOnline)

    return () => {
      stopped = true
      clearTimeout(retry)
      clearInterval(watch)
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('online', onOnline)
      source?.close()
    }
  }, [])

  return { machines, members, projects, tasks, integrations, online }
}

export type Route = 'tasks' | 'team' | 'machines'

/** Which page is open, from the address: `#/team`, `#/machines`, or the tasks. */
export function useRoute() {
  const read = (): Route =>
    window.location.hash.startsWith('#/machines')
      ? 'machines'
      : window.location.hash.startsWith('#/team')
        ? 'team'
        : 'tasks'
  const [route, setRoute] = useState<Route>(read)
  useEffect(() => {
    const onChange = () => setRoute(read())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
