/*! Създадено от Георги Пенчев / Created by Georgi Penchev */
import HomeView from '@/components/HomeView';
import type { Category, Route } from '@/router';

export default function ResultsView({
  query,
  onNavigate,
  onOpenChat,
}: {
  query: string;
  category: Category;
  page: number;
  lucky: boolean;
  onNavigate: (to: Route, mode?: 'push' | 'replace') => void;
  onOpenChat: () => void;
}) {
  return <HomeView initialTerm={query} onNavigate={onNavigate} onOpenChat={onOpenChat} />;
}
