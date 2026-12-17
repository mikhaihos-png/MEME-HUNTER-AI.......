import { ERAS } from '../game/config';
import { MAPS } from '../game/maps';
import type { HudSnapshot } from '../game/types';
import { formatTime } from './HudOverlay';

interface EndScreenProps {
  hud: HudSnapshot;
  isNewRecord: boolean;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export function EndScreen({ hud, isNewRecord, onResume, onRestart, onReturnTitle }: EndScreenProps) {
  const isMp = hud.netMode !== 'single';

  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-sm rounded-lg border border-white/15 bg-[#0f1724] p-7 text-center shadow-2xl">
          <h2 className="font-display text-2xl font-extrabold text-white">
            {isMp ? 'القائمة (المباراة مستمرة)' : 'اللعبة متوقفة مؤقتاً'}
          </h2>
          <p className="mt-2 text-xs text-slate-400">
            {MAPS[hud.mapId].name} · {ERAS[hud.era].name} · <span className="font-num">{formatTime(hud.elapsed)}</span>
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full rounded-md bg-amber-500 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              {isMp ? 'العودة إلى المعركة' : 'استئناف المعركة'}
            </button>
            {!isMp && (
              <button
                type="button"
                onClick={onRestart}
                className="w-full rounded-md border border-white/15 bg-[#162132] py-2.5 text-sm font-semibold text-slate-100 hover:bg-[#1c2a40] transition-colors cursor-pointer"
              >
                إعادة المعركة
              </button>
            )}
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full rounded-md border border-white/10 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/6 hover:text-white transition-colors cursor-pointer"
            >
              {isMp ? 'مغادرة المباراة' : 'القائمة الرئيسية'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const victory = hud.phase === 'victory';
  const rows: Array<[string, string, boolean]> = [
    ['ساحة المعركة', MAPS[hud.mapId].name, false],
    ...(isMp ? ([['الخصم', hud.opponentName ?? 'الخصم', false]] as Array<[string, string, boolean]>) : []),
    ['مدة المعركة', formatTime(hud.elapsed), true],
    ['العصر الذي بلغته', ERAS[hud.era].name, false],
    ['نسبة الاستكشاف', `${hud.exploredPercent}%`, true],
    ['الوحدات المدرّبة', String(hud.stats.unitsTrained), true],
    ['أهداف الخصم المدمّرة', String(hud.stats.enemiesDestroyed), true],
    ['المنشآت المبنّية', String(hud.stats.buildingsBuilt), true],
    ['إجمالي الموارد المجموعة', String(hud.stats.resourcesGathered), true],
  ];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 p-4">
      <div className="w-full max-w-md rounded-lg border border-white/15 bg-[#0f1724] p-7 shadow-2xl">
        <div className="text-center">
          <p className={`text-xs font-semibold ${victory ? 'text-emerald-400' : 'text-red-400'}`}>
            {victory
              ? !isMp && isNewRecord
                ? 'رقم قياسي جديد!'
                : 'تم تدمير مركز قيادة الخصم'
              : 'تم تدمير مركز قيادتك'}
          </p>
          <h2 className="mt-1.5 font-display text-3xl font-extrabold text-white">
            {victory ? 'انتصار حاسم' : 'انتهت المعركة'}
          </h2>
        </div>

        <div className="mt-6 space-y-2.5 border-y border-white/10 py-4 text-sm">
          {rows.map(([label, val, isNum]) => (
            <div key={label} className="flex items-center justify-between gap-4">
              <span className="text-slate-400 text-xs">{label}</span>
              <span className={`${isNum ? 'font-num' : 'font-display'} text-sm font-semibold text-slate-100`}>{val}</span>
            </div>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-3">
          {!isMp && (
            <button
              type="button"
              onClick={onRestart}
              className="flex-1 rounded-md bg-amber-500 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
            >
              لعب مجدداً
            </button>
          )}
          <button
            type="button"
            onClick={onReturnTitle}
            className={`flex-1 rounded-md py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              isMp
                ? 'bg-amber-500 font-display font-bold text-slate-950 hover:bg-amber-400'
                : 'border border-white/15 bg-[#162132] text-slate-100 hover:bg-[#1c2a40]'
            }`}
          >
            القائمة الرئيسية
          </button>
        </div>
      </div>
    </div>
  );
}
