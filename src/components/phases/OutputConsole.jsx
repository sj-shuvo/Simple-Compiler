import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { PHASE_META } from '../../compiler/pipeline.js';

export function DiagnosticCard({ title, errors, phaseNum, showPhaseLink, onSelectTab, onJumpToLine }) {
  return (
    <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-5 space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-rose-500 dark:text-rose-400">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{title}</span>
      </div>
      <div className="space-y-2.5">
        {errors.map((err, idx) => (
          <div
            key={idx}
            className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-rose-500/15 first:border-t-0 first:pt-0"
          >
            <div className="font-mono text-[13px] text-[var(--text-primary)] leading-relaxed">
              <span className="text-rose-500 dark:text-rose-400 mr-2.5">
                Line {err.line}:{err.column}
              </span>
              <span>{err.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onJumpToLine(err.line, err.column)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] cursor-pointer transition-colors"
            >
              Jump to line
              <ArrowUpRight className="w-3 h-3 text-[var(--text-muted)]" />
            </button>
          </div>
        ))}
      </div>
      {showPhaseLink && phaseNum && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => onSelectTab(phaseNum)}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
          >
            Inspect Phase {phaseNum} details
          </button>
        </div>
      )}
    </div>
  );
}

export default function OutputConsole({
  compileResult,
  vmState,
  stdinText,
  onStdinChange,
  onClearOutput,
  onSelectTab,
  onJumpToLine,
}) {
  const [stdinOpen, setStdinOpen] = useState(() => Boolean(stdinText));
  const hasCompileErr = compileResult && !compileResult.success;
  const isRunning = vmState.status === 'compiling' || vmState.status === 'running';

  return (
    <div className="flex flex-col h-full">
      {/* Top bar */}
      <div className="shrink-0 pb-4 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Program Output
          </span>
          {vmState.status === 'success' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Exited with code {vmState.exitCode ?? 0} · {vmState.durationMs} ms
            </span>
          )}
          {isRunning && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              Running...
            </span>
          )}
          {hasCompileErr && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-rose-500 dark:text-rose-400">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              Failed at Phase {compileResult.failedPhase}
            </span>
          )}
          {vmState.status === 'error' && !hasCompileErr && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-rose-500 dark:text-rose-400">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              Runtime Error
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClearOutput}
          className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          Clear
        </button>
      </div>

      {/* Main Output Canvas */}
      <div className="flex-1 min-h-0 overflow-auto py-5">
        {hasCompileErr ? (
          <DiagnosticCard
            title={`Phase ${compileResult.failedPhase} (${
              PHASE_META.find((p) => p.id === compileResult.failedPhase)?.name || 'Compiler'
            }) Error`}
            errors={compileResult.errors}
            phaseNum={compileResult.failedPhase}
            showPhaseLink={true}
            onSelectTab={onSelectTab}
            onJumpToLine={onJumpToLine}
          />
        ) : (
          <div className="space-y-4">
            {vmState.stdout ? (
              <pre className="font-mono text-[13.5px] leading-[1.65] text-[var(--text-primary)] whitespace-pre-wrap break-words">
                {vmState.stdout}
              </pre>
            ) : !vmState.error ? (
              <p className="font-mono text-[13px] text-[var(--text-muted)]">
                Press Run or{' '}
                {typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)
                  ? '⌘↵'
                  : 'Ctrl↵'}{' '}
                to execute program.
              </p>
            ) : null}

            {vmState.error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-4 font-mono text-[13px] text-rose-500 dark:text-rose-400">
                {vmState.error}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Standard Input (stdin) */}
      <div className="shrink-0 pt-3 border-t border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={() => setStdinOpen((o) => !o)}
          className="w-full flex items-center justify-between py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            {stdinOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            )}
            Standard Input (optional)
          </span>
          {stdinText.trim() && !stdinOpen && (
            <span className="font-mono text-[11px] text-[var(--text-muted)] truncate max-w-[200px]">
              {stdinText.trim()}
            </span>
          )}
        </button>

        {stdinOpen && (
          <textarea
            value={stdinText}
            onChange={(e) => onStdinChange(e.target.value)}
            rows={3}
            placeholder="Enter values for scanf, cin, or Scanner separated by spaces or newlines..."
            spellCheck={false}
            className="mt-2.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-[13px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] resize-y"
          />
        )}
      </div>
    </div>
  );
}
