import type { Teammate } from './team'

type Props = {
  members: Teammate[]
  /** Null until the hub has answered once. */
  hubOnline: boolean | null
  /** The teammate the task list is narrowed to, if any. */
  selected: string | null
  onSelect: (id: string | null) => void
}

/**
 * The team in one line: each name with a dot for what it is doing. Picking
 * one narrows the tasks to theirs; the Team page is where they are managed.
 */
export function TeamStrip({ members, hubOnline, selected, onSelect }: Props) {
  if (hubOnline === null) return null
  return (
    <section className="team-strip" aria-label="Team">
      <a href="#/team" className="team-strip-label" title="Manage the team">
        Team
      </a>
      {members.length === 0 ? (
        <span className="team-strip-empty">
          Nobody yet. <a href="#/team">Add a teammate</a>
        </span>
      ) : (
        <ul className="team-strip-list">
          {members.map((member) => {
            const active = member.id === selected
            const state = member.problem ? 'problem' : member.presence
            return (
              <li key={member.id}>
                <button
                  type="button"
                  className={`teammate-chip is-${state}${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  title={`${member.name}, ${member.modelLabel} on ${member.machineName}: ${
                    member.problem ?? member.status
                  }`}
                  onClick={() => onSelect(active ? null : member.id)}
                >
                  <span className="teammate-dot" aria-hidden="true" />
                  {member.name}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
