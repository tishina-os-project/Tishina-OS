/*! Създадено и сглобено от Георги Пенчев върху основата на софтуер с отворен код / Created and assembled by Georgi Penchev using open-source components */
import { useCallback, useEffect, useRef, useState } from 'react';
import { joinRoom } from 'trystero';
import {
  deriveControlKey,
  deriveMessageKey,
  exportPublicKey,
  generateExchangeKey,
  importPublicKey,
  open,
  safetyNumber,
  seal,
  signControl,
  type SealedBox,
  verifyControl,
} from '@/lib/crypto';
import { compactHandle, roomIdForHandle } from '@/lib/handle';
import type { MessageKey } from '@/i18n';

export type RoomStatus = 'connecting' | 'waiting' | 'sealed' | 'error';

export interface ChatLine {
  id: string;
  from: 'me' | 'them' | 'system';
  text: string;
  time: number;
  messageKey?: MessageKey;
}

export interface SealedRoomState {
  status: RoomStatus;
  error: MessageKey | null;
  lines: ChatLine[];
  safety: string | null;
  latency: number | null;
  wipeNotice: boolean;
}

interface ChatMessage {
  kind: 'MESSAGE';
  n: number;
  text: string;
}

interface WipeRoomControl {
  kind: 'WIPE_ROOM';
  n: number;
  signature: string;
}

interface IncomingPayload {
  kind?: string;
  n?: number;
  text?: string;
  signature?: string;
}

interface RoomSession {
  key: CryptoKey;
  controlKey: CryptoKey;
  peer: string;
  send: (box: SealedBox, options?: { target?: string }) => Promise<void>;
  counter: number;
}

interface RoomLifecycle {
  cancelled: boolean;
}

const EMPTY_ROOM: SealedRoomState = {
  status: 'waiting',
  error: null,
  lines: [],
  safety: null,
  latency: null,
  wipeNotice: false,
};

function isBox(value: unknown): value is SealedBox {
  if (!value || typeof value !== 'object') return false;
  const box = value as SealedBox;
  return typeof box.iv === 'string' && typeof box.ct === 'string';
}

