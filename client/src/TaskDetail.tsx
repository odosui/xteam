import { useEffect, useRef, useState } from 'react'
import {
  GitMergeIcon,
  GitPullRequestIcon,
  LinkExternalIcon,
} from '@primer/octicons-react'
import { type LogEntry, hub } from './api'
import { type Project, type Task, ago } from './data'
import type { Teammate } from './team'
import { AttachButton, type Thumb, Thumbs, pasted, useDrop } from './ui/Images'
import { Markdown } from './ui/Markdown'
import { useAutoGrow } from './ui/useAutoGrow'

type Props = {
  task: Task
  project: Project
  assignee: Teammate | null
}

/**
 * A task, opened: what was asked, what the agent made of it, and what you
 * can do about that. An agent can bring a task as far as "needs you"; from
 * there it is your word that finishes it or sends it round again.
 */
export function TaskDetail({ task, project, assignee }: Props) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const commentRef = useAutoGrow(comment, 12)
  // the history is open while a run is on, to watch it, and shut otherwise,
  // until you say which you want
  const [wantLog, setShowLog] = useState<boolean | null>(null)
  const showLog = wantLog ?? task.status === 'working'
  const who = assignee?.name ?? 'The agent'

  const run = (name: string, action: () => Promise<unknown>) => {
    setError(null)
    setBusy(name)
    action()
      .then(() => setComment(''))
      .catch((failure: Error) => setError(failure.message))
      .finally(() => setBusy(null))
  }

  const asked = task.status === 'needs'
  const settled = task.status === 'done'
  const openPulls = task.pulls.filter((p) => !p.merged).length

  return (
    <div className="task-detail">
      <Description task={task} project={project} />

      {task.source && (
        <p className="task-source">
          Made by an integration from{' '}
          {task.source.url ? (
            <a href={task.source.url} target="_blank" rel="noreferrer">
              {task.source.label}
              <LinkExternalIcon size={12} />
            </a>
          ) : (
            <b>{task.source.label}</b>
          )}
          .
        </p>
      )}

      {task.status === 'working' && (
        <div className="task-state">
          <p className="task-state-line">
            <b>{who}</b> is working on this
            {task.startedAt &&
              (ago(task.startedAt) === 'now'
                ? ', just started'
                : `, started ${ago(task.startedAt)} ago`)}
            .
          </p>
          <div className="task-actions">
            <button
              type="button"
              className="btn btn--secondary"
              disabled={busy !== null}
              onClick={() => run('stop', () => hub.stopTask(task.id))}
            >
              {busy === 'stop' ? 'Stopping…' : 'Stop'}
            </button>
          </div>
        </div>
      )}

      {task.status === 'todo' && task.reply && (
        <div className="task-state">
          <p className="task-state-line">
            {task.reply.to === 'failed' ? 'Waiting to be tried again' : 'Sent back'}
            {assignee ? `: ${assignee.name} takes it up when free.` : ', but it is nobody’s. Assign it to go on.'}
          </p>
          {task.reply.comment && (
            <blockquote className="task-quote">{task.reply.comment}</blockquote>
          )}
        </div>
      )}

      {(asked || settled) && (task.summary || task.error) && (
        <div className={`task-result${asked ? ` is-${task.need}` : ''}`}>
          <h3 className="task-result-head">
            {settled
              ? 'What was done'
              : task.need === 'review'
                ? `${who} says it is done`
                : task.need === 'question'
                  ? `${who} has a question`
                  : 'The run did not finish'}
          </h3>
          {asked && task.need === 'failed' && task.error && (
            <p className="task-problem">{task.error}</p>
          )}
          {task.summary && !(asked && task.need === 'failed') && (
            <Shots task={task} summary={task.summary} />
          )}
        </div>
      )}

      {task.pulls.length > 0 && (
        <ul className="task-pull-list">
          {task.pulls.map((pull) => (
            <li key={pull.repo}>
              <a href={pull.url} target="_blank" rel="noreferrer">
                {pull.merged ? (
                  <GitMergeIcon size={14} className="is-merged" />
                ) : (
                  <GitPullRequestIcon size={14} className="is-open" />
                )}
                {pull.repo} #{pull.number}
                <LinkExternalIcon size={12} />
              </a>
              {pull.merged && <span className="task-pull-state">merged</span>}
            </li>
          ))}
        </ul>
      )}

      {asked && task.need !== 'failed' && task.error && (
        <p className="task-problem">{task.error}</p>
      )}
      {task.notice && <p className="task-notice">{task.notice}</p>}
      {asked && task.unpushed.length > 0 && !task.error && (
        <p className="task-notice">
          Commits in {task.unpushed.join(', ')} are on the machine, not on
          GitHub yet.
        </p>
      )}

      {asked && (
        <div className="task-reply">
          <textarea
            ref={commentRef}
            className="input is-growing"
            value={comment}
            rows={2}
            placeholder={
              task.need === 'question'
                ? 'Your answer…'
                : task.need === 'review'
                  ? 'To send it back: what should change?'
                  : 'Anything to add before it is tried again? (optional)'
            }
            aria-label="Your reply"
            onInput={(event) => setComment(event.currentTarget.value)}
          />
          <div className="task-actions">
            {task.need === 'review' && task.unpushed.length === 0 && (
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy !== null}
                onClick={() => run('accept', () => hub.acceptTask(task.id))}
              >
                {busy === 'accept'
                  ? 'Merging…'
                  : openPulls > 0
                    ? `Accept and merge${openPulls > 1 ? ` ${openPulls} pull requests` : ''}`
                    : 'Accept'}
              </button>
            )}
            {task.unpushed.length > 0 && (
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy !== null}
                onClick={() => run('publish', () => hub.publishTask(task.id))}
              >
                {busy === 'publish' ? 'Pushing…' : 'Push to GitHub'}
              </button>
            )}
            <button
              type="button"
              className={`btn ${task.need === 'review' ? 'btn--secondary' : 'btn--primary'}`}
              disabled={
                busy !== null ||
                !task.assigneeId ||
                (task.need !== 'failed' && !comment.trim())
              }
              title={task.assigneeId ? undefined : 'Assign it to somebody first'}
              onClick={() =>
                run('back', () => hub.sendBackTask(task.id, comment.trim()))
              }
            >
              {task.need === 'question'
                ? 'Send answer'
                : task.need === 'review'
                  ? 'Send back'
                  : 'Try again'}
            </button>
          </div>
        </div>
      )}

      {error && <p className="form-error">{error}</p>}

      <div className="task-foot">
        {task.runs > 0 && (
          <button
            type="button"
            className="link"
            aria-expanded={showLog}
            onClick={() => setShowLog(!showLog)}
          >
            {showLog ? 'Hide history' : 'History'}
          </button>
        )}
        {task.branch && <code className="task-branch">{task.branch}</code>}
        <button
          type="button"
          className="link is-danger"
          disabled={busy !== null}
          onClick={() => {
            const sure = window.confirm(
              `Delete ${task.id}? Its workspace on the machine goes too. Nothing on GitHub is touched.`,
            )
            if (sure) run('delete', () => hub.removeTask(task.id))
          }}
        >
          Delete task
        </button>
      </div>

      {showLog && <History task={task} />}
    </div>
  )
}

