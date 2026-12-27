/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useLanguage } from '@/useLanguage';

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
        <span key={`${letter}-${index}`}>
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
