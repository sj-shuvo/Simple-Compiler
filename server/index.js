import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { startTacSession } from './tacRunner.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const COMPILER_DIR = path.join(ROOT_DIR, 'compiler');
const BUILD_DIR = path.join(COMPILER_DIR, 'build');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const IS_WIN = process.platform === 'win32';
const MINICC_BIN = path.join(BUILD_DIR, IS_WIN ? 'minicc.exe' : 'minicc');
const MINICC_NEXT_BIN = path.join(BUILD_DIR, IS_WIN ? 'minicc_next.exe' : 'minicc_next');
const PORT = Number(process.env.PORT || 3001);

const COMPILE_TIMEOUT_MS = 8000;
const IDLE_TIMEOUT_MS = 60000;
const MAX_OUTPUT_BYTES = 128 * 1024;
const SESSION_RETENTION_MS = 30000;

const C_UNBUF_SOURCE = `#include <stdio.h>
__attribute__((constructor))
static void __chronos_disable_buffering(void) {
    setvbuf(stdout, NULL, _IONBF, 0);
    setvbuf(stderr, NULL, _IONBF, 0);
}
`;

const JAVA_LAUNCHER_SOURCE = `import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Locale;

public class __ChronosLauncher {
    private static PrintStream createUnbuffered(FileDescriptor fd) {
        OutputStream raw = new FileOutputStream(fd);
        return new PrintStream(raw, true) {
            @Override public void write(int b) { super.write(b); super.flush(); }
            @Override public void write(byte[] buf, int off, int len) { super.write(buf, off, len); super.flush(); }
            @Override public void print(boolean b) { super.print(b); super.flush(); }
            @Override public void print(char c) { super.print(c); super.flush(); }
            @Override public void print(int i) { super.print(i); super.flush(); }
            @Override public void print(long l) { super.print(l); super.flush(); }
            @Override public void print(float f) { super.print(f); super.flush(); }
            @Override public void print(double d) { super.print(d); super.flush(); }
            @Override public void print(char[] s) { super.print(s); super.flush(); }
            @Override public void print(String s) { super.print(s); super.flush(); }
            @Override public void print(Object obj) { super.print(obj); super.flush(); }
            @Override public PrintStream format(String format, Object... args) {
                super.format(format, args);
                super.flush();
                return this;
            }
            @Override public PrintStream format(Locale l, String format, Object... args) {
                super.format(l, format, args);
                super.flush();
                return this;
            }
        };
    }

    public static void main(String[] args) throws Exception {
        System.setOut(createUnbuffered(FileDescriptor.out));
        System.setErr(createUnbuffered(FileDescriptor.err));
        String target = args[0];
        Class<?> cls = Class.forName(target);
        Method m = cls.getMethod("main", String[].class);
        m.setAccessible(true);
        try {
            m.invoke(null, (Object) new String[0]);
        } catch (InvocationTargetException ite) {
            Throwable cause = ite.getCause() != null ? ite.getCause() : ite;
            cause.printStackTrace();
            System.exit(1);
        }
    }
}
`;

function probeCommand(cmd) {
  const finder = IS_WIN ? 'where' : 'which';
  try {
    const out = execFileSync(finder, [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const firstLine = out.split(/\r?\n/).find((line) => line.trim().length > 0);
    return firstLine ? firstLine.trim() : null;
  } catch {
    return null;
  }
}

function detectFirst(candidates) {
  for (const name of candidates) {
    const resolved = probeCommand(name);
    if (resolved) return { name, path: resolved };
  }
  return null;
}

const toolchain = {
  flex: detectFirst(['flex', 'win_flex']),
  bison: detectFirst(['bison', 'win_bison']),
  gcc: detectFirst(['gcc']),
  gpp: detectFirst(['g++']),
  javac: detectFirst(['javac']),
  java: detectFirst(['java']),
};

console.log('[chronos-server] Detected toolchain:');
Object.entries(toolchain).forEach(([key, info]) => {
  console.log(`  - ${key.padEnd(6)}: ${info ? `${info.name} (${info.path})` : 'NOT FOUND'}`);
});

const sseClients = new Set();
const buildState = {
  ready: false,
  building: false,
  lastError: null,
  durationMs: 0,
};
let currentBuildPromise = Promise.resolve({ success: true, durationMs: 0, buildError: null });

function broadcastSse(payload) {
  const data = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function replaceBinaryAtomically(srcPath, destPath) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      fs.renameSync(srcPath, destPath);
      return;
    } catch (err) {
      if (attempt === 5) throw err;
      await sleepMs(40 * (attempt + 1));
    }
  }
}

