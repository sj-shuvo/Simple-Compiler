import crypto from 'node:crypto';

const MAX_STEPS = 200000;
const MAX_OUTPUT_BYTES = 128 * 1024;
const IDLE_TIMEOUT_MS = 60000;
const SESSION_RETENTION_MS = 30000;

function isNumericLiteral(str) {
  return typeof str === 'string' && /^-?\d+(\.\d+)?$/.test(str.trim());
}

function unescapeFormatString(fmt) {
  return String(fmt ?? '')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\r/g, '\r')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function splitArgList(str) {
  if (!str || !str.trim()) return [];
  const items = [];
  let cur = '';
  let inQuotes = false;
  let quoteChar = '"';
  let escaped = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (inQuotes && ch === '\\') {
      cur += ch;
      escaped = true;
      continue;
    }
    if ((ch === '"' || ch === "'") && (!inQuotes || ch === quoteChar)) {
      inQuotes = !inQuotes;
      quoteChar = ch;
      cur += ch;
      continue;
    }
    if (!inQuotes && ch === ',') {
      items.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim().length > 0) items.push(cur.trim());
  return items;
}

function isTruthy(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0 && !Number.isNaN(val);
  if (typeof val === 'string') return val.length > 0 && val !== '0' && val !== 'false';
  return Boolean(val);
}

function formatPrintf(fmtRaw, args) {
  const fmt = unescapeFormatString(fmtRaw);
  let argIdx = 0;
  let out = '';

  for (let i = 0; i < fmt.length; i++) {
    if (fmt[i] !== '%') {
      out += fmt[i];
      continue;
    }
    if (i + 1 >= fmt.length) {
      out += '%';
      break;
    }
    if (fmt[i + 1] === '%') {
      out += '%';
      i++;
      continue;
    }

    const rest = fmt.slice(i + 1);
    const specMatch = rest.match(/^(\.\d+)?([difcsux])/);
    if (!specMatch) {
      out += '%';
      continue;
    }

    const precision = specMatch[1] ? Number(specMatch[1].slice(1)) : null;
    const spec = specMatch[2];
    const val = argIdx < args.length ? args[argIdx++] : 0;

    if (spec === 'd' || spec === 'i' || spec === 'u' || spec === 'x') {
      const n = Math.trunc(Number(val) || 0);
      out += spec === 'x' ? n.toString(16) : String(n);
    } else if (spec === 'f') {
      const n = Number(val) || 0;
      out += n.toFixed(precision !== null ? precision : 6);
    } else if (spec === 'c') {
      if (typeof val === 'string' && val.length > 0) out += val[0];
      else out += String.fromCharCode(Number(val) || 0);
    } else if (spec === 's') {
      out += String(val ?? '');
    }

    i += specMatch[0].length;
  }
  return out;
}

