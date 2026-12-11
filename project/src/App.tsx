import { ThemeProvider } from '@/theme';
import { useRouter } from '@/router';
import ChatTab from '@/components/ChatTab';
import HomeView from '@/components/HomeView';
import ResultsView from '@/components/ResultsView';

function AppRoutes() {
  const { route, navigate } = useRouter();
  const openChat = () => navigate('/chat');
  const openHome = () => navigate('/');

  if (route.name === 'chat') {
    return <ChatTab onNavigate={openHome} />;
  }

  if (route.name === 'search' && route.q.trim()) {
    return (
      <ResultsView
        query={route.q}
        category={route.cat}
        page={route.page}
        lucky={route.lucky}
        onNavigate={navigate}
        onOpenChat={openChat}
      />
    );
  }

  return <HomeView onNavigate={navigate} onOpenChat={openChat} />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AppRoutes />
    </ThemeProvider>
  );
}
