/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useLayoutEffect, useRef, useState } from 'react';
import { ThemeProvider } from '@/ThemeProvider';
import { LANGUAGES } from '@/i18n';
import { LanguageProvider } from '@/LanguageProvider';
import { useLanguage } from '@/useLanguage';
import { LEGAL_TEXT } from '@/legal';
import { useRouter } from '@/router';
import ChatTab, { SAVED_ROOMS_KEY } from '@/components/ChatTab';
import HomeView from '@/components/HomeView';
import ResultsView from '@/components/ResultsView';

function reachedTermsEnd(element: HTMLElement): boolean {
  return element.scrollTop + element.clientHeight >= element.scrollHeight - 16;
}

function TermsText() {
  const { language } = useLanguage();
  const legalText = LEGAL_TEXT[language ?? 'en'];
  return (
    <>
      {legalText.sections.map((section) => (
        <section key={section.heading}>
          <h3>{section.heading}</h3>
          <p>{section.text}</p>
        </section>
      ))}
    </>
  );
}

function TermsDialog() {
  const { language, t } = useLanguage();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const legalText = LEGAL_TEXT[language ?? 'en'];

  return (
    <footer className="terms-footer">
      <button
        type="button"
        className="terms-trigger"
        onClick={() => {
          dialogRef.current?.showModal();
          closeRef.current?.focus();
        }}
      >
        {t('termsLink')}
      </button>
      <dialog
        ref={dialogRef}
        className="terms-dialog"
        aria-labelledby="terms-dialog-title"
        onCancel={(event) => event.preventDefault()}
      >
        <h2 id="terms-dialog-title">{legalText.title}</h2>
        <div className="privacy-terms" tabIndex={0}>
          <TermsText />
        </div>
        <button ref={closeRef} type="button" className="gbtn terms-close" onClick={() => dialogRef.current?.close()}>
          {t('close')}
        </button>
      </dialog>
    </footer>
  );
}

function LanguageGate({ onAccept }: { onAccept: () => void }) {
  const { language, setLanguage, t } = useLanguage();
  const legalText = LEGAL_TEXT[language ?? 'en'];
  const termsRef = useRef<HTMLDivElement>(null);
  const [readToEnd, setReadToEnd] = useState(false);

  useLayoutEffect(() => {
    const terms = termsRef.current;
    if (!terms) return;
    terms.scrollTop = 0;
    const checkEnd = () => {
      setReadToEnd(reachedTermsEnd(terms));
    };
    checkEnd();
    const observer = new ResizeObserver(checkEnd);
    observer.observe(terms);
    return () => observer.disconnect();
  }, [language]);

  return (
    <main className="language-picker">
      <section className="language-picker-card" aria-labelledby="language-picker-title">
        <span className="language-picker-eyebrow">{t('pickerEyebrow')}</span>
        <h1 id="language-picker-title">{t('pickerTitle')}</h1>
        <p>{t('pickerDescription')}</p>
        <div className="language-picker-options" role="group" aria-label={t('languageMenu')}>
          {LANGUAGES.map(({ code, nativeName }) => (
            <button key={code} type="button" aria-pressed={(language ?? 'en') === code} onClick={() => setLanguage(code)}>
              <span className="language-picker-code">{code.toUpperCase()}</span>
              <span>{nativeName}</span>
            </button>
          ))}
        </div>
        <h2 id="privacy-terms-title">{legalText.title}</h2>
        <div
          ref={termsRef}
          className="privacy-terms"
          role="region"
          aria-labelledby="privacy-terms-title"
          tabIndex={0}
          onScroll={(event) => {
            if (reachedTermsEnd(event.currentTarget)) setReadToEnd(true);
          }}
        >
          <TermsText />
        </div>
        <button
          type="button"
          className="gbtn accept-terms"
          disabled={!readToEnd}
          onClick={() => {
            if (!language) setLanguage('en');
            onAccept();
          }}
        >
          {t('acceptTerms')}
        </button>
      </section>
    </main>
  );
}

function AppRoutes({ route, navigate, onSilence }: ReturnType<typeof useRouter> & {
  onSilence: (closing?: Promise<void>) => void;
}) {
  const openChat = () => navigate({ name: 'chat' });
  const openHome = () => navigate({ name: 'home' });

  if (route.name === 'chat') {
    return <ChatTab onNavigate={openHome} onSilence={onSilence} />;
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
        onSilence={onSilence}
      />
    );
  }

  return <HomeView onNavigate={navigate} onOpenChat={openChat} onSilence={onSilence} />;
}

function AppContent() {
  const [accepted, setAccepted] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [resetError, setResetError] = useState(false);
  const router = useRouter();
  const { t } = useLanguage();

  const silence = (closing?: Promise<void>) => {
    setResetError(false);
    for (const storageName of ['localStorage', 'sessionStorage'] as const) {
      try {
        window[storageName].removeItem(SAVED_ROOMS_KEY);
      } catch (cause) {
        console.error(`Could not clear application data from ${storageName}.`, cause);
        setResetError(true);
      }
    }
    try {
      router.reset();
    } catch (cause) {
      console.error('Could not clear the current address.', cause);
      setResetError(true);
    }
    setResetCount((count) => count + 1);
    void closing?.catch((cause) => {
      console.error('Could not close all chat rooms.', cause);
      setResetError(true);
    });
  };

  return (
    <ThemeProvider>
      {accepted ? (
        <div className="app-content">
          {resetError && <p className="silence-error" role="alert">{t('silenceError')}</p>}
          <AppRoutes key={resetCount} {...router} onSilence={silence} />
          <TermsDialog />
        </div>
      ) : (
        <LanguageGate onAccept={() => {
          router.navigate({ name: 'home' }, 'replace');
          setAccepted(true);
        }} />
      )}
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