/** A picture on its way to the hub, shown from the file until the hub has it. */
type Upload = { key: string; file: File; src: string; id?: string }

/**
 * What the task asks for, in words and pictures. The words are read as text,
 * cut short when long, and edited by clicking them; pictures are dropped,
 * pasted or picked. Both are yours to change until an agent is on it.
 */
function Description({ task, project }: { task: Task; project: Project }) {
  const [text, setText] = useState(task.description)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploads, setUploads] = useState<Upload[]>([])
  const textRef = useAutoGrow(text)
  // one at a time, so they keep the order they were given in
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  // what the hub has, when that changes under us and we have not typed
  const saved = useRef(task.description)
  useEffect(() => {
    if (text === saved.current) setText(task.description)
    saved.current = task.description
  }, [task.description])

  // an upload is let go once the hub's own copy is on the page in its place
  useEffect(() => {
    const arrived = uploads.filter(
      (u) => u.id && task.images.some((i) => i.id === u.id),
    )
    if (arrived.length === 0) return
    for (const u of arrived) URL.revokeObjectURL(u.src)
    setUploads((all) => all.filter((u) => !arrived.includes(u)))
  }, [task.images])

  const fixed = task.status === 'working' || task.status === 'done'

  const attach = (files: File[]) => {
    setError(null)
    for (const file of files) {
      const upload: Upload = {
        key: `${file.name}-${Math.random()}`,
        file,
        src: URL.createObjectURL(file),
      }
      setUploads((all) => [...all, upload])
      queue.current = queue.current.then(() =>
        hub.addTaskImage(task.id, file).then(
          (image) =>
            setUploads((all) =>
              all.map((u) => (u === upload ? { ...u, id: image.id } : u)),
            ),
          (failure: Error) => {
            setError(`${file.name}: ${failure.message}`)
            URL.revokeObjectURL(upload.src)
            setUploads((all) => all.filter((u) => u !== upload))
          },
        ),
      )
    }
  }

  const { over, handlers } = useDrop(attach, !fixed)

  const thumbs: Thumb[] = [
    ...task.images.map((image) => ({
      key: image.id,
      src: hub.taskImageUrl(task.id, image.id),
      name: image.name,
      onRemove: fixed
        ? undefined
        : () => {
            setError(null)
            hub
              .removeTaskImage(task.id, image.id)
              .catch((failure: Error) => setError(failure.message))
          },
    })),
    ...uploads
      .filter((u) => !(u.id && task.images.some((i) => i.id === u.id)))
      .map((u) => ({ key: u.key, src: u.src, name: u.file.name, busy: true })),
  ]

  if (fixed && !task.description.trim() && thumbs.length === 0) return null

  let words
  if (fixed) {
    words = task.description.trim() ? (
      <ClampedText text={task.description} />
    ) : null
  } else if (!editing && text.trim()) {
    words = <ClampedText text={text} onEdit={() => setEditing(true)} />
  } else {
    words = (
      <textarea
        ref={textRef}
        className="input is-growing task-description"
        value={text}
        rows={3}
        // opened by a click on the text, so the click's place is where you write
        autoFocus={editing}
        placeholder={
          task.runs === 0
            ? `What should be done, and how will you know it is right? The title alone is all the agent gets otherwise.${project.repos.length > 1 ? ' Say which repository, if it matters.' : ''}`
            : 'The task, as the agent was given it.'
        }
        aria-label="Description"
        onInput={(event) => setText(event.currentTarget.value)}
        onPaste={(event) => pasted(event, attach)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setText(task.description)
            setEditing(false)
          }
        }}
        // what is in the box, not what was last drawn: leaving can come
        // before the redraw that follows the last keystroke
        onBlur={(event) => {
          const written = event.currentTarget.value
          setEditing(false)
          if (written === task.description) return
          setError(null)
          hub
            .updateTask(task.id, { description: written })
            .catch((failure: Error) => setError(failure.message))
        }}
      />
    )
  }

  return (
    <div className={`task-brief${over ? ' is-dropping' : ''}`} {...handlers}>
      {words}
      <Thumbs items={thumbs} />
      {!fixed && <AttachButton onFiles={attach} />}
      {error && <p className="form-error">{error}</p>}
    </div>
  )
}

