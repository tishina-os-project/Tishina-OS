import { ThemeProvider } from '@/theme';
import { LANGUAGES, LanguageProvider, useLanguage } from '@/i18n';
import { useRouter } from '@/router';
import ChatTab from '@/components/ChatTab';
import HomeView from '@/components/HomeView';
import ResultsView from '@/components/ResultsView';

function LanguagePicker() {
  const { setLanguage, t } = useLanguage();

  return (
    <main className="language-picker">
      <section className="language-picker-card" aria-labelledby="language-picker-title">
        <span className="language-picker-eyebrow">{t('pickerEyebrow')}</span>
        <h1 id="language-picker-title">{t('pickerTitle')}</h1>
        <p>{t('pickerDescription')}</p>
        <div className="language-picker-options" role="group" aria-label={t('languageMenu')}>
          {LANGUAGES.map(({ code, nativeName }) => (
            <button key={code} type="button" onClick={() => setLanguage(code)}>
              <span className="language-picker-code">{code.toUpperCase()}</span>
              <span>{nativeName}</span>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
}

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

function AppContent() {
  const { language } = useLanguage();
  if (!language) return <LanguagePicker />;

  return (
    <ThemeProvider>
      <AppRoutes />
    </ThemeProvider>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}
