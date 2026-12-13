import {
  ChevronDownIcon,
  MoonIcon,
  PencilIcon,
  PlusIcon,
  SignOutIcon,
  SunIcon,
} from '@primer/octicons-react'
import type { Route } from './api'
import type { Project, Task } from './data'
import type { Theme } from './useTheme'
import { Dropdown, MenuAction, MenuItem } from './ui/Dropdown'

type Props = {
  projects: Project[]
  tasks: Task[]
  /** Nobody has made a project yet: null. */
  current: Project | null
  onSelectProject: (id: string) => void
  onNewProject: () => void
  onEditProject: () => void
  route: Route
  /** A teammate cannot work. */
  teamNeedsYou: boolean
  /** A machine is waiting for something only a person can do. */
  machinesNeedYou: boolean
  theme: Theme
  onToggleTheme: () => void
  /** Who is signed in; null when the hub asks nobody to. */
  user: string | null
  onSignOut: () => Promise<void>
}

export function TopBar({
  projects,
  tasks,
  current,
  onSelectProject,
  onNewProject,
  onEditProject,
  route,
  teamNeedsYou,
  machinesNeedYou,
  theme,
  onToggleTheme,
  user,
  onSignOut,
}: Props) {
  const openIn = (project: Project) =>
    tasks.filter((t) => t.projectId === project.id && t.status !== 'done').length

  return (
    <header className="topbar">
      <span className="brand">
        xteam
        <span className="brand-mark" aria-hidden="true">
          ///
        </span>
      </span>

      <nav className="topbar-nav" aria-label="Pages">
        <a href="#/" className={`topbar-tab${route === 'tasks' ? ' is-active' : ''}`}>
          Tasks
        </a>
        <a href="#/team" className={`topbar-tab${route === 'team' ? ' is-active' : ''}`}>
          Team
          {teamNeedsYou && (
            <span className="topbar-tab-dot" title="A teammate cannot work" />
          )}
        </a>
        <a
          href="#/machines"
          className={`topbar-tab${route === 'machines' ? ' is-active' : ''}`}
        >
          Machines
          {machinesNeedYou && (
            <span className="topbar-tab-dot" title="A machine needs you" />
          )}
        </a>
      </nav>

      {route === 'tasks' && current && (
      <Dropdown
        label="Projects"
        trigger={(props) => (
          <button {...props} type="button" className="project-switch">
            {current.name}
            <ChevronDownIcon size={14} />
          </button>
        )}
      >
        {(close) => (
          <>
            {projects.map((project) => (
              <MenuItem
                key={project.id}
                checked={project.id === current.id}
                hint={`${openIn(project)} open`}
                onSelect={() => {
                  onSelectProject(project.id)
                  close()
                }}
              >
                {project.name}
              </MenuItem>
            ))}
            <div className="menu-divider" />
            <MenuAction
              onSelect={() => {
                close()
                onEditProject()
              }}
            >
              <PencilIcon size={14} />
              Edit {current.name}
            </MenuAction>
            <MenuAction
              onSelect={() => {
                close()
                onNewProject()
              }}
            >
              <PlusIcon size={14} />
              New project
            </MenuAction>
          </>
        )}
      </Dropdown>
      )}

      <div className="topbar-actions">
        <button
          type="button"
          className="topbar-item"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Dark theme' : 'Light theme'}
          aria-label={theme === 'light' ? 'Dark theme' : 'Light theme'}
        >
          {theme === 'light' ? <MoonIcon size={16} /> : <SunIcon size={16} />}
        </button>
        {user && (
          <button
            type="button"
            className="topbar-item"
            onClick={() => void onSignOut()}
            title={`Signed in as ${user}. Sign out`}
            aria-label="Sign out"
          >
            <SignOutIcon size={16} />
          </button>
        )}
      </div>
    </header>
  )
}
