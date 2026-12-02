import { badgeColorsOf, initialsOf } from './initials-model'

/** Cari, ürün gibi kartların listede yanında duran renkli baş harf rozeti. Süs amaçlıdır. */
export function InitialsBadge({ name }: { name: string }): React.JSX.Element {
  const { bg, fg } = badgeColorsOf(name)
  return (
    <span className="mht-initials" style={{ background: bg, color: fg }} aria-hidden="true">
      {initialsOf(name)}
    </span>
  )
}
