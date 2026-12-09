import type { Status } from '../data'

/**
 * Where a task stands: a full orange target when it waits on you, a turning
 * blue arc while an agent is on it, an empty ring before anyone starts, a
 * green tick once it is done.
 */
export function StatusIcon({ status }: { status: Status }) {
  const frame = {
    className: `status status--${status}`,
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': true,
  }

  switch (status) {
    case 'needs':
      return (
        <svg {...frame}>
          <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="8" cy="8" r="3.25" fill="currentColor" />
        </svg>
      )
    case 'working':
      return (
        <svg {...frame}>
          <circle
            cx="8"
            cy="8"
            r="6.25"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity="0.25"
          />
          <path
            d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )
    case 'todo':
      return (
        <svg {...frame}>
          <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      )
    case 'done':
      return (
        <svg {...frame}>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="M4.9 8.2l2.1 2.1 4.1-4.2"
            stroke="var(--color-bg)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    // a suggestion is not a task yet, and has no state to show
    default:
      return null
  }
}
