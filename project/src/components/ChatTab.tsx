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
import { createHandle, parseHandle } from '@/lib/handle';
import { useSealedRooms } from '@/lib/useSealedRoom';

interface Contact {
  handle: string;
  nickname: string;
}

export default function ChatTab({ onNavigate }: { onNavigate: () => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [selectedHandle, setSelectedHandle] = useState('');
  const [displayName, setDisplayName] = useState('You');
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
      setAddError('Enter a nickname for this contact.');
      return;
    }

    try {
      const handle = await parseHandle(roomCode);
      if (!handle) {
        setAddError('That room code is invalid. Check it and try again.');
        return;
      }
      if (contacts.some((contact) => contact.handle === handle)) {
        setAddError('This room code is already in your contact list.');
        return;
      }

      setContacts((current) => [...current, { handle, nickname: cleanNickname }]);
      setSelectedHandle(handle);
      setNickname('');
      setRoomCode('');
      setAddOpen(false);
    } catch (cause) {
      setAddError(cause instanceof Error ? cause.message : 'Could not validate the room code.');
    }
  };

  const generateRoomCode = async () => {
    setGenerating(true);
    setAddError(null);
    try {
      setRoomCode(await createHandle());
    } catch (cause) {
      setAddError(cause instanceof Error ? cause.message : 'Could not create a room code.');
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
      setSendError(cause instanceof Error ? cause.message : 'The message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  const wipeSession = () => {
    if (!selectedHandle) return;
    setSendError(null);
    void wipe(selectedHandle).catch((cause) => {
      setSendError(cause instanceof Error ? cause.message : 'The wipe could not be shared.');
    });
  };

  const statusLabel =
    selectedRoom?.status === 'sealed'
      ? 'Online • End-to-End Encrypted'
      : selectedRoom?.status === 'connecting'
        ? 'Connecting • Secure channel'
        : selectedRoom?.status === 'error'
          ? 'Offline • Connection failed'
          : 'Offline • Waiting for peer';

  return (
    <div className="bezglas">
      <header className="bezglas-top">
        <div className="bezglas-brand">
          <Wordmark size="small" onClick={onNavigate} />
          <span>Bezglas Chat</span>
        </div>
        <HeaderTools actionLabel="Back to Search" onAction={onNavigate} />
      </header>

      <main className="messenger">
        <aside className="messenger-sidebar">
          <div className="profile-card">
            <div className="profile-avatar"><UserRound size={20} aria-hidden="true" /></div>
            <div className="profile-copy">
              <label htmlFor="display-name">Your display name</label>
              <input
                id="display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={32}
                autoComplete="off"
              />
              <span><i className="status-dot status-dot-connected" /> Online</span>
            </div>
          </div>

          <button className="add-contact" type="button" onClick={() => setAddOpen(true)}>
            <Plus size={17} aria-hidden="true" />
            <span>Add Contact / Room</span>
          </button>

          {addOpen && (
            <form className="add-contact-form" onSubmit={addContact}>
              <div className="add-contact-heading">
                <strong>New contact</strong>
                <button type="button" onClick={() => setAddOpen(false)} aria-label="Close">
                  <X size={15} />
                </button>
              </div>
              <label htmlFor="contact-nickname">Nickname</label>
              <input
                id="contact-nickname"
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
                placeholder="Alex"
                autoComplete="off"
                maxLength={32}
              />
              <label htmlFor="room-code">Shared secret room code</label>
              <input
                id="room-code"
                value={roomCode}
                onChange={(event) => setRoomCode(event.target.value)}
                placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="generate-code" type="button" onClick={generateRoomCode} disabled={generating}>
                {generating ? 'Generating…' : 'Generate a room code'}
              </button>
              <button className="primary-action" type="submit">Add contact</button>
              {addError && <p className="field-error" role="alert">{addError}</p>}
            </form>
          )}

          <div className="contact-list" aria-label="Contacts">
            {contacts.length === 0 && (
              <p className="empty-contact-list">Add a contact to start a private chat.</p>
            )}
            {contacts.map((contact) => {
              const room = rooms[contact.handle];
              const lastLine = room?.lines[room.lines.length - 1];
              const preview = lastLine
                ? lastLine.from === 'system'
                  ? 'Secure channel update'
                  : lastLine.text
                : 'No messages yet';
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
              <p>Select a contact or add a room to begin an encrypted conversation.</p>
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
                  Wipe Session
                </button>
              </header>

              {selectedRoom?.error && (
                <p className="chat-error" role="alert">{selectedRoom.error}</p>
              )}

              {selectedRoom?.safety && (
                <div className="safety-number">
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>Safety number: <code>{selectedRoom.safety}</code></span>
                </div>
              )}

              <div className="transcript" aria-live="polite">
                {selectedRoom?.wipeNotice && (
                  <p className="wipe-confirmation" role="status">
                    Chat wiped for both participants · Connection remains active
                  </p>
                )}
                {!selectedRoom?.lines.length && (
                  <p className="empty-transcript">
                    {selectedRoom?.status === 'sealed'
                      ? 'Encrypted channel ready. Say hello.'
                      : 'Waiting for the other person to join this room.'}
                  </p>
                )}
                {selectedRoom?.lines.map((line) =>
                  line.from === 'system' ? (
                    <p className="system-line" key={line.id}>{line.text}</p>
                  ) : (
                    <article className={`bubble ${line.from === 'me' ? 'me' : 'them'}`} key={line.id}>
                      {line.text}
                      <time>{new Date(line.time).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}</time>
                    </article>
                  ),
                )}
                <div ref={bottomRef} />
              </div>

              <form className="composer" onSubmit={submitMessage}>
                <label className="sr-only" htmlFor="chat-message">Message</label>
                <input
                  id="chat-message"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={
                    selectedRoom?.status === 'sealed'
                      ? 'Type a message…'
                      : 'Waiting for a secure connection…'
                  }
                  autoComplete="off"
                  disabled={selectedRoom?.status !== 'sealed' || sending}
                />
                <button type="submit" disabled={!draft.trim() || selectedRoom?.status !== 'sealed' || sending}>
                  <Send size={17} aria-hidden="true" />
                  <span>{sending ? 'Sending…' : 'Send'}</span>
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
