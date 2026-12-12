import { initials } from '../lib/colors.js'

export function Avatar({ member, size = '' }) {
  return (
    <span className={`avatar category-${member.color} ${size}`} style={{ background: 'var(--category-surface)', color: 'var(--category-text)' }} role="img" aria-label={member.name}>
      {initials(member.name)}
    </span>
  )
}
