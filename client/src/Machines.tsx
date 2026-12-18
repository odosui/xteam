import { useEffect, useState } from 'react'
import type { ComponentChildren } from 'preact'
import {
  ChevronDownIcon,
  KebabHorizontalIcon,
  LinkExternalIcon,
  PlusIcon,
  XCircleFillIcon,
} from '@primer/octicons-react'
import {
  type AgentKind,
  type Machine,
  type MachineState,
  type NewMachine,
  type Step,
  type StepId,
  type Usage,
  hub,
} from './api'
import { ago } from './data'
import { Dropdown, MenuAction } from './ui/Dropdown'
import { StatusIcon } from './ui/StatusIcon'
import { AGENTS, AGENT_KINDS, type Teammate, signedIn } from './team'

type Props = {
  machines: Machine[]
  members: Teammate[]
  /** Null until the hub has answered once. */
  online: boolean | null
}

/**
 * Where the team runs. A machine is anything that answers SSH; adding one
 * here is all the setup there is — the hub installs what is needed on it and
 * shows each stage as it goes.
 */
export function Machines({ machines, members, online }: Props) {
  const [adding, setAdding] = useState(false)

  return (
    <main className="machines">
      <header className="machines-head">
        <div>
          <h1 className="machines-title">Machines</h1>
          <p className="machines-desc">
            Where the team runs. Add any host you can SSH into, and xteam
            installs Docker, Claude Code and Codex on it and keeps them
            running. Sign each machine in to Claude, Codex or both.
          </p>
        </div>
        <button
          type="button"
          className="btn btn--primary"
          disabled={online !== true || adding}
          onClick={() => setAdding(true)}
        >
          <PlusIcon size={14} />
          Add machine
        </button>
      </header>

      {online === false && (
        <p className="machines-note is-warning">
          The hub is not running, so nothing here can be reached. Start it
          with <code>npm run dev</code> in the project folder.
        </p>
      )}

      {adding && <MachineForm onClose={() => setAdding(false)} />}

      {online && machines.length === 0 && !adding && (
        <div className="machines-empty">
          <p>No machines yet.</p>
          <p>
            To try one on this computer, run <code>scripts/dev-vps.sh up</code>
            : it starts a container that behaves like a rented server and
            prints what to enter here.
          </p>
        </div>
      )}

      <ul className="machine-list">
        {machines.map((machine) => (
          <MachineCard
            key={machine.id}
            machine={machine}
            team={members.filter((m) => m.machineId === machine.id)}
          />
        ))}
      </ul>
    </main>
  )
}

/** Runs something on the hub and keeps hold of what went wrong, if it did. */
function useAction() {
  const [error, setError] = useState<string | null>(null)
  const run = (action: () => Promise<unknown>) => {
    setError(null)
    action().catch((failure: Error) => setError(failure.message))
  }
  return { error, run, clear: () => setError(null) }
}

/**
 * How to reach a machine. The same form adds one and corrects one: saving
 * a correction runs setup again from the start.
 */
function MachineForm({
  existing,
  onClose,
}: {
  existing?: Machine
  onClose: () => void
}) {
  const [form, setForm] = useState({
    name: existing?.name ?? '',
    host: existing?.host ?? '',
    port: existing?.port ? String(existing.port) : '',
    user: existing?.user ?? '',
    identityFile: existing?.identityFile ?? '',
  })
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onInput: (event: { currentTarget: HTMLInputElement }) =>
      setForm({ ...form, [key]: event.currentTarget.value }),
  })

  const submit = async (event: Event) => {
    event.preventDefault()
    setSending(true)
    setError(null)
    const machine: NewMachine = {
      name: form.name,
      host: form.host,
      port: form.port ? Number(form.port) : null,
      user: form.user || null,
      identityFile: form.identityFile || null,
    }
    try {
      if (existing) await hub.updateMachine(existing.id, machine)
      else await hub.addMachine(machine)
      onClose()
    } catch (failure) {
      setError((failure as Error).message)
      setSending(false)
    }
  }

  return (
    <form className="machine-form" onSubmit={submit}>
      <div className="machine-form-grid">
        <label className="field is-wide">
          <span className="field-label">Host</span>
          <input
            {...field('host')}
            required
            autoFocus
            spellcheck={false}
            autoCapitalize="off"
            placeholder="203.0.113.10, or a name from your SSH config"
          />
        </label>
        <label className="field">
          <span className="field-label">Port</span>
          <input {...field('port')} inputMode="numeric" placeholder="22" />
        </label>
        <label className="field">
          <span className="field-label">User</span>
          <input
            {...field('user')}
            spellcheck={false}
            autoCapitalize="off"
            placeholder="root"
          />
        </label>
        <label className="field is-wide">
          <span className="field-label">
            Key file <span className="field-optional">optional</span>
          </span>
          <input
            {...field('identityFile')}
            spellcheck={false}
            autoCapitalize="off"
            placeholder="~/.ssh/id_ed25519"
          />
          <span className="field-hint">
            The private key this machine accepts. Left empty, SSH tries the
            keys it would use from your terminal.
          </span>
        </label>
        <label className="field is-wide">
          <span className="field-label">
            Name <span className="field-optional">optional</span>
          </span>
          <input {...field('name')} placeholder="What to call it here" />
        </label>
      </div>

      <p className="machine-form-note">
        xteam connects with your own SSH keys and never asks for a password.
        The user needs to be root or able to use sudo without one.
      </p>

      {error && <p className="form-error">{error}</p>}

      <div className="machine-form-actions">
        <button type="submit" className="btn btn--primary" disabled={sending}>
          {existing
            ? sending
              ? 'Saving…'
              : 'Save and connect'
            : sending
              ? 'Adding…'
              : 'Add and set up'}
        </button>
        <button type="button" className="btn btn--quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  )
}

