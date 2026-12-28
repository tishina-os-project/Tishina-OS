/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import HomeView from '@/components/HomeView';
import type { Category, Route } from '@/router';

export default function ResultsView({
  query,
  onNavigate,
  onOpenChat,
  onSilence,
}: {
  query: string;
  category: Category;
  page: number;
  lucky: boolean;
  onNavigate: (to: Route, mode?: 'push' | 'replace') => void;
  onOpenChat: () => void;
  onSilence: () => void;
}) {
  return <HomeView initialTerm={query} onNavigate={onNavigate} onOpenChat={onOpenChat} onSilence={onSilence} />;
}
