import { useState } from 'react'
import { CheckCircleFillIcon, LinkExternalIcon } from '@primer/octicons-react'
import { type GitHubStatus, type Project, hub } from './api'

type Props = {
  /** The project being changed; none, for a new one. */
  existing?: Project
  github: GitHubStatus
  /** Left out when there is nowhere to go back to. */
  onClose?: () => void
  onSaved: (project: Project) => void
}

/**
 * What a project is: a name, and the GitHub repositories its tasks are
 * about. An agent given one of its tasks finds all of them checked out side
 * by side.
 */
export function ProjectForm({ existing, github, onClose, onSaved }: Props) {
  const [name, setName] = useState(existing?.name ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [repos, setRepos] = useState(
    existing?.repos.map((r) => `${r.repo}#${r.base}`).join('\n') ?? '',
  )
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
        {existing ? `Edit ${existing.name}` : 'New project'}
      </h1>
      {!existing && (
        <p className="project-form-lead">
          A project is a list of tasks and the repositories they are about.
        </p>
      )}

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

      <GitHubConnection github={github} />
    </div>
  )
}

/**
 * The one GitHub token the hub works with. It belongs to the hub, not to a
 * project, and is shown here because this is where it first matters.
 */
function GitHubConnection({ github }: { github: GitHubStatus }) {
  const [token, setToken] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = (action: () => Promise<unknown>) => {
    setSending(true)
    setError(null)
    action()
      .then(() => setToken(''))
      .catch((failure: Error) => setError(failure.message))
      .finally(() => setSending(false))
  }

  return (
    <section className="github">
      <h2 className="github-title">GitHub access</h2>
      {github.connected ? (
        <p className="github-state">
          <CheckCircleFillIcon size={14} className="github-ok" />
          Connected as <b>{github.login}</b>.
          <button
            type="button"
            className="link"
            disabled={sending}
            onClick={() => {
              const sure = window.confirm(
                'Forget the GitHub token? Agents can go on working, but nothing is pushed until there is a token again.',
              )
              if (sure) run(() => hub.disconnectGitHub())
            }}
          >
            Disconnect
          </button>
        </p>
      ) : (
        <>
          <p className="github-text">
            To read private repositories, push branches and open pull
            requests, the hub needs a GitHub token. It stays on this computer
            and is never given to an agent: agents commit, the hub pushes.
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
              for only the repositories above.
            </li>
            <li>
              Under repository permissions, set <b>Contents</b> and{' '}
              <b>Pull requests</b> to <b>Read and write</b>.
            </li>
            <li>Paste it here.</li>
          </ol>
          <form
            className="github-row"
            onSubmit={(event) => {
              event.preventDefault()
              run(() => hub.connectGitHub(token.trim()))
            }}
          >
            <input
              className="input"
              type="password"
              value={token}
              autoComplete="off"
              placeholder="github_pat_…"
              aria-label="GitHub token"
              onInput={(event) => setToken(event.currentTarget.value)}
            />
            <button
              type="submit"
              className="btn btn--secondary"
              disabled={sending || !token.trim()}
            >
              {sending ? 'Checking…' : 'Connect'}
            </button>
          </form>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
    </section>
  )
}
