/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { X } from 'lucide-react';
import {
  ERAS,
  getTerraformingSeries,
  YEAR_MAX,
  YEAR_MIN,
  type MarsEnvironmentState,
} from '../mars/data';
import { useDialogA11y } from './useDialogA11y';

interface StatsSheetProps {
  open: boolean;
  envState: MarsEnvironmentState;
  onClose: () => void;
  onSeekYear?: (year: number) => void;
}

interface TrajectoryChartProps {
  label: string;
  values: number[];
  minVal: number;
  maxVal: number;
  currentYear: number;
  currentVal: number;
  stroke: string;
  zeroLineVal?: number;
  onSeekYear?: (year: number) => void;
}

function TrajectoryChart({
  label,
  values,
  minVal,
  maxVal,
  currentYear,
  currentVal,
  stroke,
  zeroLineVal,
  onSeekYear,
}: TrajectoryChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);
  const w = 320;
  const h = 54;
  const padY = 5;

  const span = Math.max(0.0001, maxVal - minVal);
  const toY = (v: number) => h - padY - ((v - minVal) / span) * (h - padY * 2);

  const { linePath, areaPath } = useMemo(() => {
    const pts = values.map((v, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = toY(v);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = `M ${pts.join(' L ')}`;
    const area = `${line} L ${w},${h} L 0,${h} Z`;
    return { linePath: line, areaPath: area };
  }, [values, minVal, maxVal]);

  const yearRatio = Math.max(0, Math.min(1, (currentYear - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)));
  const curX = yearRatio * w;
  const curY = toY(currentVal);
  const zeroY = zeroLineVal !== undefined ? toY(zeroLineVal) : null;

  const seekFromEvent = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!onSeekYear || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetYear = Math.round((YEAR_MIN + t * (YEAR_MAX - YEAR_MIN)) * 2) / 2;
    onSeekYear(targetYear);
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`${label} trajectory from 2027 to 2212`}
      onPointerDown={(e) => {
        if (!onSeekYear) return;
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        seekFromEvent(e);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        seekFromEvent(e);
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      className={`w-full h-[54px] rounded-lg bg-white/[0.03] border border-white/6 touch-none ${
        onSeekYear ? 'cursor-ew-resize' : ''
      }`}
    >
      {/* Era boundary vertical dividers (2062 Green, 2128 Blue) */}
      <line
        x1={((2062 - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * w}
        y1={0}
        x2={((2062 - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * w}
        y2={h}
        stroke="rgba(255,255,255,0.08)"
        strokeDasharray="2 3"
      />
      <line
        x1={((2128 - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * w}
        y1={0}
        x2={((2128 - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * w}
        y2={h}
        stroke="rgba(255,255,255,0.08)"
        strokeDasharray="2 3"
      />

      {/* Optional 0°C freezing line */}
      {zeroY !== null && (
        <line
          x1={0}
          y1={zeroY}
          x2={w}
          y2={zeroY}
          stroke="rgba(147,197,253,0.32)"
          strokeDasharray="3 3"
        />
      )}

      <path d={areaPath} fill={stroke} fillOpacity={0.16} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth={1.8} strokeLinecap="round" />

      {/* Current timeline playhead */}
      <line
        x1={curX}
        y1={0}
        x2={curX}
        y2={h}
        stroke="rgba(243,244,246,0.55)"
        strokeWidth={1}
      />
      <circle cx={curX} cy={curY} r={3.5} fill="#F3F4F6" stroke={stroke} strokeWidth={2} />
    </svg>
  );
}

export function StatsSheet({ open, envState, onClose, onSeekYear }: StatsSheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y(open, onClose, panelRef);

  const series = useMemo(() => getTerraformingSeries(48), []);
  const pressureSeries = useMemo(() => series.map((s) => s.pressureBar), [series]);
  const tempSeries = useMemo(() => series.map((s) => s.meanTempC), [series]);
  const waterSeries = useMemo(() => series.map((s) => s.waterCoveragePct), [series]);

  if (!open) return null;

  const era = ERAS[envState.era];
  const roundedYear = Math.round(envState.year);

  const bioPct = Math.min(100, Math.max(0, (envState.biospherePct / 40) * 100));

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-5 pointer-events-none"
      role="dialog"
      aria-modal="true"
      aria-label="Terraforming Statistics"
    >
      <button
        type="button"
        aria-label="Close statistics"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/50 pointer-events-auto cursor-default"
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-[540px] rounded-t-2xl sm:rounded-2xl bg-[#0B0F17]/96 border border-white/12 shadow-2xl pointer-events-auto max-h-[82vh] flex flex-col focus:outline-none"
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        <div className="flex items-start justify-between gap-4 px-5 pt-3.5 pb-3 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#9CA3AF]">
              <span style={{ color: era.accent }}>{roundedYear}</span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span>M-{String(envState.mYear).padStart(2, '0')}</span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span>{era.title}</span>
            </div>
            <h2
              className="mt-1 text-xl font-semibold text-[#F3F4F6] tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Terraforming Statistics
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close statistics"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto ares-scroll space-y-5">
          {onSeekYear && (
            <p className="text-[11px] text-[#9CA3AF]">
              Click or drag across any curve to scrub the timeline.
            </p>
          )}

          {/* Atmospheric Pressure */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-[#E5E7EB]">
                Atmospheric pressure
              </span>
              <span className="text-base font-mono tabular-nums font-medium text-[#F3F4F6]">
                {envState.pressureBar.toFixed(3)} bar
              </span>
            </div>
            <TrajectoryChart
              label="Atmospheric pressure"
              values={pressureSeries}
              minVal={0}
              maxVal={0.85}
              currentYear={envState.year}
              currentVal={envState.pressureBar}
              stroke={era.accent}
              onSeekYear={onSeekYear}
            />
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#9CA3AF]">
              <span>0.006 bar (2027)</span>
              <span>{envState.pressureMbar} mbar · 1.000 bar Earth</span>
            </div>
          </div>

          {/* Average Global Temperature */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-[#E5E7EB]">
                Average global temperature
              </span>
              <span className="text-base font-mono tabular-nums font-medium text-[#F3F4F6]">
                {envState.meanTempC > 0 ? `+${envState.meanTempC}` : envState.meanTempC} °C
              </span>
            </div>
            <TrajectoryChart
              label="Average global temperature"
              values={tempSeries}
              minVal={-68}
              maxVal={12}
              currentYear={envState.year}
              currentVal={envState.meanTempC}
              stroke="#E5953B"
              zeroLineVal={0}
              onSeekYear={onSeekYear}
            />
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#9CA3AF]">
              <span>-63 °C (2027)</span>
              <span>0 °C dashed · +15 °C Earth mean</span>
            </div>
          </div>

          {/* Surface Water Percentage */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-[#E5E7EB]">
                Surface water coverage
              </span>
              <span className="text-base font-mono tabular-nums font-medium text-[#F3F4F6]">
                {envState.waterCoveragePct.toFixed(1)}%
              </span>
            </div>
            <TrajectoryChart
              label="Surface water coverage"
              values={waterSeries}
              minVal={0}
              maxVal={46}
              currentYear={envState.year}
              currentVal={envState.waterCoveragePct}
              stroke="#3D7EA6"
              onSeekYear={onSeekYear}
            />
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#9CA3AF]">
              <span>0% (dry basins)</span>
              <span>Sea level {envState.seaLevelMeters} m</span>
            </div>
          </div>

          {/* Biosphere Vegetation Coverage */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-[#E5E7EB]">
                Vegetated biosphere
              </span>
              <span className="text-base font-mono tabular-nums font-medium text-[#F3F4F6]">
                {envState.biospherePct.toFixed(1)}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/8 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-150 ease-out bg-[#4F8A5B]"
                style={{ width: `${bioPct}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#9CA3AF]">
              <span>Barren regolith</span>
              <span>Lichens, tundra &amp; alpine forests</span>
            </div>
          </div>

          {/* Gas Composition Breakdown */}
          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div className="flex items-baseline justify-between text-xs text-[#9CA3AF]">
              <span>Atmospheric gas mix</span>
              <span className="font-mono tabular-nums">Population {envState.population}</span>
            </div>

            <div className="h-3 w-full rounded-full overflow-hidden flex bg-white/8">
              <div
                className="h-full bg-[#C85A32] transition-all duration-150"
                style={{ width: `${envState.co2Pct}%` }}
                title={`CO2 ${envState.co2Pct}%`}
              />
              <div
                className="h-full bg-[#5A86AD] transition-all duration-150"
                style={{ width: `${envState.n2Pct}%` }}
                title={`N2 ${envState.n2Pct}%`}
              />
              <div
                className="h-full bg-[#4F8A5B] transition-all duration-150"
                style={{ width: `${envState.o2Pct}%` }}
                title={`O2 ${envState.o2Pct}%`}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
              <div className="flex items-center gap-1.5 text-[#D1D5DB]">
                <span className="w-2 h-2 rounded-sm bg-[#C85A32] shrink-0" />
                <span>CO₂ {envState.co2Pct.toFixed(1)}%</span>
              </div>
              <div className="flex items-center gap-1.5 text-[#D1D5DB]">
                <span className="w-2 h-2 rounded-sm bg-[#5A86AD] shrink-0" />
                <span>N₂ {envState.n2Pct.toFixed(1)}%</span>
              </div>
              <div className="flex items-center gap-1.5 text-[#D1D5DB]">
                <span className="w-2 h-2 rounded-sm bg-[#4F8A5B] shrink-0" />
                <span>O₂ {envState.o2Pct.toFixed(1)}%</span>
              </div>
            </div>
          </div>

          <p className="text-xs text-[#9CA3AF] leading-relaxed pt-2 border-t border-white/10">
            {era.summary}
          </p>
        </div>
      </div>
    </div>
  );
}
