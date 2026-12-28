/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  LockKeyhole,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import HeaderTools, { SilenceButton } from '@/components/HeaderTools';
import Wordmark from '@/components/Wordmark';
import { LANGUAGES } from '@/i18n';
import { useLanguage } from '@/useLanguage';
import { createHandle, parseHandle } from '@/lib/handle';
import { useSealedRooms } from '@/lib/useSealedRoom';

interface Contact {
  handle: string;
  nickname: string;
}

interface RoomContextMenu {
  handle: string;
  left: number;
  top: number;
}

interface PendingLongPress {
  timer: ReturnType<typeof setTimeout>;
  x: number;
  y: number;
}

export const SAVED_ROOMS_KEY = 'bezglas-saved-rooms';
const SAVED_HANDLE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){4}$/;

function isSavedContact(value: unknown): value is Contact {
  if (!value || typeof value !== 'object') return false;
  const contact = value as Record<string, unknown>;
  return typeof contact.handle === 'string'
    && SAVED_HANDLE_PATTERN.test(contact.handle)
    && typeof contact.nickname === 'string'
    && contact.nickname.trim().length > 0
    && contact.nickname.length <= 32;
}

function loadSavedContacts(): { contacts: Contact[]; error: boolean } {
  try {
    const saved = window.localStorage.getItem(SAVED_ROOMS_KEY);
    if (saved === null) return { contacts: [], error: false };
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error('Saved rooms have an invalid format.');
    const contacts = parsed.filter(isSavedContact);
    if (contacts.length !== parsed.length) throw new Error('Saved rooms contain invalid entries.');
    return { contacts, error: false };
  } catch (cause) {
    console.error('Could not load saved rooms.', cause);
    return { contacts: [], error: true };
  }
}

function RoomQrCode({ handle, label }: { handle: string; label: string }) {
  const hostname = window.location.hostname;
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  const url = local
    ? new URL('https://tishina-os-project.github.io/bezglas-chat/')
    : new URL(import.meta.env.BASE_URL, window.location.origin);
  url.hash = new URLSearchParams({ room: handle }).toString();
  return (
    <div className="room-qr">
      <QRCodeSVG value={url.href} size={208} level="M" marginSize={4} title={`${label} QR`} />
    </div>
  );
}

