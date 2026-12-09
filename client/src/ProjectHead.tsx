import { GitBranchIcon, KebabHorizontalIcon, RepoIcon } from '@primer/octicons-react'
import { hub } from './api'
import type { Project, Status, Task } from './data'
import { Dropdown, MenuAction } from './ui/Dropdown'

// the bar reads left to right as progress: finished, under way, held up
// waiting on you, not started
const PARTS: { id: Status; label: (n: number) => string }[] = [
  { id: 'done', label: () => 'done' },
  { id: 'working', label: () => 'in progress' },
  { id: 'needs', label: (n) => (n === 1 ? 'needs you' : 'need you') },
  { id: 'todo', label: () => 'to do' },
]

type Props = {
  project: Project
  tasks: Task[]
  onEdit: () => void
}

export function ProjectHead({ project, tasks, onEdit }: Props) {
  const count = (status: Status) =>
    tasks.filter((t) => t.status === status).length

  return (
    <header className="project-head">
      <div className="project-title-row">
        <h1 className="project-title">{project.name}</h1>
        <Dropdown
          align="right"
          label="Project"
          hideLabel
          trigger={(props) => (
            <button
              {...props}
              type="button"
              className="icon-btn"
              aria-label="Project actions"
            >
              <KebabHorizontalIcon size={16} />
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuAction
                onSelect={() => {
                  close()
                  onEdit()
                }}
              >
                Edit project
              </MenuAction>
              <div className="menu-divider" />
              <MenuAction
                danger
                onSelect={() => {
                  close()
                  const sure = window.confirm(
                    tasks.length > 0
                      ? `Delete ${project.name} and its ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}? Nothing on GitHub is touched.`
                      : `Delete ${project.name}?`,
                  )
                  if (sure) {
                    hub
                      .removeProject(project.id)
                      .catch((failure: Error) => window.alert(failure.message))
                  }
                }}
              >
                Delete project
              </MenuAction>
            </>
          )}
        </Dropdown>
      </div>
      {project.description && (
        <p className="project-desc">{project.description}</p>
      )}

      {project.repos.length === 0 ? (
        <p className="project-norepo">
          No repositories.{' '}
          <button type="button" className="link" onClick={onEdit}>
            Add one
          </button>{' '}
          for agents to work on code.
        </p>
      ) : (
        <ul className="project-repos">
          {project.repos.map((repo) => (
            <li key={repo.repo}>
              <a
                href={`https://github.com/${repo.repo}`}
                target="_blank"
                rel="noreferrer"
              >
                <RepoIcon size={14} />
                <code>{repo.repo}</code>
              </a>
              <span>
                <GitBranchIcon size={14} />
                <code>{repo.base}</code>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="project-progress" aria-hidden="true">
        {PARTS.filter((part) => count(part.id) > 0).map((part) => (
          <span
            key={part.id}
            className={`project-progress-part is-${part.id}`}
            style={{ flexGrow: count(part.id) }}
          />
        ))}
      </div>

      <ul className="project-stats">
        {PARTS.map((part) => (
          <li key={part.id}>
            <span className={`project-stat-dot is-${part.id}`} />
            <b>{count(part.id)}</b>
            {part.label(count(part.id))}
          </li>
        ))}
      </ul>
    </header>
  )
}
