import { useRef, useState } from 'react'
import {
  CheckCircleFillIcon,
  ChevronDownIcon,
  GitPullRequestIcon,
  PlusIcon,
} from '@primer/octicons-react'
import { hub } from './api'
import {
  type Project,
  type Task,
  STATUS_LABEL,
  ago,
  byPriority,
  standing,
} from './data'
import { TaskDetail } from './TaskDetail'
import type { Teammate } from './team'
import { Avatar } from './ui/Avatar'
import { Dropdown, MenuItem } from './ui/Dropdown'
import { AttachButton, Thumbs, pasted, useDrop } from './ui/Images'
import { PriorityBadge } from './ui/PriorityBadge'
import { StatusIcon } from './ui/StatusIcon'
import { useAutoGrow } from './ui/useAutoGrow'
import { useFlip } from './ui/useFlip'

type Props = {
  tasks: Task[]
  project: Project
  members: Teammate[]
  /** Shown when nothing is open. */
  emptyText: string
  onAdd: (
    title: string,
    description: string,
    images: File[],
  ) => Promise<unknown>
}

/**
 * A project's tasks: everything open as one list, most important first, and
 * what is finished folded away under it. A task opens in place to show what
 * its agent did and to take your decision.
 */
export function TaskList({ tasks, project, members, emptyText, onAdd }: Props) {
  const [showDone, setShowDone] = useState(false)
  // the task that is open, if one is
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const open = tasks.filter((t) => t.status !== 'done').sort(byPriority)
  const done = tasks.filter((t) => t.status === 'done').sort(byPriority)

  const flip = useFlip(open.map((t) => t.id).join())

  const change = (id: string, patch: Parameters<typeof hub.updateTask>[1]) => {
    setError(null)
    hub.updateTask(id, patch).catch((failure: Error) => setError(failure.message))
  }

  const row = (task: Task, moving: boolean) => (
    <TaskRow
      key={task.id}
      rowRef={moving ? flip(task.id) : undefined}
      task={task}
      project={project}
      members={members}
      open={task.id === openId}
      onToggle={() => setOpenId(task.id === openId ? null : task.id)}
      onChange={change}
    />
  )

  return (
    <main className="tasks">
      <AddTask
        onAdd={(title, description, images) => {
          setError(null)
          onAdd(title, description, images).catch((failure: Error) =>
            setError(failure.message),
          )
        }}
      />

      {error && <p className="form-error tasks-error">{error}</p>}

      {open.length === 0 ? (
        <p className="tasks-empty">{emptyText}</p>
      ) : (
        <ul className="task-list">{open.map((task) => row(task, true))}</ul>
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
            <ul className="task-list">{done.map((task) => row(task, false))}</ul>
          )}
        </section>
      )}
    </main>
  )
}

/**
 * A title, and once there is one, room for the rest — words and pictures:
 * Enter in the title adds it as it is, ⌘/Ctrl+Enter adds it from either box.
 */
