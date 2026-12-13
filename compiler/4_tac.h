/*
 * Phase Name: Phase 4 — Intermediate Code Generator (TAC) Header
 * Input: Validated AST from Phases 2 & 3
 * Core Logic: Linear Three-Address Code array with virtual registers t0..tN
 * Output: TacInstr array and Phase 4 JSON serializer
 */
#ifndef CHRONOS_TAC_H
#define CHRONOS_TAC_H

#include "ast.h"

#define MAX_TAC 2048

typedef struct {
    int id;
    char op[20];
    char oper[8];
    char arg1[128];
    char arg2[128];
    char res[64];
    char extra[256];
    int line;
    char text[256];
    int removed;
    int modified;
} TacInstr;

extern TacInstr g_tac[MAX_TAC];
extern int g_tac_count;
extern int g_temp_count;
extern int g_label_count;

void tac_format_text(TacInstr *ins);
void run_tac(AstNode *root);
void tac_print_json(FILE *out, double durationMs);

#endif
