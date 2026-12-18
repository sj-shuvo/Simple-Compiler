/*
 * Phase Name: Phase 3 — Symbol Table Header
 * Input: Symbol declarations collected during Semantic Analysis
 * Core Logic: Fixed-capacity array-based symbol table for viva clarity
 * Output: Scoped lookup, duplicate checks, and JSON serialization
 */
#ifndef CHRONOS_SYMTAB_H
#define CHRONOS_SYMTAB_H

#include <stdio.h>

#define MAX_SYMBOLS 512

typedef struct {
    char *name;
    char *type;
    char *kind;
    char *scope;
    int line;
    int sizeBytes;
    int isArray;
} Symbol;

typedef struct {
    char *name;
    char *returnType;
    int paramCount;
} FuncSig;

void symtab_reset(void);
int symtab_sizeBytes_for(const char *type, int isArray, int arrayLen);
Symbol *symtab_find_in_scope(const char *name, const char *scope);
int symtab_exists_in_scope(const char *name, const char *scope);
Symbol *symtab_find(const char *name, const char *fnScope);
int symtab_lookup(const char *name, const char *fnScope);
void symtab_add(const char *name, const char *type, const char *kind, const char *scope, int line, int sizeBytes, int isArray);
void symtab_add_func(const char *name, const char *retType, int paramCount);
FuncSig *symtab_find_func(const char *name);
int symtab_func_count(void);
void symtab_print_json(FILE *out);

#endif
