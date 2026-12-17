import { useEffect, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  Copy,
  Keyboard,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { ERAS, UNITS } from '../game/config';
import { EMBLEM_IMAGE, MAPS, MAP_ORDER } from '../game/maps';
import { isNativeApp, type ConnectionStatus } from '../game/multiplayer';
import type {
  Difficulty,
  EraId,
  LobbyRoomState,
  LobbyRoomSummary,
  MapId,
  MatchConfig,
  RoomMatchConfig,
  ShowcaseAngle,
  StartingResources,
  UnitType,
} from '../game/types';
import { formatTime } from './HudOverlay';
import { UnitIcon } from './UnitIcon';

type MenuTab = 'skirmish' | 'multiplayer' | 'armory' | 'controls';

interface TitleScreenProps {
  initialConfig: MatchConfig;
  initialRoomCode?: string;
  showcaseAngle: ShowcaseAngle;
  bestTime: number | null;
  winsCount: number;
  muted: boolean;
  mpStatus: ConnectionStatus;
  mpRooms: LobbyRoomSummary[];
  mpRoom: LobbyRoomState | null;
  mpError: string | null;
  mpServerUrl: string;
  networkAddresses: string[];
  networkPort: number;
  onToggleMute: () => void;
  onPreviewMap: (mapId: MapId) => void;
  onShowcaseAngle: (angle: ShowcaseAngle) => void;
  onStart: (config: MatchConfig) => void;
  onOpenMultiplayer: () => void;
  onRefreshRooms: () => void;
  onSaveServerUrl: (raw: string) => boolean;
  onCreateRoom: (name: string, config: RoomMatchConfig) => void;
  onUpdateRoomConfig: (config: RoomMatchConfig) => void;
  onJoinRoom: (code: string, name: string) => void;
  onLeaveRoom: () => void;
  onStartMultiplayer: () => void;
  onClearMpError: () => void;
}

const DIFFICULTIES: Array<{ id: Difficulty; label: string; hint: string }> = [
  { id: 'easy', label: 'سهل', hint: 'مناسب للاستكشاف وبناء القاعدة بوتيرة هادئة.' },
  { id: 'normal', label: 'متوسط', hint: 'تحدٍ متوازن وهجمات منظمة تتصاعد مع الوقت.' },
  { id: 'hard', label: 'صعب', hint: 'خصم شرس وسريع التطور يضغط على كل الجبهات.' },
];

const ANGLES: Array<{ id: ShowcaseAngle; label: string }> = [
  { id: 'base', label: 'القاعدة' },
  { id: 'frontline', label: 'الجبهة' },
  { id: 'overview', label: 'بانوراما' },
];

const UNIT_ORDER: UnitType[] = [
  'engineer',
  'rifleman',
  'rocket',
  'sniper',
  'medic',
  'buggy',
  'ambulance',
  'ifv',
  'tank',
  'artillery',
  'heavy_tank',
  'helicopter',
];

const CONTROLS_LIST: Array<[string, string]> = [
  ['WASD / الأسهم', 'تحريك الكاميرا في ساحة المعركة'],
  ['عجلة الفأرة', 'تقريب وإبعاد زاوية الرؤية'],
  ['الزر الأوسط / Alt + سحب', 'تدوير الكاميرا (أو مفتاحي [ و ])'],
  ['نقر يسار / سحب مربع', 'تحديد وحدة أو مبنى أو تشكيل كامل'],
  ['نقر مزدوج على وحدة', 'تحديد جميع الوحدات المشابهة على الشاشة'],
  ['نقر يمين', 'تحريك · هجوم · جمع موارد · إسعاف الجرحى'],
  ['F ثم نقر يسار', 'هجوم متحرك والاشتباك التلقائي في الطريق'],
  ['X', 'إيقاف الوحدات المحددة فوراً'],
  ['Tab / Space', 'مهندس متاح / العودة إلى مركز القيادة'],
  ['Ctrl + 1–3 ثم 1–3', 'حفظ واستدعاء مجموعات القتال السريعة'],
  ['Shift أثناء البناء', 'وضع عدة منشآت متتالية دون إلغاء'],
  ['H', 'إخفاء أو إظهار شريط الأوامر السفلي'],
  ['P / Esc', 'إيقاف مؤقت أو إلغاء الأمر الحالي'],
  ['لمس: سحب بإصبع واحد', 'تحريك الكاميرا في أرجاء الخريطة'],
  ['لمس: نقر بإصبع واحد', 'تحديد وحدة أو إصدار أمر تحريك وهجوم وجمع'],
  ['لمس: تقريب/إبعاد بإصبعين', 'تكبير وتصغير زاوية الكاميرا بسلاسة'],
];

const PLAYER_NAME_KEY = 'asr_alsiyada_player_name';

function readStoredName(): string {
  try {
    const raw = localStorage.getItem(PLAYER_NAME_KEY);
    return raw ? raw.trim().slice(0, 20) : '';
  } catch {
    return '';
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'fixed -top-96 left-0 opacity-0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function TitleScreen({
  initialConfig,
  initialRoomCode,
  showcaseAngle,
  bestTime,
  winsCount,
  muted,
  mpStatus,
  mpRooms,
  mpRoom,
  mpError,
  mpServerUrl,
  networkAddresses,
  networkPort,
  onToggleMute,
  onPreviewMap,
  onShowcaseAngle,
  onStart,
  onOpenMultiplayer,
  onRefreshRooms,
  onSaveServerUrl,
  onCreateRoom,
  onUpdateRoomConfig,
  onJoinRoom,
  onLeaveRoom,
  onStartMultiplayer,
  onClearMpError,
}: TitleScreenProps) {
  const [tab, setTab] = useState<MenuTab>(() => (initialRoomCode || mpRoom ? 'multiplayer' : 'skirmish'));
  const [config, setConfig] = useState<MatchConfig>(initialConfig);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [failedMaps, setFailedMaps] = useState<Record<string, boolean>>({});
  const [playerName, setPlayerName] = useState<string>(() => readStoredName());
  const [joinCode, setJoinCode] = useState<string>(() => initialRoomCode ?? '');
  const [serverDraft, setServerDraft] = useState<string>(mpServerUrl);
  const [serverInvalid, setServerInvalid] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const nativeApp = isNativeApp();

  useEffect(() => {
    if (tab === 'multiplayer') {
      onOpenMultiplayer();
    }
  }, [tab, onOpenMultiplayer]);

  const activeMapId: MapId = tab === 'multiplayer' && mpRoom ? mpRoom.config.mapId : config.mapId;
  const selectedMap = MAPS[activeMapId];
  const activeDiff = DIFFICULTIES.find((d) => d.id === config.difficulty) ?? DIFFICULTIES[1];

  const handleSelectMap = (mapId: MapId) => {
    setConfig((prev) => ({ ...prev, mapId }));
    onPreviewMap(mapId);
    if (mpRoom && mpRoom.role === 'host' && !mpRoom.started) {
      onUpdateRoomConfig({ ...mpRoom.config, mapId });
    }
  };

  const handleSelectDifficulty = (difficulty: Difficulty) => {
    setConfig((prev) => ({ ...prev, difficulty }));
  };

  const handleSelectResources = (startingResources: StartingResources) => {
    setConfig((prev) => ({ ...prev, startingResources }));
    if (mpRoom && mpRoom.role === 'host' && !mpRoom.started) {
      onUpdateRoomConfig({ ...mpRoom.config, startingResources });
    }
  };

  const handleSelectEra = (startingEra: 1 | 2) => {
    setConfig((prev) => ({ ...prev, startingEra }));
    if (mpRoom && mpRoom.role === 'host' && !mpRoom.started) {
      onUpdateRoomConfig({ ...mpRoom.config, startingEra });
    }
  };

  const persistName = (val: string) => {
    const clean = val.slice(0, 20);
    setPlayerName(clean);
    try {
      localStorage.setItem(PLAYER_NAME_KEY, clean.trim());
    } catch {
      // ignore
    }
  };

  const handleCopy = async (key: string, text: string) => {
    if (await copyText(text)) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex overflow-hidden game-surface">
      {/* Soft side gradient scrim on the RTL right flank so the panel blends cleanly with the sunlit 3D world */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#060c14]/80 via-[#060c14]/25 to-transparent"
        aria-hidden="true"
      />

      {/* Right-side RTL Command Panel (no backdrop-blur over WebGL) */}
      <aside className="relative z-10 flex h-full w-full md:w-[436px] lg:w-[464px] shrink-0 flex-col border-l border-white/12 bg-[#09101a]/95 shadow-2xl">
        {/* Header: Emblem, Title, Mute */}
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-amber-400/35 bg-[#121c2c]">
              {!emblemFailed ? (
                <img
                  src={EMBLEM_IMAGE}
                  alt="شعار عصر السيادة"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Shield className="h-6 w-6 text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-extrabold leading-none tracking-tight text-white">
                عصر السيادة
              </h1>
              <p className="mt-1.5 text-xs text-slate-400 truncate">استراتيجية الحرب الحديثة</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#101928] text-slate-300 transition-colors hover:border-white/25 hover:text-white cursor-pointer"
            title={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </header>

        {/* Functional 4-Tab Switcher */}
        <div className="px-5 pt-3 pb-1.5">
          <nav className="grid grid-cols-4 gap-1 rounded-md border border-white/10 bg-[#0d1624] p-1" aria-label="أقسام القائمة">
            {(
              [
                ['skirmish', 'فردي', Swords],
                ['multiplayer', 'جماعي', Wifi],
                ['armory', 'الموسوعة', BookOpen],
                ['controls', 'التحكم', Keyboard],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex items-center justify-center gap-1 rounded px-1.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-500/18 text-amber-300 border border-amber-400/35'
                      : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto tactical-scroll px-5 py-3">
          {tab === 'skirmish' && (
            <div className="space-y-4">
              {/* Map Selector Grid (2x2 live-switching previews) */}
              <section>
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-xs font-bold text-slate-200">ساحة المعركة</h2>
                  <span className="text-[11px] text-amber-300/90 truncate">{selectedMap.biome}</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {MAP_ORDER.map((id) => {
                    const map = MAPS[id];
                    const active = config.mapId === id;
                    const featured = id === 'earth';
                    const imgBroken = Boolean(failedMaps[id]);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSelectMap(id)}
                        style={{ background: map.fallbackGradient }}
                        className={`group relative w-full overflow-hidden rounded-md border text-right transition-all cursor-pointer ${
                          featured ? 'col-span-2 aspect-[21/9]' : 'aspect-video'
                        } ${
                          active
                            ? 'border-amber-400 ring-1 ring-amber-400/60'
                            : 'border-white/14 opacity-85 hover:border-white/40 hover:opacity-100'
                        }`}
                      >
                        {!imgBroken && (
                          <img
                            src={map.previewImage}
                            alt={map.name}
                            referrerPolicy="no-referrer"
                            onError={() => setFailedMaps((prev) => ({ ...prev, [id]: true }))}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        )}
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050a11]/95 via-[#050a11]/35 to-transparent" />
                        <div className={`pointer-events-none absolute inset-x-0 bottom-0 ${featured ? 'p-2.5' : 'p-2'}`}>
                          <div className={`font-display font-bold leading-tight text-white ${featured ? 'text-sm' : 'text-xs'}`}>
                            {map.name}
                          </div>
                          <div className="mt-0.5 text-[10px] text-amber-200/85 truncate">{map.shortTag}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-400 md:hidden">
                  {selectedMap.description}
                </p>
              </section>

              {/* Difficulty Segmented Control */}
              <section>
                <h2 className="mb-2 font-display text-xs font-bold text-slate-200">الذكاء الاصطناعي</h2>
                <div className="grid grid-cols-3 gap-1.5">
                  {DIFFICULTIES.map((d) => {
                    const active = config.difficulty === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => handleSelectDifficulty(d.id)}
                        className={`rounded-md border py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'border-amber-400/70 bg-amber-500/18 text-amber-200'
                            : 'border-white/10 bg-[#101927] text-slate-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">{activeDiff.hint}</p>
              </section>

              {/* Real Match Options */}
              <section className="space-y-2 border-t border-white/8 pt-3.5">
                <h2 className="font-display text-xs font-bold text-slate-200">خيارات الجولة</h2>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400 whitespace-nowrap">الموارد</span>
                  <div className="grid w-48 grid-cols-2 gap-1 rounded-md border border-white/10 bg-[#0d1624] p-0.5">
                    {(
                      [
                        ['standard', 'قياسية'],
                        ['high', 'وفيرة'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleSelectResources(val)}
                        className={`rounded py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          config.startingResources === val
                            ? 'bg-sky-500/22 text-sky-200'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400 whitespace-nowrap">عصر البداية</span>
                  <div className="grid w-48 grid-cols-2 gap-1 rounded-md border border-white/10 bg-[#0d1624] p-0.5">
                    {(
                      [
                        [1, 'الصناعي'],
                        [2, 'الرقمي'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleSelectEra(val)}
                        className={`rounded py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          config.startingEra === val
                            ? 'bg-sky-500/22 text-sky-200'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          )}

          {tab === 'multiplayer' && (() => {
            const shareOrigin = mpServerUrl || window.location.origin;
            const shareUrl = mpRoom ? `${shareOrigin}/?room=${mpRoom.code}` : '';
            const hotspotIps = networkAddresses.filter(
              (ip) => ip !== window.location.hostname && ip !== '127.0.0.1',
            );
            const roomCfg: RoomMatchConfig = mpRoom
              ? mpRoom.config
              : { mapId: config.mapId, startingResources: config.startingResources, startingEra: config.startingEra };
            const isHost = mpRoom?.role === 'host';

            return (
              <div className="space-y-4">
                <p className="text-[11px] leading-relaxed text-slate-300">
                  {nativeApp
                    ? 'اللعب الفردي يعمل بالكامل بدون إنترنت. للعب الجماعي (1v1)، أدخل عنوان خادم نقطة الاتصال أو الرابط المنشور للعبة ثم أنشئ غرفة أو انضم برمزها.'
                    : (
                      <>
                        العب مواجهة <span className="font-num text-amber-300">1v1</span> عبر نفس نقطة الاتصال أو شبكة الواي فاي المحلية. افتح رابط الدعوة على الجهاز الآخر أو أدخل رمز الغرفة.
                      </>
                    )}
                </p>

                {nativeApp && !mpRoom && (
                  <section className="rounded-md border border-white/12 bg-[#0d1624] p-3">
                    <label htmlFor="mp-server-url" className="mb-1.5 block font-display text-xs font-bold text-slate-200">
                      عنوان خادم اللعب الجماعي
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="mp-server-url"
                        type="url"
                        dir="ltr"
                        value={serverDraft}
                        onChange={(e) => {
                          setServerDraft(e.target.value);
                          setServerInvalid(false);
                        }}
                        placeholder="192.168.43.1:3000"
                        className="flex-1 rounded-md border border-white/14 bg-[#09101b] px-2.5 py-1.5 font-num text-xs text-white placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const ok = onSaveServerUrl(serverDraft);
                          setServerInvalid(!ok);
                        }}
                        className="rounded-md border border-amber-400/45 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30 cursor-pointer shrink-0"
                      >
                        اتصال
                      </button>
                    </div>
                    {serverInvalid && (
                      <p className="mt-1.5 text-[11px] text-red-300">يرجى إدخال عنوان HTTP أو HTTPS صحيح.</p>
                    )}
                  </section>
                )}

                {mpError && (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-red-400/40 bg-[#1e1216] px-3 py-2 text-xs text-red-200">
                    <span>{mpError}</span>
                    <button
                      type="button"
                      onClick={onClearMpError}
                      className="text-[11px] text-red-300 hover:text-white cursor-pointer shrink-0"
                    >
                      إغلاق
                    </button>
                  </div>
                )}

                {!mpRoom ? (
                  <>
                    {/* Player Name */}
                    <section>
                      <label htmlFor="mp-player-name" className="mb-1.5 block font-display text-xs font-bold text-slate-200">
                        اسم القائد
                      </label>
                      <input
                        id="mp-player-name"
                        type="text"
                        maxLength={20}
                        value={playerName}
                        onChange={(e) => persistName(e.target.value)}
                        placeholder="مثال: القائد طارق"
                        className="w-full rounded-md border border-white/14 bg-[#0d1624] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/70 focus:outline-none"
                      />
                    </section>

                    {/* Join by Room Code */}
                    <section>
                      <label htmlFor="mp-room-code" className="mb-1.5 block font-display text-xs font-bold text-slate-200">
                        الانضمام برمز الغرفة
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="mp-room-code"
                          type="text"
                          dir="ltr"
                          maxLength={6}
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                          placeholder="ABCD"
                          className="flex-1 rounded-md border border-white/14 bg-[#0d1624] px-3 py-2 text-center font-num text-sm font-bold tracking-widest text-white placeholder:text-slate-600 focus:border-amber-400/70 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={joinCode.length < 4}
                          onClick={() => onJoinRoom(joinCode, playerName.trim())}
                          className="rounded-md border border-sky-400/45 bg-sky-500/20 px-4 py-2 text-xs font-bold text-sky-200 transition-colors hover:bg-sky-500/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
                        >
                          انضمام
                        </button>
                      </div>
                    </section>

                    {/* Compact Map Pick for New Room */}
                    <section className="border-t border-white/8 pt-3.5">
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <h2 className="font-display text-xs font-bold text-slate-200">خريطة الغرفة الجديدة</h2>
                        <span className="text-[11px] text-amber-300/90">{MAPS[config.mapId].name}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {MAP_ORDER.map((id) => {
                          const active = config.mapId === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => handleSelectMap(id)}
                              className={`rounded border px-2.5 py-1.5 text-right text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                                id === 'earth' ? 'col-span-2' : ''
                              } ${
                                active
                                  ? 'border-amber-400/70 bg-amber-500/18 text-amber-200'
                                  : 'border-white/10 bg-[#101927] text-slate-300 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              {MAPS[id].name}
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Auto-discovered Open Rooms on the same Network / Hotspot */}
                    <section className="border-t border-white/8 pt-3.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h2 className="font-display text-xs font-bold text-slate-200">
                          الغرف المفتوحة على الشبكة
                        </h2>
                        <button
                          type="button"
                          onClick={onRefreshRooms}
                          className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-300 hover:bg-white/8 hover:text-white cursor-pointer"
                          title="تحديث قائمة الغرف"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>تحديث</span>
                        </button>
                      </div>

                      {mpStatus === 'connecting' ? (
                        <p className="py-4 text-center text-xs text-slate-400">جارٍ الاتصال بشبكة اللعب...</p>
                      ) : mpRooms.length === 0 ? (
                        <div className="rounded-md border border-white/8 bg-[#0c1420] px-3 py-4 text-center text-xs text-slate-400">
                          لا توجد غرف مفتوحة حالياً. أنشئ غرفة جديدة وشارك رمزها.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {mpRooms.map((rm) => (
                            <button
                              key={rm.code}
                              type="button"
                              onClick={() => onJoinRoom(rm.code, playerName.trim())}
                              className="flex w-full items-center justify-between gap-2 rounded-md border border-white/12 bg-[#101a29] px-3 py-2 text-right transition-colors hover:border-amber-400/60 hover:bg-[#152236] cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{rm.hostName}</div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {MAPS[rm.mapId]?.name ?? rm.mapId} · {rm.startingResources === 'high' ? 'موارد وفيرة' : 'موارد قياسية'}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-num text-xs font-bold tracking-wider text-amber-300">{rm.code}</span>
                                <span className="font-num text-[10px] text-slate-400">{rm.players}/2</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </section>
                  </>
                ) : (
                  <>
                    {/* Active Room Code & Share Link */}
                    <section className="rounded-md border border-amber-400/35 bg-[#101a29] p-4 text-center">
                      <div className="text-[11px] text-slate-400">رمز الغرفة</div>
                      <div dir="ltr" className="mt-1 font-num text-3xl font-extrabold tracking-[0.25em] text-amber-300">
                        {mpRoom.code}
                      </div>
                      <div className="mt-3 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopy('link', shareUrl)}
                          className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#162337] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-amber-400/60 cursor-pointer"
                        >
                          {copiedKey === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedKey === 'link' ? 'تم النسخ' : 'نسخ رابط الدعوة'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy('code', mpRoom.code)}
                          className="rounded-md border border-white/12 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/6 hover:text-white cursor-pointer"
                        >
                          {copiedKey === 'code' ? 'تم نسخ الرمز' : 'نسخ الرمز'}
                        </button>
                      </div>

                      {hotspotIps.length > 0 && (
                        <div className="mt-3 border-t border-white/10 pt-2.5 text-right">
                          <div className="text-[10px] text-slate-400 mb-1">عنوان نقطة الاتصال المحلية:</div>
                          <div className="space-y-1">
                            {hotspotIps.slice(0, 2).map((ip) => {
                              const url = `http://${ip}:${networkPort}/?room=${mpRoom.code}`;
                              return (
                                <button
                                  key={ip}
                                  type="button"
                                  dir="ltr"
                                  onClick={() => handleCopy(ip, url)}
                                  className="flex w-full items-center justify-between gap-2 rounded bg-[#0a111c] px-2.5 py-1 font-num text-[11px] text-sky-300 hover:text-sky-200 cursor-pointer"
                                  title="نسخ عنوان الشبكة المحلية"
                                >
                                  <span className="truncate">{url}</span>
                                  {copiedKey === ip ? <Check className="h-3 w-3 text-emerald-400 shrink-0" /> : <Copy className="h-3 w-3 text-slate-400 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </section>

                    {/* Player Slots */}
                    <section>
                      <h2 className="mb-2 flex items-center gap-1.5 font-display text-xs font-bold text-slate-200">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        <span>اللاعبون</span>
                      </h2>
                      <div className="divide-y divide-white/8 border-y border-white/8 text-xs">
                        <div className="flex items-center justify-between py-2.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-2.5 w-2.5 rounded-xs bg-sky-500 shrink-0" aria-hidden="true" />
                            <span className="font-bold text-white truncate">{mpRoom.host.name}</span>
                            {isHost && <span className="text-[10px] text-amber-300">(أنت)</span>}
                          </div>
                          <span className="text-[11px] text-sky-300 shrink-0">التحالف الأزرق · المضيف</span>
                        </div>
                        <div className="flex items-center justify-between py-2.5">
                          {mpRoom.guest ? (
                            <>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="h-2.5 w-2.5 rounded-xs bg-red-500 shrink-0" aria-hidden="true" />
                                <span className="font-bold text-white truncate">{mpRoom.guest.name}</span>
                                {!isHost && <span className="text-[10px] text-amber-300">(أنت)</span>}
                              </div>
                              <span className="text-[11px] text-emerald-300 shrink-0">الاتحاد الأحمر · جاهز</span>
                            </>
                          ) : (
                            <span className="text-slate-400">بانتظار انضمام اللاعب الثاني...</span>
                          )}
                        </div>
                      </div>
                    </section>

                    {/* Room Match Config (editable by host) */}
                    <section className="space-y-2.5">
                      <h2 className="font-display text-xs font-bold text-slate-200">إعدادات المباراة</h2>
                      {isHost ? (
                        <>
                          <div className="grid grid-cols-2 gap-1.5">
                            {MAP_ORDER.map((id) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() => handleSelectMap(id)}
                                className={`rounded border px-2 py-1.5 text-right text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                                  id === 'earth' ? 'col-span-2' : ''
                                } ${
                                  roomCfg.mapId === id
                                    ? 'border-amber-400/70 bg-amber-500/18 text-amber-200'
                                    : 'border-white/10 bg-[#101927] text-slate-300 hover:border-white/25'
                                }`}
                              >
                                {MAPS[id].name}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-400">الموارد</span>
                            <div className="grid w-44 grid-cols-2 gap-1 rounded border border-white/10 bg-[#0d1624] p-0.5">
                              {([['standard', 'قياسية'], ['high', 'وفيرة']] as const).map(([v, lbl]) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => handleSelectResources(v)}
                                  className={`rounded py-1 text-[11px] font-semibold cursor-pointer ${
                                    roomCfg.startingResources === v ? 'bg-sky-500/22 text-sky-200' : 'text-slate-400'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="text-slate-400">عصر البداية</span>
                            <div className="grid w-44 grid-cols-2 gap-1 rounded border border-white/10 bg-[#0d1624] p-0.5">
                              {([[1, 'الصناعي'], [2, 'الرقمي']] as const).map(([v, lbl]) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => handleSelectEra(v)}
                                  className={`rounded py-1 text-[11px] font-semibold cursor-pointer ${
                                    roomCfg.startingEra === v ? 'bg-sky-500/22 text-sky-200' : 'text-slate-400'
                                  }`}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="space-y-1 text-xs text-slate-300">
                          <div className="flex justify-between">
                            <span className="text-slate-400">الخريطة</span>
                            <span className="font-semibold text-white">{MAPS[roomCfg.mapId].name}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">الموارد</span>
                            <span>{roomCfg.startingResources === 'high' ? 'وفيرة' : 'قياسية'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-400">عصر البداية</span>
                            <span>{roomCfg.startingEra === 2 ? 'العصر الرقمي' : 'العصر الصناعي'}</span>
                          </div>
                        </div>
                      )}
                    </section>

                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="flex w-full items-center justify-center gap-1.5 rounded-md border border-white/12 py-2 text-xs font-medium text-slate-300 hover:bg-white/6 hover:text-white cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{isHost ? 'إغلاق الغرفة' : 'مغادرة الغرفة'}</span>
                    </button>
                  </>
                )}
              </div>
            );
          })()}

          {tab === 'armory' && (
            <div className="space-y-4">
              {/* Three Eras */}
              <section>
                <h2 className="mb-2 font-display text-xs font-bold text-slate-200">العصور التقنية</h2>
                <div className="divide-y divide-white/8 border-y border-white/8">
                  {([1, 2, 3] as EraId[]).map((eraId) => {
                    const era = ERAS[eraId];
                    return (
                      <div key={eraId} className="py-2.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-xs font-bold text-amber-300">{era.name}</span>
                          {eraId > 1 && (
                            <span className="inline-flex items-center gap-1.5 text-[10px]">
                              <span className="font-num text-slate-300">{era.cost.steel}</span>
                              <span className="font-num text-amber-400">{era.cost.oil}</span>
                              <span className="font-num text-emerald-400">{era.cost.supplies}</span>
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{era.description}</p>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* All 8 Units */}
              <section>
                <h2 className="mb-2 font-display text-xs font-bold text-slate-200">الوحدات العسكرية</h2>
                <div className="divide-y divide-white/8 border-y border-white/8">
                  {UNIT_ORDER.map((ut) => {
                    const u = UNITS[ut];
                    return (
                      <div key={ut} className="flex items-start gap-3 py-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/10 bg-[#101a29] text-sky-300">
                          <UnitIcon kind={ut} className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-display text-xs font-bold text-white truncate">{u.name}</span>
                            <span className="text-[10px] text-amber-300/85 whitespace-nowrap shrink-0">
                              {ERAS[u.era].shortName}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{u.role}</p>
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300">
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <span>
                                صحة <strong className="font-num text-white">{u.hp}</strong>
                              </span>
                              <span className="text-slate-600">·</span>
                              {u.healAmount ? (
                                <span className="text-emerald-300">
                                  إسعاف <strong className="font-num text-emerald-200">+{u.healAmount}</strong>
                                </span>
                              ) : (
                                <span>
                                  هجوم <strong className="font-num text-white">{u.damage}</strong>
                                </span>
                              )}
                              <span className="text-slate-600">·</span>
                              <span>
                                درع <strong className="font-num text-white">{u.armor}</strong>
                              </span>
                              <span className="text-slate-600">·</span>
                              <span>
                                مدى <strong className="font-num text-white">{u.range}</strong>
                              </span>
                              <span className="text-slate-600">·</span>
                              <span>
                                سكان <strong className="font-num text-white">{u.pop}</strong>
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              {u.cost.steel > 0 && <span className="font-num text-slate-300">{u.cost.steel}</span>}
                              {u.cost.oil > 0 && <span className="font-num text-amber-400">{u.cost.oil}</span>}
                              {u.cost.supplies > 0 && <span className="font-num text-emerald-400">{u.cost.supplies}</span>}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-3">
              <div className="divide-y divide-white/8 border-y border-white/8">
                {CONTROLS_LIST.map(([keys, desc]) => (
                  <div key={keys} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <span className="text-slate-200">{desc}</span>
                    <span className="font-num text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
                      {keys}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                اجمع الفولاذ والنفط والتموين، ووازن الطاقة الكهربائية، وتطوّر من مركز القيادة لفتح الدبابات الثقيلة والمروحيات الهجومية وتدمير مركز قيادة العدو.
              </p>
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <footer className="border-t border-white/10 bg-[#070d16]/95 px-5 py-3.5">
          {tab === 'multiplayer' ? (
            mpRoom ? (
              mpRoom.role === 'host' ? (
                <button
                  type="button"
                  disabled={!mpRoom.guest}
                  onClick={onStartMultiplayer}
                  className="flex w-full items-center justify-center gap-2 rounded-md bg-amber-500 py-3 font-display text-base font-extrabold text-slate-950 shadow-lg transition-colors hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-slate-950" />
                  <span>{mpRoom.guest ? 'ابدأ المباراة الآن' : 'بانتظار اللاعب الثاني'}</span>
                </button>
              ) : (
                <div className="w-full rounded-md border border-white/12 bg-[#0f1826] py-3 text-center text-xs font-semibold text-slate-300">
                  بانتظار المضيف لبدء المباراة...
                </div>
              )
            ) : (
              <button
                type="button"
                onClick={() =>
                  onCreateRoom(playerName.trim(), {
                    mapId: config.mapId,
                    startingResources: config.startingResources,
                    startingEra: config.startingEra,
                  })
                }
                className="flex w-full items-center justify-center gap-2 rounded-md bg-amber-500 py-3 font-display text-base font-extrabold text-slate-950 shadow-lg transition-colors hover:bg-amber-400 cursor-pointer"
              >
                <Plus className="h-4 w-4 stroke-[2.5]" />
                <span>إنشاء غرفة جديدة</span>
              </button>
            )
          ) : (
            <>
              {(winsCount > 0 || bestTime !== null) && (
                <div className="mb-2 flex items-center justify-center gap-2 text-[11px] text-slate-400">
                  {winsCount > 0 && (
                    <span>
                      الانتصارات <strong className="font-num text-slate-200">{winsCount}</strong>
                    </span>
                  )}
                  {winsCount > 0 && bestTime !== null && <span className="text-slate-600" aria-hidden="true">·</span>}
                  {bestTime !== null && (
                    <span>
                      أسرع انتصار <strong className="font-num text-amber-300">{formatTime(bestTime)}</strong>
                    </span>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => onStart(config)}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-amber-500 py-3 font-display text-base font-extrabold text-slate-950 shadow-lg transition-colors hover:bg-amber-400 active:bg-amber-600 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                <span>ابدأ المعركة</span>
              </button>
            </>
          )}
        </footer>
      </aside>

      {/* Open Left 3D Panorama Vista Overlay (desktop/tablet) */}
      <div className="pointer-events-none relative z-10 hidden flex-1 flex-col justify-end p-7 md:flex">
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#050a11]/82 via-[#050a11]/30 to-transparent"
          aria-hidden="true"
        />
        <div className="relative flex items-end justify-between gap-6">
          <div className="max-w-lg">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="font-display text-3xl font-extrabold text-white drop-shadow">{selectedMap.name}</h2>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="text-xs font-semibold text-amber-300 drop-shadow">{selectedMap.biome}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-200/92 drop-shadow">
              {selectedMap.description}
            </p>
          </div>

          <div className="pointer-events-auto flex items-center gap-1 rounded-md border border-white/15 bg-[#09101a]/92 p-1 shrink-0">
            <Camera className="mx-1.5 h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            {ANGLES.map((a) => {
              const active = showcaseAngle === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onShowcaseAngle(a.id)}
                  className={`rounded px-2.5 py-1 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-500 font-bold text-slate-950'
                      : 'font-medium text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
