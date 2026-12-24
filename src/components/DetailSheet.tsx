/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { useRef } from 'react';
import { X, Crosshair } from 'lucide-react';
import {
  ERAS,
  getOrbitalMechanicalStatus,
  type HydroStatus,
  type MapMarker,
  type MarsEnvironmentState,
  type OrbitalStatusTone,
  type TimelineMilestone,
} from '../mars/data';
import { useDialogA11y } from './useDialogA11y';

interface DetailSheetProps {
  marker: MapMarker | null;
  milestone: TimelineMilestone | null;
  envState: MarsEnvironmentState;
  hydroStatus: HydroStatus | null;
  onClose: () => void;
  onFocus: (targetId: string, year?: number) => void;
}

const KIND_LABELS: Record<MapMarker['kind'], string> = {
  settlement: 'Settlement',
  geography: 'Natural Geography',
  orbital: 'Orbital Entity',
  mohole: 'Thermal Mohole',
};

const TONE_COLORS: Record<OrbitalStatusTone, string> = {
  active: '#5CB874',
  warning: '#E5953B',
  destroyed: '#D95A4A',
  pending: '#9CA3AF',
  natural: '#7AB3D4',
};

const HYDRO_META: Record<HydroStatus, { label: string; color: string; detail: string }> = {
  dry: {
    label: 'Dry Terrain',
    color: '#D99B66',
    detail: 'Above active sea level for this era.',
  },
  coastal: {
    label: 'Coastal Shoreline',
    color: '#6EE7B7',
    detail: 'Perched along the expanding ocean or inland sea coastline.',
  },
  submerged: {
    label: 'Submerged Below Sea Level',
    color: '#7DD3FC',
    detail: 'Inundated by the rising Martian ocean; historic underwater site.',
  },
};

