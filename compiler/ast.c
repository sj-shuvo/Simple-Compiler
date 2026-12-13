/*
 * Phase Name: AST Core — Abstract Syntax Tree Implementation
 * Input: Node creation calls from 2_parser.y
 * Core Logic: Allocates AstNode records, links lists, and escapes JSON strings
 * Output: Valid JSON tree serialized to stdout by main.c
 */
#include "ast.h"
#include <stdlib.h>
#include <string.h>

static int g_next_ast_id = 1;

char *xstrdup(const char *s) {
    if (!s) return NULL;
    size_t len = strlen(s);
    char *copy = (char *)malloc(len + 1);
    if (copy) memcpy(copy, s, len + 1);
    return copy;
}

AstNode *ast_new(const char *nodeType, int line, int col) {
    AstNode *n = (AstNode *)calloc(1, sizeof(AstNode));
    n->id = g_next_ast_id++;
    n->nodeType = xstrdup(nodeType);
    n->line = line > 0 ? line : 1;
    n->column = col > 0 ? col : 1;
    return n;
}

AstNode *ast_append(AstNode *list, AstNode *item) {
    if (!item) return list;
    if (!list) return item;
    AstNode *cur = list;
    while (cur->next) cur = cur->next;
    cur->next = item;
    return list;
}

int ast_count_nodes(AstNode *root) {
    if (!root) return 0;
    return 1 + ast_count_nodes(root->left) + ast_count_nodes(root->right) +
           ast_count_nodes(root->cond) + ast_count_nodes(root->init) +
           ast_count_nodes(root->upd) + ast_count_nodes(root->body) +
           ast_count_nodes(root->next);
}

void print_json_string(FILE *out, const char *s) {
    fputc('"', out);
    if (s) {
        for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
            if (*p == '"') fputs("\\\"", out);
            else if (*p == '\\') fputs("\\\\", out);
            else if (*p == '\n') fputs("\\n", out);
            else if (*p == '\r') fputs("\\r", out);
            else if (*p == '\t') fputs("\\t", out);
            else if (*p < 0x20) fprintf(out, "\\u%04x", *p);
            else fputc(*p, out);
        }
    }
    fputc('"', out);
}

static void print_node_list(FILE *out, AstNode *head) {
    fputc('[', out);
    AstNode *cur = head;
    int first = 1;
    while (cur) {
        if (!first) fputc(',', out);
        ast_print_json(out, cur);
        first = 0;
        cur = cur->next;
    }
    fputc(']', out);
}

