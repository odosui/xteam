import { useState } from 'react'
import { ChevronDownIcon, KebabHorizontalIcon, PlusIcon } from '@primer/octicons-react'
import { type AgentKind, type Machine, hub } from './api'
import type { Task } from './data'
import { AGENTS, AGENT_KINDS, type Teammate, signedIn, spareName } from './team'
import { Avatar } from './ui/Avatar'
import { Dropdown, MenuAction, MenuItem } from './ui/Dropdown'

type Props = {
  members: Teammate[]
  machines: Machine[]
  /** Every project's tasks, for the count each teammate carries. */
  tasks: Task[]
  /** Null until the hub has answered once. */
  online: boolean | null
}

/**
 * The team: each teammate is an agent — Claude Code or Codex — with one
 * model, on one of the machines.
 * They are added, changed and let go here; the tasks page shows only their
 * names.
 */
export function TeamPage({ members, machines, tasks, online }: Props) {
  // which form is open: the one for somebody new, or a teammate's own
  const [form, setForm] = useState<'new' | string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const ready = machines.filter((m) => m.state === 'ready')
  const canAdd = online === true && ready.length > 0

  const run = (action: () => Promise<unknown>) => {
    setError(null)
    action().catch((failure: Error) => setError(failure.message))
  }

  return (
    <main className="machines team-page">
      <header className="machines-head">
        <div>
          <h1 className="machines-title">Team</h1>
          <p className="machines-desc">
            Who does the work. A teammate is Claude Code or Codex running on
            one of your machines; give it a task and it starts.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--primary"
          disabled={!canAdd || form === 'new'}
          onClick={() => {
            setError(null)
            setForm('new')
          }}
        >
          <PlusIcon size={14} />
          Add teammate
        </button>
      </header>

      {online === false && (
        <p className="machines-note is-warning">
          The hub is not running, so the team cannot be reached. Start it
          with <code>npm run dev</code> in the project folder.
        </p>
      )}

      {form === 'new' && (
        <MemberForm
          machines={ready}
          members={members}
          onClose={() => setForm(null)}
        />
      )}

      {online && members.length === 0 && form !== 'new' && (
        <div className="machines-empty">
          <p>Nobody yet.</p>
          {ready.length === 0 ? (
            <p>
              A teammate runs on one of your machines, so set a machine up
              first: <a href="#/machines">go to Machines</a>.
            </p>
          ) : (
            <p>Add a teammate, then give it a task.</p>
          )}
        </div>
      )}

      {error && <p className="form-error team-error">{error}</p>}

      <ul className="teammate-list">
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
            (t) => t.assigneeId === member.id && t.status !== 'done',
          ).length
          return (
            <li key={member.id} className={`teammate is-${member.presence}`}>
              <Avatar member={member} size="lg" presence />
              <div className="teammate-main">
                <div className="teammate-name">
                  {member.name}
                  <span className="teammate-model">{member.modelLabel}</span>
                </div>
                <div className="teammate-line">{member.machineName}</div>
                {member.problem ? (
                  <div className="teammate-line is-problem">{member.problem}</div>
                ) : (
                  <div className="teammate-line">{member.status}</div>
                )}
              </div>
              <span className={`teammate-load${load === 0 ? ' is-zero' : ''}`}>
                {load === 0 ? 'No open tasks' : `${load} open ${load === 1 ? 'task' : 'tasks'}`}
              </span>
              <Dropdown
                align="right"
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
    </main>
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
 * Who a teammate is: a name, the machine it lives on, which agent and which
 * model. Saving a new machine, agent or model has the hub ask that model a
 * question from that machine, so what the panel shows afterwards is known
 * to work.
 */
function MemberForm({ existing, machines, members, onClose }: FormProps) {
  const [name, setName] = useState(existing?.name ?? spareName(members))
  const [machineId, setMachineId] = useState(
    existing?.machineId ?? machines[0]?.id ?? '',
  )
  const [agent, setAgent] = useState<AgentKind>(existing?.agent ?? 'claude')
  const [model, setModel] = useState(existing?.model ?? AGENTS[agent].defaultModel)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const machine = machines.find((m) => m.id === machineId)
  const info = AGENTS[agent]
  // the models the machine's Codex said it knows, to suggest
  const known = (machine?.facts[`${agent}_models`] ?? '').split(',').filter(Boolean)

  const pickAgent = (next: AgentKind) => {
    setAgent(next)
    setModel(existing?.agent === next ? existing.model : AGENTS[next].defaultModel)
  }

  const submit = async (event: Event) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      const fields = { name, machineId, agent, model: model.trim() || info.defaultModel }
      if (existing) await hub.updateMember(existing.id, fields)
      else await hub.addMember(fields)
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
        <span className="field-label">Agent</span>
        <div className="segmented" role="radiogroup" aria-label="Agent">
          {AGENT_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={kind === agent}
              onClick={() => pickAgent(kind)}
            >
              {AGENTS[kind].program}
            </button>
          ))}
        </div>
        {machine && !signedIn(machine, agent) && (
          <span className="field-hint">
            {machine.name} is not signed in to {info.name} yet: sign it in
            on <a href="#/machines">Machines</a>.
          </span>
        )}
      </div>

      <div className="field">
        <span className="field-label">Model</span>
        {info.anyModel ? (
          <>
            <input
              value={model}
              list={`models-${agent}`}
              maxLength={64}
              spellcheck={false}
              autoCapitalize="off"
              placeholder={info.defaultModel}
              aria-label="Model"
              onInput={(event) => setModel(event.currentTarget.value)}
            />
            <datalist id={`models-${agent}`}>
              {[...info.models.map((m) => m.value), ...known].map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
            <span className="field-hint">
              Any model {info.name} knows by name, or <code>{info.defaultModel}</code> to
              let it choose.
            </span>
          </>
        ) : (
          <div className="segmented" role="radiogroup" aria-label="Model">
            {info.models.map((choice) => (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={choice.value === model}
                onClick={() => setModel(choice.value)}
              >
                {choice.label}
              </button>
            ))}
          </div>
        )}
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
