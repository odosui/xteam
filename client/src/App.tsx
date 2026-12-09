import { useState } from 'react'
import {
  DEFAULT_PRIORITY,
  MEMBERS,
  PROJECTS,
  TASKS,
  type Task,
  nextTaskId,
} from './data'
import { ProjectHead } from './ProjectHead'
import { TaskList } from './TaskList'
import { TeamPanel } from './TeamPanel'
import { TopBar } from './TopBar'
import { useTheme } from './useTheme'

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const [projectId, setProjectId] = useState(PROJECTS[0]!.id)
  const [tasks, setTasks] = useState<Task[]>(TASKS)
  // the teammate the list is narrowed to
  const [memberId, setMemberId] = useState<string | null>(null)

  const project = PROJECTS.find((p) => p.id === projectId)!
  const projectTasks = tasks.filter((t) => t.projectId === projectId)
  const member = MEMBERS.find((m) => m.id === memberId) ?? null
  // a teammate's tasks, and what they have suggested
  const shown = member
    ? projectTasks.filter(
        (t) => t.assigneeId === member.id || t.suggestedBy === member.id,
      )
    : projectTasks

  const changeTask = (id: string, patch: Partial<Task>) =>
    setTasks((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  // a task added while looking at one teammate's list is theirs
  const addTask = (title: string) =>
    setTasks((all) => [
      ...all,
      {
        id: nextTaskId(project, all),
        projectId,
        title,
        status: 'todo',
        priority: DEFAULT_PRIORITY,
        assigneeId: memberId,
        updated: 'now',
      },
    ])

  // a suggestion taken on: it gets a number and joins the list, unassigned
  const acceptTask = (id: string) =>
    setTasks((all) =>
      all.map((t) =>
        t.id === id
          ? {
              ...t,
              id: nextTaskId(project, all),
              status: 'todo',
              priority: t.priority ?? DEFAULT_PRIORITY,
              note: undefined,
              updated: 'now',
            }
          : t,
      ),
    )

  const dismissTask = (id: string) =>
    setTasks((all) => all.filter((t) => t.id !== id))

  return (
    <>
      <TopBar
        projects={PROJECTS}
        tasks={tasks}
        current={project}
        onSelectProject={setProjectId}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      {/* keyed by project, so opening another one turns the page */}
      <div className="page" key={projectId}>
        <TaskList
          tasks={shown}
          members={MEMBERS}
          emptyText={
            member
              ? `Nothing open in ${project.name} is assigned to ${member.name}.`
              : 'Nothing open.'
          }
          onAdd={addTask}
          onChange={changeTask}
          onAccept={acceptTask}
          onDismiss={dismissTask}
        />
        <aside className="side">
          <ProjectHead project={project} tasks={projectTasks} />
          <TeamPanel
            members={MEMBERS}
            allTasks={tasks}
            tasks={projectTasks}
            selected={memberId}
            onSelect={setMemberId}
          />
        </aside>
      </div>
    </>
  )
}