void ast_print_json(FILE *out, AstNode *n) {
    if (!n) {
        fputs("null", out);
        return;
    }
    fprintf(out, "{\"id\":\"ast_%d\",\"nodeType\":", n->id);
    print_json_string(out, n->nodeType);
    fprintf(out, ",\"line\":%d,\"column\":%d", n->line, n->column);

    if (strcmp(n->nodeType, "Program") == 0) {
        fputs(",\"dialect\":", out);
        print_json_string(out, n->dataType ? n->dataType : "c");
        fputs(",\"body\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "ClassDecl") == 0) {
        fputs(",\"name\":", out);
        print_json_string(out, n->name);
        fputs(",\"members\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "FunctionDecl") == 0) {
        fputs(",\"name\":", out);
        print_json_string(out, n->name);
        fputs(",\"returnType\":", out);
        print_json_string(out, n->dataType ? n->dataType : "void");
        fputs(",\"params\":", out);
        print_node_list(out, n->left);
        fputs(",\"body\":", out);
        ast_print_json(out, n->body);
    } else if (strcmp(n->nodeType, "Param") == 0) {
        fputs(",\"name\":", out);
        print_json_string(out, n->name);
        fputs(",\"dataType\":", out);
        print_json_string(out, n->dataType);
        fprintf(out, ",\"isArray\":%s", n->isArray ? "true" : "false");
    } else if (strcmp(n->nodeType, "Block") == 0) {
        fputs(",\"statements\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "DeclList") == 0) {
        fputs(",\"declarations\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "VarDecl") == 0) {
        fputs(",\"name\":", out);
        print_json_string(out, n->name);
        fputs(",\"dataType\":", out);
        print_json_string(out, n->dataType);
        fputs(",\"init\":", out);
        ast_print_json(out, n->init);
    } else if (strcmp(n->nodeType, "ArrayDecl") == 0) {
        fputs(",\"name\":", out);
        print_json_string(out, n->name);
        fputs(",\"dataType\":", out);
        print_json_string(out, n->dataType);
        fputs(",\"sizeExpr\":", out);
        ast_print_json(out, n->left);
        fputs(",\"init\":", out);
        ast_print_json(out, n->init);
    } else if (strcmp(n->nodeType, "ArrayLiteral") == 0) {
        fputs(",\"elements\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "IfStmt") == 0) {
        fputs(",\"condition\":", out);
        ast_print_json(out, n->cond);
        fputs(",\"consequent\":", out);
        ast_print_json(out, n->body);
        fputs(",\"alternate\":", out);
        ast_print_json(out, n->right);
    } else if (strcmp(n->nodeType, "WhileStmt") == 0) {
        fputs(",\"condition\":", out);
        ast_print_json(out, n->cond);
        fputs(",\"body\":", out);
        ast_print_json(out, n->body);
    } else if (strcmp(n->nodeType, "ForStmt") == 0) {
        fputs(",\"init\":", out);
        ast_print_json(out, n->init);
        fputs(",\"condition\":", out);
        ast_print_json(out, n->cond);
        fputs(",\"update\":", out);
        ast_print_json(out, n->upd);
        fputs(",\"body\":", out);
        ast_print_json(out, n->body);
    } else if (strcmp(n->nodeType, "ReturnStmt") == 0) {
        fputs(",\"value\":", out);
        ast_print_json(out, n->left);
    } else if (strcmp(n->nodeType, "ExprStmt") == 0) {
        fputs(",\"expression\":", out);
        ast_print_json(out, n->left);
    } else if (strcmp(n->nodeType, "PrintStmt") == 0) {
        fputs(",\"mode\":", out);
        print_json_string(out, n->op ? n->op : "print");
        fputs(",\"formatExpr\":", out);
        ast_print_json(out, n->left);
        fputs(",\"items\":", out);
        print_node_list(out, n->body);
        fprintf(out, ",\"newline\":%s", n->newline ? "true" : "false");
    } else if (strcmp(n->nodeType, "ScanStmt") == 0) {
        fputs(",\"mode\":", out);
        print_json_string(out, n->op ? n->op : "scanf");
        fputs(",\"targets\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "ScanTarget") == 0) {
        fputs(",\"name\":", out);
        print_json_string(out, n->name);
    } else if (strcmp(n->nodeType, "Assign") == 0) {
        fputs(",\"operator\":", out);
        print_json_string(out, n->op);
        fputs(",\"target\":", out);
        ast_print_json(out, n->left);
        fputs(",\"value\":", out);
        ast_print_json(out, n->right);
    } else if (strcmp(n->nodeType, "BinaryExpr") == 0) {
        fputs(",\"operator\":", out);
        print_json_string(out, n->op);
        fputs(",\"left\":", out);
        ast_print_json(out, n->left);
        fputs(",\"right\":", out);
        ast_print_json(out, n->right);
    } else if (strcmp(n->nodeType, "UnaryExpr") == 0) {
        fputs(",\"operator\":", out);
        print_json_string(out, n->op);
        fputs(",\"operand\":", out);
        ast_print_json(out, n->left);
    } else if (strcmp(n->nodeType, "UpdateExpr") == 0) {
        fputs(",\"operator\":", out);
        print_json_string(out, n->op);
        fprintf(out, ",\"prefix\":%s", n->isPrefix ? "true" : "false");
        fputs(",\"argument\":", out);
        ast_print_json(out, n->left);
    } else if (strcmp(n->nodeType, "CallExpr") == 0) {
        fputs(",\"callee\":", out);
        print_json_string(out, n->name);
        fputs(",\"args\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "MethodCallExpr") == 0) {
        fputs(",\"object\":", out);
        ast_print_json(out, n->left);
        fputs(",\"method\":", out);
        print_json_string(out, n->name);
        fputs(",\"args\":", out);
        print_node_list(out, n->body);
    } else if (strcmp(n->nodeType, "ArrayAccess") == 0) {
        fputs(",\"array\":", out);
        ast_print_json(out, n->left);
        fputs(",\"index\":", out);
        ast_print_json(out, n->right);
    } else if (strcmp(n->nodeType, "MemberExpr") == 0) {
        fputs(",\"object\":", out);
        ast_print_json(out, n->left);
        fputs(",\"property\":", out);
        print_json_string(out, n->name);
    } else if (strcmp(n->nodeType, "Identifier") == 0) {
        fputs(",\"name\":", out);
        print_json_string(out, n->name);
    } else if (strcmp(n->nodeType, "Literal") == 0) {
        fputs(",\"dataType\":", out);
        print_json_string(out, n->dataType);
        fputs(",\"value\":", out);
        if (n->dataType && (strcmp(n->dataType, "int") == 0 || strcmp(n->dataType, "double") == 0 || strcmp(n->dataType, "bool") == 0)) {
            fputs(n->val ? n->val : "0", out);
        } else {
            print_json_string(out, n->val ? n->val : "");
        }
    }
    fputc('}', out);
}
