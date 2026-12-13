export const PHASE_META = [
  { id: 1, key: 'lexical', shortLabel: '1. Lexical', name: 'Lexical Analysis' },
  { id: 2, key: 'syntax', shortLabel: '2. Syntax', name: 'Syntax Analysis (AST)' },
  { id: 3, key: 'semantic', shortLabel: '3. Semantic', name: 'Semantic & Symbol Table' },
  { id: 4, key: 'ir', shortLabel: '4. IR', name: 'Intermediate Code (TAC)' },
  { id: 5, key: 'optimizer', shortLabel: '5. Optimizer', name: 'Code Optimizer' },
  { id: 6, key: 'codegen', shortLabel: '6. Assembly', name: 'Target Assembly (x86-64)' },
];

export async function compileAndRun(code, language = 'c', previousSessionId = null) {
  const response = await fetch('/api/compile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language, previousSessionId }),
  });

  if (!response.ok) {
    throw new Error(`Compiler server error (${response.status})`);
  }

  return response.json();
}

export async function runNative(code, language = 'c', previousSessionId = null) {
  const response = await fetch('/api/run-native', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language, previousSessionId }),
  });

  if (!response.ok) {
    throw new Error(`Native runner error (${response.status})`);
  }

  return response.json();
}

export function subscribeSessionStream(sessionId, handlers = {}) {
  if (!sessionId || typeof EventSource === 'undefined') return () => {};

  const source = new EventSource(`/api/session/${encodeURIComponent(sessionId)}/stream`);
  let finished = false;

  source.addEventListener('stdout', (event) => {
    try {
      const payload = JSON.parse(event.data);
      handlers.onStdout?.(payload.text ?? '');
    } catch {
      // ignore parse errors
    }
  });

  source.addEventListener('stderr', (event) => {
    try {
      const payload = JSON.parse(event.data);
      handlers.onStderr?.(payload.text ?? '');
    } catch {
      // ignore parse errors
    }
  });

  source.addEventListener('exit', (event) => {
    finished = true;
    source.close();
    try {
      const payload = JSON.parse(event.data);
      handlers.onExit?.(payload);
    } catch {
      handlers.onExit?.({ exitCode: 0, durationMs: 0 });
    }
  });

  source.onerror = () => {
    if (!finished) {
      source.close();
      handlers.onError?.(new Error('Terminal stream disconnected unexpectedly.'));
    }
  };

  return () => {
    finished = true;
    source.close();
  };
}

export async function sendSessionInput(sessionId, data) {
  if (!sessionId) return { ok: false };
  const response = await fetch(`/api/session/${encodeURIComponent(sessionId)}/input`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  });
  return response.json();
}

export async function stopSession(sessionId) {
  if (!sessionId) return { ok: false };
  const response = await fetch(`/api/session/${encodeURIComponent(sessionId)}/stop`, {
    method: 'POST',
  });
  return response.json();
}

export function subscribeServerEvents(onEvent) {
  if (typeof EventSource === 'undefined') return () => {};

  const source = new EventSource('/api/events');
  source.onmessage = (msg) => {
    try {
      const payload = JSON.parse(msg.data);
      onEvent(payload);
    } catch {
      // ignore malformed SSE heartbeat/messages
    }
  };

  return () => {
    source.close();
  };
}