async function buildCompilerBinary() {
  if (!toolchain.flex || !toolchain.bison || !toolchain.gcc) {
    const missing = ['flex', 'bison', 'gcc'].filter((t) => !toolchain[t]).join(', ');
    buildState.ready = false;
    buildState.lastError = `Missing native build tools: ${missing}`;
    return { success: false, durationMs: 0, buildError: buildState.lastError };
  }

  const start = performance.now();
  buildState.building = true;

  try {
    fs.mkdirSync(BUILD_DIR, { recursive: true });

    const parserC = path.join(BUILD_DIR, 'parser.tab.c');
    const lexerC = path.join(BUILD_DIR, 'lex.yy.c');

    execFileSync(
      toolchain.bison.path,
      ['-d', '-o', parserC, path.join(COMPILER_DIR, '2_parser.y')],
      { cwd: COMPILER_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );

    const lexOutput = execFileSync(
      toolchain.flex.path,
      ['-t', path.join(COMPILER_DIR, '1_lexer.l')],
      { cwd: COMPILER_DIR, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    fs.writeFileSync(lexerC, lexOutput, 'utf8');

    const cSources = [
      parserC,
      lexerC,
      path.join(COMPILER_DIR, 'ast.c'),
      path.join(COMPILER_DIR, 'symtab.c'),
      path.join(COMPILER_DIR, '3_semantic.c'),
      path.join(COMPILER_DIR, '4_tac.c'),
      path.join(COMPILER_DIR, '5_optimizer.c'),
      path.join(COMPILER_DIR, '6_codegen.c'),
      path.join(COMPILER_DIR, 'main.c'),
    ];

    execFileSync(
      toolchain.gcc.path,
      ['-std=c99', '-O2', '-Wall', '-Wextra', `-I${COMPILER_DIR}`, `-I${BUILD_DIR}`, '-o', MINICC_NEXT_BIN, ...cSources],
      { cwd: ROOT_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );

    await replaceBinaryAtomically(MINICC_NEXT_BIN, MINICC_BIN);

    const durationMs = Number((performance.now() - start).toFixed(1));
    buildState.ready = true;
    buildState.building = false;
    buildState.lastError = null;
    buildState.durationMs = durationMs;
    console.log(`[chronos-server] Built ${path.basename(MINICC_BIN)} cleanly in ${durationMs} ms`);
    return { success: true, durationMs, buildError: null };
  } catch (err) {
    try {
      if (fs.existsSync(MINICC_NEXT_BIN)) fs.unlinkSync(MINICC_NEXT_BIN);
    } catch {
      // ignore cleanup
    }
    const durationMs = Number((performance.now() - start).toFixed(1));
    const stderr = (err.stderr || err.message || 'Unknown build error').toString().trim();
    buildState.ready = false;
    buildState.building = false;
    buildState.lastError = stderr;
    buildState.durationMs = durationMs;
    console.error(`[chronos-server] Rebuild failed (${durationMs} ms):\n${stderr}`);
    return { success: false, durationMs, buildError: stderr };
  }
}

function enqueueBuild() {
  const next = currentBuildPromise.then(() => buildCompilerBinary());
  currentBuildPromise = next.catch((err) => ({
    success: false,
    durationMs: 0,
    buildError: err?.message || 'Build failed',
  }));
  return currentBuildPromise;
}

function runMinicc(code, dialect) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      MINICC_BIN,
      ['-', dialect || 'c'],
      { cwd: ROOT_DIR, timeout: COMPILE_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && !stdout) {
          reject(new Error(stderr || error.message));
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch (parseErr) {
          reject(new Error(`Invalid compiler JSON: ${parseErr.message}\n${stderr || stdout.slice(0, 300)}`));
        }
      },
    );

    child.stdin.write(code ?? '');
    child.stdin.end();
  });
}

function runCompileCommand(bin, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd: cwd || ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killChildTree(child);
    }, COMPILE_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < 128 * 1024) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 128 * 1024) stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ exitCode: 1, stdout, stderr: `${stderr}\n${err.message}`.trim() });
    });

    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({
        exitCode: timedOut ? 124 : (exitCode ?? 0),
        stdout,
        stderr: timedOut ? `${stderr}\nNative compilation timed out.`.trim() : stderr,
      });
    });
  });
}

function cleanupDirWithRetry(dirPath, attempt = 0) {
  if (!dirPath) return;
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    if (attempt < 5) {
      setTimeout(() => cleanupDirWithRetry(dirPath, attempt + 1), 150 * (attempt + 1));
    }
  }
}

