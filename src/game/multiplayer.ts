import { Capacitor } from '@capacitor/core';
import type { LobbyRoomState, LobbyRoomSummary, NetCommand, NetSnapshot, RoomMatchConfig } from './types';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected';

const SERVER_URL_KEY = 'asr_alsiyada_mp_server';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function normalizeServerUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  const looksLocal = /^localhost(:\d+)?(\/|$)/i.test(trimmed) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(trimmed);
  const candidate = hasScheme ? trimmed : `${looksLocal ? 'http' : 'https'}://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

export function getSavedServerUrl(): string {
  try {
    const raw = localStorage.getItem(SERVER_URL_KEY) ?? '';
    return normalizeServerUrl(raw) ?? '';
  } catch {
    return '';
  }
}

export function saveServerUrl(raw: string): string | null {
  const normalized = normalizeServerUrl(raw);
  if (normalized === null) return null;
  try {
    if (normalized) {
      localStorage.setItem(SERVER_URL_KEY, normalized);
    } else {
      localStorage.removeItem(SERVER_URL_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export interface MultiplayerCallbacks {
  onStatus: (status: ConnectionStatus) => void;
  onRooms: (rooms: LobbyRoomSummary[]) => void;
  onRoomState: (room: LobbyRoomState | null) => void;
  onRoomClosed: (reason: string) => void;
  onMatchStart: (payload: { code: string; config: RoomMatchConfig; hostName: string; guestName: string }) => void;
  onCommand: (cmd: NetCommand) => void;
  onSnapshot: (snapshot: NetSnapshot) => void;
  onPeerStatus: (connected: boolean, name: string) => void;
  onError: (message: string) => void;
}

export async function fetchNetworkInfo(serverUrl?: string): Promise<{ addresses: string[]; port: number }> {
  const base = serverUrl ? normalizeServerUrl(serverUrl) : '';
  if (base === null) return { addresses: [], port: 3000 };
  if (isNativeApp() && !base) return { addresses: [], port: 3000 };
  const origin = base || window.location.origin;
  try {
    const res = await fetch(`${origin}/api/network-info`, { cache: 'no-store' });
    if (!res.ok) return { addresses: [], port: 3000 };
    const data = (await res.json()) as { addresses?: unknown; port?: unknown };
    const addresses = Array.isArray(data.addresses)
      ? data.addresses.filter((a): a is string => typeof a === 'string')
      : [];
    const port = typeof data.port === 'number' ? data.port : 3000;
    return { addresses, port };
  } catch {
    return { addresses: [], port: 3000 };
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private status: ConnectionStatus = 'disconnected';
  private closedManually = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private activeCode: string | null = null;
  private sessionToken: string | null = null;
  private serverUrl = '';
  private pendingMessages: unknown[] = [];

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  setServerUrl(raw: string): void {
    const normalized = normalizeServerUrl(raw);
    if (normalized === null || normalized === this.serverUrl) return;
    this.serverUrl = normalized;
    const wasActive = !this.closedManually && (this.ws !== null || this.reconnectTimer !== null);
    this.activeCode = null;
    this.sessionToken = null;
    this.pendingMessages = [];
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.stopPing();
      const prev = this.ws;
      this.ws = null;
      try {
        prev.close();
      } catch {
        // ignore
      }
      this.setStatus('disconnected');
    }
    if (wasActive) {
      this.connect();
    }
  }

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (isNativeApp() && !this.serverUrl) {
      this.setStatus('disconnected');
      return;
    }
    this.closedManually = false;
    this.setStatus('connecting');

    let url: string;
    try {
      const httpBase = new URL(this.serverUrl || window.location.origin);
      const proto = httpBase.protocol === 'https:' ? 'wss:' : 'ws:';
      url = `${proto}//${httpBase.host}/ws`;
    } catch {
      this.setStatus('disconnected');
      return;
    }

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.addEventListener('open', () => {
        if (this.ws !== ws) return;
        this.setStatus('connected');
        this.startPing();
        // Attempt transparent session rejoin if we were already in a room
        if (this.activeCode && this.sessionToken) {
          this.sendRaw({ type: 'room:join', code: this.activeCode, token: this.sessionToken });
        }
        while (this.pendingMessages.length > 0) {
          this.sendRaw(this.pendingMessages.shift());
        }
      });

      ws.addEventListener('message', (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(ev.data) as Record<string, unknown>;
        } catch {
          return;
        }
        this.handleMessage(msg);
      });

      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        this.stopPing();
        this.ws = null;
        this.setStatus('disconnected');
        if (!this.closedManually) {
          this.scheduleReconnect();
        }
      });

      ws.addEventListener('error', () => {
        // Close listener handles cleanup and reconnect
      });
    } catch {
      this.setStatus('disconnected');
      this.scheduleReconnect();
    }
  }

  disconnect(): void {
    this.closedManually = true;
    this.activeCode = null;
    this.sessionToken = null;
    this.pendingMessages = [];
    this.stopPing();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  refreshRooms(): void {
    this.sendOrQueue({ type: 'rooms:list' });
  }

  createRoom(name: string, config: RoomMatchConfig): void {
    this.connect();
    this.sendOrQueue({ type: 'room:create', name, config });
  }

  updateConfig(config: RoomMatchConfig): void {
    this.sendRaw({ type: 'room:update_config', config });
  }

  joinRoom(code: string, name: string): void {
    this.connect();
    this.sendOrQueue({ type: 'room:join', code, name });
  }

  leaveRoom(): void {
    this.activeCode = null;
    this.sessionToken = null;
    this.sendRaw({ type: 'room:leave' });
    this.callbacks.onRoomState(null);
  }

  startMatch(): void {
    this.sendRaw({ type: 'match:start' });
  }

  sendCommand(cmd: NetCommand): void {
    this.sendRaw({ type: 'game:cmd', cmd });
  }

  sendSnapshot(snapshot: NetSnapshot): void {
    this.sendRaw({ type: 'game:state', snapshot });
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.callbacks.onStatus(next);
  }

  private sendOrQueue(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw(payload);
    } else {
      if (this.pendingMessages.length < 16) {
        this.pendingMessages.push(payload);
      }
    }
  }

  private sendRaw(payload: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      this.sendRaw({ type: 'ping', t: Date.now() });
    }, 5000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.closedManually) {
        this.connect();
      }
    }, 1800);
  }

  private handleMessage(msg: Record<string, unknown>): void {
    switch (msg.type) {
      case 'rooms:list':
        if (Array.isArray(msg.rooms)) {
          this.callbacks.onRooms(msg.rooms as LobbyRoomSummary[]);
        }
        break;
      case 'room:state': {
        const room = msg.room as LobbyRoomState | undefined;
        if (room) {
          this.activeCode = room.code;
          if (room.token) this.sessionToken = room.token;
          this.callbacks.onRoomState(room);
        }
        break;
      }
      case 'room:left':
        this.activeCode = null;
        this.sessionToken = null;
        this.callbacks.onRoomState(null);
        break;
      case 'room:closed':
        this.activeCode = null;
        this.sessionToken = null;
        this.callbacks.onRoomState(null);
        this.callbacks.onRoomClosed(typeof msg.reason === 'string' ? msg.reason : 'تم إغلاق الغرفة.');
        break;
      case 'match:start':
        this.callbacks.onMatchStart({
          code: String(msg.code ?? ''),
          config: msg.config as RoomMatchConfig,
          hostName: String(msg.hostName ?? 'القائد 1'),
          guestName: String(msg.guestName ?? 'القائد 2'),
        });
        break;
      case 'game:cmd':
        if (msg.cmd && typeof msg.cmd === 'object') {
          this.callbacks.onCommand(msg.cmd as NetCommand);
        }
        break;
      case 'game:state':
        if (msg.snapshot && typeof msg.snapshot === 'object') {
          this.callbacks.onSnapshot(msg.snapshot as NetSnapshot);
        }
        break;
      case 'peer:status':
        this.callbacks.onPeerStatus(Boolean(msg.connected), String(msg.name ?? 'الخصم'));
        break;
      case 'peer:expired':
        this.callbacks.onPeerStatus(false, String(msg.name ?? 'الخصم'));
        this.callbacks.onError('انقطع اتصال الخصم وانتهت مهلة العودة.');
        break;
      case 'error':
        if (typeof msg.message === 'string') {
          this.callbacks.onError(msg.message);
        }
        break;
      default:
        break;
    }
  }
}
