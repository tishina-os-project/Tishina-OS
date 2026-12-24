import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  LockKeyhole,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import HeaderTools from '@/components/HeaderTools';
import Wordmark from '@/components/Wordmark';
import { LANGUAGES, useLanguage } from '@/i18n';
import { createHandle, parseHandle } from '@/lib/handle';
import { useSealedRooms } from '@/lib/useSealedRoom';

interface Contact {
  handle: string;
  nickname: string;
}

export default function ChatTab({ onNavigate }: { onNavigate: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedHandle, setSelectedHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [nickname, setNickname] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const previousLineIds = useRef<Record<string, string>>({});
  const bottomRef = useRef<HTMLDivElement>(null);
  const { language, t } = useLanguage();
  const dateLocale = LANGUAGES.find((item) => item.code === language)?.locale;

  const handles = useMemo(() => contacts.map((contact) => contact.handle), [contacts]);
  const { rooms, send, wipe, wipeAll } = useSealedRooms(handles);
  const selectedContact = contacts.find((contact) => contact.handle === selectedHandle);
  const selectedRoom = selectedHandle ? rooms[selectedHandle] : undefined;

  useEffect(() => {
    const handleBeforeUnload = () => {
      void wipeAll().catch(() => undefined);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [wipeAll]);

  useEffect(() => {
    if (!selectedHandle) return;
    setUnread((current) => ({ ...current, [selectedHandle]: 0 }));
  }, [selectedHandle]);

  useEffect(() => {
    for (const contact of contacts) {
      const room = rooms[contact.handle];
      const lines = room?.lines ?? [];
      const lastLine = lines[lines.length - 1];
      const previousId = previousLineIds.current[contact.handle];

      if (room?.wipeNotice) {
        setUnread((current) => (
          current[contact.handle]
            ? { ...current, [contact.handle]: 0 }
            : current
        ));
      }

      if (lastLine && lastLine.id !== previousId && lastLine.from === 'them') {
        if (selectedHandle !== contact.handle) {
          setUnread((current) => ({
            ...current,
            [contact.handle]: (current[contact.handle] ?? 0) + 1,
          }));
        }
        playPing();
      }

      previousLineIds.current[contact.handle] = lastLine?.id ?? '';
    }
  }, [contacts, rooms, selectedHandle]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedRoom?.lines.length, selectedHandle]);

  const addContact = async (event: FormEvent) => {
    event.preventDefault();
    setAddError(null);
    const cleanNickname = nickname.trim();
    if (!cleanNickname) {
      setAddError(t('nicknameRequired'));
      return;
    }

    try {
      const handle = await parseHandle(roomCode);
      if (!handle) {
        setAddError(t('invalidRoomCode'));
        return;
      }
      if (contacts.some((contact) => contact.handle === handle)) {
        setAddError(t('duplicateRoom'));
        return;
      }

      setContacts((current) => [...current, { handle, nickname: cleanNickname }]);
      setSelectedHandle(handle);
      setNickname('');
      setRoomCode('');
      setAddOpen(false);
    } catch (cause) {
      console.error('Could not validate the room code.', cause);
      setAddError(t('cannotValidateRoomCode'));
    }
  };

  const generateRoomCode = async () => {
    setGenerating(true);
    setAddError(null);
    try {
      setRoomCode(await createHandle());
    } catch (cause) {
      console.error('Could not create a room code.', cause);
      setAddError(t('cannotGenerateRoomCode'));
    } finally {
      setGenerating(false);
    }
  };

  const submitMessage = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedHandle || !draft.trim() || sending || selectedRoom?.status !== 'sealed') return;
    setSending(true);
    setSendError(null);
    try {
      await send(selectedHandle, draft);
      setDraft('');
    } catch (cause) {
      console.error('Could not send the chat message.', cause);
      setSendError(t('cannotSendMessage'));
    } finally {
      setSending(false);
    }
  };

  const wipeSession = () => {
    if (!selectedHandle) return;
    setSendError(null);
    void wipe(selectedHandle).catch((cause) => {
      console.error('Could not share the chat wipe.', cause);
      setSendError(t('cannotShareWipe'));
    });
  };

  const statusLabel =
    selectedRoom?.status === 'sealed'
      ? t('statusEncrypted')
      : selectedRoom?.status === 'connecting'
        ? t('statusConnecting')
        : selectedRoom?.status === 'error'
          ? t('statusError')
          : t('statusWaiting');

  return (
    <div className="bezglas">
      <header className="bezglas-top">
        <div className="bezglas-brand">
          <Wordmark size="small" onClick={onNavigate} />
          <span>Bezglas Chat</span>
        </div>
        <HeaderTools actionLabel={t('backToSearch')} onAction={onNavigate} />
      </header>

      <main className="messenger">
        <aside className="messenger-sidebar">
          <div className="profile-card">
            <div className="profile-avatar"><UserRound size={20} aria-hidden="true" /></div>
            <div className="profile-copy">
              <label htmlFor="display-name">{t('displayName')}</label>
              <input
                id="display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={t('you')}
                maxLength={32}
                autoComplete="off"
              />
              <span><i className="status-dot status-dot-connected" /> {t('online')}</span>
            </div>
          </div>

          <button className="add-contact" type="button" onClick={() => setAddOpen(true)}>
            <Plus size={17} aria-hidden="true" />
            <span>{t('addContactRoom')}</span>
          </button>

          {addOpen && (
            <form className="add-contact-form" onSubmit={addContact}>
              <div className="add-contact-heading">
                <strong>{t('newContact')}</strong>
                <button type="button" onClick={() => setAddOpen(false)} aria-label={t('close')}>
                  <X size={15} />
                </button>
              </div>
              <label htmlFor="contact-nickname">{t('nickname')}</label>
              <input
                id="contact-nickname"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                placeholder={t('nicknamePlaceholder')}
                autoComplete="off"
                maxLength={32}
              />
              <label htmlFor="room-code">{t('roomCode')}</label>
              <input
                id="room-code"
                value={roomCode}
                onChange={(event) => setRoomCode(event.target.value)}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="generate-code" type="button" onClick={generateRoomCode} disabled={generating}>
                {generating ? t('generating') : t('generateRoomCode')}
              </button>
              <button className="primary-action" type="submit">{t('addContact')}</button>
              {addError && <p className="field-error" role="alert">{addError}</p>}
            </form>
          )}

          <div className="contact-list" aria-label={t('contacts')}>
            {contacts.length === 0 && (
              <p className="empty-contact-list">{t('emptyContacts')}</p>
            )}
            {contacts.map((contact) => {
              const room = rooms[contact.handle];
              const lastLine = room?.lines[room.lines.length - 1];
              const preview = lastLine
                ? lastLine.from === 'system'
                  ? t('secureUpdate')
                  : lastLine.text
                : t('noMessages');
              const online = room?.status === 'sealed';
              const count = unread[contact.handle] ?? 0;
              return (
                <button
                  className={`contact-row ${selectedHandle === contact.handle ? 'selected' : ''}`}
                  type="button"
                  key={contact.handle}
                  onClick={() => setSelectedHandle(contact.handle)}
                >
                  <span className="contact-avatar">
                    {contact.nickname.slice(0, 1).toUpperCase()}
                    <i className={`status-dot ${online ? 'status-dot-connected' : ''}`} />
                  </span>
                  <span className="contact-copy">
                    <span className="contact-name">{contact.nickname}</span>
                    <span className="contact-preview">{preview}</span>
                  </span>
                  {count > 0 && <span className="unread-badge">{count > 99 ? '99+' : count}</span>}
                </button>
              );
            })}
          </div>
        </aside>

        <section className="chat-pane">
          {!selectedContact ? (
            <div className="chat-empty">
              <LockKeyhole size={42} aria-hidden="true" />
              <h1>Bezglas Chat</h1>
              <p>{t('chatEmptyPrompt')}</p>
            </div>
          ) : (
            <>
              <header className="chat-header">
                <div className="chat-person">
                  <span className="chat-avatar">{selectedContact.nickname.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong>{selectedContact.nickname}</strong>
                    <span className={`chat-status ${selectedRoom?.status === 'sealed' ? 'online' : ''}`}>
                      {statusLabel}
                    </span>
                  </div>
                </div>
                <button className="wipe-session" type="button" onClick={wipeSession}>
                  <Trash2 size={15} aria-hidden="true" />
                  {t('wipeSession')}
                </button>
              </header>

              {selectedRoom?.error && (
                <p className="chat-error" role="alert">{t(selectedRoom.error)}</p>
              )}

              {selectedRoom?.safety && (
                <div className="safety-number">
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>{t('safetyNumber')} <code>{selectedRoom.safety}</code></span>
                </div>
              )}

              <div className="transcript" aria-live="polite">
                {selectedRoom?.wipeNotice && (
                  <p className="wipe-confirmation" role="status">
                    {t('wipeNotice')}
                  </p>
                )}
                {!selectedRoom?.lines.length && (
                  <p className="empty-transcript">
                    {selectedRoom?.status === 'sealed'
                      ? t('channelReady')
                      : t('waitingForPeer')}
                  </p>
                )}
                {selectedRoom?.lines.map((line) =>
                  line.from === 'system' ? (
                    <p className="system-line" key={line.id}>
                      {line.messageKey ? t(line.messageKey) : line.text}
                    </p>
                  ) : (
                    <article className={`bubble ${line.from === 'me' ? 'me' : 'them'}`} key={line.id}>
                      {line.text}
                      <time>                                            {new Date(line.time).toLocaleTimeString(dateLocale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}</time>
                    </article>
                  ),
                )}
                <div ref={bottomRef} />
              </div>

              <form className="composer" onSubmit={submitMessage}>
                <label className="sr-only" htmlFor="chat-message">{t('messageLabel')}</label>
                <input
                  id="chat-message"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={
                    selectedRoom?.status === 'sealed'
                      ? t('messagePlaceholder')
                      : t('secureConnectionPlaceholder')
                  }
                  autoComplete="off"
                  disabled={selectedRoom?.status !== 'sealed' || sending}
                />
                <button type="submit" disabled={!draft.trim() || selectedRoom?.status !== 'sealed' || sending}>
                  <Send size={17} aria-hidden="true" />
                  <span>{sending ? t('sending') : t('send')}</span>
                </button>
              </form>
              {sendError && <p className="chat-error" role="alert">{sendError}</p>}
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function playPing() {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const now = context.currentTime;
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(660, now);
  gain.gain.setValueAtTime(0.025, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.12);
  oscillator.onended = () => {
    void context.close();
  };
}
