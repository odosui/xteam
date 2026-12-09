import { ChevronDownIcon, MoonIcon, SunIcon } from '@primer/octicons-react'
import type { Project, Task } from './data'
import type { Theme } from './useTheme'
import { Dropdown, MenuItem } from './ui/Dropdown'

type Props = {
  projects: Project[]
  tasks: Task[]
  current: Project
  onSelectProject: (id: string) => void
  theme: Theme
  onToggleTheme: () => void
}

export function TopBar({
  projects,
  tasks,
  current,
  onSelectProject,
  theme,
  onToggleTheme,
}: Props) {
  const openIn = (project: Project) =>
    tasks.filter(
      (t) =>
        t.projectId === project.id &&
        t.status !== 'done' &&
        t.status !== 'suggested',
    ).length

  return (
    <header className="topbar">
      <span className="brand">
        xteam
        <span className="brand-mark" aria-hidden="true">
          ///
        </span>
      </span>

      <Dropdown
        label="Projects"
        trigger={(props) => (
          <button {...props} type="button" className="project-switch">
            {current.name}
            <ChevronDownIcon size={14} />
          </button>
        )}
      >
        {(close) =>
          projects.map((project) => (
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
          ))
        }
      </Dropdown>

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
      </div>
    </header>
  )
}
