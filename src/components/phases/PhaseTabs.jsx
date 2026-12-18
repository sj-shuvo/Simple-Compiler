import React from 'react';

export default function PhaseTabs({
  tabs,
  activeTab,
  onSelectTab,
  compileResult,
  activeTiming,
}) {
  const getPhaseDotClass = (phaseId) => {
    const phaseObj = compileResult?.phases?.[phaseId];
    if (!compileResult || !phaseObj) return 'bg-[var(--text-muted)]/40';
    return phaseObj.success ? 'bg-emerald-500' : 'bg-rose-500';
  };

  return (
    <nav
      aria-label="Compiler inspector tabs"
      className="chronos-phase-tabs relative z-10 h-[44px] shrink-0 px-5 flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] overflow-x-auto"
    >
      <div className="flex items-center gap-5 h-full min-w-max">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={String(tab.id)}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`chronos-tab-btn relative h-full inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'is-active text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {tab.id !== 'output' && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${getPhaseDotClass(tab.id)}`}
                />
              )}
              <span>{tab.label}</span>
              {isActive && (
                <span className="chronos-tab-indicator absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--text-primary)] rounded-t-full" />
              )}
            </button>
          );
        })}
      </div>

      {activeTiming && (
        <span className="hidden sm:inline font-mono text-[11px] text-[var(--text-muted)] shrink-0">
          {activeTiming}
        </span>
      )}
    </nav>
  );
}
