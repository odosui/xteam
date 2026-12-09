import type { Teammate } from '../team'

type Props = {
  /** Nobody: an empty seat. */
  member: Pick<Teammate, 'name' | 'hue' | 'presence'> | null
  size?: 'sm' | 'md' | 'lg'
  /** Show whether the instance behind it is up. */
  presence?: boolean
}

export function Avatar({ member, size = 'sm', presence = false }: Props) {
  if (!member) {
    return <span className={`avatar avatar--${size} avatar--empty`} />
  }
  return (
    <span
      className={`avatar avatar--${size}`}
      style={`--hue: ${member.hue}`}
      aria-hidden="true"
    >
      {member.name[0]?.toUpperCase()}
      {presence && (
        <span
          className={`avatar-dot${
            member.presence === 'offline' ? ' is-offline' : ''
          }`}
        />
      )}
    </span>
  )
}
