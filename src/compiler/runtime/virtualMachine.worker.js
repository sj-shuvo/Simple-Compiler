/*
 * Phase Name: Runtime — Sandboxed Virtual Machine (Web Worker)
 * Input: Optimized TAC instruction stream + deterministic stdin string
 * Core Algorithm: Stack-frame bytecode interpreter with explicit callStack, pointer cells & stdlib
 * Output: Execution status, stdout buffer, TAC step count, duration, and exit code
 */

const MAX_STEPS = 200000;

function createStdinReader(stdinText = '') {
  const raw = typeof stdinText === 'string' ? stdinText : '';
  let cursor = 0;

  const skipWhitespace = () => {
    while (cursor < raw.length && /\s/.test(raw[cursor])) cursor++;
  };

  const nextToken = () => {
    skipWhitespace();
    if (cursor >= raw.length) return null;
    const start = cursor;
    while (cursor < raw.length && !/\s/.test(raw[cursor])) cursor++;
    return raw.slice(start, cursor);
  };

  const nextLine = () => {
    if (cursor >= raw.length) return '';
    if (raw[cursor] === '\r') cursor++;
    if (raw[cursor] === '\n') cursor++;
    const start = cursor;
    while (cursor < raw.length && raw[cursor] !== '\n') cursor++;
    const line = raw.slice(start, cursor).replace(/\r$/, '');
    if (raw[cursor] === '\n') cursor++;
    return line;
  };

  return {
    readInt() {
      const tok = nextToken();
      if (tok === null) return 0;
      const n = parseInt(tok, 10);
      return Number.isNaN(n) ? 0 : n;
    },
    readDouble() {
      const tok = nextToken();
      if (tok === null) return 0.0;
      const n = parseFloat(tok);
      return Number.isNaN(n) ? 0.0 : n;
    },
    readString() {
      const tok = nextToken();
      return tok === null ? '' : tok;
    },
    readChar() {
      skipWhitespace();
      if (cursor >= raw.length) return '\0';
      return raw[cursor++];
    },
    readLine() {
      return nextLine();
    },
  };
}

function formatPrintf(fmt, args) {
  let argIdx = 0;
  return String(fmt)
    .replace(/%(\.\d+)?([difcs%])/g, (match, prec, spec) => {
      if (spec === '%') return '%';
      const val = args[argIdx++];
      if (spec === 'd' || spec === 'i') return String(Math.trunc(Number(val ?? 0)));
      if (spec === 'f') {
        const num = Number(val ?? 0);
        return prec ? num.toFixed(parseInt(prec.slice(1), 10)) : num.toFixed(6);
      }
      if (spec === 'c') {
        return typeof val === 'number' ? String.fromCharCode(val) : String(val ?? '').charAt(0);
      }
      if (spec === 's') return String(val ?? '');
      return match;
    })
    .replace(/%(\.\d+)?lf/g, (match, prec) => {
      const val = Number(args[argIdx++] ?? 0);
      return prec ? val.toFixed(parseInt(prec.slice(1), 10)) : val.toFixed(6);
    });
}

function formatPrintValue(val) {
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (val === null || val === undefined) return '';
  return String(val);
}

