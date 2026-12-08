import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PRESETS } from './compiler/languages/dialects.js';
import {
  PHASE_META,
  runCompilerPipeline,
  subscribePipelineUpdates,
} from './compiler/pipeline.js';
import Navbar from './components/layout/Navbar.jsx';
import StepperFooter from './components/layout/StepperFooter.jsx';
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

export default function App() {
  const [dialect, setDialect] = useState('c');
  const [presetId, setPresetId] = useState(PRESETS.c[0].id);
  const [code, setCode] = useState(PRESETS.c[0].code);
  const [stdinText, setStdinText] = useState(PRESETS.c[0].defaultStdin);
  const [theme, setTheme] = useState('dark');

  const [compileResult, setCompileResult] = useState(() =>
    runCompilerPipeline(PRESETS.c[0].code, 'c')
  );
  const [activeTab, setActiveTab] = useState('output');
  const [highlightedToken, setHighlightedToken] = useState(null);

  const [vmState, setVmState] = useState({
    status: 'idle', // idle | compiling | running | success | error | compile-error
    stdout: '',
    error: null,
    steps: 0,
    durationMs: null,
    exitCode: 0,
  });

  const [hasUnreadOutput, setHasUnreadOutput] = useState(false);
  const [runToast, setRunToast] = useState(null);
  const [leftWidthPct, setLeftWidthPct] = useState(46);

  const workbenchRef = useRef(null);
  const workerRef = useRef(null);
  const timeoutRef = useRef(null);
  const toastTimerRef = useRef(null);
  const activeTabRef = useRef(activeTab);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const handleSelectTab = useCallback((nextTab) => {
    setActiveTab(nextTab);
    if (nextTab === 'output') {
      setHasUnreadOutput(false);
      setRunToast(null);
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const terminateWorker = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      terminateWorker();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [terminateWorker]);

  const showOutputToast = useCallback((durationMs) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setRunToast(`Executed in ${durationMs ?? 0} ms`);
    toastTimerRef.current = setTimeout(() => setRunToast(null), 4500);
  }, []);

  const executeInWorker = useCallback(
    (instructions, inputStr) => {
      terminateWorker();
      setVmState({
        status: 'running',
        stdout: '',
        error: null,
        steps: 0,
        durationMs: null,
        exitCode: 0,
      });

      const worker = new Worker(
        new URL('./compiler/runtime/virtualMachine.worker.js', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      timeoutRef.current = setTimeout(() => {
        if (workerRef.current === worker) {
          worker.terminate();
          workerRef.current = null;
          setVmState({
            status: 'error',
            stdout: '',
            error:
              'Execution halted: exceeded 3-second timeout limit (possible infinite loop).',
            steps: 0,
            durationMs: 3000,
            exitCode: 1,
          });
          if (activeTabRef.current !== 'output') setHasUnreadOutput(true);
        }
      }, 3000);

      worker.onmessage = (event) => {
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        const msg = event.data || {};
        if (msg.status === 'success') {
          setVmState({
            status: 'success',
            stdout: msg.stdout || '',
            error: null,
            steps: msg.steps || 0,
            durationMs: msg.durationMs ?? 0,
            exitCode: msg.exitCode ?? 0,
          });
          if (activeTabRef.current !== 'output') {
            setHasUnreadOutput(true);
            showOutputToast(msg.durationMs ?? 0);
          }
        } else {
          setVmState({
            status: 'error',
            stdout: msg.stdout || '',
            error: msg.error || 'Runtime error.',
            steps: msg.steps || 0,
            durationMs: msg.durationMs ?? 0,
            exitCode: 1,
          });
          if (activeTabRef.current !== 'output') setHasUnreadOutput(true);
        }
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };

      worker.onerror = (err) => {
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        setVmState({
          status: 'error',
          stdout: '',
          error: err?.message || 'Web Worker crashed unexpectedly.',
          steps: 0,
          durationMs: 0,
          exitCode: 1,
        });
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };

      worker.postMessage({ instructions, stdinText: inputStr });
    },
    [terminateWorker, showOutputToast]
  );

  const handleRun = useCallback(() => {
    setRunToast(null);
    setVmState((prev) => ({ ...prev, status: 'compiling', error: null }));

    const result = runCompilerPipeline(code, dialect);
    setCompileResult(result);

    if (!result.success) {
      setVmState({
        status: 'compile-error',
        stdout: '',
        error: result.errors?.[0]
          ? `Phase ${result.failedPhase} Error (L${result.errors[0].line}:${result.errors[0].column}): ${result.errors[0].message}`
          : `Compilation failed at Phase ${result.failedPhase}.`,
        steps: 0,
        durationMs: null,
        exitCode: 1,
      });
      if (activeTabRef.current !== 'output') setHasUnreadOutput(true);
      return;
    }

    const optimizedInstructions =
      result.phases?.[5]?.data?.optimizedInstructions || [];
    executeInWorker(optimizedInstructions, stdinText);
  }, [code, dialect, stdinText, executeInWorker]);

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

  // Real-time HMR auto-recompile when 1_lexer.l or 2_parser.y is saved in the IDE
  useEffect(() => {
    return subscribePipelineUpdates(() => {
      handleRun();
    });
  }, [handleRun]);

  const handleDialectChange = (nextDialect) => {
    terminateWorker();
    const firstPreset = PRESETS[nextDialect][0];
    setDialect(nextDialect);
    setPresetId(firstPreset.id);
    setCode(firstPreset.code);
    setStdinText(firstPreset.defaultStdin);
    setRunToast(null);
    setHasUnreadOutput(false);
    setVmState({
      status: 'idle',
      stdout: '',
      error: null,
      steps: 0,
      durationMs: null,
      exitCode: 0,
    });
    setCompileResult(runCompilerPipeline(firstPreset.code, nextDialect));
  };

  const handlePresetChange = (nextPresetId) => {
    terminateWorker();
    const preset = PRESETS[dialect]?.find((p) => p.id === nextPresetId);
    if (!preset) return;
    setPresetId(preset.id);
    setCode(preset.code);
    setStdinText(preset.defaultStdin);
    setRunToast(null);
    setHasUnreadOutput(false);
    setVmState({
      status: 'idle',
      stdout: '',
      error: null,
      steps: 0,
      durationMs: null,
      exitCode: 0,
    });
    setCompileResult(runCompilerPipeline(preset.code, dialect));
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
      ? compileResult
        ? `${compileResult.totalDurationMs} ms`
        : ''
      : compileResult?.phases?.[activeTab]
        ? `${compileResult.phases[activeTab].durationMs} ms`
        : '';

  let consoleLabel = 'Console: Ready';
  let consoleDot = 'bg-[var(--text-muted)]/50';
  if (vmState.status === 'compiling' || vmState.status === 'running') {
    consoleLabel = 'Console: Running';
    consoleDot = 'bg-amber-400 animate-pulse';
  } else if (vmState.status === 'success') {
    consoleLabel = `Console: Exited (${vmState.durationMs} ms)`;
    consoleDot = hasUnreadOutput ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500';
  } else if (vmState.status === 'compile-error') {
    consoleLabel = `Console: Phase ${compileResult?.failedPhase} Error`;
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
          stdinText={stdinText}
          onStdinChange={setStdinText}
          onClearOutput={() =>
            setVmState((prev) => ({
              ...prev,
              stdout: '',
              error: null,
              status: 'idle',
              steps: 0,
              durationMs: null,
            }))
          }
          onSelectTab={handleSelectTab}
          onJumpToLine={handleJumpToLine}
        />
      );
    }

    const phaseRes = compileResult?.phases?.[activeTab];
    const phaseMeta = PHASE_META.find((p) => p.id === activeTab);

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
            theme={theme}
          />
        );
      case 2:
        return (
          <Phase2SyntaxView
            ast={phaseRes.data.ast}
            onSelectLine={handleJumpToLine}
            theme={theme}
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
        return <Phase4IrView phaseData={phaseRes.data} theme={theme} />;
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
    <div className="h-screen w-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      <Navbar
        dialect={dialect}
        onDialectChange={handleDialectChange}
        presetId={presetId}
        onPresetChange={handlePresetChange}
        onResetPreset={() => handlePresetChange(presetId)}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onRun={handleRun}
        isRunning={vmState.status === 'compiling' || vmState.status === 'running'}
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
            theme={theme}
            errors={compileResult?.errors || []}
            highlightedToken={highlightedToken}
            onRunShortcut={handleRun}
          />
        </section>

        <div
          onMouseDown={startHorizontalResize}
          title="Drag to resize"
          className="hidden lg:flex items-stretch justify-center w-[5px] -mx-[2px] cursor-col-resize group z-10 shrink-0"
        >
          <div className="w-px bg-[var(--border-hairline)] group-hover:w-[2px] group-hover:bg-[var(--text-muted)] transition-all" />
        </div>

        <section className="flex-1 min-w-0 min-h-[460px] lg:min-h-0 flex flex-col bg-[var(--bg-canvas)] border-t lg:border-t-0 border-[var(--border-hairline)]">
          <PhaseTabs
            tabs={TABS}
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            compileResult={compileResult}
            activeTiming={activeTiming}
          />

          <div className="flex-1 min-h-0 p-6 overflow-hidden">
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
