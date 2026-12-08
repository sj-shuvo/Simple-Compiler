/*
 * Phase Name: Phase 5 — Code Optimizer
 * Input: Unoptimized Three-Address Code (TAC) from Phase 4
 * Core Algorithm: Multi-pass Constant Folding, Copy Propagation, and Dead-Code Elimination
 * Output: Uniform phase contract with optimized TAC, reduction stats, diff rows & pass log
 */

import { formatInstruction } from './4_intermediateCodeGen.js';

function cloneInstr(instr) {
  return {
    ...instr,
    arg1: instr.arg1 && typeof instr.arg1 === 'object' ? { ...instr.arg1 } : instr.arg1,
    arg2: instr.arg2 && typeof instr.arg2 === 'object' ? { ...instr.arg2 } : instr.arg2,
    args: Array.isArray(instr.args)
      ? instr.args.map((a) => (a && typeof a === 'object' ? { ...a } : a))
      : instr.args,
    meta: { ...(instr.meta || {}) },
  };
}

function isConst(val) {
  return val && typeof val === 'object' && val.kind === 'const';
}

function isVarRef(val) {
  return typeof val === 'string';
}

function makeConst(value, dataType) {
  if (dataType === 'string') return { kind: 'const', value: String(value), dataType: 'string' };
  if (typeof value === 'boolean') return { kind: 'const', value, dataType: 'bool' };
  if (typeof value === 'string') return { kind: 'const', value, dataType: 'string' };
  const inferred = Number.isInteger(value) ? 'int' : 'double';
  return { kind: 'const', value, dataType: dataType || inferred };
}

function evalBinary(op, a, b) {
  const va = a.value;
  const vb = b.value;
  if (op === '+' && (typeof va === 'string' || typeof vb === 'string')) {
    return makeConst(String(va) + String(vb), 'string');
  }
  if (typeof va !== 'number' && typeof va !== 'boolean') return null;
  if (typeof vb !== 'number' && typeof vb !== 'boolean') return null;

  const na = typeof va === 'boolean' ? (va ? 1 : 0) : va;
  const nb = typeof vb === 'boolean' ? (vb ? 1 : 0) : vb;
  const bothInt =
    a.dataType === 'int' && b.dataType === 'int' && Number.isInteger(na) && Number.isInteger(nb);

  switch (op) {
    case '+':
      return makeConst(na + nb, bothInt ? 'int' : 'double');
    case '-':
      return makeConst(na - nb, bothInt ? 'int' : 'double');
    case '*':
      return makeConst(na * nb, bothInt ? 'int' : 'double');
    case '/':
      if (nb === 0) return null;
      return bothInt ? makeConst(Math.trunc(na / nb), 'int') : makeConst(na / nb, 'double');
    case '%':
      if (nb === 0) return null;
      return makeConst(na % nb, 'int');
    case '&':
      return makeConst(Math.trunc(na) & Math.trunc(nb), 'int');
    case '|':
      return makeConst(Math.trunc(na) | Math.trunc(nb), 'int');
    case '^':
      return makeConst(Math.trunc(na) ^ Math.trunc(nb), 'int');
    case '<<':
      return makeConst(Math.trunc(na) << Math.trunc(nb), 'int');
    case '>>':
      return makeConst(Math.trunc(na) >> Math.trunc(nb), 'int');
    case '==':
      return makeConst(va === vb, 'bool');
    case '!=':
      return makeConst(va !== vb, 'bool');
    case '<':
      return makeConst(na < nb, 'bool');
    case '<=':
      return makeConst(na <= nb, 'bool');
    case '>':
      return makeConst(na > nb, 'bool');
    case '>=':
      return makeConst(na >= nb, 'bool');
    case '&&':
      return makeConst(Boolean(va) && Boolean(vb), 'bool');
    case '||':
      return makeConst(Boolean(va) || Boolean(vb), 'bool');
    default:
      return null;
  }
}

function evalUnary(op, a) {
  const v = a.value;
  if (op === '!') return makeConst(!v, 'bool');
  if (op === '~' && typeof v === 'number') return makeConst(~Math.trunc(v), 'int');
  if (op === '-' && typeof v === 'number') return makeConst(-v, a.dataType);
  if (op === '+' && typeof v === 'number') return makeConst(+v, a.dataType);
  if (op === '(int)' && typeof v === 'number') return makeConst(Math.trunc(v), 'int');
  if ((op === '(double)' || op === '(float)') && typeof v === 'number') {
    return makeConst(Number(v), 'double');
  }
  return null;
}

