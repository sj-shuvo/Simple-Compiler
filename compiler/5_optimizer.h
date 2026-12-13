/*
 * Phase Name: Phase 5 — Code Optimizer Header
 * Input: Unoptimized TAC array g_tac[] from Phase 4
 * Core Logic: Constant folding, copy propagation & dead-code elimination
 * Output: Optimized TAC array g_opt[] + diff rows + transformation log
 */
#ifndef CHRONOS_OPTIMIZER_H
#define CHRONOS_OPTIMIZER_H

#include "4_tac.h"

extern TacInstr g_opt[MAX_TAC];
extern int g_opt_count;

void run_optimizer(void);
void optimizer_print_json(FILE *out, double durationMs);

#endif
