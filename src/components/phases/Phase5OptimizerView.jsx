import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

function formatPlainEnglishOpt(entry) {
  if (entry.rule === 'Constant Folding') return `Folded ${entry.before} → ${entry.after}`;
  if (entry.rule === 'Copy Propagation') return `Propagated ${entry.before} → ${entry.after}`;
  if (entry.rule === 'Dead-Code Elimination') {
    return `Removed unused instruction: ${entry.before}`;
  }
  return `${entry.rule}: ${entry.before} → ${entry.after}`;
}

export default function Phase5OptimizerView({ phaseData }) {
  const [optView, setOptView] = useState('split'); // 'split' | 'unified'
  const [optLogOpen, setOptLogOpen] = useState(false);

  const {
    stats = {},
    originalInstructions = [],
    optimizedInstructions = [],
    diffRows = [],
    log = [],
  } = phaseData || {};

  return (
    <div className="flex flex-col h-full">
      {/* Compact Metrics Strip + Toggle */}
      <div className="shrink-0 pb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-[var(--text-secondary)]">
          <span className="text-[var(--text-primary)] font-medium">
            {stats.originalCount} → {stats.optimizedCount} instructions (−
            {stats.reductionPercent}%)
          </span>
          <span className="text-[var(--text-muted)]">·</span>
          <span>{stats.constantsFolded} constants folded</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span>{stats.copiesPropagated} propagated</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span>{stats.deadCodeRemoved} dead removed</span>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setOptView('split')}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
              optView === 'split'
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            Before / After
          </button>
          <button
            type="button"
            onClick={() => setOptView('unified')}
            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
              optView === 'unified'
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
          >
            Unified Diff
          </button>
        </div>
      </div>

      {/* Diff Body + Collapsible Log */}
      <div className="flex-1 min-h-0 overflow-auto pt-4 space-y-4">
        {optView === 'split' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left: Unoptimized IR */}
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]/60 text-xs font-medium text-[var(--text-secondary)]">
                Unoptimized IR ({originalInstructions.length})
              </div>
              <div className="p-3 font-mono text-[12.5px] leading-6 overflow-x-auto">
                {diffRows.map((row) => (
                  <div
                    key={row.originalIndex}
                    className={`flex items-baseline gap-3 px-1.5 rounded ${
                      row.status === 'removed'
                        ? 'opacity-45 line-through text-[var(--text-muted)]'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="w-5 text-right text-[10px] text-[var(--text-muted)] select-none shrink-0">
                      {row.originalIndex + 1}
                    </span>
                    <span className="whitespace-pre">{row.originalText}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Clean Optimized IR ONLY */}
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 overflow-hidden">
              <div className="px-3.5 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]/60 text-xs font-medium text-[var(--text-primary)]">
                Optimized IR ({optimizedInstructions.length})
              </div>
              <div className="p-3 font-mono text-[12.5px] leading-6 overflow-x-auto">
                {optimizedInstructions.map((ins, idx) => (
                  <div
                    key={idx}
                    className={`flex items-baseline gap-3 px-1.5 rounded ${
                      ins.modified
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="w-5 text-right text-[10px] text-[var(--text-muted)] select-none shrink-0">
                      {idx + 1}
                    </span>
                    <span className="whitespace-pre">{ins.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Unified Diff */
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 p-3 font-mono text-[12.5px] leading-6 overflow-x-auto">
            {diffRows.map((row) => {
              if (row.status === 'removed') {
                return (
                  <div
                    key={`rm_${row.originalIndex}`}
                    className="flex items-baseline gap-3 px-2 rounded bg-rose-500/8 text-rose-600/80 dark:text-rose-400/75 line-through"
                  >
                    <span className="w-4 select-none shrink-0">−</span>
                    <span>{row.originalText}</span>
                  </div>
                );
              }
              if (row.status === 'modified') {
                return (
                  <React.Fragment key={`mod_${row.originalIndex}`}>
                    <div className="flex items-baseline gap-3 px-2 rounded bg-rose-500/8 text-rose-600/75 dark:text-rose-400/70 line-through">
                      <span className="w-4 select-none shrink-0">−</span>
                      <span>{row.originalText}</span>
                    </div>
                    <div className="flex items-baseline gap-3 px-2 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                      <span className="w-4 select-none shrink-0">+</span>
                      <span>{row.optimizedText}</span>
                    </div>
                  </React.Fragment>
                );
              }
              return (
                <div
                  key={`eq_${row.originalIndex}`}
                  className="flex items-baseline gap-3 px-2 text-[var(--text-secondary)]"
                >
                  <span className="w-4 select-none shrink-0 text-[var(--text-muted)]"> </span>
                  <span>{row.optimizedText}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Collapsible Optimization Log */}
        {log.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              onClick={() => setOptLogOpen((o) => !o)}
              className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {optLogOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              )}
              Optimization Log ({log.length})
            </button>

            {optLogOpen && (
              <ul className="mt-2.5 space-y-1.5 pl-5 font-mono text-xs text-[var(--text-secondary)]">
                {log.map((entry, idx) => (
                  <li key={idx} className="leading-relaxed">
                    <span className="text-[var(--text-muted)] mr-2">Pass {entry.pass} ·</span>
                    {formatPlainEnglishOpt(entry)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
