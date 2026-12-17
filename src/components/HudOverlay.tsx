import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  HelpCircle,
  Home,
  Lock,
  Pause,
  Play,
  Shield,
  Square,
  Swords,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
  Check,
  Hammer,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import {
  BUILDABLE_ORDER,
  BUILDINGS,
  ERAS,
  FACTION_COLORS,
  RESOURCE_LABELS,
  UNITS,
  UPGRADES,
  canAfford,
} from '../game/config';
import { MAPS } from '../game/maps';
import type { BuildingType, EraId, HudSnapshot, ResourceCost, UnitType, UpgradeType } from '../game/types';
import { UnitIcon } from './UnitIcon';

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

interface TooltipInfo {
  title: string;
  desc: string;
  cost?: ResourceCost;
  meta?: string;
}

interface HudOverlayProps {
  hud: HudSnapshot;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  minimapRef: (el: HTMLCanvasElement | null) => void;
  onMinimapPointer: (nx: number, ny: number, isRight: boolean) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onCycleSpeed: () => void;
  onSelectIdleEngineer: () => void;
  onSelectHq: () => void;
  onStartBuild: (type: BuildingType) => void;
  onCancelPlacement: () => void;
  onQueueUnit: (type: UnitType) => void;
  onQueueEra: () => void;
  onQueueUpgrade: (type: UpgradeType) => void;
  onCancelQueue: (index: number) => void;
  onFilterUnitType: (type: UnitType) => void;
  onToggleAttackMove: () => void;
  onStopUnits: () => void;
  onToggleStance: () => void;
  onRotateCamera: (delta: number) => void;
}

function CostInline({ cost, pool }: { cost: ResourceCost; pool: ResourceCost }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-[11px]">
      {cost.steel > 0 && (
        <span className={pool.steel >= cost.steel ? 'text-slate-300' : 'text-red-400'}>
          <span className="font-num font-semibold">{cost.steel}</span> فولاذ
        </span>
      )}
      {cost.oil > 0 && (
        <span className={pool.oil >= cost.oil ? 'text-amber-400' : 'text-red-400'}>
          <span className="font-num font-semibold">{cost.oil}</span> نفط
        </span>
      )}
      {cost.supplies > 0 && (
        <span className={pool.supplies >= cost.supplies ? 'text-emerald-400' : 'text-red-400'}>
          <span className="font-num font-semibold">{cost.supplies}</span> تموين
        </span>
      )}
    </span>
  );
}