function getUsedVars(instr) {
  const used = [];
  const check = (v) => {
    if (isVarRef(v)) used.push(v);
  };
  if (instr.op === 'ASSIGN' || instr.op === 'UNOP' || instr.op === 'RET' || instr.op === 'DEREF_LOAD') {
    check(instr.arg1);
  } else if (instr.op === 'ADDR_OF') {
    check(instr.arg1);
    check(instr.arg2);
  } else if (instr.op === 'DEREF_STORE') {
    check(instr.dest);
    check(instr.arg1);
  } else if (instr.op === 'BINOP') {
    check(instr.arg1);
    check(instr.arg2);
  } else if (instr.op === 'JMP_FALSE' || instr.op === 'JMP_TRUE' || instr.op === 'PARAM') {
    check(instr.arg1);
  } else if (instr.op === 'ARR_ALLOC') {
    check(instr.arg1);
    for (const a of instr.args || []) check(a);
  } else if (instr.op === 'ARR_LEN' || instr.op === 'FIELD_LOAD') {
    check(instr.arg1);
  } else if (instr.op === 'ARR_LOAD') {
    check(instr.arg1);
    check(instr.arg2);
  } else if (instr.op === 'ARR_STORE') {
    check(instr.dest);
    check(instr.arg1);
    check(instr.arg2);
  } else if (instr.op === 'FIELD_STORE') {
    check(instr.dest);
    check(instr.arg2);
  } else if (instr.op === 'PRINT' || instr.op === 'PRINTF') {
    if (instr.op === 'PRINTF') check(instr.arg1);
    for (const a of instr.args || []) check(a);
  } else if (instr.op === 'CALL' || instr.op === 'OBJ_ALLOC') {
    for (const a of instr.args || []) check(a);
  } else if (instr.op === 'METHOD_CALL') {
    check(instr.arg1);
    for (const a of instr.args || []) check(a);
  }
  return used;
}

function isPureDef(instr) {
  return instr.op === 'ASSIGN' || instr.op === 'BINOP' || instr.op === 'UNOP';
}