const STATE_LABEL: Record<MachineState, string> = {
  'setting-up': 'Setting up',
  'needs-login': 'Waiting for you',
  ready: 'Ready',
  failed: 'Setup failed',
  unreachable: 'Unreachable',
}

function address(machine: Machine) {
  const host = machine.user ? `${machine.user}@${machine.host}` : machine.host
  return machine.port ? `${host}:${machine.port}` : host
}

/** What the machine has said about itself, as one line. */
function facts(machine: Machine) {
  const f = machine.facts
  return [
    f.os,
    f.arch,
    f.cpus && `${f.cpus} CPUs`,
    f.memory,
    f.docker && `Docker ${f.docker}`,
    f.claude && `Claude Code ${f.claude}`,
    f.codex && `Codex ${f.codex}`,
  ].filter(Boolean)
}

const WINDOW_LABEL: Record<string, string> = {
  five_hour: '5-hour',
  seven_day: 'Weekly',
  seven_day_opus: 'Weekly, Opus',
  seven_day_sonnet: 'Weekly, Sonnet',
}

/** "14:00" today, "Fri 09:00" later on. */
function resets(iso: string) {
  const at = new Date(iso)
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  if (at.getTime() - Date.now() < 20 * 60 * 60_000) return time
  return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`
}

/** How full each of the account's limits is, as Claude last reported it. */
function UsageMeters({ machine }: { machine: Machine }) {
  const usage: Usage | null | undefined = machine.usage
  const windows = Object.entries(usage?.windows ?? {}).filter(
    // a window that has reset since it was seen says nothing any more
    ([, w]) => !w.resetsAt || Date.parse(w.resetsAt) > Date.now(),
  )
  return (
    <div className="machine-usage">
      <span className="machine-usage-title">Claude usage</span>
      {windows.map(([name, w]) => {
        const percent = Math.round(Math.min(1, Math.max(0, w.utilization)) * 100)
        const tone =
          w.status === 'rejected' || percent >= 100
            ? 'is-full'
            : w.status === 'allowed_warning' || percent >= 80
              ? 'is-high'
              : ''
        return (
          <span key={name} className={`usage-window ${tone}`}>
            <span className="usage-label">{WINDOW_LABEL[name] ?? name.replace(/_/g, ' ')}</span>
            <span
              className="usage-bar"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-label={`${WINDOW_LABEL[name] ?? name} limit used`}
            >
              <span style={{ width: `${percent}%` }} />
            </span>
            <span className="usage-percent">{percent}%</span>
            {w.resetsAt && <span className="usage-reset">resets {resets(w.resetsAt)}</span>}
          </span>
        )
      })}
      {usage && windows.length === 0 && !machine.checkingUsage && (
        <span className="usage-reset">Every limit has reset since it was last seen.</span>
      )}
      <span className="usage-reset">
        {machine.checkingUsage
          ? 'Checking…'
          : usage
            ? ago(usage.seenAt) === 'now'
              ? 'just now'
              : `${ago(usage.seenAt)} ago`
            : null}
      </span>
      {machine.usageError && !machine.checkingUsage && (
        <span className="usage-error">{machine.usageError}</span>
      )}
    </div>
  )
}

function MachineCard({ machine, team }: { machine: Machine; team: Teammate[] }) {
  // a machine that is ready has nothing to show but that; its setup is
  // there to be opened
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const { error, run } = useAction()
  const settled = machine.state === 'ready'
  const showSteps = !settled || open
  const stuck = machine.state === 'failed' || machine.state === 'unreachable'
  // everything is in place and Claude still says no: the token is the
  // likely reason, and a new sign-in the likely cure
  const badToken =
    machine.state === 'failed' &&
    machine.steps.some((s) => s.id === 'verify' && s.state === 'failed')
  const line = facts(machine)
  // somebody asked to sign in from the menu, on a machine that did not need it
  const [signingIn, setSigningIn] = useState(false)
  // …until the machine gets on with it: a sign-in sets it up again
  useEffect(() => {
    if (machine.busy) setSigningIn(false)
  }, [machine.busy])
  const signed = AGENT_KINDS.filter((agent) => signedIn(machine, agent))
  // which agents answered when the machine was last checked, and on what;
  // a machine from before Codex said only whether Claude did
  const answered = signed.filter(
    (agent) => machine.facts[`${agent}_answered`] || (agent === 'claude' && machine.facts.answered),
  )

  return (
    <li className={`machine is-${machine.state}`}>
      <div className="machine-head">
        <span className="machine-dot" aria-hidden="true" />
        <div className="machine-id">
          <span className="machine-name">{machine.name}</span>
          <code className="machine-address">{address(machine)}</code>
        </div>
        <span className="machine-state">{STATE_LABEL[machine.state]}</span>
        <Dropdown
          align="right"
          label="Machine"
          hideLabel
          trigger={(props) => (
            <button
              {...props}
              type="button"
              className="icon-btn"
              aria-label={`Actions for ${machine.name}`}
            >
              <KebabHorizontalIcon size={16} />
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuAction
                disabled={machine.busy}
                onSelect={() => {
                  close()
                  run(() => hub.check(machine.id))
                }}
              >
                Check it now
              </MenuAction>
              <MenuAction
                disabled={
                  machine.state !== 'ready' ||
                  machine.checkingUsage ||
                  !signedIn(machine, 'claude')
                }
                onSelect={() => {
                  close()
                  run(() => hub.checkUsage(machine.id))
                }}
              >
                Check Claude usage
              </MenuAction>
              <MenuAction
                disabled={machine.busy}
                onSelect={() => {
                  close()
                  run(() => hub.setup(machine.id))
                }}
              >
                Run setup again
              </MenuAction>
              <MenuAction
                disabled={machine.busy}
                onSelect={() => {
                  close()
                  setEditing(true)
                }}
              >
                Edit connection
              </MenuAction>
              <MenuAction
                disabled={machine.busy || !machine.facts.image}
                onSelect={() => {
                  close()
                  setOpen(true)
                  setSigningIn(true)
                }}
              >
                Sign in…
              </MenuAction>
              <div className="menu-divider" />
              <MenuAction
                danger
                onSelect={() => {
                  close()
                  const sure = window.confirm(
                    team.length > 0
                      ? `Forget ${machine.name}? ${team.map((m) => m.name).join(', ')} will leave the team with it. What is installed on it stays there.`
                      : `Forget ${machine.name}? What is installed on it stays there.`,
                  )
                  if (sure) run(() => hub.removeMachine(machine.id))
                }}
              >
                Forget this machine
              </MenuAction>
            </>
          )}
        </Dropdown>
      </div>

      {line.length > 0 && <p className="machine-facts">{line.join(' · ')}</p>}

      {team.length > 0 && (
        <p className="machine-facts">
          Team here: {team.map((m) => `${m.name} (${m.modelLabel})`).join(', ')}
        </p>
      )}

      {(machine.usage || machine.checkingUsage || machine.usageError) && (
        <UsageMeters machine={machine} />
      )}

      {settled && answered.length > 0 && !open && (
        <p className="machine-proof">
          {answered.map((agent) => {
            const model =
              machine.facts[`${agent}_model`] ?? (agent === 'claude' ? machine.facts.model : '')
            return (
              <span key={agent}>
                {AGENTS[agent].name} answered from here
                {model && <> on {model}</>}.{' '}
              </span>
            )
          })}
          {signed.length > answered.length && (
            <>
              {signed
                .filter((agent) => !answered.includes(agent))
                .map((agent) => AGENTS[agent].name)
                .join(' and ')}{' '}
              did not.{' '}
            </>
          )}
          The runner restarts with the machine.
        </p>
      )}

      {error && <p className="form-error">{error}</p>}

      {editing && (
        <MachineForm existing={machine} onClose={() => setEditing(false)} />
      )}

      {showSteps && !editing && (
        <ol className="steps">
          {machine.steps.map((step) => (
            <StepRow
              key={step.id}
              step={step}
              machine={machine}
              signingIn={signingIn}
              onSignedIn={() => setSigningIn(false)}
            />
          ))}
        </ol>
      )}

      {stuck && !editing && !machine.busy && !machine.login && (
        <div className="machine-actions">
          {machine.state === 'unreachable' && (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setEditing(true)}
            >
              Edit connection
            </button>
          )}
          {badToken &&
            signed.map((agent) => (
              <button
                key={agent}
                type="button"
                className="btn btn--primary"
                onClick={() => run(() => hub.login(machine.id, agent))}
              >
                Sign in to {AGENTS[agent].name} again
              </button>
            ))}
          <button
            type="button"
            className={`btn ${badToken || machine.state === 'unreachable' ? 'btn--quiet' : 'btn--secondary'}`}
            onClick={() => run(() => hub.setup(machine.id))}
          >
            Try again
          </button>
        </div>
      )}

      {settled && (
        <button
          type="button"
          className={`machine-toggle${open ? ' is-open' : ''}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Setup details
          <ChevronDownIcon size={12} />
        </button>
      )}
    </li>
  )
}

