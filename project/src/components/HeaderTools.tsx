import { useTheme, type ThemeName } from '@/theme';

const MODES: { id: ThemeName; label: string }[] = [
  { id: 'classic', label: 'Classic Light' },
  { id: 'obsidian', label: 'Obsidian Dark' },
];

export default function HeaderTools({
  actionLabel,
  onAction,
}: {
  actionLabel: string;
  onAction: () => void;
}) {
  const { theme, setTheme } = useTheme();

  return (
    <div className="header-tools">
      <div className="theme-switch" role="group" aria-label="Color theme">
        {MODES.map((mode) => (
          <button
            key={mode.id}
            type="button"
            aria-pressed={theme === mode.id}
            onClick={() => setTheme(mode.id)}
          >
            {mode.label}
          </button>
        ))}
      </div>
      <button type="button" className="chat-link" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}
