import { useEffect, useMemo, useState } from 'react'
import { hub, useHub, useRoute, useSession } from './api'
import { Machines } from './Machines'
import { ProjectForm, type ProjectTab } from './ProjectForm'
import { ProjectHead } from './ProjectHead'
import { SignIn } from './SignIn'
import { TaskList } from './TaskList'
import { TeamPage } from './TeamPage'
import { TaskChart } from './TaskChart'
import { teammates } from './team'
import { TeamStrip } from './TeamStrip'
import { TopBar } from './TopBar'
import { type Theme, useTheme } from './useTheme'

const REMEMBERED = 'xteam.project'

const NOT_RUNNING = (
  <main className="page page--solo">
    <p className="page-note">
      The hub is not running, so there is nothing to show. Start it with{' '}
      <code>npm run dev</code> in the project folder.
    </p>
  </main>
)

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const { session, offline, needed, signIn, signOut } = useSession()

  if (!session) return offline ? NOT_RUNNING : null
  if (needed) return <SignIn onSignIn={signIn} />
  return (
    <Workspace
      theme={theme}
      onToggleTheme={toggleTheme}
      user={session.user}
      onSignOut={signOut}
    />
  )
}

type WorkspaceProps = {
  theme: Theme
  onToggleTheme: () => void
  /** Null when the hub asks nobody to sign in. */
  user: string | null
  onSignOut: () => Promise<void>
}

function Workspace({ theme, onToggleTheme, user, onSignOut }: WorkspaceProps) {
  const route = useRoute()
  const { machines, members: hubMembers, projects, tasks, integrations, online } =
    useHub()
  const members = useMemo(
    () => teammates(hubMembers, machines, tasks),
    [hubMembers, machines, tasks],
  )

  // the project that is open: the one last looked at, as long as it exists
  const [projectId, setProjectId] = useState(() => localStorage.getItem(REMEMBERED))
  const project = projects.find((p) => p.id === projectId) ?? projects[0] ?? null
  const openProject = (id: string) => {
    localStorage.setItem(REMEMBERED, id)
    setProjectId(id)
    setForm(null)
  }

  // the project form, when it is open: for a new one, or a tab of this one's
  const [form, setForm] = useState<'new' | ProjectTab | null>(null)
  // the teammate the list is narrowed to
  const [memberId, setMemberId] = useState<string | null>(null)
  const member = members.find((m) => m.id === memberId) ?? null
  useEffect(() => {
    if (memberId && online && !members.some((m) => m.id === memberId)) setMemberId(null)
  }, [members, memberId, online])

  // "3m ago" is only true for a minute
  const [, setClock] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setClock((n) => n + 1), 30_000)
    return () => clearInterval(timer)
  }, [])

  const projectTasks = project ? tasks.filter((t) => t.projectId === project.id) : []
  const shown = member ? projectTasks.filter((t) => t.assigneeId === member.id) : projectTasks

  return (
    <>
      <TopBar
        projects={projects}
        tasks={tasks}
        current={project}
        onSelectProject={openProject}
        onNewProject={() => setForm('new')}
        onEditProject={() => setForm('general')}
        route={route}
        teamNeedsYou={members.some((m) => m.problem)}
        machinesNeedYou={machines.some(
          (m) => m.state !== 'ready' && m.state !== 'setting-up',
        )}
        theme={theme}
        onToggleTheme={onToggleTheme}
        user={user}
        onSignOut={onSignOut}
      />
      {route === 'machines' ? (
        <Machines machines={machines} members={members} online={online} />
      ) : route === 'team' ? (
        <TeamPage members={members} machines={machines} tasks={tasks} online={online} />
      ) : online === false ? (
        NOT_RUNNING
      ) : online === null ? null : !project || form === 'new' ? (
        // nothing yet, or something new: the form has the page to itself
        <main className="page page--solo">
          <ProjectForm
            onClose={projects.length > 0 ? () => setForm(null) : undefined}
            onSaved={(saved) => openProject(saved.id)}
          />
        </main>
      ) : (
        /* keyed by project, so opening another one turns the page */
        <div className="page" key={project.id}>
          {form === 'general' || form === 'integrations' ? (
            <main className="tasks">
              <ProjectForm
                existing={project}
                integrations={integrations}
                members={members}
                onClose={() => setForm(null)}
                onSaved={() => setForm(null)}
                tab={form}
                onTab={setForm}
              />
            </main>
          ) : (
            <TaskList
              tasks={shown}
              project={project}
              members={members}
              emptyText={
                member
                  ? `Nothing open in ${project.name} is assigned to ${member.name}.`
                  : 'Nothing open. Add a task, then give it to somebody.'
              }
              // a new task is nobody's until you say whose, so it is shown
              // among everybody's
              onAdd={async (title, description, images) => {
                setMemberId(null)
                const task = await hub.addTask({
                  projectId: project.id,
                  title,
                  description,
                })
                for (const image of images)
                  await hub.addTaskImage(task.id, image)
              }}
            />
          )}
          <aside className="side">
            <ProjectHead
              project={project}
              tasks={projectTasks}
              integrations={integrations.filter((i) => i.projectId === project.id)}
              onEdit={() => setForm('general')}
              onIntegrations={() => setForm('integrations')}
            />
            <TeamStrip
              members={members}
              hubOnline={online}
              selected={memberId}
              onSelect={setMemberId}
            />
            <TaskChart tasks={projectTasks} />
          </aside>
        </div>
      )}
    </>
  )
}
