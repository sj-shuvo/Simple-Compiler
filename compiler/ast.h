/*
 * Phase Name: AST Core — Shared Abstract Syntax Tree Definitions
 * Input: Parser actions in 2_parser.y
 * Core Logic: Uniform AstNode struct, list helpers, and JSON serializer
 * Output: JSON AST structure consumed by Phase 2 UI and Phases 3-4
 */
#ifndef CHRONOS_AST_H
#define CHRONOS_AST_H

#include <stdio.h>

typedef struct AstNode {
    int id;
    char *nodeType;
    int line;
    int column;

    char *name;
    char *op;
    char *dataType;
    char *val;
    int isArray;
    int isPrefix;
    int newline;

    struct AstNode *left;
    struct AstNode *right;
    struct AstNode *cond;
    struct AstNode *init;
    struct AstNode *upd;
    struct AstNode *body;
    struct AstNode *next;
} AstNode;

char *xstrdup(const char *s);
AstNode *ast_new(const char *nodeType, int line, int col);
AstNode *ast_append(AstNode *list, AstNode *item);
int ast_count_nodes(AstNode *root);
void print_json_string(FILE *out, const char *s);
void ast_print_json(FILE *out, AstNode *n);

#endif
