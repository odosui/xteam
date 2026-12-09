import { useState } from 'react'
import {
  CheckCircleFillIcon,
  ChevronDownIcon,
  LightBulbIcon,
  PlusIcon,
  XIcon,
} from '@primer/octicons-react'
import { type Task, STATUS_LABEL, byPriority } from './data'
import type { Teammate } from './team'
import { Avatar } from './ui/Avatar'
import { Dropdown, MenuItem } from './ui/Dropdown'
import { PriorityBadge } from './ui/PriorityBadge'
import { StatusIcon } from './ui/StatusIcon'
import { useFlip } from './ui/useFlip'

type Props = {
  tasks: Task[]
  members: Teammate[]
  /** Shown when nothing is open. */
  emptyText: string
  onAdd: (title: string) => void
  onChange: (id: string, patch: Partial<Task>) => void
  /** A suggestion taken on, and one turned down. */
  onAccept: (id: string) => void
  onDismiss: (id: string) => void
}

/**
 * A project's tasks, in three parts: everything open as one list, most
 * important first; what is finished, folded away under it; and what the
 * agents have suggested, which is not in the list until it is looked at.
 */
export function TaskList({
  tasks,
  members,
  emptyText,
  onAdd,
  onChange,
  onAccept,
  onDismiss,
}: Props) {
  const [showDone, setShowDone] = useState(false)

  const open = tasks
    .filter((t) => t.status !== 'done' && t.status !== 'suggested')
    .sort(byPriority)
  const done = tasks.filter((t) => t.status === 'done').sort(byPriority)
  // in the order they came in: triage should not shuffle what is being read
  const suggested = tasks.filter((t) => t.status === 'suggested')

  const flip = useFlip(open.map((t) => t.id).join())

  return (
    <main className="tasks">
      <AddTask onAdd={onAdd} />

      {open.length === 0 ? (
        <p className="tasks-empty">{emptyText}</p>
      ) : (
        <ul className="task-list">
          {open.map((task) => (
            <TaskRow
              key={task.id}
              rowRef={flip(task.id)}
              task={task}
              members={members}
              onChange={onChange}
            />
          ))}
        </ul>
      )}

      {done.length > 0 && (
        <section className={`task-section${showDone ? '' : ' is-collapsed'}`}>
          <h2>
            <button
              type="button"
              className="task-section-head is-toggle"
              aria-expanded={showDone}
              onClick={() => setShowDone((was) => !was)}
            >
              <span className="task-lead is-done">
                <CheckCircleFillIcon size={16} />
              </span>
              <span className="task-section-name">
                Done
                <span className="task-section-count">{done.length}</span>
              </span>
              <ChevronDownIcon size={12} className="task-section-chevron" />
            </button>
          </h2>
          {showDone && (
            <ul className="task-list">
              {done.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  members={members}
                  onChange={onChange}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {suggested.length > 0 && (
        <section className="task-section" id="suggested">
          <h2 className="task-section-head">
            <span className="task-lead">
              <LightBulbIcon size={16} />
            </span>
            <span className="task-section-name">
              Suggested
              <span className="task-section-count">{suggested.length}</span>
            </span>
          </h2>
          <p className="task-section-note">
            Proposed by the team along the way. Nothing here is in the list
            until you add it.
          </p>
          <ul className="task-list">
            {suggested.map((task) => (
              <SuggestedRow
                key={task.id}
                task={task}
                by={members.find((m) => m.id === task.suggestedBy) ?? null}
                onChange={onChange}
                onAccept={onAccept}
                onDismiss={onDismiss}
              />
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}

function AddTask({ onAdd }: { onAdd: (title: string) => void }) {
  const [title, setTitle] = useState('')

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!title.trim()) return
        onAdd(title.trim())
        setTitle('')
      }}
    >
      <label className="task-add">
        <span className="task-lead">
          <PlusIcon size={16} />
        </span>
        <input
          type="text"
          value={title}
          placeholder="Add a task…"
          aria-label="Add a task"
          onInput={(event) => setTitle(event.currentTarget.value)}
        />
        <span
          className={`task-add-hint${title.trim() ? ' is-shown' : ''}`}
          aria-hidden="true"
        >
          ↵ Enter
        </span>
      </label>
    </form>
  )
}

type RowProps = {
  task: Task
  members: Teammate[]
  onChange: (id: string, patch: Partial<Task>) => void
  rowRef?: (el: HTMLElement | null) => void
}

/** A task: where it stands, what it is and how much it matters, who has it. */
function TaskRow({ task, members, onChange, rowRef }: RowProps) {
  const assignee = members.find((m) => m.id === task.assigneeId) ?? null
  const finished = task.status === 'done'

  return (
    <li className={`task is-${task.status}`} ref={rowRef}>
      <span
        className="task-lead"
        role="img"
        title={STATUS_LABEL[task.status]}
        aria-label={STATUS_LABEL[task.status]}
      >
        <StatusIcon status={task.status} />
      </span>

      <div className="task-main">
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          <span className="task-id">{task.id}</span>
          {task.note && <span className="task-note">{task.note}</span>}
          <span>{task.updated}</span>
          <PriorityBadge
            value={task.priority}
            onChange={
              finished
                ? undefined
                : (priority) => onChange(task.id, { priority })
            }
          />
        </span>
      </div>

      <Dropdown
        align="right"
        className="task-assignee"
        label="Assign to"
        trigger={(props) => (
          <button
            {...props}
            type="button"
            className={`assignee${assignee ? '' : ' is-empty'}`}
            aria-label={
              assignee ? `Assigned to ${assignee.name}` : 'Unassigned'
            }
          >
            <Avatar member={assignee} size="md" />
            <span className="assignee-name">
              {assignee ? assignee.name : 'Assign'}
            </span>
          </button>
        )}
      >
        {(close) => (
          <>
            {members.map((member) => (
              <MenuItem
                key={member.id}
                checked={member.id === task.assigneeId}
                hint={
                  member.presence === 'offline' ? 'offline' : member.machineName
                }
                onSelect={() => {
                  onChange(task.id, { assigneeId: member.id })
                  close()
                }}
              >
                <Avatar member={member} size="md" presence />
                {member.name}
              </MenuItem>
            ))}
            {members.length === 0 && (
              <p className="menu-note">
                Nobody on the team yet. Add a teammate in the Team panel.
              </p>
            )}
            <div className="menu-divider" />
            <MenuItem
              checked={assignee === null}
              onSelect={() => {
                onChange(task.id, { assigneeId: null })
                close()
              }}
            >
              <Avatar member={null} size="md" />
              No one
            </MenuItem>
          </>
        )}
      </Dropdown>
    </li>
  )
}

type SuggestedProps = {
  task: Task
  by: Teammate | null
  onChange: (id: string, patch: Partial<Task>) => void
  onAccept: (id: string) => void
  onDismiss: (id: string) => void
}

/**
 * Something an agent thinks should be done: who proposed it and why, with
 * the two decisions it is waiting for — how much it matters, and whether it
 * goes in the list at all.
 */
function SuggestedRow({
  task,
  by,
  onChange,
  onAccept,
  onDismiss,
}: SuggestedProps) {
  return (
    <li className="task is-suggested">
      <span className="task-lead" title={by ? `Suggested by ${by.name}` : undefined}>
        <Avatar member={by} size="md" />
      </span>

      <div className="task-main">
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {by && <span>{by.name}</span>}
          {task.note && <span>{task.note}</span>}
          <span>{task.updated}</span>
          <PriorityBadge
            value={task.priority}
            onChange={(priority) => onChange(task.id, { priority })}
          />
        </span>
      </div>

      <div className="task-review">
        <button
          type="button"
          className="task-accept"
          onClick={() => onAccept(task.id)}
        >
          Add
        </button>
        <button
          type="button"
          className="task-dismiss"
          title="Dismiss"
          aria-label="Dismiss"
          onClick={() => onDismiss(task.id)}
        >
          <XIcon size={14} />
        </button>
      </div>
    </li>
  )
}
