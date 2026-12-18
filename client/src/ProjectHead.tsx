import {
  GitBranchIcon,
  KebabHorizontalIcon,
  PlugIcon,
  RepoIcon,
} from '@primer/octicons-react'
import { type Integration, hub } from './api'
import type { Project, Task } from './data'
import { Dropdown, MenuAction } from './ui/Dropdown'

type Props = {
  project: Project
  tasks: Task[]
  /** The project's own. */
  integrations: Integration[]
  onEdit: () => void
  /** Opens the settings at their Integrations tab. */
  onIntegrations: () => void
}

/** What an integration is called on the page: its kind, said properly. */
const KIND_NAMES: Record<string, string> = {
  rollbar: 'Rollbar',
  sentry: 'Sentry',
}

export function ProjectHead({
  project,
  tasks,
  integrations,
  onEdit,
  onIntegrations,
}: Props) {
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
              <MenuAction
                onSelect={() => {
                  close()
                  onIntegrations()
                }}
              >
                Integrations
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

      {integrations.length > 0 && (
        <ul className="project-repos">
          {integrations.map((integration) => (
            <li key={integration.id}>
              <button
                type="button"
                className="link-plain"
                onClick={onIntegrations}
              >
                <PlugIcon size={14} />
                {KIND_NAMES[integration.kind] ?? integration.kind}
                {!integration.enabled
                  ? ' (off)'
                  : integration.error
                    ? ' (failing)'
                    : ''}
              </button>
            </li>
          ))}
        </ul>
      )}
    </header>
  )
}