const STEP_TITLE: Record<StepId, string> = {
  connect: 'Connect over SSH',
  docker: 'Docker',
  image: 'Agent image',
  login: 'Sign-in',
  runner: 'Runner container',
  verify: 'Ask the agents something',
}

function StepIcon({ state }: { state: Step['state'] }) {
  if (state === 'failed') {
    return <XCircleFillIcon size={16} className="step-failed" />
  }
  const as = { pending: 'todo', running: 'working', done: 'done', waiting: 'needs' } as const
  return <StatusIcon status={as[state]} />
}

function StepRow({
  step,
  machine,
  signingIn,
  onSignedIn,
}: {
  step: Step
  machine: Machine
  /** Whether somebody asked to sign in, though the machine does not need it. */
  signingIn: boolean
  onSignedIn: () => void
}) {
  const [showLog, setShowLog] = useState(false)
  // the sign-in is the one step a person does, so it opens up in place
  const signIn =
    step.id === 'login' &&
    (step.state === 'waiting' || machine.login !== null || (signingIn && !machine.busy))

  return (
    <li className={`step is-${step.state}`}>
      <span className="step-icon">
        <StepIcon state={step.state} />
      </span>
      <div className="step-main">
        <div className="step-line">
          <span className="step-title">{STEP_TITLE[step.id]}</span>
          {step.log.length > 0 && (
            <button
              type="button"
              className="step-log-toggle"
              aria-expanded={showLog}
              onClick={() => setShowLog(!showLog)}
            >
              {showLog ? 'Hide log' : 'Log'}
            </button>
          )}
        </div>
        {step.error ? (
          <p className="step-error">{step.error}</p>
        ) : (
          step.detail && <p className="step-detail">{step.detail}</p>
        )}
        {signIn && (
          <SignIn
            machine={machine}
            onClose={step.state === 'waiting' ? undefined : onSignedIn}
          />
        )}
        {showLog && <pre className="step-log">{step.log.join('\n')}</pre>}
      </div>
    </li>
  )
}

