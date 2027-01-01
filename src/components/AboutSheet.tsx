/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { useRef } from 'react';
import { Compass, Layers, Orbit, Play, Sparkles, X } from 'lucide-react';
import { ERAS, type MarsEra } from '../mars/data';
import { useDialogA11y } from './useDialogA11y';

interface AboutSheetProps {
  open: boolean;
  onClose: () => void;
  onStartTour: () => void;
  onJumpEra: (era: MarsEra) => void;
}

const ERA_ORDER: MarsEra[] = ['red', 'green', 'blue'];

const ERA_BLURBS: Record<MarsEra, string> = {
  red: 'First Hundred, Underhill, moholes, Clarke elevator & the 2061 Revolution.',
  green: 'Hidden sanctuaries, New Clarke, Soletta ignition, Dorsa Brevia & 2127 Independence.',
  blue: 'Pavonis Constitution, Hellas & Borealis oceans, Marineris fjord & 2212 equilibrium.',
};

export function AboutSheet({ open, onClose, onStartTour, onJumpEra }: AboutSheetProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogA11y(open, onClose, panelRef);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-5 pointer-events-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-atlas-title"
    >
      {/* Dim tap-outside scrim */}
      <button
        type="button"
        aria-label="Close welcome dialog"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px] pointer-events-auto cursor-default"
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-[600px] rounded-t-2xl sm:rounded-2xl bg-[#0B0F17]/97 border border-white/14 shadow-2xl pointer-events-auto max-h-[86vh] flex flex-col focus:outline-none overflow-hidden"
      >
        {/* Subtle Red → Green → Blue top accent bar */}
        <div
          aria-hidden="true"
          className="h-1 w-full shrink-0"
          style={{
            background:
              'linear-gradient(90deg, #C85A32 0%, #C85A32 28%, #4F8A5B 62%, #3D7EA6 100%)',
          }}
        />

        {/* Mobile drag handle indicator */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 border-b border-white/10">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#9CA3AF]">
              Interactive 3D Planetary Atlas · 2027–2212
            </div>
            <h2
              id="about-atlas-title"
              className="mt-1 text-2xl sm:text-[26px] font-semibold text-[#F3F4F6] tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Welcome to Ares Atlas
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close welcome dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 overflow-y-auto ares-scroll space-y-4">
          <p className="text-sm text-[#D1D5DB] leading-relaxed">
            <strong className="text-white font-medium">Ares Atlas</strong> is an interactive 3D
            cartographic timeline of Mars across Kim Stanley Robinson’s{' '}
            <em className="text-[#F3F4F6]">Mars</em> trilogy. Watch nearly two centuries of
            terraforming, shifting coastlines, human settlements, political revolutions, and
            orbital megastructures unfold in real time.
          </p>

          {/* Three Eras Quick-Jump Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {ERA_ORDER.map((eraId) => {
              const era = ERAS[eraId];
              return (
                <button
                  key={eraId}
                  type="button"
                  onClick={() => {
                    onJumpEra(eraId);
                    onClose();
                  }}
                  className="text-left rounded-xl p-3 bg-white/[0.035] hover:bg-white/[0.07] border border-white/10 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-semibold tracking-tight"
                      style={{ color: era.accent }}
                    >
                      {era.title}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-[#9CA3AF]">
                      {era.range}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#9CA3AF] group-hover:text-[#D1D5DB] transition-colors">
                    {ERA_BLURBS[eraId]}
                  </p>
                </button>
              );
            })}
          </div>

          {/* How to Explore */}
          <div className="pt-2 border-t border-white/10 space-y-2.5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[#9CA3AF]">
              How to explore
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#B4BCC8]">
              <div className="flex items-start gap-2.5">
                <Compass className="w-4 h-4 text-[#C85A32] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#E5E7EB] font-medium">Drag &amp; zoom</strong> the globe,
                  and click any city, landmark, or orbital object for live era-aware details.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#4F8A5B] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#E5E7EB] font-medium">Scrub or play</strong> the
                  timeline—diamonds mark major political turning points across all three books.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Layers className="w-4 h-4 text-[#3D7EA6] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#E5E7EB] font-medium">Toggle overlays &amp; light</strong>{' '}
                  for MOLA relief, temperature maps, water/biosphere views, and night-side lights.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Orbit className="w-4 h-4 text-[#F4CF76] shrink-0 mt-0.5" />
                <span>
                  <strong className="text-[#E5E7EB] font-medium">Inspect megastructures</strong>{' '}
                  including Phobos, Deimos, the Clarke space elevators, and the orbiting Soletta.
                </span>
              </div>
            </div>
          </div>

          {/* Subtle keyboard hints */}
          <div className="hidden sm:flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-white/8 text-[11px] text-[#9CA3AF]">
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 text-[#E5E7EB] font-mono text-[10px]">
                Space
              </kbd>{' '}
              Play / pause
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 text-[#E5E7EB] font-mono text-[10px]">
                ←
              </kbd>{' '}
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 text-[#E5E7EB] font-mono text-[10px]">
                →
              </kbd>{' '}
              Step milestones
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 text-[#E5E7EB] font-mono text-[10px]">
                E
              </kbd>{' '}
              All events
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 text-[#E5E7EB] font-mono text-[10px]">
                H
              </kbd>{' '}
              Toggle timeline
            </span>
            <span>
              <kbd className="px-1.5 py-0.5 rounded bg-white/8 text-[#E5E7EB] font-mono text-[10px]">
                Esc
              </kbd>{' '}
              Close sheets
            </span>
          </div>

          {/* Project credit */}
          <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
            <span>
              Created by{' '}
              <a
                href="https://alvinlim.dev"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[#E5E7EB] hover:text-white underline decoration-white/30 underline-offset-2 transition-colors"
              >
                alvinlim.dev
              </a>
            </span>
            <span>Inspired by Kim Stanley Robinson’s Mars trilogy</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-white/10 bg-white/[0.02]">
          <button
            type="button"
            onClick={() => {
              onStartTour();
              onClose();
            }}
            className="min-h-[42px] px-3.5 rounded-lg text-xs sm:text-sm font-medium text-[#E5E7EB] bg-white/8 hover:bg-white/14 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Play 2027–2212 Arc</span>
          </button>

          <button
            type="button"
            data-dialog-autofocus
            onClick={onClose}
            className="min-h-[42px] px-5 rounded-lg text-sm font-semibold text-[#0B0F17] bg-[#F3F4F6] hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
          >
            Explore Mars
          </button>
        </div>
      </div>
    </div>
  );
}
