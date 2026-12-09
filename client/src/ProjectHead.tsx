import { ArrowDownIcon, GitBranchIcon, RepoIcon } from '@primer/octicons-react'
import type { Project, Status, Task } from './data'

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
}

export function ProjectHead({ project, tasks }: Props) {
  const count = (status: Status) =>
    tasks.filter((t) => t.status === status).length
  const suggested = count('suggested')

  return (
    <header className="project-head">
      <h1 className="project-title">{project.name}</h1>
      <p className="project-desc">{project.description}</p>

      <div className="project-meta">
        <span>
          <RepoIcon size={14} />
          <code>{project.path}</code>
        </span>
        <span>
          <GitBranchIcon size={14} />
          <code>{project.branch}</code>
        </span>
      </div>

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
        {suggested > 0 && (
          <li className="project-stats-more">
            <a href="#suggested">
              <b>{suggested}</b>
              suggested
              <ArrowDownIcon size={12} />
            </a>
          </li>
        )}
      </ul>
    </header>
  )
}