export function optimizeIR(irData) {
  const start = performance.now();
  const log = [];
  let constantsFolded = 0;
  let copiesPropagated = 0;
  let deadCodeRemoved = 0;

  try {
    const rawInstructions = Array.isArray(irData?.instructions) ? irData.instructions : [];
    const working = rawInstructions.map((instr, idx) => ({
      ...cloneInstr(instr),
      originId: idx,
      removed: false,
      modified: false,
      optRule: null,
      optNote: null,
    }));

    // Track variables whose address was taken (&x) so pointer writes never get stale propagation
    const addressTakenVars = new Set();
    for (const ins of working) {
      if (ins.op === 'ADDR_OF' && isVarRef(ins.arg1)) {
        addressTakenVars.add(ins.arg1);
      }
    }

    const replaceUsesInInstr = (instr, env) => {
      let changed = false;
      const sub = (val) => {
        if (isVarRef(val) && !addressTakenVars.has(val) && env.has(val)) {
          changed = true;
          return isConst(env.get(val)) ? { ...env.get(val) } : env.get(val);
        }
        return val;
      };

      if (instr.op === 'ASSIGN' || instr.op === 'UNOP' || instr.op === 'RET') {
        instr.arg1 = sub(instr.arg1);
      } else if (instr.op === 'BINOP') {
        instr.arg1 = sub(instr.arg1);
        instr.arg2 = sub(instr.arg2);
      } else if (instr.op === 'JMP_FALSE' || instr.op === 'JMP_TRUE' || instr.op === 'PARAM') {
        instr.arg1 = sub(instr.arg1);
      } else if (instr.op === 'ARR_ALLOC') {
        instr.arg1 = sub(instr.arg1);
        if (Array.isArray(instr.args)) instr.args = instr.args.map(sub);
      } else if (instr.op === 'ARR_LOAD') {
        instr.arg2 = sub(instr.arg2);
      } else if (instr.op === 'ARR_STORE') {
        instr.arg1 = sub(instr.arg1);
        instr.arg2 = sub(instr.arg2);
      } else if (instr.op === 'FIELD_STORE') {
        instr.arg2 = sub(instr.arg2);
      } else if (instr.op === 'DEREF_STORE') {
        instr.arg1 = sub(instr.arg1);
      } else if (instr.op === 'PRINT') {
        instr.args = (instr.args || []).map(sub);
      } else if (instr.op === 'PRINTF') {
        instr.arg1 = sub(instr.arg1);
        instr.args = (instr.args || []).map(sub);
      } else if (instr.op === 'CALL' || instr.op === 'OBJ_ALLOC' || instr.op === 'METHOD_CALL') {
        instr.args = (instr.args || []).map(sub);
      }

      if (changed) {
        instr.text = formatInstruction(instr);
      }
      return changed;
    };

    for (let pass = 1; pass <= 6; pass++) {
      let passChanged = false;

      // Pass A: Local Copy/Constant Propagation + Constant Folding
      let env = new Map();
      for (let i = 0; i < working.length; i++) {
        const instr = working[i];
        if (instr.removed) continue;

        if (
          instr.op === 'FUNC_BEGIN' ||
          instr.op === 'FUNC_END' ||
          instr.op === 'LABEL' ||
          instr.op === 'JMP' ||
          instr.op === 'JMP_FALSE' ||
          instr.op === 'JMP_TRUE'
        ) {
          if (instr.op === 'JMP_FALSE' || instr.op === 'JMP_TRUE') {
            const beforeText = instr.text;
            if (replaceUsesInInstr(instr, env)) {
              copiesPropagated++;
              instr.modified = true;
              instr.optRule = instr.optRule || 'Copy Propagation';
              passChanged = true;
              log.push({
                pass,
                rule: 'Copy Propagation',
                lineInfo: `IR #${instr.originId}`,
                before: beforeText,
                after: instr.text,
                description: 'Propagated known value into branch condition.',
              });
            }
          }
          env = new Map();
          continue;
        }

        const beforeProp = instr.text;
        if (replaceUsesInInstr(instr, env)) {
          copiesPropagated++;
          instr.modified = true;
          instr.optRule = instr.optRule || 'Copy Propagation';
          passChanged = true;
          log.push({
            pass,
            rule: 'Copy Propagation',
            lineInfo: `IR #${instr.originId}`,
            before: beforeProp,
            after: instr.text,
            description: `Substituted known value/alias into '${instr.op}'.`,
          });
        }

        if (instr.op === 'BINOP' && isConst(instr.arg1) && isConst(instr.arg2)) {
          const folded = evalBinary(instr.operator, instr.arg1, instr.arg2);
          if (folded) {
            const beforeFold = instr.text;
            instr.op = 'ASSIGN';
            instr.operator = null;
            instr.arg1 = folded;
            instr.arg2 = null;
            instr.text = formatInstruction(instr);
            instr.modified = true;
            instr.optRule = 'Constant Folding';
            constantsFolded++;
            passChanged = true;
            log.push({
              pass,
              rule: 'Constant Folding',
              lineInfo: `IR #${instr.originId}`,
              before: beforeFold,
              after: instr.text,
              description: `Evaluated constant binary expression at compile time.`,
            });
          }
        } else if (instr.op === 'UNOP' && isConst(instr.arg1)) {
          const folded = evalUnary(instr.operator, instr.arg1);
          if (folded) {
            const beforeFold = instr.text;
            instr.op = 'ASSIGN';
            instr.operator = null;
            instr.arg1 = folded;
            instr.text = formatInstruction(instr);
            instr.modified = true;
            instr.optRule = 'Constant Folding';
            constantsFolded++;
            passChanged = true;
            log.push({
              pass,
              rule: 'Constant Folding',
              lineInfo: `IR #${instr.originId}`,
              before: beforeFold,
              after: instr.text,
              description: `Evaluated constant unary expression at compile time.`,
            });
          }
        }

        const killedName =
          instr.dest &&
          !['ARR_STORE', 'FIELD_STORE', 'DEREF_STORE', 'LABEL'].includes(instr.op)
            ? instr.dest
            : null;

        if (killedName) {
          for (const [k, v] of env.entries()) {
            if (k === killedName || v === killedName) env.delete(k);
          }
        }

        if (instr.op === 'ASSIGN' && instr.dest && !addressTakenVars.has(instr.dest)) {
          if (isConst(instr.arg1) || (isVarRef(instr.arg1) && !addressTakenVars.has(instr.arg1))) {
            if (instr.arg1 !== instr.dest) {
              env.set(instr.dest, isConst(instr.arg1) ? { ...instr.arg1 } : instr.arg1);
            }
          }
        } else if (
          instr.op === 'CALL' ||
          instr.op === 'METHOD_CALL' ||
          instr.op === 'DEREF_STORE' ||
          instr.op === 'FIELD_STORE'
        ) {
          env.clear();
        }
      }

      // Pass B: Dead-Code Elimination (function-scoped liveness check)
      let fnStart = 0;
      while (fnStart < working.length) {
        if (working[fnStart].op !== 'FUNC_BEGIN') {
          fnStart++;
          continue;
        }
        let fnEnd = fnStart + 1;
        while (fnEnd < working.length && working[fnEnd].op !== 'FUNC_END') {
          fnEnd++;
        }

        const readVarsInFn = new Set(addressTakenVars);
        for (let idx = fnStart; idx <= fnEnd && idx < working.length; idx++) {
          const ins = working[idx];
          if (ins.removed) continue;
          for (const u of getUsedVars(ins)) {
            readVarsInFn.add(u);
          }
        }

        let liveInBlock = new Set(readVarsInFn);
        for (let idx = fnEnd; idx >= fnStart; idx--) {
          const ins = working[idx];
          if (ins.removed) continue;

          if (
            ins.op === 'LABEL' ||
            ins.op === 'JMP' ||
            ins.op === 'JMP_FALSE' ||
            ins.op === 'JMP_TRUE' ||
            ins.op === 'FUNC_BEGIN' ||
            ins.op === 'FUNC_END'
          ) {
            liveInBlock = new Set(readVarsInFn);
            continue;
          }

          if (isPureDef(ins) && ins.dest && !addressTakenVars.has(ins.dest)) {
            const isReadAnywhere = readVarsInFn.has(ins.dest);
            const isLiveLocally = liveInBlock.has(ins.dest);
            if (!isReadAnywhere || !isLiveLocally) {
              ins.removed = true;
              ins.optRule = 'Dead-Code Elimination';
              deadCodeRemoved++;
              passChanged = true;
              log.push({
                pass,
                rule: 'Dead-Code Elimination',
                lineInfo: `IR #${ins.originId}`,
                before: ins.text,
                after: '(removed)',
                description: `Variable/register '${ins.dest}' is never read after assignment.`,
              });
              continue;
            }
            liveInBlock.delete(ins.dest);
          }

          for (const u of getUsedVars(ins)) {
            liveInBlock.add(u);
          }
        }

        fnStart = fnEnd + 1;
      }

      if (!passChanged) break;
    }

    const optimizedInstructions = working
      .filter((ins) => !ins.removed)
      .map((ins, newIdx) => ({
        ...ins,
        id: newIdx,
      }));

    const diffRows = working.map((ins) => {
      const orig = rawInstructions[ins.originId];
      const optIndex = ins.removed
        ? null
        : optimizedInstructions.findIndex((o) => o.originId === ins.originId);
      return {
        originalIndex: ins.originId,
        optimizedIndex: optIndex,
        status: ins.removed ? 'removed' : ins.modified ? 'modified' : 'unchanged',
        originalText: orig.text,
        optimizedText: ins.removed ? null : ins.text,
        rule: ins.optRule,
      };
    });

    const originalCount = rawInstructions.length;
    const optimizedCount = optimizedInstructions.length;
    const reductionPercent =
      originalCount > 0
        ? Number((((originalCount - optimizedCount) / originalCount) * 100).toFixed(1))
        : 0;

    const durationMs = Number((performance.now() - start).toFixed(2));
    return {
      success: true,
      durationMs,
      data: {
        originalInstructions: rawInstructions,
        optimizedInstructions,
        diffRows,
        stats: {
          originalCount,
          optimizedCount,
          removedCount: originalCount - optimizedCount,
          reductionPercent,
          constantsFolded,
          copiesPropagated,
          deadCodeRemoved,
        },
        log,
      },
      errors: [],
      summary: `Reduced ${originalCount} -> ${optimizedCount} TAC ops (${reductionPercent}% saved)`,
    };
  } catch (err) {
    return {
      success: false,
      durationMs: Number((performance.now() - start).toFixed(2)),
      data: {
        originalInstructions: [],
        optimizedInstructions: [],
        diffRows: [],
        stats: {
          originalCount: 0,
          optimizedCount: 0,
          removedCount: 0,
          reductionPercent: 0,
          constantsFolded: 0,
          copiesPropagated: 0,
          deadCodeRemoved: 0,
        },
        log: [],
      },
      errors: [
        {
          phase: 5,
          line: 1,
          column: 1,
          message: err?.message || 'Optimizer failed.',
        },
      ],
      summary: 'Optimization crashed safely.',
    };
  }
}
