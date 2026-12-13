import React, { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { Check, ClipboardPaste, Copy } from 'lucide-react';
import { DIALECTS } from '../../data/presets.js';

export default function CodeEditor({
  code,
  onChange,
  dialect,
  theme,
  errors = [],
  highlightedToken,
  onRunShortcut,
}) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationsRef = useRef([]);
  const [copied, setCopied] = useState(false);
  const [pasteNotice, setPasteNotice] = useState(null);

  const dialectMeta = DIALECTS[dialect] || DIALECTS.c;

  const handleBeforeMount = (monaco) => {
    // Dimmed Slate (Dark) — #1E222B canvas
    monaco.editor.defineTheme('chronos-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6F7A90', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'C792EA', fontStyle: 'bold' },
        { token: 'type', foreground: '82AAFF' },
        { token: 'string', foreground: 'C3E88D' },
        { token: 'number', foreground: 'F78C6C' },
        { token: 'operator', foreground: '89DDFF' },
        { token: 'delimiter', foreground: 'A0AABF' },
      ],
      colors: {
        'editor.background': '#1E222B',
        'editor.foreground': '#E3E8F0',
        'editor.lineHighlightBackground': '#252A35',
        'editor.selectionBackground': '#3A4254',
        'editorCursor.foreground': '#2EA07B',
        'editorLineNumber.foreground': '#525C70',
        'editorLineNumber.activeForeground': '#A0AABF',
        'editorGutter.background': '#1E222B',
        'editorWidget.background': '#252A35',
        'editorWidget.border': '#3A4254',
      },
    });

    // Soft Alabaster (Light) — #F5F6F8 canvas
    monaco.editor.defineTheme('chronos-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '7B8496', fontStyle: 'italic' },
        { token: 'keyword', foreground: '7C3AED', fontStyle: 'bold' },
        { token: 'type', foreground: '2563EB' },
        { token: 'string', foreground: '15803D' },
        { token: 'number', foreground: 'B45309' },
        { token: 'operator', foreground: '0E7490' },
        { token: 'delimiter', foreground: '525B6C' },
      ],
      colors: {
        'editor.background': '#F5F6F8',
        'editor.foreground': '#1F2430',
        'editor.lineHighlightBackground': '#ECEFF4',
        'editor.selectionBackground': '#CBD2DF',
        'editorCursor.foreground': '#2C3545',
        'editorLineNumber.foreground': '#9AA3B5',
        'editorLineNumber.activeForeground': '#1F2430',
        'editorGutter.background': '#F5F6F8',
        'editorWidget.background': '#FAFAFC',
        'editorWidget.border': '#CBD2DF',
      },
    });
  };

  const handleMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      if (onRunShortcut) onRunShortcut();
    });

    editor.addAction({
      id: 'chronos-clipboard-paste',
      label: 'Paste',
      contextMenuGroupId: '9_cutcopypaste',
      contextMenuOrder: 3,
      run: async (ed) => {
        try {
          const text = await navigator.clipboard.readText();
          if (text) {
            const selection = ed.getSelection();
            if (selection) {
              ed.executeEdits('chronos-paste', [
                { range: selection, text, forceMoveMarkers: true },
              ]);
            }
          }
        } catch {
          setPasteNotice('Clipboard access blocked — use Ctrl+V');
          setTimeout(() => setPasteNotice(null), 2600);
        }
      },
    });
  };

  const handleCopyClick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setPasteNotice('Copy blocked by browser');
      setTimeout(() => setPasteNotice(null), 2400);
    }
  };

  const handlePasteClick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return;
      const editor = editorRef.current;
      if (editor) {
        const selection = editor.getSelection();
        if (selection) {
          editor.executeEdits('chronos-paste-btn', [
            { range: selection, text, forceMoveMarkers: true },
          ]);
          editor.focus();
          return;
        }
      }
      onChange(text);
    } catch {
      setPasteNotice('Clipboard access blocked — use Ctrl+V');
      setTimeout(() => setPasteNotice(null), 2600);
    }
  };

  // Sync error squiggles into Monaco
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    const markers = (errors || []).map((err) => {
      const line = Math.max(1, Math.min(err.line || 1, model.getLineCount()));
      const maxCol = model.getLineMaxColumn(line);
      const col = Math.max(1, Math.min(err.column || 1, maxCol));
      return {
        severity: monaco.MarkerSeverity.Error,
        startLineNumber: line,
        startColumn: col,
        endLineNumber: line,
        endColumn: Math.min(maxCol, col + 6),
        message: `[Phase ${err.phase}] ${err.message}`,
      };
    });

    monaco.editor.setModelMarkers(model, 'chronos-compiler', markers);
  }, [errors, code]);

  // Bidirectional token / line highlight
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco || !highlightedToken) return;

    const model = editor.getModel();
    if (!model) return;

    const line = Math.max(1, Math.min(highlightedToken.line || 1, model.getLineCount()));
    const maxCol = model.getLineMaxColumn(line);
    const startCol = Math.max(1, Math.min(highlightedToken.column || 1, maxCol));
    const endCol = Math.max(
      startCol + 1,
      Math.min(highlightedToken.endColumn || startCol + 1, maxCol)
    );

    editor.revealLineInCenter(line);
    if (highlightedToken.focus) {
      editor.setPosition({ lineNumber: line, column: startCol });
      editor.focus();
    }

    decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [
      {
        range: new monaco.Range(line, 1, line, 1),
        options: {
          isWholeLine: true,
          className: 'monaco-line-highlight',
        },
      },
      {
        range: new monaco.Range(line, startCol, line, endCol),
        options: {
          inlineClassName: 'monaco-token-highlight',
        },
      },
    ]);
  }, [highlightedToken]);

  const lineCount = code.split('\n').length;

  return (
    <div className="flex flex-col h-full bg-[var(--bg-editor)]">
      {/* Ultra-slim 38px File Bar */}
      <div className="h-[38px] shrink-0 px-4 flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)]">
        <span className="font-mono text-xs font-medium text-[var(--text-secondary)]">
          {dialectMeta.fileName}
        </span>

        <div className="flex items-center gap-3">
          {pasteNotice && (
            <span className="text-[11px] text-amber-500 dark:text-amber-400">
              {pasteNotice}
            </span>
          )}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopyClick}
              title="Copy code"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handlePasteClick}
              title="Paste from clipboard"
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              <ClipboardPaste className="w-3 h-3" />
              <span>Paste</span>
            </button>
          </div>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {lineCount} {lineCount === 1 ? 'line' : 'lines'}
          </span>
        </div>
      </div>

      {/* Distraction-free Monaco Canvas */}
      <div className="flex-1 min-h-0">
        <Editor
          height="100%"
          language={dialectMeta.monacoLang}
          value={code}
          theme={theme === 'dark' ? 'chronos-dark' : 'chronos-light'}
          beforeMount={handleBeforeMount}
          onMount={handleMount}
          onChange={(val) => onChange(val ?? '')}
          options={{
            contextmenu: true,
            fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
            fontSize: 13.5,
            lineHeight: 22.5,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            cursorSmoothCaretAnimation: 'on',
            padding: { top: 16, bottom: 16 },
            renderLineHighlight: 'line',
            tabSize: 4,
            lineNumbersMinChars: 3,
            glyphMargin: false,
            folding: true,
            overviewRulerBorder: false,
            hideCursorInOverviewRuler: true,
            scrollbar: {
              verticalScrollbarSize: 6,
              horizontalScrollbarSize: 6,
            },
          }}
        />
      </div>
    </div>
  );
}
