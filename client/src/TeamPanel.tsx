import type { Member, Task } from './data'
import { Avatar } from './ui/Avatar'

type Props = {
  members: Member[]
  /** Every task of every project: a teammate may be busy elsewhere. */
  allTasks: Task[]
  /** The open project's tasks, for the count each teammate carries. */
  tasks: Task[]
  /** The teammate the task list is narrowed to, if any. */
  selected: string | null
  onSelect: (id: string | null) => void
}

export function TeamPanel({
  members,
  allTasks,
  tasks,
  selected,
  onSelect,
}: Props) {
  const online = members.filter((m) => m.presence !== 'offline').length

  return (
    <section className="team" aria-label="Team">
      <h2 className="team-head">
        Team
        <span className="team-count">
          {online} of {members.length} online
        </span>
        {selected && (
          <button
            type="button"
            className="team-clear"
            onClick={() => onSelect(null)}
          >
            Show all
          </button>
        )}
      </h2>

      <ul className="team-list">
        {members.map((member) => {
          const load = tasks.filter(
            (t) =>
              t.assigneeId === member.id &&
              t.status !== 'done' &&
              t.status !== 'suggested',
          ).length
          const active = member.id === selected
          return (
            <li key={member.id}>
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
                    <span className="member-model">{member.model}</span>
                  </span>
                  <span className="member-line">
                    {member.machine} · {member.runtime}
                  </span>
                  <span
                    className={`member-line${
                      member.presence === 'working' ? ' is-working' : ''
                    }`}
                  >
                    {doing(member, allTasks)}
                  </span>
                </span>
                <span
                  className={`member-load${load === 0 ? ' is-zero' : ''}`}
                  title={`${load} open in this project`}
                >
                  {load}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** What a teammate is up to, in a few words. */
function doing(member: Member, tasks: Task[]) {
  if (member.presence === 'offline') return 'Offline'
  if (member.presence === 'idle') return 'Idle'
  const current = tasks.find(
    (t) => t.assigneeId === member.id && t.status === 'working',
  )
  return current ? `Working on ${current.id}` : 'Working'
}
