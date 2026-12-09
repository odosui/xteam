import { type Priority, PRIORITY_LABEL } from '../data'
import { Dropdown, MenuItem } from './Dropdown'

// as they are read down the menu
const LEVELS: Priority[] = ['high', 'medium', 'low']

type Props = {
  /** Null while nobody has said: only a suggestion can be. */
  value: Priority | null
  /** Left out, the badge only shows. */
  onChange?: (next: Priority) => void
}

/**
 * How much a task matters: a word in a ring of the level's colour, sitting
 * with the rest of the task's small print. Clicking it opens the three
 * levels to pick from.
 */
export function PriorityBadge({ value, onChange }: Props) {
  const tone = value ?? 'unset'
  const text = value ? PRIORITY_LABEL[value] : 'Set priority'

  if (!onChange) {
    return (
      <span className="task-prio">
        <span className={`prio is-${tone} is-static`}>{text}</span>
      </span>
    )
  }

  return (
    <Dropdown
      className="task-prio"
      label="Priority"
      trigger={(props) => (
        <button
          {...props}
          type="button"
          className={`prio is-${tone}`}
          aria-label={value ? `Priority: ${text}` : text}
        >
          {text}
        </button>
      )}
    >
      {(close) =>
        LEVELS.map((level) => (
          <MenuItem
            key={level}
            checked={level === value}
            onSelect={() => {
              onChange(level)
              close()
            }}
          >
            <span className={`prio-swatch is-${level}`} />
            {PRIORITY_LABEL[level]}
          </MenuItem>
        ))
      }
    </Dropdown>
  )
}