function AddTask({
  onAdd,
}: {
  onAdd: (title: string, description: string, images: File[]) => void
}) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  // pictures go to the hub once the task they belong to is there
  const [images, setImages] = useState<{ file: File; src: string }[]>([])
  const titleRef = useRef<HTMLInputElement | null>(null)
  const bodyRef = useAutoGrow(body)

  const attach = (files: File[]) =>
    setImages((all) => [
      ...all,
      ...files.map((file) => ({ file, src: URL.createObjectURL(file) })),
    ])

  const add = () => {
    if (!title.trim()) return
    onAdd(
      title.trim(),
      body.trim(),
      images.map((i) => i.file),
    )
    for (const image of images) URL.revokeObjectURL(image.src)
    setTitle('')
    setBody('')
    setImages([])
    titleRef.current?.focus()
  }

  const { over, handlers } = useDrop(attach)

  // shown while there is something in any of it, so clearing the title
  // does not take away what was put under it
  const expanded = Boolean(title.trim() || body || images.length)

  return (
    <form
      className={`task-add${expanded ? ' is-expanded' : ''}${over ? ' is-dropping' : ''}`}
      {...handlers}
      onSubmit={(event) => {
        event.preventDefault()
        add()
      }}
    >
      <label className="task-add-row">
        <span className="task-lead">
          <PlusIcon size={16} />
        </span>
        <input
          ref={titleRef}
          type="text"
          value={title}
          placeholder="Add a task…"
          aria-label="Add a task"
          onInput={(event) => setTitle(event.currentTarget.value)}
          onPaste={(event) => pasted(event, attach)}
        />
        <span
          className={`task-add-hint${title.trim() ? ' is-shown' : ''}`}
          aria-hidden="true"
        >
          ↵ Enter
        </span>
        {/* the way to add it where there is no Enter key: phones, touch screens */}
        <button
          type="submit"
          className="btn btn--primary task-add-submit"
          disabled={!title.trim()}
        >
          Add
        </button>
      </label>
      {expanded && (
        <div className="task-add-more">
          <textarea
            ref={bodyRef}
            className="task-add-body"
            value={body}
            rows={2}
            placeholder="Details, if it needs more than a title… (⌘↵ to add)"
            aria-label="Details"
            onInput={(event) => setBody(event.currentTarget.value)}
            onPaste={(event) => pasted(event, attach)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                add()
              }
            }}
          />
          <Thumbs
            items={images.map((image, at) => ({
              key: image.src,
              src: image.src,
              name: image.file.name,
              onRemove: () => {
                URL.revokeObjectURL(image.src)
                setImages((all) => all.filter((_, i) => i !== at))
              },
            }))}
          />
          <AttachButton onFiles={attach} />
        </div>
      )}
    </form>
  )
}

type RowProps = {
  task: Task
  project: Project
  members: Teammate[]
  open: boolean
  onToggle: () => void
  onChange: (id: string, patch: Parameters<typeof hub.updateTask>[1]) => void
  rowRef?: (el: HTMLElement | null) => void
}

/**
 * A task: where it stands, what it is and how much it matters, who has it.
 * Giving it to somebody is what starts it.
 */
function TaskRow({
  task,
  project,
  members,
  open,
  onToggle,
  onChange,
  rowRef,
}: RowProps) {
  const assignee = members.find((m) => m.id === task.assigneeId) ?? null
  const finished = task.status === 'done'
  const running = task.status === 'working'
  const state = standing(task)

  return (
    <li
      className={`task is-${task.status}${open ? ' is-open' : ''}`}
      ref={rowRef}
    >
      <span
        className="task-lead"
        role="img"
        title={STATUS_LABEL[task.status]}
        aria-label={STATUS_LABEL[task.status]}
      >
        <StatusIcon status={task.status} />
      </span>

      <div className="task-main">
        <button
          type="button"
          className="task-title"
          aria-expanded={open}
          onClick={onToggle}
        >
          {task.title}
        </button>
        <span className="task-meta">
          <span className="task-id">{task.id}</span>
          {state && !running && (
            <span
              className={`task-note${task.status === 'needs' ? ` is-${task.need}` : ''}`}
            >
              {state}
            </span>
          )}
          {task.pulls.length > 0 && (
            <span className="task-pulls">
              <GitPullRequestIcon size={12} />
              {task.pulls.length === 1 ? `#${task.pulls[0]!.number}` : task.pulls.length}
            </span>
          )}
          <span>{ago(task.updatedAt)}</span>
          <PriorityBadge
            value={task.priority}
            onChange={
              finished
                ? undefined
                : (priority) => onChange(task.id, { priority })
            }
          />
          {/* last, so its changing length moves nothing else on the line */}
          {state && running && (
            <span className="task-activity" title={state}>
              {state}
            </span>
          )}
        </span>
      </div>

      <Dropdown
        align="right"
        className="task-assignee"
        label={running ? 'Being worked on' : 'Assign to'}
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
        {(close) =>
          running || finished ? (
            <p className="menu-note">
              {running
                ? `${assignee?.name ?? 'Somebody'} is working on it. Stop the run to give it to somebody else.`
                : 'It is done.'}
            </p>
          ) : (
            <>
              {members.map((member) => (
                <MenuItem
                  key={member.id}
                  checked={member.id === task.assigneeId}
                  hint={
                    member.presence === 'offline'
                      ? 'offline'
                      : member.machineName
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
          )
        }
      </Dropdown>

      {open && <TaskDetail task={task} project={project} assignee={assignee} />}
    </li>
  )
}
