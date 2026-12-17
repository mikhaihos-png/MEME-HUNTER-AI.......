import { useCallback, useEffect, useRef, useState } from 'react';
import { EndScreen } from './components/EndScreen';
import { HudOverlay } from './components/HudOverlay';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/engine';
import {
  MultiplayerClient,
  fetchNetworkInfo,
  getSavedServerUrl,
  isNativeApp,
  saveServerUrl,
  type ConnectionStatus,
} from './game/multiplayer';
import type {
  HudSnapshot,
  LobbyRoomState,
  LobbyRoomSummary,
  MapId,
  MatchConfig,
  RoomMatchConfig,
  SelectionBoxRect,
  ShowcaseAngle,
} from './game/types';

const BEST_TIME_KEY = 'asr_alsiyada_best_time';
const WINS_KEY = 'asr_alsiyada_wins';
const MUTE_KEY = 'asr_alsiyada_muted';

const DEFAULT_CONFIG: MatchConfig = {
  mapId: 'earth',
  difficulty: 'normal',
  startingResources: 'standard',
  startingEra: 1,
};

function readStoredWins(): number {
  try {
    const raw = localStorage.getItem(WINS_KEY);
    if (!raw) return 0;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function readStoredBestTime(): number | null {
  try {
    const raw = localStorage.getItem(BEST_TIME_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function readStoredMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function readInitialRoomCode(): string | undefined {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get('room') ?? '').trim().toUpperCase();
    return /^[A-Z0-9]{4,6}$/.test(raw) ? raw : undefined;
  } catch {
    return undefined;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const minimapNodeRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const netInfoLoadedRef = useRef(false);

  const [initialRoomCode] = useState<string | undefined>(() => readInitialRoomCode());
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [selBox, setSelBox] = useState<SelectionBoxRect>({ left: 0, top: 0, width: 0, height: 0, visible: false });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [bestTime, setBestTime] = useState<number | null>(() => readStoredBestTime());
  const [winsCount, setWinsCount] = useState<number>(() => readStoredWins());
  const [lastConfig, setLastConfig] = useState<MatchConfig>(DEFAULT_CONFIG);
  const [showcaseAngle, setShowcaseAngle] = useState<ShowcaseAngle>('base');
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [mpStatus, setMpStatus] = useState<ConnectionStatus>('disconnected');
  const [mpRooms, setMpRooms] = useState<LobbyRoomSummary[]>([]);
  const [mpRoom, setMpRoom] = useState<LobbyRoomState | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpServerUrl, setMpServerUrl] = useState<string>(() => getSavedServerUrl());
  const [networkInfo, setNetworkInfo] = useState<{ addresses: string[]; port: number }>({ addresses: [], port: 3000 });

  const bestTimeRef = useRef(bestTime);
  bestTimeRef.current = bestTime;
  const mpRoomRef = useRef<LobbyRoomState | null>(mpRoom);
  mpRoomRef.current = mpRoom;
  const mpServerUrlRef = useRef<string>(mpServerUrl);
  mpServerUrlRef.current = mpServerUrl;
  const hudPhaseRef = useRef(hud?.phase);
  hudPhaseRef.current = hud?.phase;

  const setMinimapRef = useCallback((el: HTMLCanvasElement | null) => {
    minimapNodeRef.current = el;
    engineRef.current?.attachOverlayCanvases(overlayRef.current, el);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let engine: GameEngine;
    try {
      engine = new GameEngine(
        container,
        {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onSelectionBox: (rect) => setSelBox(rect),
          onMatchEnd: (victory, elapsed, _difficulty, netMode) => {
            if (netMode !== 'single') {
              setIsNewRecord(false);
              return;
            }
            if (victory) {
              setWinsCount((prev) => {
                const next = prev + 1;
                try {
                  localStorage.setItem(WINS_KEY, String(next));
                } catch {
                  // ignore
                }
                return next;
              });
            }
            if (victory && (bestTimeRef.current === null || elapsed < bestTimeRef.current)) {
              setBestTime(elapsed);
              setIsNewRecord(true);
              try {
                localStorage.setItem(BEST_TIME_KEY, String(Math.floor(elapsed)));
              } catch {
                // ignore storage quota errors
              }
            } else {
              setIsNewRecord(false);
            }
          },
          onContextError: (msg) => setErrorMsg(msg),
          onSendNetCommand: (cmd) => mpClientRef.current?.sendCommand(cmd),
          onSendNetSnapshot: (snap) => mpClientRef.current?.sendSnapshot(snap),
        },
        readStoredMuted(),
      );
      engine.attachOverlayCanvases(overlayRef.current, minimapNodeRef.current);
      engineRef.current = engine;
    } catch {
      setErrorMsg('تعذّر تشغيل محرك الرسوميات ثلاثية الأبعاد (WebGL2). يرجى تفعيل تسريع الرسوميات وإعادة المحاولة.');
      return;
    }

    return () => {
      mpClientRef.current?.disconnect();
      mpClientRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const ensureMpClient = useCallback((): MultiplayerClient => {
    if (!mpClientRef.current) {
      mpClientRef.current = new MultiplayerClient({
        onStatus: (st) => setMpStatus(st),
        onRooms: (rooms) => setMpRooms(rooms),
        onRoomState: (room) => {
          mpRoomRef.current = room;
          setMpRoom(room);
          if (room && !room.started) {
            engineRef.current?.previewMap(room.config.mapId);
          }
        },
        onRoomClosed: (reason) => {
          mpRoomRef.current = null;
          setMpRoom(null);
          setMpError(reason);
          if (hudPhaseRef.current === 'playing' || hudPhaseRef.current === 'paused') {
            engineRef.current?.returnToTitle();
          }
        },
        onMatchStart: ({ code, config, hostName, guestName }) => {
          const role = mpRoomRef.current?.role ?? 'guest';
          const localFaction = role === 'host' ? 'player' : 'enemy';
          const opponentName = role === 'host' ? guestName : hostName;
          const matchCfg: MatchConfig = {
            mapId: config.mapId,
            difficulty: 'normal',
            startingResources: config.startingResources,
            startingEra: config.startingEra,
          };
          setLastConfig(matchCfg);
          setIsNewRecord(false);
          setDockCollapsed(false);
          setMpError(null);
          engineRef.current?.startNewMatch(matchCfg, {
            netMode: role,
            localFaction,
            opponentName,
            roomCode: code,
          });
        },
        onCommand: (cmd) => engineRef.current?.receiveNetCommand(cmd),
        onSnapshot: (snap) => engineRef.current?.applyNetSnapshot(snap),
        onPeerStatus: (connected, name) => engineRef.current?.setOpponentConnected(connected, name),
        onError: (msg) => setMpError(msg),
      });
    }
    mpClientRef.current.setServerUrl(mpServerUrlRef.current);
    mpClientRef.current.connect();
    if (!netInfoLoadedRef.current) {
      netInfoLoadedRef.current = true;
      void fetchNetworkInfo(mpServerUrlRef.current).then((info) => setNetworkInfo(info));
    }
    return mpClientRef.current;
  }, []);

  // Global H shortcut to collapse/expand bottom command dock during play
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyH' && hud?.phase === 'playing') {
        setDockCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud?.phase]);

  const handleToggleMute = useCallback(() => {
    const next = engineRef.current?.toggleMute();
    if (typeof next === 'boolean') {
      try {
        localStorage.setItem(MUTE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
    }
  }, []);

  const handlePreviewMap = useCallback((mapId: MapId) => {
    setLastConfig((prev) => ({ ...prev, mapId }));
    engineRef.current?.previewMap(mapId);
  }, []);

  const handleShowcaseAngle = useCallback((angle: ShowcaseAngle) => {
    setShowcaseAngle(angle);
    engineRef.current?.setShowcaseAngle(angle);
  }, []);

  const handleStart = useCallback((config: MatchConfig) => {
    if (mpRoomRef.current) {
      mpClientRef.current?.leaveRoom();
    }
    setLastConfig(config);
    setIsNewRecord(false);
    setDockCollapsed(false);
    engineRef.current?.startNewMatch(config);
  }, []);

  const handleReturnTitle = useCallback(() => {
    if (mpRoomRef.current) {
      mpClientRef.current?.leaveRoom();
    }
    try {
      if (window.location.search.includes('room=')) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch {
      // ignore
    }
    engineRef.current?.returnToTitle();
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    const client = ensureMpClient();
    client.refreshRooms();
  }, [ensureMpClient]);

  const handleRefreshRooms = useCallback(() => {
    const client = ensureMpClient();
    client.refreshRooms();
  }, [ensureMpClient]);

  const handleSaveServerUrl = useCallback(
    (raw: string): boolean => {
      const saved = saveServerUrl(raw);
      if (saved === null) return false;
      mpServerUrlRef.current = saved;
      setMpServerUrl(saved);
      setMpError(null);
      setMpRoom(null);
      setMpRooms([]);
      netInfoLoadedRef.current = false;
      if (mpClientRef.current) {
        mpClientRef.current.setServerUrl(saved);
        mpClientRef.current.connect();
        if (saved || !isNativeApp()) {
          mpClientRef.current.refreshRooms();
        }
      } else {
        ensureMpClient();
      }
      netInfoLoadedRef.current = true;
      void fetchNetworkInfo(saved).then((info) => setNetworkInfo(info));
      return true;
    },
    [ensureMpClient],
  );

  const handleCreateRoom = useCallback(
    (name: string, config: RoomMatchConfig) => {
      if (isNativeApp() && !mpServerUrlRef.current) {
        setMpError('يرجى إدخال وحفظ عنوان خادم اللعب الجماعي أولاً.');
        return;
      }
      setMpError(null);
      ensureMpClient().createRoom(name, config);
    },
    [ensureMpClient],
  );

  const handleUpdateRoomConfig = useCallback((config: RoomMatchConfig) => {
    mpClientRef.current?.updateConfig(config);
  }, []);

  const handleJoinRoom = useCallback(
    (code: string, name: string) => {
      if (isNativeApp() && !mpServerUrlRef.current) {
        setMpError('يرجى إدخال وحفظ عنوان خادم اللعب الجماعي أولاً.');
        return;
      }
      setMpError(null);
      ensureMpClient().joinRoom(code, name);
    },
    [ensureMpClient],
  );

  const handleLeaveRoom = useCallback(() => {
    mpClientRef.current?.leaveRoom();
  }, []);

  const handleStartMultiplayer = useCallback(() => {
    setMpError(null);
    mpClientRef.current?.startMatch();
  }, []);

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-[#0d141f]">
      {/* Isolated WebGL mount container */}
      <div
        ref={mountRef}
        className={`game-surface absolute inset-0 h-full w-full ${
          hud?.attackMoveMode ? 'cursor-crosshair' : hud?.placingBuilding ? 'cursor-cell' : 'cursor-default'
        }`}
      />

      {/* Lightweight 2D overlay canvas for crisp unit HP bars, rally lines, and gather popups */}
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 z-10 h-full w-full" />

      {/* Drag box-selection rectangle */}
      {selBox.visible && (
        <div
          className="pointer-events-none fixed z-10 border border-sky-400 bg-sky-400/18"
          style={{
            left: selBox.left,
            top: selBox.top,
            width: selBox.width,
            height: selBox.height,
          }}
        />
      )}

      {/* WebGL fallback error screen */}
      {errorMsg && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0d141f] p-6 text-center">
          <div className="max-w-md rounded-lg border border-white/15 bg-[#121c2a] p-6">
            <h1 className="font-display text-xl font-bold text-white">عصر السيادة</h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">{errorMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              إعادة التحميل
            </button>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {!errorMsg && hud?.phase === 'title' && (
        <TitleScreen
          initialConfig={lastConfig}
          initialRoomCode={initialRoomCode}
          showcaseAngle={showcaseAngle}
          bestTime={bestTime}
          winsCount={winsCount}
          muted={hud.muted}
          mpStatus={mpStatus}
          mpRooms={mpRooms}
          mpRoom={mpRoom}
          mpError={mpError}
          mpServerUrl={mpServerUrl}
          networkAddresses={networkInfo.addresses}
          networkPort={networkInfo.port}
          onToggleMute={handleToggleMute}
          onPreviewMap={handlePreviewMap}
          onShowcaseAngle={handleShowcaseAngle}
          onStart={handleStart}
          onOpenMultiplayer={handleOpenMultiplayer}
          onRefreshRooms={handleRefreshRooms}
          onSaveServerUrl={handleSaveServerUrl}
          onCreateRoom={handleCreateRoom}
          onUpdateRoomConfig={handleUpdateRoomConfig}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onStartMultiplayer={handleStartMultiplayer}
          onClearMpError={() => setMpError(null)}
        />
      )}

      {/* In-Game HUD */}
      {!errorMsg && hud && (hud.phase === 'playing' || hud.phase === 'paused') && (
        <HudOverlay
          hud={hud}
          dockCollapsed={dockCollapsed}
          onToggleDock={() => setDockCollapsed((v) => !v)}
          minimapRef={setMinimapRef}
          onMinimapPointer={(nx, ny, isRight) => engineRef.current?.handleMinimapPointer(nx, ny, isRight)}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleMute={handleToggleMute}
          onCycleSpeed={() => engineRef.current?.cycleSpeed()}
          onSelectIdleEngineer={() => engineRef.current?.selectIdleEngineer()}
          onSelectHq={() => engineRef.current?.selectHq()}
          onStartBuild={(t) => engineRef.current?.startBuildingPlacement(t)}
          onCancelPlacement={() => engineRef.current?.cancelPlacement()}
          onQueueUnit={(u) => engineRef.current?.queuePlayerUnit(u)}
          onQueueEra={() => engineRef.current?.queuePlayerEraAdvance()}
          onQueueUpgrade={(up) => engineRef.current?.queuePlayerUpgrade(up)}
          onCancelQueue={(i) => engineRef.current?.cancelQueueItem(i)}
          onFilterUnitType={(t) => engineRef.current?.filterSelectionByType(t)}
          onToggleAttackMove={() => engineRef.current?.toggleAttackMoveMode()}
          onStopUnits={() => engineRef.current?.stopSelectedUnits()}
          onToggleStance={() => engineRef.current?.toggleSelectedStance()}
          onRotateCamera={(d) => engineRef.current?.rotateCamera(d)}
        />
      )}

      {/* Pause / Victory / Defeat Overlay */}
      {!errorMsg && hud && (hud.phase === 'paused' || hud.phase === 'victory' || hud.phase === 'defeat') && (
        <EndScreen
          hud={hud}
          isNewRecord={isNewRecord}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => handleStart(lastConfig)}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
