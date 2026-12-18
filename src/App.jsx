import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PRESETS } from './data/presets.js';
import { DEFAULT_THEME_ID, THEMES, resolveThemeId } from './styles/themes.js';
import {
  PHASE_META,
  compileAndRun,
  runNative,
  sendSessionInput,
  stopSession,
  subscribeServerEvents,
  subscribeSessionStream,
} from './services/compilerApi.js';
import Navbar from './components/layout/Navbar.jsx';
import StepperFooter from './components/layout/StepperFooter.jsx';
import {
  GlobalThemeAtmosphere,
  PanelThemeAtmosphere,
} from './components/layout/ThemeAtmosphere.jsx';
import CodeEditor from './components/editor/CodeEditor.jsx';
import PhaseTabs from './components/phases/PhaseTabs.jsx';
import OutputConsole, { DiagnosticCard } from './components/phases/OutputConsole.jsx';
import Phase1LexicalView from './components/phases/Phase1LexicalView.jsx';
import Phase2SyntaxView from './components/phases/Phase2SyntaxView.jsx';
import Phase3SemanticView from './components/phases/Phase3SemanticView.jsx';
import Phase4IrView from './components/phases/Phase4IrView.jsx';
import Phase5OptimizerView from './components/phases/Phase5OptimizerView.jsx';
import Phase6AssemblyView from './components/phases/Phase6AssemblyView.jsx';

const TABS = [
  { id: 'output', label: 'Output' },
  { id: 1, label: '1. Lexical' },
  { id: 2, label: '2. Syntax' },
  { id: 3, label: '3. Semantic' },
  { id: 4, label: '4. IR' },
  { id: 5, label: '5. Optimizer' },
  { id: 6, label: '6. Assembly' },
];

function appendChunk(chunks, kind, text) {
  if (!text) return chunks;
  if (chunks.length > 0 && chunks[chunks.length - 1].kind === kind) {
    const updated = chunks.slice();
    updated[updated.length - 1] = {
      kind,
      text: updated[updated.length - 1].text + text,
    };
    return updated;
  }
  return [...chunks, { kind, text }];
}

