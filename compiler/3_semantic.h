/*
 * Phase Name: Phase 3 — Semantic Analyzer Header
 * Input: AST root from Phase 2
 * Core Logic: Two-pass function registration, strict type checks & arity checks
 * Output: SemanticResult struct with line-by-line suggestions and JSON printer
 */
#ifndef CHRONOS_SEMANTIC_H
#define CHRONOS_SEMANTIC_H

#include "ast.h"

typedef struct {
    int line;
    int column;
    char message[256];
    char suggestion[256];
} SemError;

typedef struct {
    int success;
    int scopePassed;
    int declPassed;
    int typePassed;
    int arityPassed;
    SemError errors[32];
    int errorCount;
} SemanticResult;

SemanticResult run_semantic(AstNode *root);
void semantic_print_json(FILE *out, SemanticResult *res, double durationMs);

#endif