function runStdlibCall(name, args, io) {
  switch (name) {
    case 'puts':
      io.appendStdout(String(args[0] ?? '') + '\n');
      return 0;
    case 'putchar':
      io.appendStdout(
        typeof args[0] === 'number' ? String.fromCharCode(args[0]) : String(args[0] ?? '').charAt(0)
      );
      return 0;
    case 'getchar':
      return io.stdin.readChar().charCodeAt(0) || 0;
    case 'strlen':
      return String(args[0] ?? '').length;
    case 'strcmp': {
      const a = String(args[0] ?? '');
      const b = String(args[1] ?? '');
      return a === b ? 0 : a < b ? -1 : 1;
    }
    case 'strcat':
      return String(args[0] ?? '') + String(args[1] ?? '');
    case 'strcpy':
      return String(args[1] ?? '');
    case 'sqrt':
    case 'std::sqrt':
      return Math.sqrt(Number(args[0] ?? 0));
    case 'pow':
    case 'std::pow':
      return Math.pow(Number(args[0] ?? 0), Number(args[1] ?? 0));
    case 'abs':
    case 'fabs':
    case 'std::abs':
      return Math.abs(Number(args[0] ?? 0));
    case 'ceil':
      return Math.ceil(Number(args[0] ?? 0));
    case 'floor':
      return Math.floor(Number(args[0] ?? 0));
    case 'round':
      return Math.round(Number(args[0] ?? 0));
    case 'sin':
      return Math.sin(Number(args[0] ?? 0));
    case 'cos':
      return Math.cos(Number(args[0] ?? 0));
    case 'tan':
      return Math.tan(Number(args[0] ?? 0));
    case 'log':
      return Math.log(Number(args[0] ?? 1));
    case 'max':
    case 'std::max':
      return Math.max(Number(args[0] ?? 0), Number(args[1] ?? 0));
    case 'min':
    case 'std::min':
      return Math.min(Number(args[0] ?? 0), Number(args[1] ?? 0));
    case 'rand':
      return Math.floor(Math.random() * 32767);
    case 'isdigit':
      return /^[0-9]$/.test(String(args[0] ?? '')) ? 1 : 0;
    case 'isalpha':
      return /^[a-zA-Z]$/.test(String(args[0] ?? '')) ? 1 : 0;
    case 'toupper':
      return String(args[0] ?? '').toUpperCase().charAt(0);
    case 'tolower':
      return String(args[0] ?? '').toLowerCase().charAt(0);
    case 'swap':
    case 'std::swap': {
      const p1 = args[0];
      const p2 = args[1];
      if (p1?.kind === 'var_ptr' && p2?.kind === 'var_ptr') {
        const tmp = p1.env.get(p1.name);
        p1.env.set(p1.name, p2.env.get(p2.name));
        p2.env.set(p2.name, tmp);
      }
      return 0;
    }
    case 'sort':
    case 'std::sort':
      if (Array.isArray(args[0])) args[0].sort((a, b) => Number(a) - Number(b));
      return 0;
    default:
      return undefined;
  }
}

