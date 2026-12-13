// client/src/components/Avatar.tsx
interface AvatarProps {
  name: string;
  variant?: 'user' | 'group';
  size?: 'sm' | 'md' | 'lg';
  online?: boolean;
  showPresence?: boolean;
}

const SIZE_CLASSES = {
  sm: 'w-7 h-7 text-xs rounded-md',
  md: 'w-9 h-9 text-sm rounded-lg',
  lg: 'w-10 h-10 text-sm rounded-lg',
};

export function Avatar({
  name,
  variant = 'user',
  size = 'md',
  online = false,
  showPresence = false,
}: AvatarProps) {
  const initial = (name.trim()[0] || '?').toUpperCase();
  const toneClass =
    variant === 'group'
      ? 'bg-brass-soft text-brass border border-brass-border'
      : 'bg-raised text-ink border border-hairline';

  return (
    <div className="relative shrink-0">
      <div
        className={`flex items-center justify-center font-medium select-none ${SIZE_CLASSES[size]} ${toneClass}`}
      >
        {initial}
      </div>
      {showPresence && (
        <span
          aria-label={online ? 'Trực tuyến' : 'Ngoại tuyến'}
          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-sidebar ${
            online ? 'bg-positive' : 'bg-ink-muted/35'
          }`}
        />
      )}
    </div>
  );
}
