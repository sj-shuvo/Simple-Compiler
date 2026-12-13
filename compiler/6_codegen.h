/*
 * Phase Name: Phase 6 — Target Code Generator Header
 * Input: Optimized TAC array g_opt[] from Phase 5
 * Core Logic: Stack-frame allocation & pseudo-x86-64 instruction selection
 * Output: .data and .text assembly lines serialized as JSON
 */
#ifndef CHRONOS_CODEGEN_H
#define CHRONOS_CODEGEN_H

#include "5_optimizer.h"

typedef struct {
    int lineNo;
    char label[64];
    char instr[160];
    char comment[160];
} AsmLine;

void run_codegen(void);
void codegen_print_json(FILE *out, double durationMs);

#endif