function killChildTree(child) {
  if (!child || child.killed) return;
  const pid = child.pid;
  if (!pid) return;

  if (IS_WIN) {
    try {
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
      });
      return;
    } catch {
      // Fallback to child.kill if taskkill failed or process already exited
    }
  }
  try {
    child.kill('SIGKILL');
  } catch {
    // ignore
  }
}

function extractJavaClassName(code) {
  const publicMatch = String(code).match(/\bpublic\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
  if (publicMatch) return publicMatch[1];
  const anyClassMatch = String(code).match(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/);
  return anyClassMatch ? anyClassMatch[1] : 'Main';
}

const sessions = new Map();

function writeSseEvent(res, eventName, dataObj) {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`);
}

function emitSessionEvent(session, eventName, dataObj) {
  const record = { event: eventName, data: dataObj };
  session.history.push(record);

  for (const res of session.subscribers) {
    try {
      writeSseEvent(res, eventName, dataObj);
      if (eventName === 'exit') {
        res.end();
      }
    } catch {
      session.subscribers.delete(res);
    }
  }
  if (eventName === 'exit') {
    session.subscribers.clear();
  }
}

function terminateSession(sessionId, reason = 'Stopped by user') {
  const session = sessions.get(sessionId);
  if (!session || session.exited) return false;

  if (typeof session.terminate === 'function') {
    return session.terminate(reason);
  }

  session.stopReason = reason;
  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }
  killChildTree(session.child);
  return true;
}

function resetIdleTimer(session) {
  if (session.idleTimer) clearTimeout(session.idleTimer);
  if (session.exited) return;
  session.idleTimer = setTimeout(() => {
    if (!session.exited) {
      session.stopReason = 'Idle timeout (60s)';
      emitSessionEvent(session, 'stderr', {
        text: '\n[Terminated: 60s idle timeout exceeded]\n',
      });
      killChildTree(session.child);
    }
  }, IDLE_TIMEOUT_MS);
}

async function compileAndStartNativeSession(code, language) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronos-run-'));
  const startCompile = performance.now();

  try {
    let execBin = null;
    let execArgs = [];

    if (language === 'c') {
      if (!toolchain.gcc) {
        cleanupDirWithRetry(tmpDir);
        return { error: 'gcc compiler not found on host PATH.' };
      }
      const srcFile = path.join(tmpDir, 'main.c');
      const unbufFile = path.join(tmpDir, '__chronos_unbuf.c');
      const binFile = path.join(tmpDir, IS_WIN ? 'prog.exe' : 'prog');
      fs.writeFileSync(srcFile, code, 'utf8');
      fs.writeFileSync(unbufFile, C_UNBUF_SOURCE, 'utf8');

      const compileRes = await runCompileCommand(
        toolchain.gcc.path,
        [srcFile, unbufFile, '-o', binFile, '-lm'],
        tmpDir,
      );
      if (compileRes.exitCode !== 0) {
        cleanupDirWithRetry(tmpDir);
        return { error: compileRes.stderr || 'GCC compilation failed.' };
      }
      execBin = binFile;
      execArgs = [];
    } else if (language === 'cpp') {
      if (!toolchain.gpp || !toolchain.gcc) {
        cleanupDirWithRetry(tmpDir);
        return { error: 'g++/gcc compiler not found on host PATH.' };
      }
      const srcFile = path.join(tmpDir, 'main.cpp');
      const unbufC = path.join(tmpDir, '__chronos_unbuf.c');
      const unbufO = path.join(tmpDir, '__chronos_unbuf.o');
      const binFile = path.join(tmpDir, IS_WIN ? 'prog.exe' : 'prog');
      fs.writeFileSync(srcFile, code, 'utf8');
      fs.writeFileSync(unbufC, C_UNBUF_SOURCE, 'utf8');

      const unbufCompile = await runCompileCommand(
        toolchain.gcc.path,
        ['-c', unbufC, '-o', unbufO],
        tmpDir,
      );
      if (unbufCompile.exitCode !== 0) {
        cleanupDirWithRetry(tmpDir);
        return { error: unbufCompile.stderr || 'Failed to build C++ unbuffering helper.' };
      }

      const compileRes = await runCompileCommand(
        toolchain.gpp.path,
        ['-std=c++17', srcFile, unbufO, '-o', binFile],
        tmpDir,
      );
      if (compileRes.exitCode !== 0) {
        cleanupDirWithRetry(tmpDir);
        return { error: compileRes.stderr || 'G++ compilation failed.' };
      }
      execBin = binFile;
      execArgs = [];
    } else if (language === 'java') {
      if (!toolchain.javac || !toolchain.java) {
        cleanupDirWithRetry(tmpDir);
        return { error: 'javac/java JDK not found on host PATH.' };
      }
      const className = extractJavaClassName(code);
      const srcFile = path.join(tmpDir, `${className}.java`);
      const launcherFile = path.join(tmpDir, '__ChronosLauncher.java');
      fs.writeFileSync(srcFile, code, 'utf8');
      fs.writeFileSync(launcherFile, JAVA_LAUNCHER_SOURCE, 'utf8');

      const compileRes = await runCompileCommand(
        toolchain.javac.path,
        [srcFile, launcherFile],
        tmpDir,
      );
      if (compileRes.exitCode !== 0) {
        cleanupDirWithRetry(tmpDir);
        return { error: compileRes.stderr || 'javac compilation failed.' };
      }
      execBin = toolchain.java.path;
      execArgs = ['-cp', tmpDir, '__ChronosLauncher', className];
    } else {
      cleanupDirWithRetry(tmpDir);
      return { error: `Unsupported language: ${language}` };
    }

    const sessionId = crypto.randomUUID();
    const startExec = performance.now();
    const child = spawn(execBin, execArgs, {
      cwd: tmpDir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const session = {
      id: sessionId,
      engine: 'native',
      child,
      tmpDir,
      startExec,
      compileDurationMs: Number((startExec - startCompile).toFixed(1)),
      outputBytes: 0,
      exited: false,
      stopReason: null,
      history: [],
      subscribers: new Set(),
      idleTimer: null,
    };

    sessions.set(sessionId, session);
    resetIdleTimer(session);

    const handleChunk = (streamName, chunk) => {
      if (session.exited) return;
      const text = chunk.toString('utf8');
      session.outputBytes += Buffer.byteLength(text, 'utf8');

      if (session.outputBytes > MAX_OUTPUT_BYTES) {
        session.stopReason = 'Output limit exceeded';
        emitSessionEvent(session, 'stderr', {
          text: '\n[Terminated: Output limit exceeded]\n',
        });
        terminateSession(sessionId, 'Output limit exceeded');
        return;
      }

      resetIdleTimer(session);
      emitSessionEvent(session, streamName, { text });
    };

    child.stdout.on('data', (chunk) => handleChunk('stdout', chunk));
    child.stderr.on('data', (chunk) => handleChunk('stderr', chunk));

    child.on('error', (err) => {
      if (session.exited) return;
      emitSessionEvent(session, 'stderr', { text: `${err.message}\n` });
    });

    child.on('close', (exitCode) => {
      if (session.exited) return;
      session.exited = true;
      if (session.idleTimer) {
        clearTimeout(session.idleTimer);
        session.idleTimer = null;
      }
      const durationMs = Number((performance.now() - session.startExec).toFixed(1));
      emitSessionEvent(session, 'exit', {
        exitCode: session.stopReason ? (exitCode ?? 1) : (exitCode ?? 0),
        durationMs,
        reason: session.stopReason || null,
      });

      cleanupDirWithRetry(session.tmpDir);
      setTimeout(() => sessions.delete(sessionId), SESSION_RETENTION_MS);
    });

    return { sessionId, compileDurationMs: session.compileDurationMs };
  } catch (err) {
    cleanupDirWithRetry(tmpDir);
    return { error: err?.message || 'Failed to launch native execution session.' };
  }
}

// Always rebuild minicc(.exe) cleanly on server startup
enqueueBuild();

// Dual Windows/Linux watcher: fs.watch + fs.watchFile polling (250ms debounce)
let watchTimer = null;
function scheduleRebuild(filename) {
  if (!filename) return;
  if (watchTimer) clearTimeout(watchTimer);
  watchTimer = setTimeout(async () => {
    console.log(`[chronos-server] Detected change in compiler/${filename} -> rebuilding...`);
    const result = await enqueueBuild();
    broadcastSse({
      type: 'rebuilt',
      file: filename,
      success: result.success,
      durationMs: result.durationMs,
      buildError: result.buildError,
    });
  }, 250);
}

fs.watch(COMPILER_DIR, { recursive: false }, (_eventType, filename) => {
  if (!filename) return;
  if (filename.startsWith('build')) return;
  if (!/\.(l|y|c|h)$/i.test(filename)) return;
  scheduleRebuild(filename);
});

try {
  for (const entry of fs.readdirSync(COMPILER_DIR)) {
    if (!/\.(l|y|c|h)$/i.test(entry)) continue;
    const fullPath = path.join(COMPILER_DIR, entry);
    fs.watchFile(fullPath, { interval: 300 }, (curr, prev) => {
      if (curr.mtimeMs !== prev.mtimeMs) {
        scheduleRebuild(entry);
      }
    });
  }
} catch (watchErr) {
  console.warn('[chronos-server] watchFile setup warning:', watchErr.message);
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', async (_req, res) => {
  await currentBuildPromise;
  res.json({
    ok: true,
    toolchain,
    compilerReady: buildState.ready,
    buildError: buildState.lastError,
    activeSessions: sessions.size,
  });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'connected', compilerReady: buildState.ready, buildError: buildState.lastError })}\n\n`);
  sseClients.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

app.post('/api/compile', async (req, res) => {
  const { code = '', language = 'c', previousSessionId = null } = req.body || {};

  if (previousSessionId) {
    terminateSession(previousSessionId, 'Restarted by user');
  }

  await currentBuildPromise;

  if (buildState.lastError || !fs.existsSync(MINICC_BIN)) {
    const rebuild = await enqueueBuild();
    if (!rebuild.success) {
      return res.json({
        success: false,
        failedPhase: 0,
        buildError: rebuild.buildError,
        compileError: rebuild.buildError,
        errors: [{
          phase: 0,
          line: 1,
          column: 1,
          message: rebuild.buildError,
          suggestion: 'Fix the Flex (.l) or Bison (.y) syntax error in compiler/.',
        }],
        phases: {},
        sessionId: null,
        status: 'error',
        engine: 'chronos-tac',
        totalDurationMs: 0,
      });
    }
  }

  try {
    const compilerReport = await runMinicc(code, language);

    if (!compilerReport.success) {
      return res.json({
        ...compilerReport,
        buildError: null,
        compileError: null,
        sessionId: null,
        status: 'error',
        engine: 'chronos-tac',
      });
    }

    const instructions = compilerReport.phases?.['4']?.data?.instructions || [];
    const symbols = compilerReport.phases?.['3']?.data?.symbols || [];
    const launched = startTacSession({
      instructions,
      symbols,
      sessions,
      emitSessionEvent,
    });

    return res.json({
      ...compilerReport,
      buildError: null,
      compileError: null,
      sessionId: launched.sessionId,
      status: 'running',
      engine: 'chronos-tac',
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      failedPhase: 0,
      compileError: err.message,
      errors: [{ phase: 0, line: 1, column: 1, message: err.message }],
      phases: {},
      sessionId: null,
      status: 'error',
      engine: 'chronos-tac',
      totalDurationMs: 0,
    });
  }
});

app.post('/api/run-native', async (req, res) => {
  const { code = '', language = 'c', previousSessionId = null } = req.body || {};

  if (previousSessionId) {
    terminateSession(previousSessionId, 'Restarted by user');
  }

  try {
    const launched = await compileAndStartNativeSession(code, language);
    if (launched.error) {
      return res.json({
        success: false,
        compileError: launched.error,
        sessionId: null,
        status: 'native-compile-error',
        engine: 'native',
      });
    }

    return res.json({
      success: true,
      compileError: null,
      sessionId: launched.sessionId,
      status: 'running',
      engine: 'native',
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      compileError: err.message,
      sessionId: null,
      status: 'error',
      engine: 'native',
    });
  }
});

app.get('/api/session/:id/stream', (req, res) => {
  const session = sessions.get(req.params.id);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  if (!session) {
    writeSseEvent(res, 'stderr', { text: 'Session expired or not found.\n' });
    writeSseEvent(res, 'exit', { exitCode: 1, durationMs: 0, reason: 'Session not found' });
    res.end();
    return;
  }

  for (const item of session.history) {
    writeSseEvent(res, item.event, item.data);
  }

  if (session.exited) {
    res.end();
    return;
  }

  session.subscribers.add(res);
  req.on('close', () => {
    session.subscribers.delete(res);
  });
});

app.post('/api/session/:id/input', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session || session.exited) {
    return res.status(404).json({ ok: false, error: 'Session is not running.' });
  }

  const data = String(req.body?.data ?? '');
  try {
    if (typeof session.writeInput === 'function') {
      session.writeInput(data);
    } else {
      session.child.stdin.write(data);
      resetIdleTimer(session);
    }
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/session/:id/stop', (req, res) => {
  const stopped = terminateSession(req.params.id, 'Stopped by user');
  return res.json({ ok: stopped });
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

function cleanupAllSessions() {
  for (const [id, session] of sessions.entries()) {
    if (!session.exited) {
      terminateSession(id, 'Server shutting down');
    }
    cleanupDirWithRetry(session.tmpDir);
  }
}

process.on('SIGINT', () => {
  cleanupAllSessions();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupAllSessions();
  process.exit(0);
});

app.listen(PORT, () => {
  console.log(`[chronos-server] Listening on http://localhost:${PORT}`);
});