/** How each agent's token is made, for anyone who would rather paste one. */
const TOKEN_HELP: Record<AgentKind, { text: ComponentChildren; placeholder: string; label: string }> = {
  claude: {
    text: (
      <>
        Run <code>claude setup-token</code> in a terminal on any computer
        and paste what it prints.
      </>
    ),
    placeholder: 'sk-ant-oat01-…',
    label: 'Claude token',
  },
  codex: {
    text: (
      <>
        Paste an OpenAI API key. Codex then runs on that key's account,
        paid for by use, rather than on a ChatGPT plan.
      </>
    ),
    placeholder: 'sk-proj-…',
    label: 'OpenAI API key',
  },
}

/** What starts each agent's own sign-in. */
const SIGN_IN_WITH: Record<AgentKind, string> = {
  claude: 'Sign in with Claude',
  codex: 'Sign in with ChatGPT',
}

/**
 * Signing a machine in to Claude or Codex without leaving the page. For
 * Claude, the machine hands over a link, the link gives a code, the code
 * goes back to the machine. For Codex, the machine hands over a link and a
 * code to enter there, and waits until that is done. For anyone who would
 * rather, a token made elsewhere can be pasted instead.
 */
function SignIn({ machine, onClose }: { machine: Machine; onClose?: () => void }) {
  const [code, setCode] = useState('')
  const [token, setToken] = useState('')
  const [byToken, setByToken] = useState<AgentKind | null>(null)
  const { error, run, clear } = useAction()
  const login = machine.login

  if (byToken) {
    const help = TOKEN_HELP[byToken]
    return (
      <form
        className="signin"
        onSubmit={(event) => {
          event.preventDefault()
          run(() =>
            hub.loginToken(machine.id, byToken, token).then(() => {
              setToken('')
              setByToken(null)
              onClose?.()
            }),
          )
        }}
      >
        <p className="signin-text">
          {help.text} It is sent to the machine and kept only there.
        </p>
        <div className="signin-row">
          <input
            className="input"
            type="password"
            value={token}
            autoFocus
            autoComplete="off"
            placeholder={help.placeholder}
            aria-label={help.label}
            onInput={(event) => setToken(event.currentTarget.value)}
          />
          <button type="submit" className="btn btn--primary" disabled={!token.trim()}>
            Save
          </button>
          <button
            type="button"
            className="btn btn--quiet"
            onClick={() => {
              clear()
              setByToken(null)
            }}
          >
            Back
          </button>
        </div>
        {error && <p className="form-error">{error}</p>}
      </form>
    )
  }

  if (login?.state === 'starting') {
    return (
      <p className="signin signin-text is-busy">
        Starting the {AGENTS[login.agent].name} sign-in on the machine…
      </p>
    )
  }

  if (login?.state === 'checking') {
    return <p className="signin signin-text is-busy">Checking the code…</p>
  }

  const cancel = (
    <button
      type="button"
      className="btn btn--quiet"
      onClick={() => run(() => hub.loginCancel(machine.id))}
    >
      Cancel
    </button>
  )

  if (login?.state === 'awaiting-code') {
    return (
      <form
        className="signin"
        onSubmit={(event) => {
          event.preventDefault()
          run(() => hub.loginCode(machine.id, code).then(() => setCode('')))
        }}
      >
        <ol className="signin-steps">
          <li>
            <a className="btn btn--secondary" href={login.url} target="_blank" rel="noreferrer">
              Open the {AGENTS[login.agent].name} sign-in page
              <LinkExternalIcon size={12} />
            </a>
          </li>
          <li>
            <span className="signin-text">
              Approve it there, then paste the code it gives you:
            </span>
            <div className="signin-row">
              <input
                className="input"
                value={code}
                autoComplete="off"
                spellcheck={false}
                placeholder="Code"
                aria-label="Sign-in code"
                onInput={(event) => setCode(event.currentTarget.value)}
              />
              <button type="submit" className="btn btn--primary" disabled={!code.trim()}>
                Continue
              </button>
              {cancel}
            </div>
          </li>
        </ol>
        {error && <p className="form-error">{error}</p>}
      </form>
    )
  }

  if (login?.state === 'awaiting-approval') {
    return (
      <div className="signin">
        <ol className="signin-steps">
          <li>
            <a className="btn btn--secondary" href={login.url} target="_blank" rel="noreferrer">
              Open the {AGENTS[login.agent].name} sign-in page
              <LinkExternalIcon size={12} />
            </a>
          </li>
          <li>
            <span className="signin-text">Sign in there and enter this code:</span>
            <code className="signin-code">{login.userCode}</code>
          </li>
          <li>
            <span className="signin-text is-busy">
              Waiting for you to approve it. This page carries on by itself.
            </span>
            <div className="signin-row">{cancel}</div>
          </li>
        </ol>
        {error && <p className="form-error">{error}</p>}
      </div>
    )
  }

  return (
    <div className="signin">
      {login?.state === 'failed' && (
        <p className="form-error">
          {AGENTS[login.agent].name}: {login.error}
        </p>
      )}
      {AGENT_KINDS.map((agent) => {
        const ready = !!machine.facts[agent]
        return (
          <div key={agent} className="signin-agent">
            <span className="signin-agent-name">
              {AGENTS[agent].name}
              {signedIn(machine, agent) && <span className="signin-agent-state">signed in</span>}
            </span>
            {ready ? (
              <div className="signin-row">
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={machine.busy}
                  onClick={() => run(() => hub.login(machine.id, agent))}
                >
                  {login?.state === 'failed' && login.agent === agent ? 'Try again' : SIGN_IN_WITH[agent]}
                </button>
                <button type="button" className="btn btn--quiet" onClick={() => setByToken(agent)}>
                  {agent === 'codex' ? 'Paste an API key instead' : 'Paste a token instead'}
                </button>
              </div>
            ) : (
              <span className="signin-text">
                {AGENTS[agent].program} is not installed on this machine yet: run setup again.
              </span>
            )}
          </div>
        )
      })}
      {onClose && (
        <div className="signin-row">
          <button type="button" className="btn btn--quiet" onClick={onClose}>
            Close
          </button>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
    </div>
  )
}
