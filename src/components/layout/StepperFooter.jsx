import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

export default function StepperFooter({
  consoleDot,
  consoleLabel,
  runToast,
  activeTab,
  prevTab,
  nextTab,
  onSelectTab,
}) {
  return (
    <footer className="chronos-footer relative z-10 h-[40px] shrink-0 px-5 flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-chrome)] text-xs">
      {/* Left: Clickable Console Status Pill + Run Toast */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onSelectTab('output')}
          className="inline-flex items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer truncate"
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${consoleDot}`} />
          <span className="font-mono text-[11px] truncate">{consoleLabel}</span>
          <span className="chronos-blink-cursor text-[11px] leading-none" aria-hidden="true">▋</span>
        </button>

        {runToast && activeTab !== 'output' && (
          <button
            type="button"
            onClick={() => onSelectTab('output')}
            className="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
          >
            <span>{runToast}</span>
            <span className="text-[var(--text-muted)]">·</span>
            <span>View Output →</span>
          </button>
        )}
      </div>

      {/* Right: Phase Stepper Controls */}
      <div className="flex items-center gap-4 shrink-0">
        <button
          type="button"
          disabled={!prevTab}
          onClick={() => prevTab && onSelectTab(prevTab.id)}
          className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Previous</span>
        </button>

        <button
          type="button"
          disabled={!nextTab}
          onClick={() => nextTab && onSelectTab(nextTab.id)}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-primary)] hover:opacity-80 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <span>{nextTab ? `Next: ${nextTab.label}` : 'End of Pipeline'}</span>
          {nextTab && <ArrowRight className="w-3 h-3" />}
        </button>
      </div>
    </footer>
  );
}
