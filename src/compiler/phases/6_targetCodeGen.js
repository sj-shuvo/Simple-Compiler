/*
 * Phase Name: Phase 6 — Target Code Generator
 * Input: Optimized Three-Address Code (TAC) from Phase 5
 * Core Algorithm: Linear stack-frame allocation & instruction selection to x86-64
 * Output: Uniform phase contract with .data and .text pseudo-x86-64 assembly lines
 */

function isConst(v) {
  return v && typeof v === 'object' && v.kind === 'const';
}

function isStringConst(v) {
  return isConst(v) && v.dataType === 'string';
}

export function generateAssembly(optData) {
  const start = performance.now();

  try {
    const instructions = Array.isArray(optData?.optimizedInstructions)
      ? optData.optimizedInstructions
      : [];

    const dataSection = [];
    const textSection = [];
    const stringLabels = new Map();
    let strCounter = 0;

    const addDataLine = (label, instr, comment = '') => {
      const lineNo = dataSection.length + 1;
      const raw = `${label ? label + ': ' : '    '}${instr}${comment ? '    ; ' + comment : ''}`;
      dataSection.push({ lineNo, label, instr, comment, raw });
    };

    const addTextLine = (label, instr, comment = '') => {
      const lineNo = textSection.length + 1;
      const raw = label
        ? `${label}:`
        : `    ${instr}${comment ? '    ; ' + comment : ''}`;
      textSection.push({ lineNo, label, instr, comment, raw });
    };

    const internString = (val) => {
      if (stringLabels.has(val)) return stringLabels.get(val);
      const lbl = `str_${strCounter++}`;
      stringLabels.set(val, lbl);
      addDataLine(lbl, `.asciz ${JSON.stringify(val)}`, `string literal`);
      return lbl;
    };

    let varOffsets = new Map();
    let currentOffset = 0;

    const getSlot = (ref) => {
      if (isConst(ref)) {
        if (isStringConst(ref)) return `OFFSET FLAT:${internString(ref.value)}`;
        if (typeof ref.value === 'boolean') return ref.value ? '1' : '0';
        return String(ref.value);
      }
      if (!varOffsets.has(ref)) {
        currentOffset += 8;
        varOffsets.set(ref, `[rbp - ${currentOffset}]`);
      }
      return varOffsets.get(ref);
    };

    for (const ins of instructions) {
      if (isStringConst(ins.arg1)) internString(ins.arg1.value);
      if (isStringConst(ins.arg2)) internString(ins.arg2.value);
      for (const a of ins.args || []) {
        if (isStringConst(a)) internString(a.value);
      }
    }

    if (dataSection.length === 0) {
      addDataLine('fmt_int', '.asciz "%d\\n"', 'default integer format');
    }

    addTextLine('', '.globl main', 'program entry point');

    const argRegisters = ['rdi', 'rsi', 'rdx', 'rcx', 'r8', 'r9'];
    let pendingParams = [];

    for (const ins of instructions) {
      switch (ins.op) {
        case 'FUNC_BEGIN': {
          varOffsets = new Map();
          currentOffset = 0;
          pendingParams = [];
          addTextLine(ins.dest, '', `function ${ins.dest}`);
          addTextLine('', 'push rbp', 'save caller base pointer');
          addTextLine('', 'mov rbp, rsp', 'establish stack frame');
          addTextLine('', 'sub rsp, 64', 'reserve local frame space');
          (ins.args || []).forEach((paramName, idx) => {
            const slot = getSlot(paramName);
            const reg = argRegisters[idx] || `stack_arg_${idx}`;
            addTextLine('', `mov ${slot}, ${reg}`, `bind parameter '${paramName}'`);
          });
          break;
        }

        case 'FUNC_END':
          addTextLine('', 'leave', `restore stack frame for ${ins.dest}`);
          addTextLine('', 'ret', `end of ${ins.dest}`);
          break;

        case 'LABEL':
          addTextLine(ins.dest, '', 'branch target');
          break;

        case 'ASSIGN': {
          const dst = getSlot(ins.dest);
          const src = getSlot(ins.arg1);
          const comment = ins.optRule ? `${ins.text} (${ins.optRule})` : ins.text;
          addTextLine('', `mov rax, ${src}`, comment);
          addTextLine('', `mov ${dst}, rax`, `store -> ${ins.dest}`);
          break;
        }

        case 'UNOP': {
          const dst = getSlot(ins.dest);
          const src = getSlot(ins.arg1);
          addTextLine('', `mov rax, ${src}`, ins.text);
          if (ins.operator === '-') addTextLine('', 'neg rax', 'arithmetic negate');
          else if (ins.operator === '~') addTextLine('', 'not rax', 'bitwise invert');
          else if (ins.operator === '!') {
            addTextLine('', 'cmp rax, 0', 'logical not');
            addTextLine('', 'sete al', '');
            addTextLine('', 'movzx rax, al', '');
          }
          addTextLine('', `mov ${dst}, rax`, `store -> ${ins.dest}`);
          break;
        }

        case 'ADDR_OF':
          addTextLine('', `lea rax, ${getSlot(ins.arg1)}`, ins.text);
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, 'store address');
          break;

        case 'DEREF_LOAD':
          addTextLine('', `mov rbx, ${getSlot(ins.arg1)}`, ins.text);
          addTextLine('', 'mov rax, [rbx]', 'dereference pointer');
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, '');
          break;

        case 'DEREF_STORE':
          addTextLine('', `mov rbx, ${getSlot(ins.dest)}`, ins.text);
          addTextLine('', `mov rax, ${getSlot(ins.arg1)}`, 'value to store');
          addTextLine('', 'mov [rbx], rax', 'indirect store');
          break;

        case 'OBJ_ALLOC':
          addTextLine('', `mov rdi, ${ins.arg1}_size`, ins.text);
          addTextLine('', 'call __chronos_alloc_obj', `instantiate ${ins.arg1}`);
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, '');
          break;

        case 'FIELD_LOAD':
          addTextLine('', `mov rax, [${ins.arg1}.${ins.arg2}]`, ins.text);
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, '');
          break;

        case 'FIELD_STORE':
          addTextLine('', `mov rax, ${getSlot(ins.arg2)}`, ins.text);
          addTextLine('', `mov [${ins.dest}.${ins.arg1}], rax`, '');
          break;

        case 'METHOD_CALL':
          (ins.args || []).forEach((a, idx) => {
            addTextLine('', `mov ${argRegisters[idx] || 'rdi'}, ${getSlot(a)}`, `arg ${idx + 1}`);
          });
          addTextLine('', `call ${ins.arg1}.${ins.arg2}`, ins.text);
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, '');
          break;

        case 'BINOP': {
          const dst = getSlot(ins.dest);
          const a1 = getSlot(ins.arg1);
          const a2 = getSlot(ins.arg2);
          addTextLine('', `mov rax, ${a1}`, ins.text);
          if (ins.operator === '+') addTextLine('', `add rax, ${a2}`, 'addition');
          else if (ins.operator === '-') addTextLine('', `sub rax, ${a2}`, 'subtraction');
          else if (ins.operator === '*') addTextLine('', `imul rax, ${a2}`, 'signed multiply');
          else if (ins.operator === '&') addTextLine('', `and rax, ${a2}`, 'bitwise AND');
          else if (ins.operator === '|') addTextLine('', `or rax, ${a2}`, 'bitwise OR');
          else if (ins.operator === '^') addTextLine('', `xor rax, ${a2}`, 'bitwise XOR');
          else if (ins.operator === '<<') {
            addTextLine('', `mov rcx, ${a2}`, 'shift count');
            addTextLine('', 'shl rax, cl', 'shift left');
          } else if (ins.operator === '>>') {
            addTextLine('', `mov rcx, ${a2}`, 'shift count');
            addTextLine('', 'sar rax, cl', 'arithmetic shift right');
          } else if (ins.operator === '/' || ins.operator === '%') {
            addTextLine('', 'cqo', 'sign-extend rax into rdx:rax');
            addTextLine('', `mov rbx, ${a2}`, 'divisor');
            addTextLine('', 'idiv rbx', ins.operator === '/' ? 'quotient in rax' : 'remainder in rdx');
            if (ins.operator === '%') addTextLine('', 'mov rax, rdx', 'move remainder to rax');
          } else {
            addTextLine('', `cmp rax, ${a2}`, `compare (${ins.operator})`);
            const setMap = {
              '==': 'sete',
              '!=': 'setne',
              '<': 'setl',
              '<=': 'setle',
              '>': 'setg',
              '>=': 'setge',
            };
            addTextLine('', `${setMap[ins.operator] || 'setne'} al`, 'set boolean byte');
            addTextLine('', 'movzx rax, al', 'zero-extend to 64-bit');
          }
          addTextLine('', `mov ${dst}, rax`, `store -> ${ins.dest}`);
          break;
        }

        case 'JMP':
          addTextLine('', `jmp ${ins.dest}`, ins.text);
          break;

        case 'JMP_FALSE':
          addTextLine('', `mov rax, ${getSlot(ins.arg1)}`, ins.text);
          addTextLine('', 'cmp rax, 0', 'test condition == false');
          addTextLine('', `je ${ins.dest}`, `branch to ${ins.dest}`);
          break;

        case 'JMP_TRUE':
          addTextLine('', `mov rax, ${getSlot(ins.arg1)}`, ins.text);
          addTextLine('', 'cmp rax, 0', 'test condition != false');
          addTextLine('', `jne ${ins.dest}`, `branch to ${ins.dest}`);
          break;

        case 'PARAM':
          pendingParams.push(ins.arg1);
          break;

        case 'CALL':
          pendingParams.forEach((p, idx) => {
            addTextLine('', `mov ${argRegisters[idx] || 'rdi'}, ${getSlot(p)}`, `arg ${idx + 1}`);
          });
          pendingParams = [];
          addTextLine('', `call ${ins.arg1}`, ins.text);
          if (ins.dest) {
            addTextLine('', `mov ${getSlot(ins.dest)}, rax`, `capture return -> ${ins.dest}`);
          }
          break;

        case 'RET':
          if (ins.arg1 !== null && ins.arg1 !== undefined) {
            addTextLine('', `mov rax, ${getSlot(ins.arg1)}`, ins.text);
          }
          addTextLine('', 'leave', 'unwind stack frame');
          addTextLine('', 'ret', 'return to caller');
          break;

        case 'ARR_ALLOC':
          addTextLine(
            '',
            `lea rax, ${getSlot(ins.dest)}`,
            `allocate array '${ins.dest}'`
          );
          break;

        case 'ARR_LOAD':
          addTextLine('', `mov rcx, ${getSlot(ins.arg2)}`, ins.text);
          addTextLine('', `mov rax, [${ins.arg1} + rcx*8]`, `load ${ins.arg1}[idx]`);
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, '');
          break;

        case 'ARR_STORE':
          addTextLine('', `mov rcx, ${getSlot(ins.arg1)}`, ins.text);
          addTextLine('', `mov rax, ${getSlot(ins.arg2)}`, 'element value');
          addTextLine('', `mov [${ins.dest} + rcx*8], rax`, `store ${ins.dest}[idx]`);
          break;

        case 'ARR_LEN':
          addTextLine('', `mov rax, [${ins.arg1}_len]`, ins.text);
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, '');
          break;

        case 'PRINTF':
          addTextLine(
            '',
            `lea rdi, [${isStringConst(ins.arg1) ? stringLabels.get(ins.arg1.value) : 'fmt_int'}]`,
            ins.text
          );
          (ins.args || []).forEach((arg, idx) => {
            addTextLine(
              '',
              `mov ${argRegisters[idx + 1] || 'rsi'}, ${getSlot(arg)}`,
              `printf arg ${idx + 1}`
            );
          });
          addTextLine('', 'xor eax, eax', 'clear vector reg count');
          addTextLine('', 'call printf@PLT', 'invoke C stdio printf');
          break;

        case 'PRINT':
          (ins.args || []).forEach((arg, idx) => {
            addTextLine('', `mov ${idx === 0 ? 'rdi' : 'rsi'}, ${getSlot(arg)}`, ins.text);
          });
          addTextLine(
            '',
            'call __chronos_print',
            ins.arg1 ? 'print line to stdout' : 'print to stdout'
          );
          break;

        case 'SCAN':
        case 'SCAN_CALL':
          addTextLine('', 'call __chronos_read_stdin', ins.text);
          addTextLine('', `mov ${getSlot(ins.dest)}, rax`, `store stdin -> ${ins.dest}`);
          break;

        default:
          break;
      }
    }

    const fullText = [
      'section .data',
      ...dataSection.map((d) => d.raw),
      '',
      'section .text',
      ...textSection.map((t) => t.raw),
    ].join('\n');

    const durationMs = Number((performance.now() - start).toFixed(2));
    return {
      success: true,
      durationMs,
      data: {
        dataSection,
        textSection,
        fullText,
        totalLines: dataSection.length + textSection.length,
      },
      errors: [],
      summary: `Emitted ${dataSection.length} .data + ${textSection.length} .text x86-64 lines`,
    };
  } catch (err) {
    return {
      success: false,
      durationMs: Number((performance.now() - start).toFixed(2)),
      data: { dataSection: [], textSection: [], fullText: '', totalLines: 0 },
      errors: [
        {
          phase: 6,
          line: 1,
          column: 1,
          message: err?.message || 'Code generation failed.',
        },
      ],
      summary: 'Code generation crashed safely.',
    };
  }
}
