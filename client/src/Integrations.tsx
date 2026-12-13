import { useEffect, useState } from 'react'
import { ChevronDownIcon } from '@primer/octicons-react'
import {
  type Integration,
  type IntegrationField,
  type IntegrationKindInfo,
  type Project,
  hub,
} from './api'
import { ago } from './data'
import type { Teammate } from './team'
import { Dropdown, MenuItem } from './ui/Dropdown'

// the kinds there are, as the hub describes them: asked for once a page
let kindsAsked: Promise<IntegrationKindInfo[]> | null = null
function useKinds() {
  const [kinds, setKinds] = useState<IntegrationKindInfo[]>([])
  useEffect(() => {
    kindsAsked ??= hub.integrationKinds().catch((error) => {
      kindsAsked = null
      throw error
    })
    kindsAsked.then(setKinds, () => {})
  }, [])
  return kinds
}

type Props = {
  project: Project
  /** Every integration there is: the project's are picked out here. */
  integrations: Integration[]
  members: Teammate[]
}

/**
 * The services that add tasks to a project by themselves: Rollbar, say,
 * making a task of every new error. What each kind asks for comes from the
 * hub, so this only draws the fields it is told about.
 */
export function Integrations({ project, integrations, members }: Props) {
  const kinds = useKinds()
  const mine = integrations.filter((i) => i.projectId === project.id)
  // the one being changed, or the kind of a new one
  const [editing, setEditing] = useState<
    { existing: Integration } | { kind: IntegrationKindInfo } | null
  >(null)

  const kindOf = (kind: string) => kinds.find((k) => k.kind === kind)

  return (
    <section className="github integrations">
      <h2 className="github-title">Integrations</h2>
      <p className="github-text">
        Services that add tasks to this project by themselves. Their tokens
        stay in the hub, like the GitHub one.
      </p>

      {mine.length > 0 && (
        <ul className="integration-list">
          {mine.map((integration) => {
            const kind = kindOf(integration.kind)
            const open =
              editing && 'existing' in editing && editing.existing.id === integration.id
            return (
              <li key={integration.id}>
                <IntegrationRow
                  integration={integration}
                  name={kind?.name ?? integration.kind}
                  assignee={members.find((m) => m.id === integration.assigneeId)}
                  onEdit={() => setEditing(open ? null : { existing: integration })}
                />
                {open && kind && (
                  <IntegrationForm
                    project={project}
                    kind={kind}
                    existing={integration}
                    members={members}
                    onDone={() => setEditing(null)}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}

      {editing && 'kind' in editing ? (
        <IntegrationForm
          project={project}
          kind={editing.kind}
          members={members}
          onDone={() => setEditing(null)}
        />
      ) : (
        <div className="integration-add">
          {kinds.map((kind) => (
            <button
              key={kind.kind}
              type="button"
              className="btn btn--secondary"
              title={kind.description}
              onClick={() => setEditing({ kind })}
            >
              Add {kind.name}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function IntegrationRow({
  integration,
  name,
  assignee,
  onEdit,
}: {
  integration: Integration
  name: string
  assignee?: Teammate
  onEdit: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const act = (action: () => Promise<unknown>) => {
    setError(null)
    action().catch((failure: Error) => setError(failure.message))
  }

  const state = integration.syncing
    ? 'Looking for new ones…'
    : !integration.enabled
      ? 'Turned off.'
      : [
          `${integration.made} ${integration.made === 1 ? 'task' : 'tasks'} made`,
          integration.syncedAt
            ? `looked ${ago(integration.syncedAt) === 'now' ? 'just now' : `${ago(integration.syncedAt)} ago`}`
            : 'not looked yet',
          assignee ? `given to ${assignee.name}` : 'given to nobody',
        ].join(' · ')

  return (
    <div className="integration">
      <div className="integration-head">
        <b>{name}</b>
        <span className="integration-actions">
          {integration.enabled && (
            <button
              type="button"
              className="link"
              disabled={integration.syncing}
              onClick={() => act(() => hub.syncIntegration(integration.id))}
            >
              Look now
            </button>
          )}
          <button
            type="button"
            className="link"
            onClick={() =>
              act(() =>
                hub.updateIntegration(integration.id, { enabled: !integration.enabled }),
              )
            }
          >
            {integration.enabled ? 'Turn off' : 'Turn on'}
          </button>
          <button type="button" className="link" onClick={onEdit}>
            Edit
          </button>
          <button
            type="button"
            className="link"
            onClick={() => {
              if (window.confirm(`Remove ${name}? The tasks it made stay.`))
                act(() => hub.removeIntegration(integration.id))
            }}
          >
            Remove
          </button>
        </span>
      </div>
      <p className="integration-state">{state}</p>
      {integration.error && !integration.syncing && (
        <p className="form-error">{integration.error}</p>
      )}
      {error && <p className="form-error">{error}</p>}
    </div>
  )
}

/** A new integration of a kind, or changes to one; checked with its service when saved. */
function IntegrationForm({
  project,
  kind,
  existing,
  members,
  onDone,
}: {
  project: Project
  kind: IntegrationKindInfo
  existing?: Integration
  members: Teammate[]
  onDone: () => void
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      kind.fields.map((f) => [
        f.key,
        f.type === 'secret' ? '' : (existing?.settings[f.key] ?? f.default ?? ''),
      ]),
    ),
  )
  const [assigneeId, setAssigneeId] = useState(existing?.assigneeId ?? null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (key: string, value: string) => setValues((all) => ({ ...all, [key]: value }))

  const submit = async (event: Event) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      if (existing) {
        await hub.updateIntegration(existing.id, { settings: values, assigneeId })
      } else {
        await hub.addIntegration({
          projectId: project.id,
          kind: kind.kind,
          settings: values,
          assigneeId,
        })
      }
      onDone()
    } catch (failure) {
      setError((failure as Error).message)
      setSending(false)
    }
  }

  const assignee = members.find((m) => m.id === assigneeId)

  return (
    <form className="integration-form" onSubmit={submit}>
      {!existing && (
        <p className="github-text">
          <b>{kind.name}</b>: {kind.description} Only what is new from now on
          becomes a task.
        </p>
      )}
      {kind.fields.map((field) => (
        <Field
          key={field.key}
          field={field}
          value={values[field.key] ?? ''}
          kept={!!existing?.secrets.includes(field.key)}
          onChange={(value) => set(field.key, value)}
        />
      ))}

      <div className="field">
        <span className="field-label">Give its tasks to</span>
        <Dropdown
          className="select"
          label="Give its tasks to"
          hideLabel
          trigger={(props) => (
            <button {...props} type="button" className="select-trigger">
              <span>{assignee?.name ?? 'Nobody: they wait for you'}</span>
              <ChevronDownIcon size={14} />
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                checked={assigneeId === null}
                onSelect={() => {
                  setAssigneeId(null)
                  close()
                }}
              >
                Nobody
              </MenuItem>
              {members.map((member) => (
                <MenuItem
                  key={member.id}
                  checked={member.id === assigneeId}
                  hint={member.modelLabel}
                  onSelect={() => {
                    setAssigneeId(member.id)
                    close()
                  }}
                >
                  {member.name}
                </MenuItem>
              ))}
            </>
          )}
        </Dropdown>
        <span className="field-hint">
          A teammate starts on each one as soon as it comes in.
        </span>
      </div>

      {error && <p className="form-error">{error}</p>}
      <div className="project-form-actions">
        <button type="submit" className="btn btn--primary" disabled={sending}>
          {sending ? `Checking with ${kind.name}…` : existing ? 'Save' : `Add ${kind.name}`}
        </button>
        <button type="button" className="btn btn--quiet" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** One of the things a kind asks for, drawn by its type. */
function Field({
  field,
  value,
  kept,
  onChange,
}: {
  field: IntegrationField
  value: string
  /** A secret the hub already has, which an empty field keeps. */
  kept: boolean
  onChange: (value: string) => void
}) {
  const label = (
    <span className="field-label">
      {field.label}
      {!field.required && field.type !== 'select' && (
        <>
          {' '}
          <span className="field-optional">optional</span>
        </>
      )}
    </span>
  )
  const hint = field.hint && <span className="field-hint">{field.hint}</span>

  if (field.type === 'select') {
    const chosen = field.options?.find((o) => o.value === value)
    return (
      <div className="field">
        {label}
        <Dropdown
          className="select"
          label={field.label}
          hideLabel
          trigger={(props) => (
            <button {...props} type="button" className="select-trigger">
              <span>{chosen?.label ?? 'Pick one'}</span>
              <ChevronDownIcon size={14} />
            </button>
          )}
        >
          {(close) =>
            (field.options ?? []).map((option) => (
              <MenuItem
                key={option.value}
                checked={option.value === value}
                onSelect={() => {
                  onChange(option.value)
                  close()
                }}
              >
                {option.label}
              </MenuItem>
            ))
          }
        </Dropdown>
        {hint}
      </div>
    )
  }

  return (
    <label className="field">
      {label}
      {field.type === 'secret' ? (
        <input
          type="password"
          value={value}
          required={field.required && !kept}
          autoComplete="off"
          placeholder={kept ? 'Kept. Type a new one to replace it.' : field.placeholder}
          onInput={(event) => onChange(event.currentTarget.value)}
        />
      ) : (
        <input
          value={value}
          required={field.required}
          autoComplete="off"
          spellcheck={false}
          autoCapitalize="off"
          placeholder={field.placeholder}
          onInput={(event) => onChange(event.currentTarget.value)}
        />
      )}
      {hint}
    </label>
  )
}
