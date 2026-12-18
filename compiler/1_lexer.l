%{
/*
 * Phase Name: Phase 1 — Lexical Analyzer (Flex Specification)
 * Input: Raw C, C++, or Java source code stream via stdin/file
 * Core Logic: Macro-expanded regex rules tracking tokens, line/col & lexical errors
 * Output: Bison token IDs + g_tokens[] array serialized to JSON
 */
#define YY_NO_UNISTD_H
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "ast.h"
#include "parser.tab.h"

typedef struct {
    int id;
    char *type;
    char *category;
    char *value;
    int line;
    int column;
    int endColumn;
} LexToken;

typedef struct {
    int line;
    int column;
    char message[256];
    char suggestion[256];
} LexError;

#define MAX_LEX_TOKENS 4096
#define MAX_LEX_ERRORS 64

LexToken g_tokens[MAX_LEX_TOKENS];
int g_token_count = 0;
LexError g_lex_errors[MAX_LEX_ERRORS];
int g_lex_error_count = 0;
int g_comment_count = 0;
int yycol = 1;

static void add_token(const char *type, const char *category, const char *val, int line, int col, int len) {
    if (g_token_count >= MAX_LEX_TOKENS) return;
    LexToken *t = &g_tokens[g_token_count++];
    t->id = g_token_count;
    t->type = xstrdup(type);
    t->category = xstrdup(category);
    t->value = xstrdup(val);
    t->line = line;
    t->column = col;
    t->endColumn = col + len;
}

static void add_lex_error(int line, int col, const char *msg, const char *sug) {
    if (g_lex_error_count >= MAX_LEX_ERRORS) return;
    LexError *e = &g_lex_errors[g_lex_error_count++];
    e->line = line;
    e->column = col;
    snprintf(e->message, sizeof(e->message), "%s", msg);
    snprintf(e->suggestion, sizeof(e->suggestion), "%s", sug ? sug : "");
}

static char *unquote_literal(const char *src) {
    size_t len = strlen(src);
    char *out = (char *)malloc(len + 1);
    size_t j = 0;
    for (size_t i = 1; i + 1 < len; i++) {
        if (src[i] == '\\' && i + 2 < len) {
            char esc = src[++i];
            if (esc == 'n') out[j++] = '\n';
            else if (esc == 't') out[j++] = '\t';
            else if (esc == 'r') out[j++] = '\r';
            else out[j++] = esc;
        } else {
            out[j++] = src[i];
        }
    }
    out[j] = '\0';
    return out;
}

#define YY_USER_ACTION yylloc.first_line = yylineno; yylloc.first_column = yycol; yycol += yyleng;
%}

%option noyywrap yylineno

DIGIT       [0-9]
LETTER      [a-zA-Z_]
ID          {LETTER}({LETTER}|{DIGIT})*
INT         {DIGIT}+
FLOAT       {DIGIT}+\.{DIGIT}+

/* change comments // to # */
%%

[ \t\r]+                        { /* skip horizontal whitespace */ }
\n                              { yycol = 1; }
"//".*                          { g_comment_count++; }
"/*"([^*]|\*+[^*/])*\*+"/"      { g_comment_count++; for (int i = 0; yytext[i]; i++) if (yytext[i] == '\n') yycol = 1; }

^[ \t]*#[^\n]*                  { add_token("PREPROCESSOR", "DIRECTIVE", yytext, yylineno, yylloc.first_column, yyleng); }
"using"[ \t]+"namespace"[ \t]+[^;\n]+";" { add_token("KEYWORD", "DIRECTIVE", yytext, yylineno, yylloc.first_column, yyleng); }
"import"[ \t]+[^;\n]+";"        { add_token("KEYWORD", "DIRECTIVE", yytext, yylineno, yylloc.first_column, yyleng); }

"public"|"private"|"protected"|"static"|"final"|"const" {
    add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng);
}

