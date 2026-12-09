import type { Member } from '../data'

type Props = {
  /** Nobody: an empty seat. */
  member: Member | null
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
      {member.name[0]}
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