export function useSealedRooms(handles: string[]) {
  const handlesKey = handles.join('\0');
  const [rooms, setRooms] = useState<Record<string, SealedRoomState>>({});
  const sessionsRef = useRef<Record<string, RoomSession>>({});
  const roomRefs = useRef<Record<string, { leave: () => Promise<void> }>>({});
  const lifecycleRefs = useRef<Record<string, RoomLifecycle>>({});
  const wipeNoticeTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const updateRoom = useCallback(
    (handle: string, patch: Partial<SealedRoomState>) => {
      setRooms((current) => ({
        ...current,
        [handle]: { ...(current[handle] ?? EMPTY_ROOM), ...patch },
      }));
    },
    [],
  );

  const pushLine = useCallback((handle: string, line: ChatLine) => {
    setRooms((current) => {
      const room = current[handle] ?? EMPTY_ROOM;
      return { ...current, [handle]: { ...room, lines: [...room.lines, line] } };
    });
  }, []);

  const clearWipeNotice = useCallback((handle: string) => {
    const timer = wipeNoticeTimersRef.current[handle];
    if (timer) clearTimeout(timer);
    delete wipeNoticeTimersRef.current[handle];
    updateRoom(handle, { wipeNotice: false });
  }, [updateRoom]);

  const showWipeNotice = useCallback((handle: string) => {
    const timer = wipeNoticeTimersRef.current[handle];
    if (timer) clearTimeout(timer);
    updateRoom(handle, { wipeNotice: true });
    wipeNoticeTimersRef.current[handle] = setTimeout(() => {
      delete wipeNoticeTimersRef.current[handle];
      updateRoom(handle, { wipeNotice: false });
    }, 5000);
  }, [updateRoom]);

  useEffect(() => {
    const activeHandles = handlesKey ? handlesKey.split('\0') : [];
    const activeHandleSet = new Set(activeHandles);

    for (const handle of Object.keys(lifecycleRefs.current)) {
      if (activeHandleSet.has(handle)) continue;
      lifecycleRefs.current[handle].cancelled = true;
      delete lifecycleRefs.current[handle];
      delete sessionsRef.current[handle];
      const room = roomRefs.current[handle];
      delete roomRefs.current[handle];
      if (room) {
        void room.leave().catch((cause) => {
          console.error('Could not close the deleted chat room.', cause);
        });
      }
      const timer = wipeNoticeTimersRef.current[handle];
      if (timer) clearTimeout(timer);
      delete wipeNoticeTimersRef.current[handle];
    }

    setRooms((current) => Object.fromEntries(
      activeHandles.map((handle) => [handle, current[handle] ?? { ...EMPTY_ROOM }]),
    ));

    for (const handle of activeHandles) {
      if (lifecycleRefs.current[handle]) continue;
      const lifecycle = { cancelled: false };
      lifecycleRefs.current[handle] = lifecycle;
      const start = async () => {
        let peer: string | null = null;
        let key: CryptoKey | null = null;
        let controlKey: CryptoKey | null = null;
        const seen = new Set<number>();
        const announced = new Set<string>();

        try {
          if (!crypto.subtle) {
            updateRoom(handle, { error: 'secureContextError', status: 'error' });
            return;
          }
          const pair = await generateExchangeKey();
          const localPublic = await exportPublicKey(pair.publicKey);
          const roomId = await roomIdForHandle(handle);
          if (lifecycle.cancelled) return;

          const joined = joinRoom(
            {
              appId: 'tishina.local/bezglas',
              password: compactHandle(handle),
              identity: 'none',
              maxUsers: 2,
              rtcConfig: {
                iceServers: [
                  { urls: 'stun:stun.cloudflare.com:3478' },
                  { urls: 'stun:stun.sipgate.net:3478' },
                ],
              },
            },
            roomId,
          );
          roomRefs.current[handle] = joined;
          if (lifecycle.cancelled) {
            await joined.leave();
            return;
          }

          const pub = joined.makeAction<string>('pub');
          const box = joined.makeAction<SealedBox>('box');
          const announce = (userId: string) => {
            if (announced.has(userId)) return;
            announced.add(userId);
            void pub.send(localPublic, { target: userId }).catch(() => {
              announced.delete(userId);
            });
          };

          const acceptKey = async (userId: string, encoded: unknown) => {
            if (typeof encoded !== 'string') return;
            if (peer && peer !== userId) return;
            if (encoded === localPublic) return;
            try {
              const remote = await importPublicKey(encoded);
              const aes = await deriveMessageKey(pair.privateKey, remote);
              const control = await deriveControlKey(pair.privateKey, remote);
              if (lifecycle.cancelled) return;
              peer = userId;
              key = aes;
              controlKey = control;
              sessionsRef.current[handle] = {
                key: aes,
                controlKey: control,
                peer: userId,
                send: (payload, options) => box.send(payload, options),
                counter: 0,
              };
              updateRoom(handle, {
                safety: await safetyNumber(localPublic, encoded),
                status: 'sealed',
              });
              try {
                updateRoom(handle, { latency: await joined.ping(userId) });
              } catch {
                updateRoom(handle, { latency: null });
              }
            } catch {
              updateRoom(handle, {
                error: 'peerKeyError',
                status: 'error',
              });
            }
          };

          pub.onMessage((data, context) => {
            announce(context.userId);
            void acceptKey(context.userId, data);
          });

          box.onMessage((data, context) => {
            void (async () => {
              if (lifecycle.cancelled) return;
              if (!key || !controlKey || !isBox(data)) return;
              if (peer && context.userId !== peer) return;
              try {
                const clear = await open(key, data);
                if (lifecycle.cancelled) return;
                const inner = JSON.parse(clear) as IncomingPayload;
                if (
                  typeof inner.n !== 'number'
                  || !Number.isSafeInteger(inner.n)
                  || inner.n < 1
                ) return;
                if (seen.has(inner.n)) return;

                if (inner.kind === 'WIPE_ROOM') {
                  if (typeof inner.signature !== 'string') return;
                  const valid = await verifyControl(
                    controlKey,
                    `WIPE_ROOM:${inner.n}`,
                    inner.signature,
                  );
                  if (!valid || lifecycle.cancelled) return;
                  seen.add(inner.n);
                  updateRoom(handle, { lines: [] });
                  showWipeNotice(handle);
                  return;
                }

                if (
                  (inner.kind !== 'MESSAGE' && inner.kind !== undefined)
                  || typeof inner.text !== 'string'
                ) return;
                seen.add(inner.n);
                clearWipeNotice(handle);
                pushLine(handle, {
                  id: `${context.userId}:${inner.n}`,
                  from: 'them',
                  text: inner.text,
                  time: Date.now(),
                });
              } catch {
                pushLine(handle, {
                  id: crypto.randomUUID(),
                  from: 'system',
                  text: '',
                  time: Date.now(),
                  messageKey: 'messageOpenError',
                });
              }
            })();
          });

          joined.onUserJoin(({ userId }) => {
            if (lifecycle.cancelled) return;
            announce(userId);
            updateRoom(handle, {
              status: 'waiting',
              error: null,
            });
          }, { replay: true });

          joined.onUserLeave(({ userId }) => {
            if (lifecycle.cancelled) return;
            if (peer && userId !== peer) return;
            peer = null;
            key = null;
            controlKey = null;
            delete sessionsRef.current[handle];
            announced.delete(userId);
            updateRoom(handle, {
              status: 'waiting',
              safety: null,
              latency: null,
              lines: [],
              wipeNotice: false,
            });
          });

          joined.onError((roomError) => {
            if (lifecycle.cancelled) return;
            const messages = {
              'room-full': 'roomFull',
              banned: 'inviteUnavailable',
              'relay-failed': 'relayFailed',
              'identity-failed': 'identityFailed',
              'plugin-failed': 'roomInitFailed',
              'decrypt-failed': 'inviteVerifyFailed',
              'peer-connect-failed': 'peerConnectFailed',
              'handshake-failed': 'handshakeFailed',
              'peer-error': 'peerError',
            } satisfies Record<typeof roomError.code, MessageKey>;
            updateRoom(handle, {
              error: messages[roomError.code],
              status: 'error',
            });
          });

          await joined.ready;
          if (lifecycle.cancelled) return;
          updateRoom(handle, {
            status: peer ? 'sealed' : 'waiting',
            error: null,
          });
        } catch {
          if (lifecycle.cancelled) return;
          updateRoom(handle, {
            error: 'roomOpenError',
            status: 'error',
          });
        }
      };

      void start();
    }

  }, [clearWipeNotice, handlesKey, pushLine, showWipeNotice, updateRoom]);

  useEffect(() => () => {
    for (const lifecycle of Object.values(lifecycleRefs.current)) {
      lifecycle.cancelled = true;
    }
    for (const room of Object.values(roomRefs.current)) {
      void room.leave().catch((cause) => {
        console.error('Could not close a chat room during cleanup.', cause);
      });
    }
    sessionsRef.current = {};
    roomRefs.current = {};
    lifecycleRefs.current = {};
    for (const timer of Object.values(wipeNoticeTimersRef.current)) clearTimeout(timer);
    wipeNoticeTimersRef.current = {};
  }, []);

  const send = useCallback(async (handle: string, text: string) => {
    const body = text.trim();
    const session = sessionsRef.current[handle];
    if (!body) return;
    if (!session) {
      throw new Error('The peer connection is no longer ready. Reconnect before sending.');
    }
    const n = ++session.counter;
    const payload = await seal(
      session.key,
      JSON.stringify({ kind: 'MESSAGE', n, text: body } satisfies ChatMessage),
    );
    if (sessionsRef.current[handle] !== session) throw new Error('The chat room was closed.');
    await session.send(payload, { target: session.peer });
    clearWipeNotice(handle);
    pushLine(handle, {
      id: `me:${n}`,
      from: 'me',
      text: body,
      time: Date.now(),
    });
  }, [clearWipeNotice, pushLine]);

  const wipe = useCallback(async (handle: string) => {
    updateRoom(handle, { lines: [], wipeNotice: false, error: null });
    const session = sessionsRef.current[handle];
    if (!session) {
      updateRoom(handle, { error: 'reconnectBeforeWipe' });
      throw new Error('The secure peer connection is not ready.');
    }

    try {
      const n = ++session.counter;
      const signature = await signControl(session.controlKey, `WIPE_ROOM:${n}`);
      const payload = await seal(
        session.key,
        JSON.stringify({ kind: 'WIPE_ROOM', n, signature } satisfies WipeRoomControl),
      );
      if (sessionsRef.current[handle] !== session) throw new Error('The chat room was closed.');
      await session.send(payload, { target: session.peer });
      showWipeNotice(handle);
    } catch (cause) {
      updateRoom(handle, { error: 'wipeSignalFailed' });
      throw cause;
    }
  }, [showWipeNotice, updateRoom]);

  const wipeAll = useCallback(async () => {
    const activeHandles = Object.keys(sessionsRef.current);
    await Promise.all(activeHandles.map((handle) => wipe(handle)));
  }, [wipe]);

  const closeAll = useCallback(async () => {
    for (const lifecycle of Object.values(lifecycleRefs.current)) lifecycle.cancelled = true;
    const activeRooms = Object.values(roomRefs.current);
    sessionsRef.current = {};
    roomRefs.current = {};
    lifecycleRefs.current = {};
    for (const timer of Object.values(wipeNoticeTimersRef.current)) clearTimeout(timer);
    wipeNoticeTimersRef.current = {};
    const outcomes = await Promise.allSettled(activeRooms.map((room) => Promise.resolve().then(() => room.leave())));
    const failures = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
    if (failures.length) {
      for (const failure of failures) console.error('Could not close a chat room.', failure.reason);
      throw new Error('Some chat rooms could not be closed.');
    }
  }, []);

  return { rooms, send, wipe, wipeAll, closeAll };
}