export default function ChatTab({ onNavigate, onSilence, roomInvite, onInviteConsumed }: {
  onNavigate: () => void;
  onSilence: (closing: Promise<void>) => void;
  roomInvite: { code: string } | null;
  onInviteConsumed: () => void;
}) {
  const [savedRooms] = useState(loadSavedContacts);
  const [contacts, setContacts] = useState<Contact[]>(savedRooms.contacts);
  const [roomsStorageError, setRoomsStorageError] = useState(savedRooms.error);
  const [selectedHandle, setSelectedHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [roomsPanelOpen, setRoomsPanelOpen] = useState(true);
  const [addOpen, setAddOpen] = useState(roomInvite !== null);
  const [nickname, setNickname] = useState('');
  const [roomCode, setRoomCode] = useState(roomInvite?.code ?? '');
  const [generatedRoomCode, setGeneratedRoomCode] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [roomContextMenu, setRoomContextMenu] = useState<RoomContextMenu | null>(null);
  const [deletingHandle, setDeletingHandle] = useState('');
  const exitWipeStarted = useRef(false);
  const silencedRef = useRef(false);
  const lastSavedContacts = useRef(JSON.stringify(savedRooms.contacts));
  const previousLineIds = useRef<Record<string, string>>({});
  const bottomRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const roomContextMenuRef = useRef<HTMLDivElement>(null);
  const roomContextMenuActionRef = useRef<HTMLButtonElement>(null);
  const longPressRef = useRef<PendingLongPress | null>(null);
  const longPressTriggeredRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const deletingHandleRef = useRef('');
  const roomSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const { language, t } = useLanguage();
  const dateLocale = LANGUAGES.find((item) => item.code === language)?.locale;

  const handles = useMemo(() => contacts.map((contact) => contact.handle), [contacts]);
  const { rooms, send, wipe, wipeAll, closeAll } = useSealedRooms(handles);
  const selectedContact = contacts.find((contact) => contact.handle === selectedHandle);
  const selectedRoom = selectedHandle ? rooms[selectedHandle] : undefined;

  useEffect(() => {
    if (sidebarRef.current) sidebarRef.current.inert = !roomsPanelOpen;
  }, [roomsPanelOpen]);

  useEffect(() => {
    if (!roomInvite) return;
    setRoomCode(roomInvite.code);
    setGeneratedRoomCode('');
    setAddError(null);
    setAddOpen(true);
    setRoomsPanelOpen(true);
    onInviteConsumed();
  }, [roomInvite, onInviteConsumed]);

  const startRoomSwipe = (event: ReactTouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) {
      roomSwipeRef.current = null;
      return;
    }
    const touch = event.touches[0];
    roomSwipeRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const finishRoomSwipe = (event: ReactTouchEvent<HTMLElement>) => {
    const start = roomSwipeRef.current;
    roomSwipeRef.current = null;
    if (!start || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 45 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.35) return;
    setRoomsPanelOpen(deltaX > 0);
  };

  const cancelRoomLongPress = () => {
    if (longPressRef.current) clearTimeout(longPressRef.current.timer);
    longPressRef.current = null;
  };

  const openRoomContextMenu = (handle: string, x: number, y: number) => {
    const menuWidth = 200;
    const menuHeight = 52;
    setRoomContextMenu({
      handle,
      left: Math.max(8, Math.min(x, window.innerWidth - menuWidth - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - menuHeight - 8)),
    });
  };

  const startRoomLongPress = (event: ReactPointerEvent<HTMLDivElement>, handle: string) => {
    if (event.pointerType !== 'touch') return;
    cancelRoomLongPress();
    longPressTriggeredRef.current = false;
    const { clientX: x, clientY: y } = event;
    const timer = setTimeout(() => {
      longPressRef.current = null;
      longPressTriggeredRef.current = true;
      openRoomContextMenu(handle, x, y);
    }, 500);
    longPressRef.current = { timer, x, y };
  };

  const cancelRoomPointer = () => {
    cancelRoomLongPress();
    longPressTriggeredRef.current = false;
  };

  const finishRoomLongPress = () => {
    cancelRoomLongPress();
    if (!longPressTriggeredRef.current) return;
    longPressTriggeredRef.current = false;
    suppressNextClickRef.current = true;
    setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 750);
  };

  const moveRoomLongPress = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pending = longPressRef.current;
    if (!pending || event.pointerType !== 'touch') return;
    if (Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > 12) {
      cancelRoomLongPress();
    }
  };

  useEffect(() => {
    if (!roomContextMenu) return;
    roomContextMenuActionRef.current?.focus();
    const closeOnOutsideClick = (event: globalThis.PointerEvent) => {
      if (!roomContextMenuRef.current?.contains(event.target as Node)) {
        setRoomContextMenu(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRoomContextMenu(null);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [roomContextMenu]);

  useEffect(() => () => {
    silencedRef.current = true;
    cancelRoomLongPress();
  }, []);

  useEffect(() => {
    const handleExit = () => {
      if (exitWipeStarted.current) return;
      exitWipeStarted.current = true;
      void wipeAll().catch((cause) => {
        console.error('Could not share the chat wipe before leaving.', cause);
      });
    };
    window.addEventListener('beforeunload', handleExit);
    window.addEventListener('pagehide', handleExit);
    return () => {
      window.removeEventListener('beforeunload', handleExit);
      window.removeEventListener('pagehide', handleExit);
    };
  }, [wipeAll]);

  useEffect(() => {
    const serialized = JSON.stringify(contacts);
    if (serialized === lastSavedContacts.current) return;
    try {
      window.localStorage.setItem(SAVED_ROOMS_KEY, serialized);
      lastSavedContacts.current = serialized;
      setRoomsStorageError(false);
    } catch (cause) {
      console.error('Could not save room codes on this device.', cause);
      setRoomsStorageError(true);
    }
  }, [contacts]);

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
      setGeneratedRoomCode('');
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
      const handle = await createHandle();
      setRoomCode(handle);
      setGeneratedRoomCode(handle);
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

  const deleteContact = async (handle: string) => {
    if (deletingHandleRef.current) return;
    deletingHandleRef.current = handle;
    setDeletingHandle(handle);
    try {
      try {
        await wipe(handle);
      } catch (cause) {
        console.error('Could not send the chat wipe before deleting the room.', cause);
      }

      if (silencedRef.current) return;
      const nextContacts = contacts.filter((contact) => contact.handle !== handle);
      try {
        const serialized = JSON.stringify(nextContacts);
        window.localStorage.setItem(SAVED_ROOMS_KEY, serialized);
        lastSavedContacts.current = serialized;
        setRoomsStorageError(false);
      } catch (cause) {
        console.error('Could not permanently delete the saved room from this device.', cause);
        setRoomsStorageError(true);
        return;
      }

      setContacts(nextContacts);
      setUnread((current) => {
        const next = { ...current };
        delete next[handle];
        return next;
      });
      setSelectedHandle((current) => (current === handle ? '' : current));
      if (selectedHandle === handle) setDraft('');
      setRoomContextMenu(null);
    } finally {
      deletingHandleRef.current = '';
      setDeletingHandle('');
    }
  };

  const exitChat = () => {
    if (exitWipeStarted.current) {
      onNavigate();
      return;
    }
    exitWipeStarted.current = true;
    void wipeAll()
      .catch((cause) => {
        console.error('Could not share the chat wipe before leaving.', cause);
      })
      .finally(onNavigate);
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
    <div
      className="bezglas"
      onTouchStart={startRoomSwipe}
      onTouchMove={(event) => {
        const start = roomSwipeRef.current;
        if (!start) return;
        if (event.touches.length !== 1) {
          roomSwipeRef.current = null;
          return;
        }
        const touch = event.touches[0];
        const deltaX = touch.clientX - start.x;
        const deltaY = touch.clientY - start.y;
        if (Math.abs(deltaY) > Math.abs(deltaX) * 1.35) roomSwipeRef.current = null;
      }}
      onTouchEnd={finishRoomSwipe}
      onTouchCancel={() => { roomSwipeRef.current = null; }}
    >
      <header className="bezglas-top">
        <div className="bezglas-header-start">
          <SilenceButton onSilence={() => {
            silencedRef.current = true;
            exitWipeStarted.current = true;
            onSilence(closeAll());
          }} />
          <div className="bezglas-brand">
            <Wordmark size="small" onClick={exitChat} />
            <span>Bezglas Chat</span>
          </div>
        </div>
        <HeaderTools actionLabel={t('backToSearch')} onAction={exitChat} />
      </header>

      <main className={`messenger ${roomsPanelOpen ? '' : 'sidebar-hidden'}`}>
        <aside ref={sidebarRef} className="messenger-sidebar" aria-hidden={!roomsPanelOpen}>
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
                onChange={(event) => {
                  setRoomCode(event.target.value);
                  setGeneratedRoomCode('');
                }}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="generate-code" type="button" onClick={generateRoomCode} disabled={generating}>
                {generating ? t('generating') : t('generateRoomCode')}
              </button>
              {generatedRoomCode && <RoomQrCode handle={generatedRoomCode} label={t('roomCode')} />}
              <button className="primary-action" type="submit">{t('addContact')}</button>
              {addError && <p className="field-error" role="alert">{addError}</p>}
            </form>
          )}

          {roomsStorageError && <p className="field-error" role="alert">{t('roomsStorageError')}</p>}

          <div className="contact-list" aria-label={t('contacts')} role="list">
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
                <div
                  className={`contact-row ${selectedHandle === contact.handle ? 'selected' : ''}`}
                  key={contact.handle}
                  role="listitem"
                  onClickCapture={(event) => {
                    if (!suppressNextClickRef.current) return;
                    event.preventDefault();
                    event.stopPropagation();
                    suppressNextClickRef.current = false;
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    cancelRoomLongPress();
                    openRoomContextMenu(contact.handle, event.clientX, event.clientY);
                  }}
                  onPointerDown={(event) => startRoomLongPress(event, contact.handle)}
                  onPointerMove={moveRoomLongPress}
                  onPointerUp={finishRoomLongPress}
                  onPointerCancel={cancelRoomPointer}
                >
                  <button
                    className="contact-select"
                    type="button"
                    aria-pressed={selectedHandle === contact.handle}
                    onClick={() => {
                      setRoomContextMenu(null);
                      setSelectedHandle(contact.handle);
                    }}
                  >
                    <span className="contact-avatar">{contact.nickname.slice(0, 1).toUpperCase()}</span>
                    <span className="contact-copy">
                      <span className="contact-name">{contact.nickname}</span>
                      <span className={`contact-state ${online ? 'online' : ''}`}>
                        <i className={`status-dot ${online ? 'status-dot-connected' : ''}`} />
                        {online ? t('statusActive') : t('statusOffline')}
                      </span>
                      <span className="contact-preview">{preview}</span>
                    </span>
                    {count > 0 && <span className="unread-badge">{count > 99 ? '99+' : count}</span>}
                  </button>
                  <button
                    className="delete-room"
                    type="button"
                    disabled={deletingHandle === contact.handle}
                    aria-label={t('deleteRoom')}
                    title={t('deleteRoom')}
                    onClick={() => { void deleteContact(contact.handle); }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    <span>{t('deleteRoom')}</span>
                  </button>
                </div>
              );
            })}
          </div>
          {roomContextMenu && (
            <div
              ref={roomContextMenuRef}
              className="room-context-menu"
              role="menu"
              aria-label={t('contacts')}
              style={{ left: roomContextMenu.left, top: roomContextMenu.top }}
            >
              <button
                ref={roomContextMenuActionRef}
                type="button"
                role="menuitem"
                disabled={deletingHandle === roomContextMenu.handle}
                onClick={() => { void deleteContact(roomContextMenu.handle); }}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span>{t('deleteRoom')}</span>
              </button>
            </div>
          )}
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
                  {t('clearConversation')}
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
                {selectedRoom?.status !== 'sealed' && (
                  <RoomQrCode handle={selectedContact.handle} label={t('roomCode')} />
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