export function startTacSession({
  instructions = [],
  symbols = [],
  sessions,
  emitSessionEvent,
}) {
  const sessionId = crypto.randomUUID();
  const startExec = performance.now();

  const symbolTypes = new Map();
  for (const sym of symbols) {
    if (sym?.name && sym?.type) {
      symbolTypes.set(`${sym.scope || 'global'}::${sym.name}`, sym.type);
      if (!symbolTypes.has(sym.name)) {
        symbolTypes.set(sym.name, sym.type);
      }
    }
  }

  let waitInputResolve = null;
  let inputBuffer = '';

  const session = {
    id: sessionId,
    engine: 'chronos-tac',
    child: null,
    tmpDir: null,
    startExec,
    outputBytes: 0,
    exited: false,
    stopRequested: false,
    stopReason: null,
    history: [],
    subscribers: new Set(),
    idleTimer: null,
    writeInput(data) {
      inputBuffer += String(data ?? '').replace(/\r\n/g, '\n');
      resetIdleTimer();
      if (waitInputResolve) {
        const wake = waitInputResolve;
        waitInputResolve = null;
        wake();
      }
    },
    terminate(reason = 'Stopped by user') {
      if (session.exited) return false;
      session.stopRequested = true;
      session.stopReason = reason;
      if (session.idleTimer) {
        clearTimeout(session.idleTimer);
        session.idleTimer = null;
      }
      if (waitInputResolve) {
        const wake = waitInputResolve;
        waitInputResolve = null;
        wake();
      }
      return true;
    },
  };

  function resetIdleTimer() {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    if (session.exited) return;
    session.idleTimer = setTimeout(() => {
      if (!session.exited) {
        emitErr('\n[Terminated: 60s idle timeout exceeded]\n');
        session.terminate('Idle timeout (60s)');
      }
    }, IDLE_TIMEOUT_MS);
  }

  function emitOut(text) {
    if (session.exited || !text) return;
    const str = String(text);
    session.outputBytes += Buffer.byteLength(str, 'utf8');
    if (session.outputBytes > MAX_OUTPUT_BYTES) {
      emitErr('\n[Terminated: Output limit exceeded]\n');
      session.terminate('Output limit exceeded');
      return;
    }
    resetIdleTimer();
    emitSessionEvent(session, 'stdout', { text: str });
  }

  function emitErr(text) {
    if (session.exited || !text) return;
    emitSessionEvent(session, 'stderr', { text: String(text) });
  }

  function finishSession(exitCode = 0, reason = null) {
    if (session.exited) return;
    session.exited = true;
    if (session.idleTimer) {
      clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
    const durationMs = Number((performance.now() - startExec).toFixed(1));
    emitSessionEvent(session, 'exit', {
      exitCode: reason ? (exitCode || 1) : exitCode,
      durationMs,
      reason,
    });
    setTimeout(() => sessions.delete(sessionId), SESSION_RETENTION_MS);
  }

  function waitForMoreInput() {
    if (session.stopRequested || session.exited) return Promise.resolve();
    return new Promise((resolve) => {
      waitInputResolve = resolve;
    });
  }

  async function readNextToken(mode = 'token') {
    while (!session.stopRequested && !session.exited) {
      if (mode === 'line') {
        const nlIdx = inputBuffer.indexOf('\n');
        if (nlIdx !== -1) {
          const line = inputBuffer.slice(0, nlIdx);
          inputBuffer = inputBuffer.slice(nlIdx + 1);
          return line;
        }
      } else {
        inputBuffer = inputBuffer.replace(/^[ \t\r\n]+/, '');
        const match = inputBuffer.match(/^([^\s]+)(\s|$)/);
        if (match) {
          const tok = match[1];
          inputBuffer = inputBuffer.slice(tok.length);
          if (inputBuffer.startsWith(' ') || inputBuffer.startsWith('\t')) {
            inputBuffer = inputBuffer.slice(1);
          } else if (inputBuffer.startsWith('\n')) {
            inputBuffer = inputBuffer.slice(1);
          }
          return tok;
        }
      }
      await waitForMoreInput();
    }
    return '';
  }

  sessions.set(sessionId, session);
  resetIdleTimer();

  (async () => {
    try {
      // Index functions and labels across TAC instructions
      const functions = new Map();
      const labels = new Map();
      const globalInitIndices = [];

      let currentFunc = null;
      for (let idx = 0; idx < instructions.length; idx++) {
        const ins = instructions[idx];
        if (ins.op === 'FUNC_BEGIN') {
          const params = ins.extra
            ? ins.extra.split(',').map((p) => p.trim()).filter(Boolean)
            : [];
          currentFunc = { name: ins.res, startIdx: idx, endIdx: idx, params };
          functions.set(ins.res, currentFunc);
        } else if (ins.op === 'FUNC_END') {
          if (currentFunc) {
            currentFunc.endIdx = idx;
            currentFunc = null;
          }
        } else if (ins.op === 'LABEL') {
          labels.set(ins.res, idx);
        } else if (!currentFunc) {
          globalInitIndices.push(idx);
        }
      }

      const mainFn = functions.get('main');
      if (!mainFn) {
        emitErr("Runtime error: missing 'main' function in TAC.\n");
        finishSession(1, 'Runtime error');
        return;
      }

      const globals = new Map();
      const callStack = [];
      let pendingParams = [];
      let steps = 0;

      const isFloatVar = (name) => {
        const fnName = callStack.length ? callStack[callStack.length - 1].fnName : 'global';
        const scoped = symbolTypes.get(`fn:${fnName}::${name}`) || symbolTypes.get(name) || '';
        return scoped === 'float' || scoped === 'double';
      };

      const isFloatOperand = (operandStr, resolvedVal) => {
        if (typeof resolvedVal === 'number' && !Number.isInteger(resolvedVal)) return true;
        if (typeof operandStr === 'string' && /^\d+\.\d+$/.test(operandStr.trim())) return true;
        if (typeof operandStr === 'string' && isFloatVar(operandStr.trim())) return true;
        return false;
      };

      const resolveVal = (token) => {
        if (token === undefined || token === null || token === '') return 0;
        const raw = String(token);
        if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
          return unescapeFormatString(raw.slice(1, -1));
        }
        if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) {
          return unescapeFormatString(raw.slice(1, -1));
        }
        if (raw === 'true') return true;
        if (raw === 'false') return false;
        if (isNumericLiteral(raw)) return Number(raw);

        const top = callStack.length ? callStack[callStack.length - 1] : null;
        if (top && top.vars.has(raw)) return top.vars.get(raw);
        if (globals.has(raw)) return globals.get(raw);
        return 0;
      };

      const setVar = (name, val) => {
        const top = callStack.length ? callStack[callStack.length - 1] : null;
        if (top) {
          if (!top.vars.has(name) && globals.has(name)) {
            globals.set(name, val);
          } else {
            top.vars.set(name, val);
          }
        } else {
          globals.set(name, val);
        }
      };

      const getArr = (name) => {
        const top = callStack.length ? callStack[callStack.length - 1] : null;
        if (top && top.vars.has(name)) return top.vars.get(name);
        if (globals.has(name)) return globals.get(name);
        return null;
      };

      async function execInstruction(ins, curPc) {
        switch (ins.op) {
          case 'FUNC_BEGIN':
          case 'LABEL':
            return curPc + 1;

          case 'ASSIGN': {
            const v = resolveVal(ins.arg1);
            setVar(ins.res, v);
            return curPc + 1;
          }

          case 'BINOP': {
            const a = resolveVal(ins.arg1);
            const b = resolveVal(ins.arg2);
            const op = ins.oper;
            let result = 0;

            if (op === '+' && (typeof a === 'string' || typeof b === 'string')) {
              result = String(a) + String(b);
            } else if (op === '+') {
              result = Number(a) + Number(b);
            } else if (op === '-') {
              result = Number(a) - Number(b);
            } else if (op === '*') {
              result = Number(a) * Number(b);
            } else if (op === '/') {
              const nb = Number(b);
              if (nb === 0) {
                throw new Error(`Division by zero at line ${ins.meta?.line ?? '?'}.`);
              }
              const na = Number(a);
              const wantFloat = isFloatOperand(ins.arg1, a) || isFloatOperand(ins.arg2, b);
              result = wantFloat ? na / nb : Math.trunc(na / nb);
            } else if (op === '%') {
              const nb = Math.trunc(Number(b));
              if (nb === 0) {
                throw new Error(`Modulo by zero at line ${ins.meta?.line ?? '?'}.`);
              }
              result = Math.trunc(Number(a)) % nb;
            } else if (op === '==') {
              result = a === b ? 1 : 0;
            } else if (op === '!=') {
              result = a !== b ? 1 : 0;
            } else if (op === '<') {
              result = Number(a) < Number(b) ? 1 : 0;
            } else if (op === '<=') {
              result = Number(a) <= Number(b) ? 1 : 0;
            } else if (op === '>') {
              result = Number(a) > Number(b) ? 1 : 0;
            } else if (op === '>=') {
              result = Number(a) >= Number(b) ? 1 : 0;
            } else if (op === '&&') {
              result = isTruthy(a) && isTruthy(b) ? 1 : 0;
            } else if (op === '||') {
              result = isTruthy(a) || isTruthy(b) ? 1 : 0;
            } else {
              throw new Error(`Unsupported operator '${op}' at line ${ins.meta?.line ?? '?'}.`);
            }

            setVar(ins.res, result);
            return curPc + 1;
          }

          case 'UNOP': {
            const v = resolveVal(ins.arg1);
            const result = ins.oper === '!' ? (isTruthy(v) ? 0 : 1) : -Number(v);
            setVar(ins.res, result);
            return curPc + 1;
          }

          case 'JMP':
          case 'GOTO': {
            const target = labels.get(ins.res);
            if (target === undefined) {
              throw new Error(`Unknown label '${ins.res}'.`);
            }
            return target;
          }

          case 'JMP_FALSE':
          case 'IF_FALSE': {
            const cond = resolveVal(ins.arg1);
            if (!isTruthy(cond)) {
              const target = labels.get(ins.res);
              if (target === undefined) {
                throw new Error(`Unknown label '${ins.res}'.`);
              }
              return target;
            }
            return curPc + 1;
          }

          case 'IF_TRUE': {
            const cond = resolveVal(ins.arg1);
            if (isTruthy(cond)) {
              const target = labels.get(ins.res);
              if (target === undefined) {
                throw new Error(`Unknown label '${ins.res}'.`);
              }
              return target;
            }
            return curPc + 1;
          }

          case 'ARR_ALLOC': {
            const len = Math.max(0, Math.trunc(Number(resolveVal(ins.arg1)) || 0));
            setVar(ins.res, new Array(len).fill(0));
            return curPc + 1;
          }

          case 'ARR_LOAD': {
            const arr = getArr(ins.arg1);
            const idx = Math.trunc(Number(resolveVal(ins.arg2)) || 0);
            if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) {
              throw new Error(`Array index out of bounds (${ins.arg1}[${idx}]) at line ${ins.meta?.line ?? '?'}.`);
            }
            setVar(ins.res, arr[idx]);
            return curPc + 1;
          }

          case 'ARR_STORE': {
            const arr = getArr(ins.res);
            const idx = Math.trunc(Number(resolveVal(ins.arg1)) || 0);
            const val = resolveVal(ins.arg2);
            if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) {
              throw new Error(`Array index out of bounds (${ins.res}[${idx}]) at line ${ins.meta?.line ?? '?'}.`);
            }
            arr[idx] = val;
            return curPc + 1;
          }

          case 'ARR_LEN': {
            const arr = getArr(ins.arg1);
            setVar(ins.res, Array.isArray(arr) ? arr.length : 0);
            return curPc + 1;
          }

          case 'PARAM': {
            pendingParams.push(resolveVal(ins.arg1));
            return curPc + 1;
          }

          case 'CALL': {
            const fn = functions.get(ins.arg1);
            if (!fn) {
              throw new Error(`Undefined function '${ins.arg1}'.`);
            }
            const frameVars = new Map();
            const takeCount = fn.params.length;
            const callArgs = takeCount > 0
              ? pendingParams.splice(Math.max(0, pendingParams.length - takeCount), takeCount)
              : [];
            for (let p = 0; p < fn.params.length; p++) {
              frameVars.set(fn.params[p], callArgs[p] ?? 0);
            }
            callStack.push({
              fnName: fn.name,
              vars: frameVars,
              returnPc: curPc + 1,
              returnVar: ins.res,
            });
            return fn.startIdx + 1;
          }

          case 'RET':
          case 'RETURN': {
            const retVal = ins.arg1 ? resolveVal(ins.arg1) : 0;
            const popped = callStack.pop();
            if (!popped || callStack.length === 0) {
              return -1; // main returned
            }
            if (popped.returnVar) {
              setVar(popped.returnVar, retVal);
            }
            return popped.returnPc;
          }

          case 'FUNC_END': {
            const popped = callStack.pop();
            if (!popped || callStack.length === 0) {
              return -1;
            }
            if (popped.returnVar) {
              setVar(popped.returnVar, 0);
            }
            return popped.returnPc;
          }

          case 'PRINTF': {
            const argTokens = splitArgList(ins.arg2);
            const argVals = argTokens.map((t) => resolveVal(t));
            emitOut(formatPrintf(ins.arg1, argVals));
            return curPc + 1;
          }

          case 'PRINT': {
            const val = ins.arg1 ? resolveVal(ins.arg1) : '';
            emitOut(String(val));
            return curPc + 1;
          }

          case 'PRINTLN': {
            const val = ins.arg1 ? resolveVal(ins.arg1) : '';
            emitOut(`${String(val)}\n`);
            return curPc + 1;
          }

          case 'SCAN': {
            const tok = await readNextToken('token');
            if (session.stopRequested || session.exited) return -1;
            const targetType = symbolTypes.get(`fn:${callStack[callStack.length - 1]?.fnName}::${ins.res}`) ||
              symbolTypes.get(ins.res) ||
              'int';
            let parsed = tok;
            if (targetType === 'int' || targetType === 'bool') {
              const n = parseInt(tok, 10);
              parsed = Number.isNaN(n) ? 0 : n;
            } else if (targetType === 'float' || targetType === 'double') {
              const n = parseFloat(tok);
              parsed = Number.isNaN(n) ? 0 : n;
            } else if (targetType === 'char') {
              parsed = tok ? tok[0] : '\0';
            }
            setVar(ins.res, parsed);
            return curPc + 1;
          }

          case 'SCAN_CALL': {
            const method = ins.arg1 || 'nextInt';
            const raw = await readNextToken(method === 'nextLine' ? 'line' : 'token');
            if (session.stopRequested || session.exited) return -1;
            let parsed = raw;
            if (method === 'nextInt') {
              const n = parseInt(raw, 10);
              parsed = Number.isNaN(n) ? 0 : n;
            } else if (method === 'nextDouble' || method === 'nextFloat') {
              const n = parseFloat(raw);
              parsed = Number.isNaN(n) ? 0 : n;
            } else if (method === 'nextBoolean') {
              parsed = raw.toLowerCase() === 'true';
            }
            setVar(ins.res, parsed);
            return curPc + 1;
          }

          default:
            return curPc + 1;
        }
      }

      // Initialize any top-level global declarations
      for (const gIdx of globalInitIndices) {
        if (session.stopRequested || session.exited) break;
        await execInstruction(instructions[gIdx], gIdx);
      }

      // Enter main()
      callStack.push({
        fnName: 'main',
        vars: new Map(),
        returnPc: -1,
        returnVar: null,
      });

      let pc = mainFn.startIdx + 1;
      while (pc >= 0 && pc < instructions.length && !session.stopRequested && !session.exited) {
        steps++;
        if (steps > MAX_STEPS) {
          emitErr(`\n[Terminated: Exceeded ${MAX_STEPS.toLocaleString()} execution steps — possible infinite loop]\n`);
          session.stopReason = 'Step limit exceeded';
          finishSession(1, 'Step limit exceeded');
          return;
        }

        pc = await execInstruction(instructions[pc], pc);

        if (steps % 2000 === 0) {
          await new Promise((r) => setImmediate(r));
        }
      }

      if (session.stopRequested) {
        finishSession(1, session.stopReason || 'Stopped by user');
      } else {
        finishSession(0, null);
      }
    } catch (err) {
      emitErr(`\nRuntime Error: ${err?.message || 'Execution failed.'}\n`);
      finishSession(1, err?.message || 'Runtime error');
    }
  })();

  return { sessionId };
}