export default function App() {
  const [dialect, setDialect] = useState('c');
  const [presetId, setPresetId] = useState(PRESETS.c[0].id);
  const [code, setCode] = useState(PRESETS.c[0].code);
  const [themeId, setThemeId] = useState(() => {
    try {
      return resolveThemeId(localStorage.getItem('chronos-theme'));
    } catch {
      return DEFAULT_THEME_ID;
    }
  });

  const [compileResult, setCompileResult] = useState(null);
  const [serverBuildError, setServerBuildError] = useState(null);
  const [activeTab, setActiveTab] = useState('output');
  const [highlightedToken, setHighlightedToken] = useState(null);

  const [vmState, setVmState] = useState({
    status: 'idle', // idle | compiling | running | success | stopped | error | compile-error
    sessionId: null,
    chunks: [],
    compileError: null,
    error: null,
    durationMs: null,
    exitCode: 0,
    stopReason: null,
    mode: 'pipeline', // pipeline | native-only
  });

  const [hasUnreadOutput, setHasUnreadOutput] = useState(false);
  const [runToast, setRunToast] = useState(null);
  const [leftWidthPct, setLeftWidthPct] = useState(46);

  const workbenchRef = useRef(null);
  const toastTimerRef = useRef(null);
  const reqIdRef = useRef(0);
  const activeSessionIdRef = useRef(null);
  const streamUnsubRef = useRef(null);
  const activeTabRef = useRef(activeTab);
  const latestStateRef = useRef({ code, dialect });

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    latestStateRef.current = { code, dialect };
  }, [code, dialect]);

  const closeActiveStream = useCallback(() => {
    if (streamUnsubRef.current) {
      streamUnsubRef.current();
      streamUnsubRef.current = null;
    }
  }, []);

  const handleSelectTab = useCallback((nextTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'output') {
      setHasUnreadOutput(false);
      setRunToast(null);
    }
  }, []);

  useEffect(() => {
    const resolved = resolveThemeId(themeId);
    document.documentElement.setAttribute('data-theme', resolved);
    if (THEMES[resolved]?.isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('chronos-theme', resolved);
    } catch {
      // ignore storage failures
    }
  }, [themeId]);

  useEffect(() => {
    return () => {
      closeActiveStream();
      if (activeSessionIdRef.current) {
        stopSession(activeSessionIdRef.current).catch(() => {});
        activeSessionIdRef.current = null;
      }
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [closeActiveStream]);

  const showOutputToast = useCallback((durationMs) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setRunToast(`Executed in ${durationMs ?? 0} ms`);
    toastTimerRef.current = setTimeout(() => setRunToast(null), 4500);
  }, []);

  const attachSessionStream = useCallback(
    (sessionId, reqId, mode, { showToast = true } = {}) => {
      closeActiveStream();
      activeSessionIdRef.current = sessionId;

      setVmState({
        status: 'running',
        sessionId,
        chunks: [],
        compileError: null,
        error: null,
        durationMs: null,
        exitCode: 0,
        stopReason: null,
        mode,
      });

      streamUnsubRef.current = subscribeSessionStream(sessionId, {
        onStdout: (text) => {
          if (reqId !== reqIdRef.current) return;
          setVmState((prev) => ({
            ...prev,
            chunks: appendChunk(prev.chunks, 'stdout', text),
          }));
        },
        onStderr: (text) => {
          if (reqId !== reqIdRef.current) return;
          setVmState((prev) => ({
            ...prev,
            chunks: appendChunk(prev.chunks, 'stderr', text),
          }));
        },
        onExit: ({ exitCode = 0, durationMs = 0, reason = null }) => {
          if (reqId !== reqIdRef.current) return;
          if (activeSessionIdRef.current === sessionId) {
            activeSessionIdRef.current = null;
          }
          closeActiveStream();

          const nextStatus =
            reason === 'Stopped by user'
              ? 'stopped'
              : exitCode === 0 && !reason
                ? 'success'
                : 'error';

          setVmState((prev) => ({
            ...prev,
            status: nextStatus,
            sessionId: null,
            durationMs,
            exitCode,
            stopReason: reason,
          }));

          if (showToast && activeTabRef.current !== 'output') {
            setHasUnreadOutput(true);
            if (nextStatus === 'success') {
              showOutputToast(durationMs);
            }
          }
        },
        onError: (err) => {
          if (reqId !== reqIdRef.current) return;
          if (activeSessionIdRef.current === sessionId) {
            activeSessionIdRef.current = null;
          }
          closeActiveStream();
          setVmState((prev) => ({
            ...prev,
            status: 'error',
            sessionId: null,
            error: err?.message || 'Terminal stream closed.',
            exitCode: 1,
          }));
        },
      });
    },
    [closeActiveStream, showOutputToast]
  );

  const executeCompileAndRun = useCallback(
    async (targetCode, targetDialect, { showToast = true } = {}) => {
      const reqId = ++reqIdRef.current;
      const prevSession = activeSessionIdRef.current;
      activeSessionIdRef.current = null;
      closeActiveStream();
      setRunToast(null);

      setVmState({
        status: 'compiling',
        sessionId: null,
        chunks: [],
        compileError: null,
        error: null,
        durationMs: null,
        exitCode: 0,
        stopReason: null,
        mode: 'pipeline',
      });

      try {
        const result = await compileAndRun(targetCode, targetDialect, prevSession);
        if (reqId !== reqIdRef.current) return;

        setServerBuildError(result.buildError || null);
        setCompileResult(result);

        if (result.buildError) {
          setVmState({
            status: 'compile-error',
            sessionId: null,
            chunks: [],
            compileError: null,
            error: result.buildError,
            durationMs: null,
            exitCode: 1,
            stopReason: null,
            mode: 'pipeline',
          });
          if (activeTabRef.current !== 'output') setHasUnreadOutput(true);
          return;
        }

        if (!result.success) {
          setVmState({
            status: 'compile-error',
            sessionId: null,
            chunks: [],
            compileError: null,
            error: result.errors?.[0]
              ? `Phase ${result.failedPhase} Error (L${result.errors[0].line}:${result.errors[0].column}): ${result.errors[0].message}`
              : `Compilation failed at Phase ${result.failedPhase}.`,
            durationMs: null,
            exitCode: 1,
            stopReason: null,
            mode: 'pipeline',
          });
          if (activeTabRef.current !== 'output') setHasUnreadOutput(true);
          return;
        }

        if (result.compileError || !result.sessionId) {
          setVmState({
            status: 'error',
            sessionId: null,
            chunks: [],
            compileError: result.compileError || 'Failed to start interactive session.',
            error: null,
            durationMs: null,
            exitCode: 1,
            stopReason: null,
            mode: 'pipeline',
          });
          if (activeTabRef.current !== 'output') setHasUnreadOutput(true);
          return;
        }

        attachSessionStream(result.sessionId, reqId, 'pipeline', { showToast });
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setVmState({
          status: 'error',
          sessionId: null,
          chunks: [],
          compileError: null,
          error:
            err?.message ||
            'Cannot reach compiler backend (ensure node server/index.js is running on port 3001).',
          durationMs: null,
          exitCode: 1,
          stopReason: null,
          mode: 'pipeline',
        });
      }
    },
    [closeActiveStream, attachSessionStream]
  );

  const handleRun = useCallback(() => {
    executeCompileAndRun(code, dialect, { showToast: true });
  }, [code, dialect, executeCompileAndRun]);

  const handleNativeRun = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    const prevSession = activeSessionIdRef.current;
    activeSessionIdRef.current = null;
    closeActiveStream();
    setRunToast(null);
    setActiveTab('output');
    setHasUnreadOutput(false);

    setVmState({
      status: 'compiling',
      sessionId: null,
      chunks: [],
      compileError: null,
      error: null,
      durationMs: null,
      exitCode: 0,
      stopReason: null,
      mode: 'native-only',
    });

    try {
      const res = await runNative(code, dialect, prevSession);
      if (reqId !== reqIdRef.current) return;

      if (res.compileError || !res.sessionId) {
        setVmState({
          status: 'error',
          sessionId: null,
          chunks: [],
          compileError: res.compileError || 'Native compilation failed.',
          error: null,
          durationMs: null,
          exitCode: 1,
          stopReason: null,
          mode: 'native-only',
        });
        return;
      }

      attachSessionStream(res.sessionId, reqId, 'native-only', { showToast: false });
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      setVmState({
        status: 'error',
        sessionId: null,
        chunks: [],
        compileError: null,
        error: err?.message || 'Native runner request failed.',
        durationMs: null,
        exitCode: 1,
        stopReason: null,
        mode: 'native-only',
      });
    }
  }, [code, dialect, closeActiveStream, attachSessionStream]);

  const handleSendInput = useCallback((data) => {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId || !data) return;
    setVmState((prev) => ({
      ...prev,
      chunks: appendChunk(prev.chunks, 'stdin', data),
    }));
    sendSessionInput(sessionId, data).catch(() => {});
  }, []);

  const handleStop = useCallback(() => {
    const sessionId = activeSessionIdRef.current;
    if (!sessionId) return;
    stopSession(sessionId).catch(() => {});
  }, []);

  // Initial compile + run on startup (only update state asynchronously after fetch settles)
  useEffect(() => {
    let cancelled = false;
    const reqId = ++reqIdRef.current;

    compileAndRun(PRESETS.c[0].code, 'c', null)
      .then((result) => {
        if (cancelled || reqId !== reqIdRef.current) return;
        setServerBuildError(result.buildError || null);
        setCompileResult(result);

        if (!result.success) {
          setVmState({
            status: 'compile-error',
            sessionId: null,
            chunks: [],
            compileError: null,
            error: result.errors?.[0]?.message || 'Compilation failed.',
            durationMs: null,
            exitCode: 1,
            stopReason: null,
            mode: 'pipeline',
          });
          return;
        }

        if (result.sessionId) {
          attachSessionStream(result.sessionId, reqId, 'pipeline', { showToast: false });
        }
      })
      .catch(() => {
        // ignore initial offline backend if Vite booted slightly ahead of server
      });

    return () => {
      cancelled = true;
    };
  }, [attachSessionStream]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleRun();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRun]);

  // Real-time SSE auto-recompile when compiler/1_lexer.l, 2_parser.y, or .c files are saved
  useEffect(() => {
    return subscribeServerEvents((evt) => {
      if (evt.type === 'connected') {
        if (evt.buildError) {
          setServerBuildError(evt.buildError);
        }
        return;
      }

      if (evt.type === 'rebuilt') {
        if (evt.success) {
          setServerBuildError(null);
          const { code: c, dialect: d } = latestStateRef.current;
          executeCompileAndRun(c, d, { showToast: true });
        } else {
          setServerBuildError(evt.buildError || 'Compiler rebuild failed.');
          setCompileResult((prev) => ({
            ...(prev || {}),
            success: false,
            failedPhase: 0,
            buildError: evt.buildError || 'Compiler rebuild failed.',
            errors: [
              {
                phase: 0,
                line: 0,
                column: 0,
                message: evt.buildError || 'Compiler rebuild failed.',
              },
            ],
          }));
          setVmState((prev) => ({
            ...prev,
            status: 'compile-error',
            error: evt.buildError || 'Compiler rebuild failed.',
          }));
        }
      }
    });
  }, [executeCompileAndRun]);

  const handleDialectChange = (nextDialect) => {
    const firstPreset = PRESETS[nextDialect][0];
    setDialect(nextDialect);
    setPresetId(firstPreset.id);
    setCode(firstPreset.code);
    setHasUnreadOutput(false);
    executeCompileAndRun(firstPreset.code, nextDialect, { showToast: false });
  };

  const handlePresetChange = (nextPresetId) => {
    const preset = PRESETS[dialect]?.find((p) => p.id === nextPresetId);
    if (!preset) return;
    setPresetId(preset.id);
    setCode(preset.code);
    setHasUnreadOutput(false);
    executeCompileAndRun(preset.code, dialect, { showToast: false });
  };

  const handleTokenClick = (tok) => {
    setHighlightedToken({
      line: tok.line,
      column: tok.column,
      endColumn: tok.endColumn,
      focus: false,
      _ts: Date.now(),
    });
  };

  const handleJumpToLine = (line, column = 1) => {
    setHighlightedToken({
      line,
      column,
      endColumn: column + 6,
      focus: true,
      _ts: Date.now(),
    });
  };

  const startHorizontalResize = (e) => {
    e.preventDefault();
    const onMove = (moveEvent) => {
      if (!workbenchRef.current) return;
      const rect = workbenchRef.current.getBoundingClientRect();
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setLeftWidthPct(Math.max(28, Math.min(68, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const activeTabIndex = TABS.findIndex((t) => t.id === activeTab);
  const prevTab = activeTabIndex > 0 ? TABS[activeTabIndex - 1] : null;
  const nextTab =
    activeTabIndex >= 0 && activeTabIndex < TABS.length - 1
      ? TABS[activeTabIndex + 1]
      : null;

  const activeTiming =
    activeTab === 'output'
      ? compileResult?.totalDurationMs != null
        ? `${compileResult.totalDurationMs} ms`
        : ''
      : compileResult?.phases?.[activeTab]
        ? `${compileResult.phases[activeTab].durationMs} ms`
        : '';

  let consoleLabel = 'Console: Ready';
  let consoleDot = 'bg-[var(--text-muted)]/50';
  if (vmState.status === 'compiling' || vmState.status === 'running') {
    consoleLabel = vmState.status === 'compiling' ? 'Console: Compiling' : 'Console: Running';
    consoleDot = 'bg-amber-400 animate-pulse';
  } else if (vmState.status === 'success') {
    consoleLabel = `Console: Exited (${vmState.durationMs ?? 0} ms)`;
    consoleDot = hasUnreadOutput ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500';
  } else if (vmState.status === 'stopped') {
    consoleLabel = 'Console: Stopped';
    consoleDot = 'bg-amber-500';
  } else if (vmState.status === 'compile-error') {
    consoleLabel = serverBuildError
      ? 'Console: Build Error'
      : `Console: Phase ${compileResult?.failedPhase} Error`;
    consoleDot = 'bg-rose-500';
  } else if (vmState.status === 'error') {
    consoleLabel = 'Console: Runtime Error';
    consoleDot = 'bg-rose-500';
  }

  const renderRightContent = () => {
    if (activeTab === 'output') {
      return (
        <OutputConsole
          compileResult={compileResult}
          vmState={vmState}
          onClearOutput={() =>
            setVmState((prev) => ({
              ...prev,
              chunks: [],
              compileError: null,
              error: null,
              status: prev.status === 'running' ? 'running' : 'idle',
              durationMs: prev.status === 'running' ? prev.durationMs : null,
            }))
          }
          onSelectTab={handleSelectTab}
          onJumpToLine={handleJumpToLine}
          onNativeRun={handleNativeRun}
          onSendInput={handleSendInput}
          onStop={handleStop}
        />
      );
    }

    const phaseRes = compileResult?.phases?.[activeTab];
    const phaseMeta = PHASE_META.find((p) => p.id === activeTab);

    if (serverBuildError) {
      return (
        <div className="h-full overflow-auto">
          <DiagnosticCard
            title="Flex / Bison Build Error (compiler/1_lexer.l or 2_parser.y)"
            errors={[{ line: 0, column: 0, message: serverBuildError }]}
            phaseNum={0}
            showPhaseLink={false}
            onSelectTab={handleSelectTab}
            onJumpToLine={handleJumpToLine}
          />
        </div>
      );
    }

    if (!compileResult || !phaseRes) {
      return (
        <div className="h-full flex flex-col items-center justify-center text-center py-12">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Phase {activeTab} did not run
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-1.5 max-w-sm">
            {compileResult?.failedPhase
              ? `Compilation halted earlier at Phase ${compileResult.failedPhase}.`
              : 'Run the compiler to inspect this phase.'}
          </p>
          {compileResult?.failedPhase && (
            <button
              type="button"
              onClick={() => handleSelectTab(compileResult.failedPhase)}
              className="mt-4 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] cursor-pointer"
            >
              Go to Phase {compileResult.failedPhase} Error
            </button>
          )}
        </div>
      );
    }

    if (!phaseRes.success) {
      return (
        <div className="h-full overflow-auto">
          <DiagnosticCard
            title={`Phase ${activeTab} (${phaseMeta?.name}) Failed`}
            errors={phaseRes.errors}
            phaseNum={activeTab}
            showPhaseLink={false}
            onSelectTab={handleSelectTab}
            onJumpToLine={handleJumpToLine}
            onNativeRun={handleNativeRun}
            isCompiling={vmState.status === 'compiling'}
          />
        </div>
      );
    }

    switch (activeTab) {
      case 1:
        return (
          <Phase1LexicalView
            phaseData={phaseRes.data}
            onTokenClick={handleTokenClick}
            theme={themeId}
          />
        );
      case 2:
        return (
          <Phase2SyntaxView
            ast={phaseRes.data.ast}
            onSelectLine={handleJumpToLine}
            theme={themeId}
          />
        );
      case 3:
        return (
          <Phase3SemanticView
            phaseData={phaseRes.data}
            onJumpToLine={handleJumpToLine}
          />
        );
      case 4:
        return <Phase4IrView phaseData={phaseRes.data} theme={themeId} />;
      case 5:
        return <Phase5OptimizerView phaseData={phaseRes.data} />;
      case 6:
        return (
          <Phase6AssemblyView
            phaseData={phaseRes.data}
            compileResult={compileResult}
            dialect={dialect}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="chronos-shell relative h-screen w-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      <GlobalThemeAtmosphere themeId={themeId} />
      <Navbar
        dialect={dialect}
        onDialectChange={handleDialectChange}
        presetId={presetId}
        onPresetChange={handlePresetChange}
        onResetPreset={() => handlePresetChange(presetId)}
        themeId={themeId}
        onSelectTheme={(nextId) => setThemeId(resolveThemeId(nextId))}
        onRun={handleRun}
        isRunning={vmState.status === 'compiling'}
      />

      {/* Mobile Preset Switcher */}
      <div className="sm:hidden px-4 py-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]">
        <select
          value={presetId}
          onChange={(e) => handlePresetChange(e.target.value)}
          className="w-full py-1 text-xs bg-transparent text-[var(--text-secondary)] focus:outline-none"
        >
          {PRESETS[dialect].map((p) => (
            <option
              key={p.id}
              value={p.id}
              className="bg-[var(--bg-surface-solid)] text-[var(--text-primary)]"
            >
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Live Auto-Rebuild Error Banner (when 1_lexer.l / 2_parser.y save fails) */}
      {serverBuildError && (
        <div className="shrink-0 px-5 py-2 bg-rose-500/10 border-b border-rose-500/30 text-xs font-mono text-rose-500 dark:text-rose-400 flex items-center justify-between gap-4">
          <span className="truncate">
            Flex/Bison Auto-Rebuild Failed: {serverBuildError}
          </span>
          <button
            type="button"
            onClick={() => handleSelectTab('output')}
            className="shrink-0 underline underline-offset-4 cursor-pointer"
          >
            View details
          </button>
        </div>
      )}

      {/* 2-Column Split Workspace */}
      <main
        ref={workbenchRef}
        style={{ '--left-pane-w': `${leftWidthPct}%` }}
        className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden"
      >
        <section className="w-full lg:w-[var(--left-pane-w)] min-h-[340px] lg:min-h-0 lg:h-full shrink-0">
          <CodeEditor
            code={code}
            onChange={(next) => setCode(next)}
            dialect={dialect}
            theme={themeId}
            errors={compileResult?.errors || []}
            highlightedToken={highlightedToken}
            onRunShortcut={handleRun}
          />
        </section>

        <div
          onMouseDown={startHorizontalResize}
          title="Drag to resize"
          className="chronos-split-divider hidden lg:flex items-stretch justify-center w-[5px] -mx-[2px] cursor-col-resize group z-10 shrink-0"
        >
          <div className="w-px bg-[var(--border-hairline)] group-hover:w-[2px] group-hover:bg-[var(--text-muted)] transition-all" />
        </div>

        <section className="relative flex-1 min-w-0 min-h-[460px] lg:min-h-0 flex flex-col bg-[var(--bg-canvas)] border-t lg:border-t-0 border-[var(--border-hairline)] overflow-hidden">
          <PanelThemeAtmosphere themeId={themeId} />

          <PhaseTabs
            tabs={TABS}
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            compileResult={compileResult}
            activeTiming={activeTiming}
          />

          <div className="relative z-10 flex-1 min-h-0 p-6 overflow-hidden">
            {renderRightContent()}
          </div>

          <StepperFooter
            consoleDot={consoleDot}
            consoleLabel={consoleLabel}
            runToast={runToast}
            activeTab={activeTab}
            prevTab={prevTab}
            nextTab={nextTab}
            onSelectTab={handleSelectTab}
          />
        </section>
      </main>
    </div>
  );
}
