import { getAvatar } from '@vnv/shared';

interface AvatarProps {
  avatar: string;
  size?: number;
  active?: boolean;
  dimmed?: boolean;
  className?: string;
}

export function Avatar({ avatar, size = 56, active = false, dimmed = false, className = '' }: AvatarProps) {
  const a = getAvatar(avatar);
  return (
    <div
      className={`avatar ${active ? 'avatar--active' : ''} ${dimmed ? 'avatar--dimmed' : ''} ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.52,
        background: `radial-gradient(circle at 30% 25%, ${a.bg[0]}, ${a.bg[1]})`,
      }}
      aria-hidden="true"
    >
      <span>{a.emoji}</span>
    </div>
  );
}