export function HudOverlay({
  hud,
  dockCollapsed,
  onToggleDock,
  minimapRef,
  onMinimapPointer,
  onTogglePause,
  onToggleMute,
  onCycleSpeed,
  onSelectIdleEngineer,
  onSelectHq,
  onStartBuild,
  onCancelPlacement,
  onQueueUnit,
  onQueueEra,
  onQueueUpgrade,
  onCancelQueue,
  onFilterUnitType,
  onToggleAttackMove,
  onStopUnits,
  onToggleStance,
  onRotateCamera,
}: HudOverlayProps) {
  const [tooltip, setTooltip] = useState<TooltipInfo | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [forceBuildTab, setForceBuildTab] = useState(false);
  const mmDragging = useRef(false);

  const lowPower = hud.powerUsed > hud.powerProduced;
  const fullPop = hud.popUsed >= hud.popCap;

  // Determine what the command grid displays
  const selB = hud.selectedBuilding;
  const selBIsPlayer = selB?.faction === hud.localFaction;
  const selUnits = hud.selectedUnits;
  const selBId = selB?.id ?? null;
  const selUnitCount = selUnits.length;

  useEffect(() => {
    setForceBuildTab(false);
  }, [selBId, selUnitCount]);
  const selPlayerUnits = selUnits.filter((u) => u.faction === hud.localFaction);
  const hasEngineerSelected = selPlayerUnits.some((u) => u.type === 'engineer');
  const hasCombatSelected = selPlayerUnits.some((u) => UNITS[u.type].category !== 'worker');

  const canShowBuildingCommands = Boolean(selBIsPlayer && selB && selB.complete && !forceBuildTab);
  const canShowUnitCommands = selPlayerUnits.length > 0 && hasCombatSelected && !hasEngineerSelected && !forceBuildTab;

  // Group selected units by type for multi-selection panel
  const groupedUnits: Array<{ type: UnitType; count: number; avgHpRatio: number }> = [];
  if (selUnits.length > 1) {
    const map = new Map<UnitType, { count: number; sum: number }>();
    for (const u of selUnits) {
      const prev = map.get(u.type) ?? { count: 0, sum: 0 };
      prev.count++;
      prev.sum += u.hp / Math.max(1, u.maxHp);
      map.set(u.type, prev);
    }
    for (const [type, val] of map.entries()) {
      groupedUnits.push({ type, count: val.count, avgHpRatio: val.sum / val.count });
    }
  }

  const handleMinimapEvent = (e: React.PointerEvent<HTMLCanvasElement>, isRight: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    onMinimapPointer(nx, ny, isRight);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between game-surface">
      {/* Slim Top Resource & Match Bar (no backdrop-blur over WebGL) */}
      <header className="pointer-events-auto flex h-12 w-full items-center justify-between gap-4 border-b border-white/12 bg-[#0c131d]/95 px-4 text-sm">
        {/* Right zone (RTL): Live resources separated by hairlines */}
        <div className="flex items-center gap-4 overflow-x-auto tactical-scroll">
          <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0" title="الفولاذ">
            <UnitIcon kind="steel" className="w-4 h-4 text-slate-300" />
            <span className="text-xs text-slate-400">فولاذ</span>
            <span className="font-num text-sm font-semibold text-slate-100">{hud.resources.steel}</span>
            {hud.incomePerSec.steel > 0 && (
              <span className="font-num text-[11px] text-slate-400">+{Math.round(hud.incomePerSec.steel)}</span>
            )}
          </div>

          <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0" title="النفط">
            <UnitIcon kind="oil" className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-slate-400">نفط</span>
            <span className="font-num text-sm font-semibold text-amber-300">{hud.resources.oil}</span>
            {hud.incomePerSec.oil > 0 && (
              <span className="font-num text-[11px] text-amber-400/75">+{Math.round(hud.incomePerSec.oil)}</span>
            )}
          </div>

          <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0" title="التموين">
            <UnitIcon kind="supplies" className="w-4 h-4 text-emerald-400" />
            <span className="text-xs text-slate-400">تموين</span>
            <span className="font-num text-sm font-semibold text-emerald-300">{hud.resources.supplies}</span>
            {hud.incomePerSec.supplies > 0 && (
              <span className="font-num text-[11px] text-emerald-400/75">+{Math.round(hud.incomePerSec.supplies)}</span>
            )}
          </div>

          <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

          <div
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0"
            title={lowPower ? 'نقص في الطاقة! ابنِ محطة طاقة لتسريع الإنتاج' : 'الطاقة الكهربائية'}
          >
            <Zap className={`w-4 h-4 ${lowPower ? 'text-red-400' : 'text-sky-400'}`} />
            <span className="text-xs text-slate-400">طاقة</span>
            <span className={`font-num text-sm font-semibold ${lowPower ? 'text-red-400' : 'text-sky-300'}`}>
              {hud.powerUsed}/{hud.powerProduced}
            </span>
          </div>

          <span className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

          <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0" title="السكان والقوات">
            <Users className={`w-4 h-4 ${fullPop ? 'text-amber-400' : 'text-slate-300'}`} />
            <span className="text-xs text-slate-400">سكان</span>
            <span className={`font-num text-sm font-semibold ${fullPop ? 'text-amber-300' : 'text-slate-100'}`}>
              {hud.popUsed}/{hud.popCap}
            </span>
          </div>
        </div>

        {/* Center zone: Era & match timer as unboxed metadata */}
        <div className="hidden lg:flex items-center gap-2.5 text-xs text-slate-300 whitespace-nowrap shrink-0">
          <span className="font-display font-bold text-amber-300 text-sm">{ERAS[hud.era].name}</span>
          <span className="hidden xl:inline text-slate-500" aria-hidden="true">·</span>
          {hud.netMode !== 'single' ? (
            <span className={hud.localFaction === 'player' ? 'font-semibold text-sky-300' : 'font-semibold text-red-300'}>
              ضد {hud.opponentName ?? 'الخصم'}
              {hud.roomCode ? <span className="font-num text-slate-400"> ({hud.roomCode})</span> : null}
            </span>
          ) : (
            <span className="hidden xl:inline text-slate-300">{MAPS[hud.mapId].name}</span>
          )}
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="font-num text-slate-200">{formatTime(hud.elapsed)}</span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-slate-400">{hud.netMode !== 'single' ? 'قيادة الخصم' : 'قيادة العدو'}</span>
          <div className="h-2 w-20 bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-200 ${hud.localFaction === 'enemy' ? 'bg-sky-500' : 'bg-red-500'}`}
              style={{ width: `${Math.round(hud.enemyHqHpRatio * 100)}%` }}
            />
          </div>
        </div>

        {/* Left zone: Functional quick controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSelectIdleEngineer}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.idleEngineers > 0
                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40 hover:bg-amber-500/30'
                : 'text-slate-300 hover:bg-white/8'
            }`}
            title="تحديد مهندس متاح (Tab)"
          >
            <Hammer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">مهندس</span>
            <span className="font-num">{hud.idleEngineers}</span>
          </button>

          <button
            type="button"
            onClick={onSelectHq}
            className="flex items-center gap-1 rounded px-2 py-1.5 text-xs text-slate-300 hover:bg-white/8 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="الانتقال إلى مركز القيادة (Space)"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">القيادة</span>
          </button>

          {hud.netMode === 'single' && (
            <button
              type="button"
              onClick={onCycleSpeed}
              className="rounded px-2 py-1.5 font-num text-xs font-semibold text-slate-200 hover:bg-white/8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="تغيير سرعة اللعبة"
            >
              {hud.gameSpeed}x
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            className="rounded p-1.5 text-slate-300 hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
            title={hud.muted ? 'تشغيل الصوت' : 'كتم الصوت'}
            aria-label={hud.muted ? 'تشغيل الصوت' : 'كتم الصوت'}
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            className={`rounded p-1.5 transition-colors cursor-pointer ${
              showHelp ? 'bg-amber-500/20 text-amber-300' : 'text-slate-300 hover:bg-white/8 hover:text-white'
            }`}
            title="دليل التحكم"
            aria-label="دليل التحكم"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            className="rounded p-1.5 text-slate-300 hover:bg-white/8 hover:text-white transition-colors cursor-pointer"
            title="إيقاف مؤقت (P)"
            aria-label="إيقاف مؤقت"
          >
            {hud.phase === 'paused' ? <Play className="w-4 h-4 text-amber-300" /> : <Pause className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Transient Event Toast & Active Mode Banner (top-center) */}
      <div className="pointer-events-none flex flex-col items-center gap-2 pt-2.5 px-4">
        {hud.netMode !== 'single' && hud.opponentConnected === false && (
          <div className="rounded border border-amber-400/50 bg-[#1f160d]/95 px-4 py-1.5 text-xs font-medium text-amber-200">
            انقطع اتصال {hud.opponentName ?? 'الخصم'} — بانتظار إعادة الاتصال...
          </div>
        )}
        {hud.placingBuilding && (
          <div className="pointer-events-auto flex items-center gap-3 rounded border border-amber-400/45 bg-[#0f1724]/95 px-4 py-1.5 text-xs text-amber-200">
            <span>اختر موقع بناء {BUILDINGS[hud.placingBuilding].name} (انقر باليسار للوضع · باليمين للإلغاء)</span>
            <button
              type="button"
              onClick={onCancelPlacement}
              className="rounded bg-white/10 px-2 py-0.5 text-slate-100 hover:bg-white/20 cursor-pointer whitespace-nowrap shrink-0"
            >
              إلغاء
            </button>
          </div>
        )}
        {hud.attackMoveMode && (
          <div className="rounded border border-red-400/45 bg-[#1a1014]/95 px-4 py-1.5 text-xs text-red-200">
            وضع الهجوم المتحرك — انقر على الهدف أو الموقع (باليمين للإلغاء)
          </div>
        )}
        {hud.toast && (
          <div
            key={hud.toast.id}
            className={`rounded border px-4 py-1.5 text-xs font-medium ${
              hud.toast.tone === 'warn'
                ? 'border-red-400/40 bg-[#1e1216]/95 text-red-200'
                : hud.toast.tone === 'success'
                  ? 'border-emerald-400/40 bg-[#0e1c16]/95 text-emerald-200'
                  : 'border-white/15 bg-[#0e1622]/95 text-slate-200'
            }`}
          >
            {hud.toast.text}
          </div>
        )}
      </div>

      {/* Controls Help Dialog (only when user clicks ? icon) */}
      {showHelp && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-lg rounded-lg border border-white/15 bg-[#101826] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-lg font-bold text-white">دليل التحكم واللعب</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-2.5 text-xs text-slate-300">
              {[
                ['WASD أو الأسهم', 'تحريك الكاميرا في ساحة المعركة'],
                ['عجلة الفأرة', 'تقريب وإبعاد الكاميرا'],
                ['الزر الأوسط أو Alt + سحب', 'تدوير زاوية الكاميرا (أو [ و ])'],
                ['نقر يسار / سحب مربع', 'تحديد وحدة أو مبنى أو مجموعة قوات'],
                ['نقر مزدوج على وحدة', 'تحديد جميع الوحدات المشابهة على الشاشة'],
                ['نقر يمين', 'تحريك · هجوم · جمع موارد · إسعاف الجرحى'],
                ['F ثم نقر يسار', 'هجوم متحرك (الاشتباك مع أي عدو في الطريق)'],
                ['X', 'إيقاف الوحدات المحددة'],
                ['Tab / Space', 'تحديد مهندس متاح / العودة لمركز القيادة'],
                ['Ctrl + 1–3 ثم 1–3', 'حفظ واستدعاء مجموعات القتال السريعة'],
                ['H', 'إخفاء أو إظهار شريط الأوامر السفلي'],
                ['Esc', 'إلغاء البناء أو التحديد أو فتح قائمة الإيقاف'],
              ].map(([k, desc]) => (
                <div key={k} className="flex items-center justify-between gap-4 border-b border-white/5 pb-1.5">
                  <span className="text-slate-200">{desc}</span>
                  <span className="font-num text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">{k}</span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              الهدف: اجمع الفولاذ والنفط والتموين، ابنِ المساكن ومحطات الطاقة والثكنات والمصانع، تطوّر من مركز القيادة حتى العصر المستقبلي، ودمّر مركز قيادة العدو لتحقيق النصر.
            </p>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="rounded bg-amber-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Command Dock */}
      <div className="pointer-events-none flex w-full flex-col items-center pb-2.5 px-2">
        {/* Collapse / Expand tab attached to top edge of dock */}
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto flex items-center gap-1.5 rounded-t border border-b-0 border-white/14 bg-[#0d1520]/95 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          title="إخفاء أو إظهار الشريط (H)"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'إظهار الأوامر' : 'إخفاء'}</span>
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[1180px] rounded-md border border-white/14 bg-[#0c131d]/96 shadow-2xl overflow-hidden">
            {/* Inline hover tooltip bar */}
            {tooltip && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#121c2a] px-3.5 py-1.5 text-xs">
                <div className="flex items-center gap-2 text-slate-200">
                  <span className="font-display font-bold text-white">{tooltip.title}</span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="text-slate-300">{tooltip.desc}</span>
                </div>
                <div className="flex items-center gap-3">
                  {tooltip.meta && <span className="text-[11px] text-amber-300">{tooltip.meta}</span>}
                  {tooltip.cost && <CostInline cost={tooltip.cost} pool={hud.resources} />}
                </div>
              </div>
            )}

            <div className="flex flex-col md:flex-row items-stretch">
              {/* Zone 1 (Right in RTL): Command / Build Grid */}
              <div className="flex-1 min-w-0 p-2.5 md:border-l border-white/10">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setForceBuildTab(false)}
                      className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !forceBuildTab ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {canShowBuildingCommands && selB
                        ? BUILDINGS[selB.type].shortName
                        : canShowUnitCommands
                          ? 'أوامر القوات'
                          : 'البناء'}
                    </button>
                    {(selBIsPlayer || canShowUnitCommands) && (
                      <button
                        type="button"
                        onClick={() => setForceBuildTab(true)}
                        className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          forceBuildTab ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        تشييد مبنى
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {canShowBuildingCommands ? 'انقر يميناً لتحديد نقطة التجمع' : 'Shift للبناء المتعدد'}
                  </span>
                </div>

                {/* Building Training / Era / Research Grid */}
                {canShowBuildingCommands && selB ? (
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {BUILDINGS[selB.type].canTrain?.map((ut) => {
                      const uDef = UNITS[ut];
                      const locked = hud.era < uDef.era;
                      const affordable = canAfford(hud.resources, uDef.cost) && hud.popUsed + uDef.pop <= hud.popCap;
                      return (
                        <button
                          key={ut}
                          type="button"
                          onClick={() => onQueueUnit(ut)}
                          onMouseEnter={() =>
                            setTooltip({
                              title: uDef.name,
                              desc: uDef.role,
                              cost: uDef.cost,
                              meta: `سكان ${uDef.pop} · صحة ${uDef.hp} · ${
                                uDef.healAmount ? `إسعاف +${uDef.healAmount}` : `هجوم ${uDef.damage}`
                              }${locked ? ` · يتطلب ${ERAS[uDef.era].name}` : ''}`,
                            })
                          }
                          onMouseLeave={() => setTooltip(null)}
                          className={`group relative flex flex-col items-center justify-center gap-1 rounded border p-2 text-center transition-colors cursor-pointer ${
                            locked
                              ? 'border-white/8 bg-[#101722] text-slate-500'
                              : affordable
                                ? 'border-white/14 bg-[#141f2f] text-slate-100 hover:border-amber-400/60 hover:bg-[#1a283d]'
                                : 'border-white/10 bg-[#121a26] text-slate-400'
                          }`}
                        >
                          <span className="absolute top-1 left-1.5 font-num text-[10px] text-slate-500">{uDef.hotkey}</span>
                          {locked ? (
                            <Lock className="w-5 h-5 text-slate-500" />
                          ) : (
                            <UnitIcon kind={ut} className="w-6 h-6 text-sky-300" />
                          )}
                          <span className="text-[11px] font-semibold leading-tight whitespace-nowrap truncate max-w-full">
                            {uDef.shortName}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] whitespace-nowrap">
                            {uDef.cost.steel > 0 && <span className="font-num text-slate-300">{uDef.cost.steel}</span>}
                            {uDef.cost.oil > 0 && <span className="font-num text-amber-400">{uDef.cost.oil}</span>}
                            {uDef.cost.supplies > 0 && <span className="font-num text-emerald-400">{uDef.cost.supplies}</span>}
                          </span>
                        </button>
                      );
                    })}

                    {/* Era Advance button inside HQ */}
                    {selB.type === 'hq' && hud.era < 3 && (() => {
                      const nextEra = (hud.era + 1) as EraId;
                      const eDef = ERAS[nextEra];
                      const affordable = canAfford(hud.resources, eDef.cost) && !hud.eraAdvancing;
                      return (
                        <button
                          type="button"
                          onClick={onQueueEra}
                          onMouseEnter={() =>
                            setTooltip({
                              title: `التطور إلى ${eDef.name}`,
                              desc: eDef.description,
                              cost: eDef.cost,
                              meta: hud.eraAdvancing ? 'جارٍ التطور...' : `المدة ${eDef.researchTime}ث`,
                            })
                          }
                          onMouseLeave={() => setTooltip(null)}
                          className={`relative flex flex-col items-center justify-center gap-1 rounded border p-2 text-center transition-colors cursor-pointer ${
                            hud.eraAdvancing
                              ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                              : affordable
                                ? 'border-amber-400/50 bg-amber-500/18 text-amber-200 hover:bg-amber-500/28'
                                : 'border-white/10 bg-[#121a26] text-slate-400'
                          }`}
                        >
                          <UnitIcon kind="era" className="w-6 h-6 text-amber-300" />
                          <span className="text-[11px] font-bold leading-tight whitespace-nowrap">
                            {hud.eraAdvancing ? 'جارٍ التطور' : eDef.name}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] whitespace-nowrap">
                            <span className="font-num text-slate-200">{eDef.cost.steel}</span>
                            <span className="font-num text-amber-300">{eDef.cost.oil}</span>
                            <span className="font-num text-emerald-300">{eDef.cost.supplies}</span>
                          </span>
                        </button>
                      );
                    })()}

                    {/* Upgrades inside Tech Lab */}
                    {BUILDINGS[selB.type].canResearch?.map((up) => {
                      const upDef = UPGRADES[up];
                      const done = hud.upgrades[up];
                      const busy = hud.upgradesResearching[up];
                      const affordable = !done && !busy && canAfford(hud.resources, upDef.cost);
                      return (
                        <button
                          key={up}
                          type="button"
                          onClick={() => onQueueUpgrade(up)}
                          onMouseEnter={() =>
                            setTooltip({
                              title: upDef.name,
                              desc: upDef.description,
                              cost: done ? undefined : upDef.cost,
                              meta: done ? 'مكتمل' : busy ? 'قيد البحث' : `المدة ${upDef.researchTime}ث`,
                            })
                          }
                          onMouseLeave={() => setTooltip(null)}
                          className={`relative flex flex-col items-center justify-center gap-1 rounded border p-2 text-center transition-colors cursor-pointer ${
                            done
                              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
                              : busy
                                ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                                : affordable
                                  ? 'border-white/14 bg-[#141f2f] text-slate-100 hover:border-amber-400/60'
                                  : 'border-white/10 bg-[#121a26] text-slate-400'
                          }`}
                        >
                          {done ? <Check className="w-6 h-6" /> : <UnitIcon kind={up} className="w-6 h-6 text-amber-300" />}
                          <span className="text-[11px] font-semibold leading-tight whitespace-nowrap">{upDef.shortName}</span>
                          <span className="inline-flex items-center gap-1 text-[10px] whitespace-nowrap">
                            {done ? (
                              <span className="text-emerald-300">مُفعّل</span>
                            ) : (
                              <>
                                <span className="font-num text-slate-300">{upDef.cost.steel}</span>
                                <span className="font-num text-amber-400">{upDef.cost.oil}</span>
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}

                    {/* Quick build button when non-producing building (like turret/power) is selected */}
                    {!BUILDINGS[selB.type].canTrain && !BUILDINGS[selB.type].canResearch && (
                      <div className="col-span-full flex items-center justify-between px-2 py-4 text-xs text-slate-400">
                        <span>{BUILDINGS[selB.type].description}</span>
                        <button
                          type="button"
                          onClick={() => setForceBuildTab(true)}
                          className="rounded border border-white/15 bg-[#152132] px-3 py-1.5 text-slate-100 hover:border-amber-400/50 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          تشييد مبنى جديد
                        </button>
                      </div>
                    )}
                  </div>
                ) : canShowUnitCommands ? (
                  /* Combat Unit Command Grid */
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={onToggleAttackMove}
                      onMouseEnter={() =>
                        setTooltip({
                          title: 'هجوم متحرك (F)',
                          desc: 'تتقدم القوات إلى الموقع المحدد وتشتبك تلقائياً مع أي عدو في طريقها.',
                        })
                      }
                      onMouseLeave={() => setTooltip(null)}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded border p-3 text-xs font-semibold transition-colors cursor-pointer ${
                        hud.attackMoveMode
                          ? 'border-red-400 bg-red-500/20 text-red-200'
                          : 'border-white/14 bg-[#141f2f] text-slate-100 hover:border-red-400/60'
                      }`}
                    >
                      <Crosshair className="w-5 h-5 text-red-400" />
                      <span className="whitespace-nowrap">هجوم متحرك</span>
                      <span className="font-num text-[10px] text-slate-400">F</span>
                    </button>

                    <button
                      type="button"
                      onClick={onStopUnits}
                      onMouseEnter={() =>
                        setTooltip({ title: 'إيقاف (X)', desc: 'إلغاء الأمر الحالي وإبقاء الوحدات في موقعها.' })
                      }
                      onMouseLeave={() => setTooltip(null)}
                      className="flex flex-col items-center justify-center gap-1.5 rounded border border-white/14 bg-[#141f2f] p-3 text-xs font-semibold text-slate-100 hover:border-amber-400/60 transition-colors cursor-pointer"
                    >
                      <Square className="w-5 h-5 text-slate-300" />
                      <span className="whitespace-nowrap">إيقاف</span>
                      <span className="font-num text-[10px] text-slate-400">X</span>
                    </button>

                    <button
                      type="button"
                      onClick={onToggleStance}
                      onMouseEnter={() =>
                        setTooltip({
                          title: 'تبديل وضعية القتال',
                          desc: 'هجومي: يطارد الأعداء القريبين · دفاعي: يطلق النار دون مغادرة موقعه.',
                        })
                      }
                      onMouseLeave={() => setTooltip(null)}
                      className="flex flex-col items-center justify-center gap-1.5 rounded border border-white/14 bg-[#141f2f] p-3 text-xs font-semibold text-slate-100 hover:border-amber-400/60 transition-colors cursor-pointer"
                    >
                      {selPlayerUnits[0]?.stance === 'defensive' ? (
                        <Shield className="w-5 h-5 text-sky-400" />
                      ) : (
                        <Swords className="w-5 h-5 text-amber-400" />
                      )}
                      <span className="whitespace-nowrap">
                        {selPlayerUnits[0]?.stance === 'defensive' ? 'وضعية: دفاعي' : 'وضعية: هجومي'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onSelectHq}
                      className="flex flex-col items-center justify-center gap-1.5 rounded border border-white/14 bg-[#141f2f] p-3 text-xs font-semibold text-slate-100 hover:border-amber-400/60 transition-colors cursor-pointer"
                    >
                      <Home className="w-5 h-5 text-slate-300" />
                      <span className="whitespace-nowrap">مركز القيادة</span>
                      <span className="font-num text-[10px] text-slate-400">Space</span>
                    </button>
                  </div>
                ) : (
                  /* Universal Building Construction Grid (7x2 on desktop, 5 cols compact) */
                  <div className="grid grid-cols-5 lg:grid-cols-7 gap-1.5">
                    {BUILDABLE_ORDER.map((bt) => {
                      const bDef = BUILDINGS[bt];
                      const locked = hud.era < bDef.era;
                      const affordable = canAfford(hud.resources, bDef.cost);
                      const active = hud.placingBuilding === bt;
                      return (
                        <button
                          key={bt}
                          type="button"
                          onClick={() => onStartBuild(bt)}
                          onMouseEnter={() =>
                            setTooltip({
                              title: bDef.name,
                              desc: bDef.description,
                              cost: bDef.cost,
                              meta: `${bDef.powerDelta >= 0 ? `+${bDef.powerDelta}` : bDef.powerDelta} طاقة${
                                bDef.popBonus > 0 ? ` · +${bDef.popBonus} سكان` : ''
                              }${bDef.healAmount ? ` · يعالج ${bDef.healAmount}/ث` : ''}${
                                bDef.damageAuraMult ? ` · هجوم +${Math.round(bDef.damageAuraMult * 100)}%` : ''
                              }${locked ? ` · يتطلب ${ERAS[bDef.era].name}` : ''}`,
                            })
                          }
                          onMouseLeave={() => setTooltip(null)}
                          className={`relative flex flex-col items-center justify-center gap-0.5 rounded border px-1.5 py-1.5 text-center transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-400 bg-amber-500/22 text-amber-100'
                              : locked
                                ? 'border-white/6 bg-[#0f1621] text-slate-500'
                                : affordable
                                  ? 'border-white/12 bg-[#141f2f] text-slate-100 hover:border-amber-400/60 hover:bg-[#1a283d]'
                                  : 'border-white/8 bg-[#111824] text-slate-400'
                          }`}
                        >
                          <span className="absolute top-0.5 left-1 font-num text-[9px] text-slate-500">{bDef.hotkey}</span>
                          {locked ? (
                            <span className="flex items-center gap-0.5 text-[10px] text-slate-500 h-5">
                              <Lock className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <UnitIcon kind={bt} className="w-5 h-5 text-slate-200" />
                          )}
                          <span className="text-[11px] font-semibold leading-tight whitespace-nowrap truncate max-w-full">
                            {bDef.shortName}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[9px] whitespace-nowrap">
                            {bDef.cost.steel > 0 && <span className="font-num text-slate-300">{bDef.cost.steel}</span>}
                            {bDef.cost.oil > 0 && <span className="font-num text-amber-400">{bDef.cost.oil}</span>}
                            {bDef.cost.supplies > 0 && <span className="font-num text-emerald-400">{bDef.cost.supplies}</span>}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Zone 2 (Center): Selection Inspector & Active Queue */}
              <div className="w-full md:w-[270px] shrink-0 p-3 flex flex-col justify-between border-t md:border-t-0 md:border-l border-white/10">
                {selB ? (
                  <>
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded border ${
                              selBIsPlayer
                                ? 'border-sky-500/35 bg-sky-500/12 text-sky-300'
                                : 'border-red-500/35 bg-red-500/12 text-red-300'
                            }`}
                          >
                            <UnitIcon kind={selB.type} className="w-6 h-6" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-display text-sm font-bold text-white truncate">
                              {BUILDINGS[selB.type].name}
                            </h3>
                            <p className="text-[11px] text-slate-400">
                              {FACTION_COLORS[selB.faction].name}
                              {!selB.complete ? ` · بناء ${Math.round(selB.buildProgress * 100)}%` : ''}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* HP Bar */}
                      <div className="mt-2.5">
                        <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                          <span>المتانة</span>
                          <span className="font-num">
                            {selB.hp} / {selB.maxHp}
                          </span>
                        </div>
                        <div className="h-2 w-full bg-slate-800 overflow-hidden rounded-xs">
                          <div
                            className={`h-full ${selBIsPlayer ? 'bg-emerald-500' : 'bg-red-500'}`}
                            style={{ width: `${Math.round((selB.hp / Math.max(1, selB.maxHp)) * 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Active Queue */}
                      {selBIsPlayer && selB.queue.length > 0 && (
                        <div className="mt-2.5">
                          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                            <span>
                              {selB.queue[0].kind === 'unit'
                                ? UNITS[selB.queue[0].id as UnitType].name
                                : selB.queue[0].kind === 'era'
                                  ? ERAS[selB.queue[0].id as EraId].name
                                  : UPGRADES[selB.queue[0].id as UpgradeType].name}
                            </span>
                            <span className="font-num text-amber-300">
                              {Math.round(((selB.queue[0].total - selB.queue[0].remaining) / selB.queue[0].total) * 100)}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-amber-400"
                              style={{
                                width: `${Math.round(
                                  ((selB.queue[0].total - selB.queue[0].remaining) / selB.queue[0].total) * 100,
                                )}%`,
                              }}
                            />
                          </div>
                          <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                            {selB.queue.map((item, idx) => (
                              <button
                                key={`${item.kind}-${item.id}-${idx}`}
                                type="button"
                                onClick={() => onCancelQueue(idx)}
                                title="انقر لإلغاء واسترداد الموارد"
                                className="flex h-7 w-7 items-center justify-center rounded border border-white/15 bg-[#162233] text-slate-200 hover:border-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <UnitIcon
                                  kind={item.kind === 'era' ? 'era' : (item.id as UnitType | UpgradeType)}
                                  className="w-4 h-4"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                ) : selUnits.length === 1 ? (
                  (() => {
                    const u = selUnits[0];
                    const def = UNITS[u.type];
                    const friendly = u.faction === hud.localFaction;
                    return (
                      <div>
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded border ${
                              friendly
                                ? 'border-sky-500/35 bg-sky-500/12 text-sky-300'
                                : 'border-red-500/35 bg-red-500/12 text-red-300'
                            }`}
                          >
                            <UnitIcon kind={u.type} className="w-6 h-6" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-display text-sm font-bold text-white truncate">{def.name}</h3>
                            <p className="text-[11px] text-slate-400">
                              {u.stateLabel}
                              {u.carrying ? ` · يحمل ${u.carrying.amount} ${RESOURCE_LABELS[u.carrying.type].name}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="mt-2.5">
                          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                            <span>الصحة</span>
                            <span className="font-num">
                              {u.hp} / {u.maxHp}
                            </span>
                          </div>
                          <div className="h-2 w-full bg-slate-800 overflow-hidden rounded-xs">
                            <div
                              className={`h-full ${friendly ? 'bg-emerald-500' : 'bg-red-500'}`}
                              style={{ width: `${Math.round((u.hp / Math.max(1, u.maxHp)) * 100)}%` }}
                            />
                          </div>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                          {def.healAmount ? (
                            <span className="text-emerald-300">
                              إسعاف <strong className="font-num text-emerald-200">+{def.healAmount}</strong>
                            </span>
                          ) : (
                            <span>هجوم <strong className="font-num text-white">{def.damage}</strong></span>
                          )}
                          <span className="text-slate-600">·</span>
                          <span>درع <strong className="font-num text-white">{def.armor}</strong></span>
                          <span className="text-slate-600">·</span>
                          <span>مدى <strong className="font-num text-white">{def.range}</strong></span>
                        </div>
                      </div>
                    );
                  })()
                ) : selUnits.length > 1 ? (
                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-display font-bold text-white">تشكيل محدد</span>
                      <span className="font-num text-slate-400">{selUnits.length} وحدة</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {groupedUnits.map((g) => (
                        <button
                          key={g.type}
                          type="button"
                          onClick={() => onFilterUnitType(g.type)}
                          title={`تحديد ${UNITS[g.type].name} فقط`}
                          className="flex flex-col items-center gap-0.5 rounded border border-white/12 bg-[#141f2f] p-1.5 hover:border-amber-400/60 cursor-pointer"
                        >
                          <UnitIcon kind={g.type} className="w-5 h-5 text-sky-300" />
                          <span className="font-num text-[10px] font-bold text-white">{g.count}</span>
                          <div className="h-1 w-full bg-slate-800">
                            <div className="h-full bg-emerald-500" style={{ width: `${Math.round(g.avgHpRatio * 100)}%` }} />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : hud.selectedResource ? (
                  <div>
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded border border-white/15 bg-[#152030]">
                        <UnitIcon kind={hud.selectedResource.type} className="w-6 h-6 text-amber-300" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-bold text-white">
                          {RESOURCE_LABELS[hud.selectedResource.type].nodeName}
                        </h3>
                        <p className="text-[11px] text-slate-400">أرسل مهندساً بالنقر الأيمن للجمع</p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                        <span>المتبقي</span>
                        <span className="font-num">
                          {hud.selectedResource.remaining} / {hud.selectedResource.maxAmount}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.round((hud.selectedResource.remaining / hud.selectedResource.maxAmount) * 100)}%`,
                            backgroundColor: RESOURCE_LABELS[hud.selectedResource.type].color,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full flex-col justify-center gap-1.5 text-xs">
                    <h3 className="font-display text-sm font-bold text-white">مركز العمليات</h3>
                    <p className="text-slate-400 leading-relaxed">
                      اسحب لتحديد الوحدات، وانقر باليمين للتحريك أو الهجوم أو جمع الموارد.
                    </p>
                    <p className="text-[11px] text-amber-300/90 mt-1">
                      {hud.localFaction === 'enemy'
                        ? 'الهدف: استكشف الخريطة ودمّر مركز قيادة الخصم.'
                        : `الهدف: دمّر مركز قيادة العدو في ${MAPS[hud.mapId].objectiveDir}.`}
                    </p>
                  </div>
                )}

                {/* Quick active upgrades summary */}
                {(hud.upgrades.weapons || hud.upgrades.armor || hud.upgrades.economy) && (
                  <div className="mt-2 pt-1.5 border-t border-white/8 flex items-center gap-2 text-[10px] text-emerald-300">
                    {hud.upgrades.weapons && <span>أسلحة+</span>}
                    {hud.upgrades.armor && <span>دروع+</span>}
                    {hud.upgrades.economy && <span>إنتاج+</span>}
                  </div>
                )}
              </div>

              {/* Zone 3 (Left in RTL): Interactive Tactical Minimap */}
              <div className="relative flex items-center justify-center bg-[#090f17] p-2 shrink-0">
                <canvas
                  ref={minimapRef}
                  width={156}
                  height={156}
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    if (e.button === 2) {
                      handleMinimapEvent(e, true);
                    } else if (e.button === 0) {
                      mmDragging.current = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      handleMinimapEvent(e, false);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (mmDragging.current) handleMinimapEvent(e, false);
                  }}
                  onPointerUp={(e) => {
                    if (mmDragging.current) {
                      mmDragging.current = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  className="h-[148px] w-[148px] cursor-crosshair rounded-xs border border-white/15 block"
                />
                <span className="pointer-events-none absolute top-3 right-3 bg-[#090f17]/82 px-1.5 py-0.5 text-[10px] text-slate-200">
                  استكشاف <strong className="font-num text-amber-300">{hud.exploredPercent}%</strong>
                </span>
                <div className="absolute bottom-3 left-3 flex gap-1">
                  <button
                    type="button"
                    onClick={() => onRotateCamera(-0.45)}
                    className="rounded bg-[#0c131d]/90 p-1 text-slate-300 hover:text-white border border-white/15 cursor-pointer"
                    title="تدوير الكاميرا يساراً"
                    aria-label="تدوير الكاميرا يساراً"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRotateCamera(0.45)}
                    className="rounded bg-[#0c131d]/90 p-1 text-slate-300 hover:text-white border border-white/15 cursor-pointer"
                    title="تدوير الكاميرا يميناً"
                    aria-label="تدوير الكاميرا يميناً"
                  >
                    <RotateCw className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
