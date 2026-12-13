import { useState } from 'react'
import { CheckCircleFillIcon, LinkExternalIcon } from '@primer/octicons-react'
import { type Integration, type Project, hub } from './api'
import { Integrations } from './Integrations'
import type { Teammate } from './team'

/** The parts of a project's settings, each a tab of its own. */
export type ProjectTab = 'general' | 'integrations'

const TABS: { id: ProjectTab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'integrations', label: 'Integrations' },
]

type Props = {
  /** The project being changed; none, for a new one. */
  existing?: Project
  /** Left out when there is nowhere to go back to. */
  onClose?: () => void
  onSaved: (project: Project) => void
  /** For the integrations of a project being changed. */
  integrations?: Integration[]
  members?: Teammate[]
  /** The part of a project being changed that is shown. A new one has only its general part. */
  tab?: ProjectTab
  onTab?: (tab: ProjectTab) => void
}

/**
 * What a project is: a name, and the GitHub repositories its tasks are
 * about. An agent given one of its tasks finds all of them checked out side
 * by side.
 */
export function ProjectForm({
  existing,
  onClose,
  onSaved,
  integrations = [],
  members = [],
  tab = 'general',
  onTab,
}: Props) {
  const [name, setName] = useState(existing?.name ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [repos, setRepos] = useState(
    existing?.repos.map((r) => `${r.repo}#${r.base}`).join('\n') ?? '',
  )
  // what is typed for a token: null while the project keeps the one it has
  const [token, setToken] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: Event) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    const fields = {
      name,
      description,
      repos: repos.split('\n').map((line) => line.trim()).filter(Boolean),
      ...(token?.trim() ? { githubToken: token.trim() } : {}),
    }
    try {
      onSaved(
        existing
          ? await hub.updateProject(existing.id, fields)
          : await hub.addProject(fields),
      )
    } catch (failure) {
      setError((failure as Error).message)
      setSending(false)
    }
  }

  return (
    <div className="project-form">
      <h1 className="project-form-title">
        {existing ? `${existing.name} settings` : 'New project'}
      </h1>
      {!existing && (
        <p className="project-form-lead">
          A project is a list of tasks and the repositories they are about.
        </p>
      )}

      {existing && (
        <nav className="project-tabs" aria-label="Project settings">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={`project-tab${tab === id ? ' is-active' : ''}`}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => onTab?.(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      )}

      {/* what is typed is kept up here, so it survives a look at another tab */}
      {(!existing || tab === 'general') && (
        <form className="project-form-fields" onSubmit={submit}>
          <label className="field">
            <span className="field-label">Name</span>
            <input
              value={name}
              required
              autoFocus
              maxLength={40}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">
              GitHub repositories <span className="field-optional">one a line</span>
            </span>
            <textarea
              value={repos}
              rows={Math.max(3, repos.split('\n').length + 1)}
              spellcheck={false}
              autoCapitalize="off"
              placeholder={'owner/name\nowner/another#develop'}
              onInput={(event) => setRepos(event.currentTarget.value)}
            />
            <span className="field-hint">
              As <code>owner/name</code> or the address from GitHub. Work starts
              from the default branch, or from the one you name after a{' '}
              <code>#</code>. An agent sees all of them side by side, and each
              one it changes gets its own pull request.
            </span>
          </label>

          <label className="field">
            <span className="field-label">
              Description <span className="field-optional">optional</span>
            </span>
            <input
              value={description}
              maxLength={300}
              onInput={(event) => setDescription(event.currentTarget.value)}
            />
          </label>

          <GitHubAccess existing={existing} token={token} onToken={setToken} />

          {error && <p className="form-error">{error}</p>}

          <div className="project-form-actions">
            <button type="submit" className="btn btn--primary" disabled={sending}>
              {sending ? 'Checking with GitHub…' : existing ? 'Save' : 'Create project'}
            </button>
            {onClose && (
              <button type="button" className="btn btn--quiet" onClick={onClose}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {/* each saved on its own, apart from the form */}
      {existing && tab === 'integrations' && (
        <>
          <Integrations
            project={existing}
            integrations={integrations}
            members={members}
          />
          {onClose && (
            <div className="project-form-actions project-form-done">
              <button type="button" className="btn btn--quiet" onClick={onClose}>
                Done
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/**
 * The project's own GitHub token, made for only its repositories. Typed in
 * here, it goes with the rest of the form, and the repositories are looked
 * up with it; the hub keeps it and never shows it again.
 */
function GitHubAccess({
  existing,
  token,
  onToken,
}: {
  existing?: Project
  token: string | null
  /** What is typed; null to send nothing and keep the token there is. */
  onToken: (token: string | null) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const connected = existing?.githubLogin != null

  const remove = () => {
    if (!existing) return
    const sure = window.confirm(
      `Forget the GitHub token of ${existing.name}? Agents can go on working, but nothing of this project is pushed until it has a token again.`,
    )
    if (!sure) return
    setRemoving(true)
    setError(null)
    hub
      .updateProject(existing.id, { githubToken: null })
      .catch((failure: Error) => setError(failure.message))
      .finally(() => setRemoving(false))
  }

  return (
    <section className="github">
      <h2 className="github-title">GitHub access</h2>
      {connected && token === null ? (
        <p className="github-state">
          <CheckCircleFillIcon size={14} className="github-ok" />
          {existing.githubLogin ? (
            <>
              Connected as <b>{existing.githubLogin}</b>.
            </>
          ) : (
            'Connected.'
          )}
          <button type="button" className="link" onClick={() => onToken('')}>
            Replace
          </button>
          <button
            type="button"
            className="link"
            disabled={removing}
            onClick={remove}
          >
            Remove
          </button>
        </p>
      ) : (
        <>
          <p className="github-text">
            To read private repositories, push branches and open pull
            requests, the hub needs a GitHub token for this project. It stays
            on this computer and is never given to an agent: agents commit,
            the hub pushes.
          </p>
          <ol className="github-steps">
            <li>
              <a
                href="https://github.com/settings/personal-access-tokens/new"
                target="_blank"
                rel="noreferrer"
              >
                Create a fine-grained token
                <LinkExternalIcon size={12} />
              </a>{' '}
              for only this project's repositories.
            </li>
            <li>
              Under repository permissions, set <b>Contents</b> and{' '}
              <b>Pull requests</b> to <b>Read and write</b>.
            </li>
            <li>Paste it here. It is checked when you save.</li>
          </ol>
          <div className="github-row">
            <input
              className="input"
              type="password"
              value={token ?? ''}
              autoComplete="off"
              placeholder="github_pat_…"
              aria-label="GitHub token"
              onInput={(event) => onToken(event.currentTarget.value)}
            />
            {connected && (
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => onToken(null)}
              >
                Keep the current one
              </button>
            )}
          </div>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
    </section>
  )
}
