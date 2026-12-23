import { useLanguage } from '@/i18n';

const COLORS = ['#4285f4', '#ea4335', '#fbbc05', '#4285f4', '#34a853', '#ea4335', '#4285f4'];
const LETTERS = ['T', 'i', 's', 'h', 'i', 'n', 'a'];

export default function Wordmark({
  size,
  onClick,
}: {
  size: 'home' | 'small';
  onClick?: () => void;
}) {
  const { t } = useLanguage();
  const letters = (
    <span className={`wordmark wordmark-${size}`} aria-label="Tishina">
      {LETTERS.map((letter, index) => (
        <span key={`${letter}-${index}`} style={{ color: COLORS[index] }}>
          {letter}
        </span>
      ))}
    </span>
  );

  if (!onClick) return letters;

  return (
    <button type="button" onClick={onClick} aria-label={t('home')}>
      {letters}
    </button>
  );
}