/**
 * Text that shows its first few lines until you ask for the rest. With
 * `onEdit`, a click on it (that is not choosing words to copy) edits it.
 */
function ClampedText({ text, onEdit }: { text: string; onEdit?: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const box = useRef<HTMLDivElement | null>(null)

  // whether the cut hides anything, as the text and the width change
  useEffect(() => {
    const el = box.current
    if (!el || expanded) return
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [text, expanded])

  return (
    <div className="task-description-wrap">
      <div
        ref={box}
        className={`task-description is-text${expanded ? '' : ' is-clamped'}${onEdit ? ' is-editable' : ''}`}
        role={onEdit ? 'button' : undefined}
        tabIndex={onEdit ? 0 : undefined}
        aria-label={onEdit ? 'Edit the description' : undefined}
        onClick={() => {
          if (!onEdit || window.getSelection()?.toString()) return
          onEdit()
        }}
        onKeyDown={(event) => {
          if (onEdit && event.key === 'Enter') {
            event.preventDefault()
            onEdit()
          }
        }}
      >
        {text}
      </div>
      {(overflows || expanded) && (
        <button
          type="button"
          className="task-description-more"
          onClick={() => setExpanded((was) => !was)}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}

/** Everything that happened to the task, oldest first, kept current while a run is on. */
function History({ task }: { task: Task }) {
  const [entries, setEntries] = useState<LogEntry[] | null>(null)
  const end = useRef<HTMLDivElement | null>(null)

  // each change to the task may have added lines
  useEffect(() => {
    let current = true
    hub
      .taskLog(task.id)
      .then((log) => current && setEntries(log))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [task.id, task.updatedAt])

  // a run in progress is read from the bottom
  const count = entries?.length ?? 0
  useEffect(() => {
    if (task.status === 'working') {
      end.current?.parentElement?.scrollTo({ top: end.current.offsetTop })
    }
  }, [count])

  if (!entries) return null
  return (
    <div className="task-log">
      {entries.length === 0 && (
        <p className="task-log-line is-hub">Nothing yet.</p>
      )}
      {entries.map((entry, at) => (
        <p key={at} className={`task-log-line is-${entry.kind}`}>
          <time>{new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          <span>{entry.text}</span>
        </p>
      ))}
      <div ref={end} />
    </div>
  )
}

/**
 * What the agent said, with the pictures it left in /shots: where it put
 * them, and any it did not put anywhere after.
 */
function Shots({ task, summary }: { task: Task; summary: string }) {
  const at = (src: string) => task.shots.find((s) => `/shots/${s.name}` === src)
  const shown = new Set(
    Array.from(summary.matchAll(/!\[[^\]]*\]\(\s*<?([^\s)>]+)/g), (m) => at(m[1]!)?.id),
  )
  const rest = task.shots.filter((s) => !shown.has(s.id))
  return (
    <>
      <Markdown
        text={summary}
        picture={(src) => {
          const shot = at(src)
          return shot && hub.taskShotUrl(task.id, shot.id)
        }}
      />
      <Thumbs
        items={rest.map((shot) => ({
          key: shot.id,
          src: hub.taskShotUrl(task.id, shot.id),
          name: shot.name,
        }))}
      />
    </>
  )
}