"int"|"float"|"double"|"char"|"bool"|"boolean"|"string"|"String"|"void" {
    add_token("TYPE", "TYPE", yytext, yylineno, yylloc.first_column, yyleng);
    yylval.sval = xstrdup(yytext);
    return TYPE;
}

"if"            { add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng); return IF; }
"else"          { add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng); return ELSE; }
"while"         { add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng); return WHILE; }
"for"           { add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng); return FOR; }
"return"        { add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng); return RETURN; }
"class"         { add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng); return CLASS; }
"new"           { add_token("KEYWORD", "KEYWORD", yytext, yylineno, yylloc.first_column, yyleng); return NEW; }
"printf"        { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); return PRINTF; }
"scanf"         { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); return SCANF; }
"cout"          { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); return COUT; }
"cin"           { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); return CIN; }
"endl"          { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); return ENDL; }
"System.out.println" { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); return SYS_PRINTLN; }
"System.out.print"   { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); return SYS_PRINT; }
"Scanner"       { add_token("TYPE", "TYPE", yytext, yylineno, yylloc.first_column, yyleng); return SCANNER_TYPE; }
"true"|"false"  { add_token("BOOLEAN", "BOOLEAN", yytext, yylineno, yylloc.first_column, yyleng); yylval.sval = xstrdup(yytext); return BOOLEAN_LIT; }

["]([^"\\\n]|\\.)*["] {
    char *decoded = unquote_literal(yytext);
    add_token("STRING", "STRING", decoded, yylineno, yylloc.first_column, yyleng);
    yylval.sval = decoded;
    return STRING_LIT;
}
["]([^"\\\n]|\\.)* {
    add_lex_error(yylineno, yylloc.first_column,
                  "Unterminated string literal.",
                  "Add a closing double quote '\"' before the end of the line.");
}
[']([^'\\\n]|\\.)['] {
    char *decoded = unquote_literal(yytext);
    add_token("CHAR", "CHAR", decoded, yylineno, yylloc.first_column, yyleng);
    yylval.sval = decoded;
    return CHAR_LIT;
}

{FLOAT}         { add_token("FLOAT", "NUMBER", yytext, yylineno, yylloc.first_column, yyleng); yylval.sval = xstrdup(yytext); return FLOAT_LIT; }
{INT}           { add_token("INT", "NUMBER", yytext, yylineno, yylloc.first_column, yyleng); yylval.sval = xstrdup(yytext); return INT_LIT; }
{ID}            { add_token("IDENTIFIER", "IDENTIFIER", yytext, yylineno, yylloc.first_column, yyleng); yylval.sval = xstrdup(yytext); return IDENTIFIER; }

"++"            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return INC; }
"--"            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return DEC; }
"+="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return PLUS_ASSIGN; }
"-="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return MINUS_ASSIGN; }
"*="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return MUL_ASSIGN; }
"/="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return DIV_ASSIGN; }
"<<"            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return LSHIFT; }
">>"            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return RSHIFT; }
"=="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return EQ; }
"!="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return NEQ; }
"<="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return LTE; }
">="            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return GTE; }
"&&"            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return AND; }
"||"            { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return OR; }

[-+*/%=<>!&]    { add_token("OPERATOR", "OPERATOR", yytext, yylineno, yylloc.first_column, yyleng); return yytext[0]; }
[(){}\[\];,.]   { add_token("PUNCTUATION", "PUNCTUATION", yytext, yylineno, yylloc.first_column, yyleng); return yytext[0]; }

. {
    char msg[128], sug[160];
    snprintf(msg, sizeof(msg), "Unexpected character '%c' at line %d, col %d.", yytext[0], yylineno, yylloc.first_column);
    snprintf(sug, sizeof(sug), "Remove '%c' or replace it with a valid operator or identifier.", yytext[0]);
    add_lex_error(yylineno, yylloc.first_column, msg, sug);
}

%%
