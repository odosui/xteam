import { useState } from 'react'
import {
  ChevronDownIcon,
  KebabHorizontalIcon,
  PlusIcon,
} from '@primer/octicons-react'
import { type Machine, type ModelAlias, hub } from './api'
import type { Task } from './data'
import { MODELS, MODEL_LABEL, type Teammate, spareName } from './team'
import { Avatar } from './ui/Avatar'
import { Dropdown, MenuAction, MenuItem } from './ui/Dropdown'

type Props = {
  members: Teammate[]
  machines: Machine[]
  /** Null until the hub has answered once. */
  hubOnline: boolean | null
  /** The open project's tasks, for the count each teammate carries. */
  tasks: Task[]
  /** The teammate the task list is narrowed to, if any. */
  selected: string | null
  onSelect: (id: string | null) => void
}

/**
 * The team: each teammate is a Claude of one kind on one of the machines.
 * They are added, changed and let go here; picking one narrows the tasks to
 * theirs.
 */
export function TeamPanel({
  members,
  machines,
  hubOnline,
  tasks,
  selected,
  onSelect,
}: Props) {
  // which form is open: the one for somebody new, or a teammate's own
  const [form, setForm] = useState<'new' | string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const ready = machines.filter((m) => m.state === 'ready')
  const online = members.filter((m) => m.presence !== 'offline').length
  const canAdd = hubOnline === true && ready.length > 0

  const run = (action: () => Promise<unknown>) => {
    setError(null)
    action().catch((failure: Error) => setError(failure.message))
  }

  return (
    <section className="team" aria-label="Team">
      <h2 className="team-head">
        Team
        {members.length > 0 && (
          <span className="team-count">
            {online} of {members.length} online
          </span>
        )}
        <span className="team-head-end">
          {selected && (
            <button
              type="button"
              className="team-clear"
              onClick={() => onSelect(null)}
            >
              Show all
            </button>
          )}
          {canAdd && members.length > 0 && form !== 'new' && (
            <button
              type="button"
              className="icon-btn team-add"
              aria-label="Add a teammate"
              title="Add a teammate"
              onClick={() => setForm('new')}
            >
              <PlusIcon size={14} />
            </button>
          )}
        </span>
      </h2>

      {form === 'new' && (
        <MemberForm
          machines={ready}
          members={members}
          onClose={() => setForm(null)}
        />
      )}

      {members.length === 0 && form !== 'new' && hubOnline !== null && (
        <div className="team-empty">
          {hubOnline === false ? (
            <p>The hub is not running, so the team cannot be reached.</p>
          ) : ready.length === 0 ? (
            <>
              <p>
                A teammate is a Claude running on one of your machines. Set
                a machine up first.
              </p>
              <a className="btn btn--secondary" href="#/machines">
                Go to Machines
              </a>
            </>
          ) : (
            <>
              <p>
                Nobody yet. A teammate is a Claude running on one of your
                machines.
              </p>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setForm('new')}
              >
                <PlusIcon size={14} />
                Add a teammate
              </button>
            </>
          )}
        </div>
      )}

      {error && <p className="form-error team-error">{error}</p>}

      <ul className="team-list">
        {members.map((member) => {
          if (form === member.id) {
            return (
              <li key={member.id}>
                <MemberForm
                  existing={member}
                  // where it already is stays a choice, ready or not
                  machines={machines.filter(
                    (m) => m.state === 'ready' || m.id === member.machineId,
                  )}
                  members={members}
                  onClose={() => setForm(null)}
                />
              </li>
            )
          }
          const load = tasks.filter(
            (t) =>
              t.assigneeId === member.id &&
              t.status !== 'done' &&
              t.status !== 'suggested',
          ).length
          const active = member.id === selected
          return (
            <li key={member.id} className="member-row">
              <button
                type="button"
                className={`member is-${member.presence}${
                  active ? ' is-active' : ''
                }`}
                aria-pressed={active}
                onClick={() => onSelect(active ? null : member.id)}
              >
                <Avatar member={member} size="lg" presence />
                <span className="member-main">
                  <span className="member-name">
                    {member.name}
                    <span className="member-model">{member.modelLabel}</span>
                  </span>
                  <span className="member-line">{member.machineName}</span>
                  {member.problem ? (
                    <span className="member-line is-problem">
                      {member.problem}
                    </span>
                  ) : (
                    <span className="member-line">{member.status}</span>
                  )}
                </span>
                <span
                  className={`member-load${load === 0 ? ' is-zero' : ''}`}
                  title={`${load} open in this project`}
                >
                  {load}
                </span>
              </button>

              <Dropdown
                align="right"
                className="member-more"
                label="Teammate"
                hideLabel
                trigger={(props) => (
                  <button
                    {...props}
                    type="button"
                    className="icon-btn"
                    aria-label={`Actions for ${member.name}`}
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
                        setError(null)
                        setForm(member.id)
                      }}
                    >
                      Edit
                    </MenuAction>
                    <MenuAction
                      onSelect={() => {
                        close()
                        run(() => hub.checkMember(member.id))
                      }}
                    >
                      Check it now
                    </MenuAction>
                    <div className="menu-divider" />
                    <MenuAction
                      danger
                      onSelect={() => {
                        close()
                        const sure = window.confirm(
                          load > 0
                            ? `Remove ${member.name} from the team? Its ${load} open ${load === 1 ? 'task goes' : 'tasks go'} back to nobody.`
                            : `Remove ${member.name} from the team?`,
                        )
                        if (sure) run(() => hub.removeMember(member.id))
                      }}
                    >
                      Remove from the team
                    </MenuAction>
                  </>
                )}
              </Dropdown>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

type FormProps = {
  /** The teammate being changed; nobody, for a new one. */
  existing?: Teammate
  /** The machines it may live on. */
  machines: Machine[]
  members: Teammate[]
  onClose: () => void
}

/**
 * Who a teammate is: a name, the machine it lives on, and which Claude.
 * Saving a new machine or model has the hub ask that model a question from
 * that machine, so what the panel shows afterwards is known to work.
 */
function MemberForm({ existing, machines, members, onClose }: FormProps) {
  const [name, setName] = useState(existing?.name ?? spareName(members))
  const [machineId, setMachineId] = useState(
    existing?.machineId ?? machines[0]?.id ?? '',
  )
  const [model, setModel] = useState<ModelAlias>(existing?.model ?? 'fable')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const machine = machines.find((m) => m.id === machineId)

  const submit = async (event: Event) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      if (existing) await hub.updateMember(existing.id, { name, machineId, model })
      else await hub.addMember({ name, machineId, model })
      onClose()
    } catch (failure) {
      setError((failure as Error).message)
      setSending(false)
    }
  }

  return (
    <form className="member-form" onSubmit={submit}>
      <label className="field">
        <span className="field-label">Name</span>
        <input
          value={name}
          required
          autoFocus
          maxLength={24}
          spellcheck={false}
          onInput={(event) => setName(event.currentTarget.value)}
        />
      </label>

      <div className="field">
        <span className="field-label">Machine</span>
        <Dropdown
          className="select"
          label="Machine"
          hideLabel
          trigger={(props) => (
            <button {...props} type="button" className="select-trigger">
              <span>{machine?.name ?? 'Pick a machine'}</span>
              <ChevronDownIcon size={14} />
            </button>
          )}
        >
          {(close) =>
            machines.map((option) => (
              <MenuItem
                key={option.id}
                checked={option.id === machineId}
                hint={option.state === 'ready' ? option.host : 'not ready'}
                onSelect={() => {
                  setMachineId(option.id)
                  close()
                }}
              >
                {option.name}
              </MenuItem>
            ))
          }
        </Dropdown>
      </div>

      <div className="field">
        <span className="field-label">Model</span>
        <div className="segmented" role="radiogroup" aria-label="Model">
          {MODELS.map((alias) => (
            <button
              key={alias}
              type="button"
              role="radio"
              aria-checked={alias === model}
              onClick={() => setModel(alias)}
            >
              {MODEL_LABEL[alias]}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="form-error">{error}</p>}

      <div className="member-form-actions">
        <button
          type="submit"
          className="btn btn--primary"
          disabled={sending || !machineId || !name.trim()}
        >
          {existing ? 'Save' : 'Add to the team'}
        </button>
        <button type="button" className="btn btn--quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  )
}