self.onmessage = (event) => {
  const start = performance.now();
  const { instructions = [], stdinText = '' } = event.data || {};
  let stdout = '';
  let steps = 0;

  try {
    if (!Array.isArray(instructions) || instructions.length === 0) {
      self.postMessage({
        status: 'success',
        stdout: '',
        steps: 0,
        durationMs: 0,
        exitCode: 0,
      });
      return;
    }

    const stdin = createStdinReader(stdinText);
    const functions = new Map();
    const labels = new Map();

    for (let i = 0; i < instructions.length; i++) {
      const ins = instructions[i];
      if (ins.op === 'FUNC_BEGIN') {
        functions.set(ins.dest, {
          index: i,
          params: ins.args || [],
          refParamIndices: ins.meta?.refParamIndices || [],
        });
      } else if (ins.op === 'LABEL') {
        labels.set(ins.dest, i);
      }
    }

    const globals = new Map();
    const callStack = [];

    const topFrame = () => (callStack.length > 0 ? callStack[callStack.length - 1] : null);
    const currentEnv = () => (topFrame() ? topFrame().vars : globals);

    const resolve = (ref) => {
      if (ref === null || ref === undefined) return 0;
      if (typeof ref === 'object' && ref.kind === 'const') return ref.value;
      if (typeof ref === 'string') {
        if (ref === 'this' && topFrame()?.thisObj) return topFrame().thisObj;
        const frame = topFrame();
        if (frame?.refs?.has(ref)) {
          const ptr = frame.refs.get(ref);
          if (ptr?.kind === 'var_ptr') return ptr.env.get(ptr.name);
          if (ptr?.kind === 'arr_ptr') return ptr.arr[ptr.idx];
        }
        const env = currentEnv();
        if (env.has(ref)) return env.get(ref);
        if (globals.has(ref)) return globals.get(ref);
        return 0;
      }
      return ref;
    };

    const setVar = (name, value) => {
      const frame = topFrame();
      if (frame?.refs?.has(name)) {
        const ptr = frame.refs.get(name);
        if (ptr?.kind === 'var_ptr') {
          ptr.env.set(ptr.name, value);
          return;
        }
        if (ptr?.kind === 'arr_ptr') {
          ptr.arr[ptr.idx] = value;
          return;
        }
      }
      const env = currentEnv();
      if (frame && !env.has(name) && globals.has(name)) {
        globals.set(name, value);
      } else {
        env.set(name, value);
      }
    };

    const findVarEnv = (name) => {
      const env = currentEnv();
      if (env.has(name)) return env;
      if (globals.has(name)) return globals;
      env.set(name, 0);
      return env;
    };

    // Execute top-level globals outside function bodies
    let pc = 0;
    while (pc < instructions.length) {
      const ins = instructions[pc];
      if (ins.op === 'FUNC_BEGIN') {
        while (pc < instructions.length && instructions[pc].op !== 'FUNC_END') pc++;
        pc++;
        continue;
      }
      if (ins.op === 'ASSIGN') globals.set(ins.dest, resolve(ins.arg1));
      else if (ins.op === 'ARR_ALLOC') {
        const len = Math.max(0, Math.trunc(Number(resolve(ins.arg1))));
        globals.set(ins.dest, new Array(len).fill(0));
      } else if (ins.op === 'ARR_STORE') {
        const arr = globals.get(ins.dest);
        const idx = Math.trunc(Number(resolve(ins.arg1)));
        if (Array.isArray(arr) && idx >= 0 && idx < arr.length) {
          arr[idx] = resolve(ins.arg2);
        }
      }
      pc++;
    }

    const mainFn = functions.get('main');
    if (!mainFn) throw new Error("Runtime error: entry function 'main' not found.");

    callStack.push({
      name: 'main',
      vars: new Map(),
      refs: new Map(),
      thisObj: null,
      returnPc: instructions.length,
      retDest: null,
    });
    pc = mainFn.index + 1;
    let paramBuffer = [];
    let exitCode = 0;

    while (pc < instructions.length && callStack.length > 0) {
      steps++;
      if (steps > MAX_STEPS) {
        self.postMessage({
          status: 'error',
          error: `Execution halted: exceeded ${MAX_STEPS.toLocaleString()} instruction step cap (possible infinite loop).`,
          stdout,
          steps,
          durationMs: Number((performance.now() - start).toFixed(2)),
        });
        return;
      }

      const ins = instructions[pc];

      switch (ins.op) {
        case 'LABEL':
        case 'NOP':
          pc++;
          break;

        case 'ASSIGN':
          setVar(ins.dest, resolve(ins.arg1));
          pc++;
          break;

        case 'ADDR_OF': {
          if (ins.arg2 !== null && ins.arg2 !== undefined) {
            const arr = resolve(ins.arg1);
            const idx = Math.trunc(Number(resolve(ins.arg2)));
            setVar(ins.dest, { kind: 'arr_ptr', arr, idx });
          } else {
            setVar(ins.dest, {
              kind: 'var_ptr',
              env: findVarEnv(ins.arg1),
              name: ins.arg1,
            });
          }
          pc++;
          break;
        }

        case 'DEREF_LOAD': {
          const ptr = resolve(ins.arg1);
          let val = 0;
          if (ptr?.kind === 'var_ptr') val = ptr.env.get(ptr.name);
          else if (ptr?.kind === 'arr_ptr') val = ptr.arr[ptr.idx];
          setVar(ins.dest, val);
          pc++;
          break;
        }

        case 'DEREF_STORE': {
          const ptr = resolve(ins.dest);
          const val = resolve(ins.arg1);
          if (ptr?.kind === 'var_ptr') ptr.env.set(ptr.name, val);
          else if (ptr?.kind === 'arr_ptr') ptr.arr[ptr.idx] = val;
          else throw new Error(`Runtime error: invalid pointer dereference.`);
          pc++;
          break;
        }

        case 'OBJ_ALLOC': {
          const className = ins.arg1;
          const instance = { __class: className, __fields: {} };
          setVar(ins.dest, instance);

          const ctor = functions.get(`${className}.${className}`);
          if (ctor) {
            const frameVars = new Map();
            const argValues = (ins.args || []).map((a) => resolve(a));
            ctor.params.forEach((pName, idx) => frameVars.set(pName, argValues[idx] ?? 0));
            callStack.push({
              name: `${className}.${className}`,
              vars: frameVars,
              refs: new Map(),
              thisObj: instance,
              returnPc: pc + 1,
              retDest: null,
            });
            pc = ctor.index + 1;
          } else {
            pc++;
          }
          break;
        }

        case 'FIELD_LOAD': {
          const obj = resolve(ins.arg1);
          const val = obj?.__fields ? obj.__fields[ins.arg2] ?? 0 : 0;
          setVar(ins.dest, val);
          pc++;
          break;
        }

        case 'FIELD_STORE': {
          const obj = resolve(ins.dest);
          if (obj && typeof obj === 'object' && obj.__fields) {
            obj.__fields[ins.arg1] = resolve(ins.arg2);
          }
          pc++;
          break;
        }

        case 'METHOD_CALL': {
          const method = ins.arg2;
          const argVals = (ins.args || []).map((a) => resolve(a));

          // Java Static classes
          if (ins.meta?.isStatic) {
            const clsName = ins.arg1;
            let res = 0;
            if (clsName === 'Math') {
              if (method === 'sqrt') res = Math.sqrt(Number(argVals[0]));
              else if (method === 'pow') res = Math.pow(Number(argVals[0]), Number(argVals[1]));
              else if (method === 'abs') res = Math.abs(Number(argVals[0]));
              else if (method === 'max') res = Math.max(Number(argVals[0]), Number(argVals[1]));
              else if (method === 'min') res = Math.min(Number(argVals[0]), Number(argVals[1]));
              else if (method === 'floor') res = Math.floor(Number(argVals[0]));
              else if (method === 'ceil') res = Math.ceil(Number(argVals[0]));
              else if (method === 'round') res = Math.round(Number(argVals[0]));
              else if (method === 'sin') res = Math.sin(Number(argVals[0]));
              else if (method === 'cos') res = Math.cos(Number(argVals[0]));
              else if (method === 'tan') res = Math.tan(Number(argVals[0]));
              else if (method === 'log') res = Math.log(Number(argVals[0]));
              else if (method === 'random') res = Math.random();
            } else if (clsName === 'Integer') {
              res =
                method === 'parseInt'
                  ? parseInt(String(argVals[0] ?? '0'), 10) || 0
                  : String(argVals[0] ?? '');
            } else if (clsName === 'Double') {
              res =
                method === 'parseDouble'
                  ? parseFloat(String(argVals[0] ?? '0')) || 0
                  : String(argVals[0] ?? '');
            } else if (clsName === 'Arrays' && method === 'sort') {
              if (Array.isArray(argVals[0])) argVals[0].sort((a, b) => Number(a) - Number(b));
            }
            setVar(ins.dest, res);
            pc++;
            break;
          }

          const targetObj = resolve(ins.arg1);

          // String methods
          if (typeof targetObj === 'string') {
            let res = '';
            if (method === 'length' || method === 'size') res = targetObj.length;
            else if (method === 'charAt') res = targetObj.charAt(Number(argVals[0] ?? 0));
            else if (method === 'substring' || method === 'substr') {
              const s = Number(argVals[0] ?? 0);
              res =
                argVals.length > 1
                  ? method === 'substr'
                    ? targetObj.substr(s, Number(argVals[1]))
                    : targetObj.substring(s, Number(argVals[1]))
                  : targetObj.substring(s);
            } else if (method === 'equals') res = targetObj === String(argVals[0] ?? '');
            else if (method === 'toUpperCase') res = targetObj.toUpperCase();
            else if (method === 'toLowerCase') res = targetObj.toLowerCase();
            setVar(ins.dest, res);
            pc++;
            break;
          }

          // Vector / Array methods
          if (Array.isArray(targetObj)) {
            let res = 0;
            if (method === 'push_back') targetObj.push(argVals[0]);
            else if (method === 'pop_back') targetObj.pop();
            else if (method === 'size') res = targetObj.length;
            else if (method === 'empty') res = targetObj.length === 0;
            else if (method === 'clear') targetObj.length = 0;
            setVar(ins.dest, res);
            pc++;
            break;
          }

          // User class method dispatch
          if (targetObj?.__class) {
            const fn = functions.get(`${targetObj.__class}.${method}`);
            if (!fn) {
              throw new Error(`Runtime error: undefined method '${targetObj.__class}.${method}'.`);
            }
            const frameVars = new Map();
            fn.params.forEach((pName, idx) => frameVars.set(pName, argVals[idx] ?? 0));
            callStack.push({
              name: `${targetObj.__class}.${method}`,
              vars: frameVars,
              refs: new Map(),
              thisObj: targetObj,
              returnPc: pc + 1,
              retDest: ins.dest,
            });
            pc = fn.index + 1;
            break;
          }

          setVar(ins.dest, 0);
          pc++;
          break;
        }

        case 'UNOP': {
          const v = resolve(ins.arg1);
          let res = v;
          if (ins.operator === '-') res = -Number(v);
          else if (ins.operator === '!') res = !v;
          else if (ins.operator === '~') res = ~Math.trunc(Number(v));
          else if (ins.operator === '(int)') res = Math.trunc(Number(v));
          else if (ins.operator === '(double)' || ins.operator === '(float)') res = Number(v);
          setVar(ins.dest, res);
          pc++;
          break;
        }

        case 'BINOP': {
          const a = resolve(ins.arg1);
          const b = resolve(ins.arg2);
          let res = 0;
          switch (ins.operator) {
            case '+':
              res =
                typeof a === 'string' || typeof b === 'string'
                  ? formatPrintValue(a) + formatPrintValue(b)
                  : Number(a) + Number(b);
              break;
            case '-':
              res = Number(a) - Number(b);
              break;
            case '*':
              res = Number(a) * Number(b);
              break;
            case '/': {
              const nb = Number(b);
              if (nb === 0) throw new Error('Runtime error: division by zero.');
              const rawDiv = Number(a) / nb;
              const isIntDiv =
                Number.isInteger(a) &&
                Number.isInteger(b) &&
                !(
                  ins.arg1?.dataType === 'double' ||
                  ins.arg2?.dataType === 'double' ||
                  ins.arg1?.dataType === 'float' ||
                  ins.arg2?.dataType === 'float'
                );
              res = isIntDiv ? Math.trunc(rawDiv) : rawDiv;
              break;
            }
            case '%': {
              const nb = Number(b);
              if (nb === 0) throw new Error('Runtime error: modulo by zero.');
              res = Math.trunc(Number(a)) % Math.trunc(nb);
              break;
            }
            case '&':
              res = Math.trunc(Number(a)) & Math.trunc(Number(b));
              break;
            case '|':
              res = Math.trunc(Number(a)) | Math.trunc(Number(b));
              break;
            case '^':
              res = Math.trunc(Number(a)) ^ Math.trunc(Number(b));
              break;
            case '<<':
              res = Math.trunc(Number(a)) << Math.trunc(Number(b));
              break;
            case '>>':
              res = Math.trunc(Number(a)) >> Math.trunc(Number(b));
              break;
            case '==':
              res = a === b;
              break;
            case '!=':
              res = a !== b;
              break;
            case '<':
              res = Number(a) < Number(b);
              break;
            case '<=':
              res = Number(a) <= Number(b);
              break;
            case '>':
              res = Number(a) > Number(b);
              break;
            case '>=':
              res = Number(a) >= Number(b);
              break;
            case '&&':
              res = Boolean(a) && Boolean(b);
              break;
            case '||':
              res = Boolean(a) || Boolean(b);
              break;
            default:
              res = 0;
          }
          setVar(ins.dest, res);
          pc++;
          break;
        }

        case 'JMP': {
          const target = labels.get(ins.dest);
          if (target === undefined) throw new Error(`Unknown label '${ins.dest}'.`);
          pc = target + 1;
          break;
        }

        case 'JMP_FALSE': {
          const cond = resolve(ins.arg1);
          if (!cond) {
            const target = labels.get(ins.dest);
            if (target === undefined) throw new Error(`Unknown label '${ins.dest}'.`);
            pc = target + 1;
          } else {
            pc++;
          }
          break;
        }

        case 'JMP_TRUE': {
          const cond = resolve(ins.arg1);
          if (cond) {
            const target = labels.get(ins.dest);
            if (target === undefined) throw new Error(`Unknown label '${ins.dest}'.`);
            pc = target + 1;
          } else {
            pc++;
          }
          break;
        }

        case 'PARAM':
          paramBuffer.push(resolve(ins.arg1));
          pc++;
          break;

        case 'CALL': {
          const argValues =
            paramBuffer.length > 0
              ? paramBuffer
              : (ins.args || []).map((a) => resolve(a));
          paramBuffer = [];

          const fn = functions.get(ins.arg1);
          if (!fn) {
            // Try stdlib function
            const stdRes = runStdlibCall(ins.arg1, argValues, {
              stdin,
              appendStdout: (txt) => {
                stdout += txt;
              },
            });
            if (stdRes !== undefined) {
              if (ins.dest) setVar(ins.dest, stdRes);
              pc++;
              break;
            }
            throw new Error(`Runtime error: undefined function '${ins.arg1}'.`);
          }

          const frameVars = new Map();
          const frameRefs = new Map();
          fn.params.forEach((pName, idx) => {
            if (fn.refParamIndices.includes(idx) && argValues[idx]?.kind) {
              frameRefs.set(pName, argValues[idx]);
            } else {
              frameVars.set(pName, argValues[idx] ?? 0);
            }
          });
          callStack.push({
            name: ins.arg1,
            vars: frameVars,
            refs: frameRefs,
            thisObj: null,
            returnPc: pc + 1,
            retDest: ins.dest,
          });
          pc = fn.index + 1;
          break;
        }

        case 'RET':
        case 'FUNC_END': {
          const retVal =
            ins.op === 'RET' && ins.arg1 !== null && ins.arg1 !== undefined
              ? resolve(ins.arg1)
              : 0;
          const popped = callStack.pop();
          if (callStack.length === 0) {
            exitCode = typeof retVal === 'number' ? Math.trunc(retVal) : 0;
            pc = instructions.length;
          } else {
            if (popped.retDest) setVar(popped.retDest, retVal);
            pc = popped.returnPc;
          }
          break;
        }

        case 'ARR_ALLOC': {
          if (Array.isArray(ins.args) && ins.args.length === 2) {
            const rows = Math.max(0, Math.trunc(Number(resolve(ins.args[0]))));
            const cols = Math.max(0, Math.trunc(Number(resolve(ins.args[1]))));
            setVar(
              ins.dest,
              Array.from({ length: rows }, () => new Array(cols).fill(0))
            );
          } else {
            const len = Math.max(0, Math.trunc(Number(resolve(ins.arg1))));
            setVar(ins.dest, new Array(len).fill(0));
          }
          pc++;
          break;
        }

        case 'ARR_LOAD': {
          const arr = resolve(ins.arg1);
          const idx = Math.trunc(Number(resolve(ins.arg2)));
          if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) {
            throw new Error(`Runtime error: array index ${idx} out of bounds.`);
          }
          setVar(ins.dest, arr[idx]);
          pc++;
          break;
        }

        case 'ARR_STORE': {
          const arr = resolve(ins.dest);
          const idx = Math.trunc(Number(resolve(ins.arg1)));
          if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) {
            throw new Error(`Runtime error: array index ${idx} out of bounds.`);
          }
          arr[idx] = resolve(ins.arg2);
          pc++;
          break;
        }

        case 'ARR_LEN': {
          const arr = resolve(ins.arg1);
          setVar(ins.dest, Array.isArray(arr) || typeof arr === 'string' ? arr.length : 0);
          pc++;
          break;
        }

        case 'PRINTF': {
          const fmt = resolve(ins.arg1);
          const vals = (ins.args || []).map((a) => resolve(a));
          stdout += formatPrintf(fmt, vals);
          pc++;
          break;
        }

        case 'PRINT': {
          const vals = (ins.args || []).map((a) => formatPrintValue(resolve(a)));
          stdout += vals.join('');
          if (ins.arg1) stdout += '\n';
          pc++;
          break;
        }

        case 'SCAN': {
          let readVal = 0;
          if (ins.arg1 === 'scanf' && ins.arg2) {
            const fmt = String(ins.arg2);
            if (fmt.includes('%f') || fmt.includes('%lf')) readVal = stdin.readDouble();
            else if (fmt.includes('%s')) readVal = stdin.readString();
            else if (fmt.includes('%c')) readVal = stdin.readChar();
            else readVal = stdin.readInt();
          } else {
            const cur = resolve(ins.dest);
            if (typeof cur === 'string') readVal = stdin.readString();
            else {
              const tok = stdin.readString();
              if (tok === '') readVal = 0;
              else if (!Number.isNaN(Number(tok))) readVal = Number(tok);
              else readVal = tok;
            }
          }
          setVar(ins.dest, readVal);
          pc++;
          break;
        }

        case 'SCAN_CALL': {
          const method = ins.arg1;
          let val = '';
          if (method === 'nextInt' || method === 'nextLong') val = stdin.readInt();
          else if (method === 'nextDouble' || method === 'nextFloat') val = stdin.readDouble();
          else if (method === 'next') val = stdin.readString();
          else if (method === 'nextLine') val = stdin.readLine();
          setVar(ins.dest, val);
          pc++;
          break;
        }

        default:
          pc++;
          break;
      }
    }

    self.postMessage({
      status: 'success',
      stdout,
      steps,
      durationMs: Number((performance.now() - start).toFixed(2)),
      exitCode,
    });
  } catch (err) {
    self.postMessage({
      status: 'error',
      error: err?.message || 'Runtime execution error.',
      stdout,
      steps,
      durationMs: Number((performance.now() - start).toFixed(2)),
    });
  }
};
