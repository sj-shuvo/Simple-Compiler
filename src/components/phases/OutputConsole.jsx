import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Lightbulb,
  Square,
  Terminal,
} from 'lucide-react';
import { PHASE_META } from '../../services/compilerApi.js';

export function DiagnosticCard({
  title,
  errors,
  phaseNum,
  showPhaseLink,
  onSelectTab,
  onJumpToLine,
  onNativeRun,
  isCompiling,
}) {
  const showNativeFallback = onNativeRun && (phaseNum === 2 || phaseNum === 3);
  const sortedErrors = [...(errors || [])].sort(
    (a, b) => (a.line || 0) - (b.line || 0) || (a.column || 0) - (b.column || 0)
  );

  return (
    <div className="chronos-diagnostic-card rounded-lg border border-rose-500/35 bg-rose-500/8 p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-rose-700 dark:text-rose-400">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{title}</span>
        </div>
        {sortedErrors.length > 1 && (
          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/20">
            {sortedErrors.length} errors
          </span>
        )}
      </div>

      <div className="space-y-3">
        {sortedErrors.map((err, idx) => {
          const pId = err.phase ?? phaseNum;
          const pLabel = PHASE_META.find((p) => p.id === pId)?.shortLabel;
          return (
            <div
              key={idx}
              className="pt-3 border-t border-rose-500/15 first:border-t-0 first:pt-0 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {err.line ? (
                      <span className="inline-flex items-center font-mono text-[11px] font-medium px-2 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25">
                        Line {err.line}
                        {err.column ? `:${err.column}` : ''}
                        {pLabel ? ` · Phase ${pLabel}` : ''}
                      </span>
                    ) : null}
                  </div>
                  <p className="font-mono text-[13px] text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                    {err.message}
                  </p>
                </div>

                {err.line ? (
                  <button
                    type="button"
                    onClick={() => onJumpToLine(err.line, err.column || 1)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] cursor-pointer transition-colors"
                  >
                    Jump to line
                    <ArrowUpRight className="w-3 h-3 text-[var(--text-muted)]" />
                  </button>
                ) : null}
              </div>

              {err.suggestion ? (
                <div className="flex items-start gap-2 rounded-md border border-emerald-600/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                  <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500 dark:text-amber-400" />
                  <span className="leading-relaxed">
                    <strong className="font-semibold">Suggested Fix:</strong>{' '}
                    <span className="font-mono">{err.suggestion}</span>
                  </span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {showPhaseLink && phaseNum > 0 ? (
          <button
            type="button"
            onClick={() => onSelectTab(phaseNum)}
            className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer"
          >
            Inspect Phase {phaseNum} details
          </button>
        ) : (
          <span />
        )}

        {showNativeFallback && (
          <button
            type="button"
            disabled={isCompiling}
            onClick={onNativeRun}
            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4 cursor-pointer disabled:opacity-50"
          >
            Uses advanced syntax outside textbook grammar? Run directly with native GCC/G++/JDK →
          </button>
        )}
      </div>
    </div>
  );
}

function InlineTerminalInput({ inputRef, onSendInput }) {
  const [inputVal, setInputVal] = useState('');

  const submitLine = (rawValue) => {
    const payload = `${rawValue}\n`;
    setInputVal('');
    onSendInput?.(payload);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitLine(inputVal);
    }
  };

  const handlePaste = (e) => {
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (!pasted.includes('\n') && !pasted.includes('\r')) {
      return;
    }
    e.preventDefault();
    const normalized = `${inputVal}${pasted}`.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const payload = normalized.endsWith('\n') ? normalized : `${normalized}\n`;
    setInputVal('');
    onSendInput?.(payload);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      value={inputVal}
      onChange={(e) => setInputVal(e.target.value)}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      aria-label="Terminal input"
      spellCheck={false}
      autoComplete="off"
      style={{ width: `${Math.max(12, inputVal.length + 2)}ch` }}
      className="inline-block max-w-full align-baseline bg-transparent border-0 outline-none p-0 m-0 font-mono text-[13.5px] leading-[1.65] text-emerald-600 dark:text-emerald-400 font-medium caret-emerald-500"
    />
  );
}

export default function OutputConsole({
  compileResult,
  vmState,
  onClearOutput,
  onSelectTab,
  onJumpToLine,
  onNativeRun,
  onSendInput,
  onStop,
}) {
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  const hasBuildErr = Boolean(compileResult?.buildError);
  const hasCompileErr = Boolean(
    compileResult &&
      !compileResult.success &&
      !hasBuildErr &&
      vmState.mode !== 'native-only'
  );
  const isCompiling = vmState.status === 'compiling';
  const isLiveRunning = vmState.status === 'running';
  const chunks = vmState.chunks;
  const engineLabel =
    vmState.mode === 'native-only' ? 'Native GCC/G++/JDK' : 'Chronos Compiler VM';

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chunks, isLiveRunning, vmState.status]);

  useEffect(() => {
    if (isLiveRunning) {
      const frame = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isLiveRunning, vmState.sessionId]);

  const handleTerminalClick = () => {
    if (!isLiveRunning) return;
    const selectedText = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
    if (!selectedText) {
      inputRef.current?.focus();
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header Bar */}
      <div className="shrink-0 pb-4 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Program Output
          </span>

          <span className="chronos-engine-badge font-mono text-[10.5px] px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-hairline)]">
            {engineLabel}
          </span>

          {vmState.status === 'success' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Exited with code {vmState.exitCode ?? 0} · {vmState.durationMs ?? 0} ms
            </span>
          )}

          {(isCompiling || isLiveRunning) && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              {isCompiling ? 'Compiling...' : 'Running...'}
            </span>
          )}

          {vmState.status === 'stopped' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              {vmState.stopReason || 'Stopped'} · {vmState.durationMs ?? 0} ms
            </span>
          )}

          {hasBuildErr && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-rose-700 dark:text-rose-400">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              Flex/Bison Build Error
            </span>
          )}

          {hasCompileErr && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-rose-700 dark:text-rose-400">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              Failed at Phase {compileResult.failedPhase}
            </span>
          )}

          {vmState.status === 'error' && !hasCompileErr && !hasBuildErr && (
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-rose-700 dark:text-rose-400">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              {vmState.compileError ? 'Compilation Error' : `Exited (${vmState.exitCode ?? 1})`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isLiveRunning && onStop && (
            <button
              type="button"
              onClick={onStop}
              title="Stop running program"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 dark:text-rose-400 border border-rose-500/30 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop</span>
            </button>
          )}

          {onNativeRun && (
            <button
              type="button"
              disabled={isCompiling}
              onClick={onNativeRun}
              title="Compile & execute directly using native GCC/G++/JDK"
              className="chronos-native-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-hairline)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Terminal className="w-3 h-3" />
              <span>Native Run</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClearOutput}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer px-1.5 py-1"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Full-Height Interactive Terminal Canvas */}
      <div
        ref={scrollRef}
        onClick={handleTerminalClick}
        className={`flex-1 min-h-0 overflow-auto py-5 ${isLiveRunning ? 'cursor-text' : ''}`}
      >
        {hasBuildErr ? (
          <DiagnosticCard
            title="Flex / Bison Build Error (compiler/1_lexer.l or 2_parser.y)"
            errors={[{ line: 0, column: 0, message: compileResult.buildError }]}
            phaseNum={0}
            showPhaseLink={false}
            onSelectTab={onSelectTab}
            onJumpToLine={onJumpToLine}
          />
        ) : hasCompileErr ? (
          <DiagnosticCard
            title={`Phase ${compileResult.failedPhase} (${
              PHASE_META.find((p) => p.id === compileResult.failedPhase)?.name || 'Compiler'
            }) — Line-by-Line Diagnostics`}
            errors={compileResult.errors}
            phaseNum={compileResult.failedPhase}
            showPhaseLink={true}
            onSelectTab={onSelectTab}
            onJumpToLine={onJumpToLine}
            onNativeRun={onNativeRun}
            isCompiling={isCompiling}
          />
        ) : vmState.compileError ? (
          <DiagnosticCard
            title="Native Compilation Error"
            errors={[{ line: 0, column: 0, message: vmState.compileError }]}
            phaseNum={0}
            showPhaseLink={false}
            onSelectTab={onSelectTab}
            onJumpToLine={onJumpToLine}
          />
        ) : (
          <div className="space-y-4">
            {chunks.length > 0 || isLiveRunning ? (
              <div className="chronos-terminal-text font-mono text-[13.5px] leading-[1.65] whitespace-pre-wrap break-words">
                {chunks.map((chunk, idx) => (
                  <span
                    key={idx}
                    className={
                      chunk.kind === 'stdin'
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : chunk.kind === 'stderr'
                          ? 'text-rose-500 dark:text-rose-400'
                          : 'text-[var(--text-primary)]'
                    }
                  >
                    {chunk.text}
                  </span>
                ))}

                {isLiveRunning && (
                  <InlineTerminalInput
                    key={vmState.sessionId || 'live'}
                    inputRef={inputRef}
                    onSendInput={onSendInput}
                  />
                )}
              </div>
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
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/8 p-4 font-mono text-[13px] text-rose-700 dark:text-rose-400 whitespace-pre-wrap">
                {vmState.error}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