export function DetailSheet({
  marker,
  milestone,
  envState,
  hydroStatus,
  onClose,
  onFocus,
}: DetailSheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const open = Boolean(marker || milestone);
  useDialogA11y(open, onClose, panelRef);

  if (!open) return null;

  const era = ERAS[milestone ? milestone.era : envState.era];
  const title = milestone ? milestone.title : marker!.name;
  const metaParts: string[] = [];
  if (milestone) {
    metaParts.push(`${milestone.year}`);
    metaParts.push(milestone.book);
    metaParts.push('Historical Milestone');
  } else if (marker) {
    metaParts.push(KIND_LABELS[marker.kind]);
    metaParts.push(marker.book);
    if (marker.elevationNote) metaParts.push(marker.elevationNote);
  }

  const body = milestone ? milestone.detail : marker!.description;
  const subtitle = milestone ? milestone.summary : marker!.subtitle;
  const coordText =
    marker && marker.kind !== 'orbital'
      ? `${Math.abs(marker.lat).toFixed(1)}°${marker.lat >= 0 ? 'N' : 'S'}, ${marker.lon.toFixed(1)}°E`
      : null;

  const orbitalStatus =
    marker && marker.kind === 'orbital'
      ? getOrbitalMechanicalStatus(marker.id, envState.year)
      : null;

  const roundedYear = Math.round(envState.year);
  const notYetFounded = marker ? envState.year < marker.appearedYear : false;
  const endedAlready = marker?.endedYear !== undefined ? envState.year > marker.endedYear : false;
  const hydroInfo = marker?.kind === 'settlement' && hydroStatus ? HYDRO_META[hydroStatus] : null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-end sm:p-5 pointer-events-none"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Dim tap-outside scrim */}
      <button
        type="button"
        aria-label="Close details"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/45 pointer-events-auto cursor-default"
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-[560px] rounded-t-2xl sm:rounded-2xl bg-[#0B0F17]/96 border border-white/12 shadow-2xl pointer-events-auto max-h-[82vh] flex flex-col focus:outline-none"
      >
        {/* Mobile drag handle indicator */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        <div className="flex items-start justify-between gap-4 px-5 pt-3.5 pb-3 border-b border-white/10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9CA3AF] font-mono tabular-nums">
              <span style={{ color: era.accent }}>{metaParts[0]}</span>
              {metaParts.slice(1).map((part, idx) => (
                <span key={idx} className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span>{part}</span>
                </span>
              ))}
            </div>
            <h2
              className="mt-1 text-xl sm:text-2xl font-semibold text-[#F3F4F6] tracking-tight"
              style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
            >
              {title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto ares-scroll space-y-4">
          <p className="text-sm font-medium text-[#E5E7EB] leading-snug">{subtitle}</p>
          <p className="text-sm text-[#B4BCC8] leading-relaxed">{body}</p>

          {/* Dynamic Settlement Era & Coastline Status */}
          {marker && marker.kind === 'settlement' && (
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#9CA3AF]">
                Site status ({roundedYear})
              </span>
              {notYetFounded ? (
                <span className="font-mono tabular-nums text-[#9CA3AF]">
                  Unfounded · Established {marker.appearedYear}
                </span>
              ) : endedAlready ? (
                <span className="font-mono tabular-nums text-[#D95A4A]">
                  Abandoned / Lost ({marker.endedYear})
                </span>
              ) : hydroInfo ? (
                <span
                  className="inline-flex items-center gap-1.5 font-medium"
                  style={{ color: hydroInfo.color }}
                  title={hydroInfo.detail}
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: hydroInfo.color }}
                  />
                  <span>{hydroInfo.label}</span>
                </span>
              ) : null}
            </div>
          )}

          {/* Dynamic Mechanical Status for Orbital Entities */}
          {orbitalStatus && (
            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#9CA3AF]">
                  Mechanical status ({roundedYear})
                </span>
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-medium"
                  style={{ color: TONE_COLORS[orbitalStatus.tone] }}
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rotate-45 shrink-0"
                    style={{ backgroundColor: TONE_COLORS[orbitalStatus.tone] }}
                  />
                  <span>{orbitalStatus.label}</span>
                </span>
              </div>

              <div className="text-xs font-mono tabular-nums text-[#9CA3AF]">
                {orbitalStatus.orbitSummary}
              </div>

              <div className="divide-y divide-white/6 border-t border-white/8">
                {orbitalStatus.systems.map((sys) => (
                  <div
                    key={sys.label}
                    className="flex items-baseline justify-between gap-4 py-2 text-xs"
                  >
                    <span className="text-[#9CA3AF] shrink-0">{sys.label}</span>
                    <span className="text-[#E5E7EB] text-right font-mono tabular-nums">
                      {sys.value}
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-[#9CA3AF] leading-relaxed">
                {orbitalStatus.note}
              </p>
            </div>
          )}

          {(coordText || (marker && marker.appearedYear)) && !orbitalStatus && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-white/8 text-xs text-[#9CA3AF] font-mono tabular-nums">
              {coordText && <span>{coordText}</span>}
              {marker && (
                <span>
                  Active {marker.appearedYear}–{marker.endedYear ?? '2212'}
                </span>
              )}
            </div>
          )}

          {/* Planetary snapshot for the current timeline year */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/10">
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Pressure</div>
              <div className="text-sm font-mono tabular-nums text-[#F3F4F6]">
                {envState.pressureBar.toFixed(3)} bar
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Avg temp</div>
              <div className="text-sm font-mono tabular-nums text-[#F3F4F6]">
                {envState.meanTempC > 0 ? `+${envState.meanTempC}` : envState.meanTempC} °C
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Surface water</div>
              <div className="text-sm font-mono tabular-nums text-[#F3F4F6]">
                {envState.waterCoveragePct.toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Population</div>
              <div className="text-sm font-mono tabular-nums text-[#F3F4F6]">
                {envState.population}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              if (milestone) {
                onFocus(milestone.focusTargetId, milestone.year);
              } else if (marker) {
                const targetYear =
                  envState.year < marker.appearedYear
                    ? marker.appearedYear
                    : marker.endedYear && envState.year > marker.endedYear
                    ? marker.endedYear
                    : undefined;
                onFocus(marker.id, targetYear);
              }
              onClose();
            }}
            className="min-h-[44px] px-4 rounded-lg text-sm font-medium text-[#0B0F17] bg-[#F3F4F6] hover:bg-white transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Crosshair className="w-4 h-4" />
            <span>
              {marker &&
              marker.endedYear !== undefined &&
              envState.year > marker.endedYear
                ? `View in ${marker.endedYear}`
                : marker && envState.year < marker.appearedYear
                ? `View in ${marker.appearedYear}`
                : 'Focus on map'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
