%{
/*
 * Phase Name: Phase 2 — Syntax Analyzer (Bison Specification)
 * Input: Token stream emitted by Phase 1 (1_lexer.l)
 * Core Logic: Conflict-free CFG & %left/%right precedence building the AST
 * Output: AstNode* g_ast_root or structured Phase 2 Syntax Error
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "ast.h"

int yylex(void);
extern int yylineno;
extern char *yytext;

typedef struct {
    int line;
    int column;
    char message[256];
    char suggestion[256];
} SynError;

AstNode *g_ast_root = NULL;
SynError g_syn_errors[16];
int g_syn_error_count = 0;
const char *g_dialect = "c";

static void build_syntax_suggestion(const char *msg, char *out, size_t sz) {
    if (!msg) {
        snprintf(out, sz, "Check syntax near this line.");
        return;
    }
    if (strstr(msg, "expecting ';'") || strstr(msg, "expecting ',' or ';'")) {
        snprintf(out, sz, "Missing ';' at the end of the previous statement.");
    } else if (strstr(msg, "expecting ')'")) {
        snprintf(out, sz, "Expected ')' to close the expression or parameter list.");
    } else if (strstr(msg, "expecting '}'")) {
        snprintf(out, sz, "Expected '}' to close the code block.");
    } else if (strstr(msg, "expecting '('")) {
        snprintf(out, sz, "Expected '(' after control keyword or function name.");
    } else if (strstr(msg, "expecting ']'")) {
        snprintf(out, sz, "Expected ']' to close array index or declaration.");
    } else {
        const char *exp = strstr(msg, "expecting ");
        if (exp) {
            exp += 10;
            snprintf(out, sz, "Expected %s here.", exp);
        } else {
            snprintf(out, sz, "Check syntax near '%s' (missing delimiter, keyword, or expression).", yytext && yytext[0] ? yytext : "EOF");
        }
    }
}

void yyerror(const char *msg) {
    if (g_syn_error_count >= 16) return;
    SynError *e = &g_syn_errors[g_syn_error_count++];
    e->line = yylineno > 0 ? yylineno : 1;
    e->column = 1;
    if (msg && strstr(msg, "unexpected")) {
        snprintf(e->message, sizeof(e->message), "%s", msg);
    } else {
        snprintf(e->message, sizeof(e->message), "%s near '%s'", msg ? msg : "Syntax error", yytext ? yytext : "EOF");
    }
    build_syntax_suggestion(msg, e->suggestion, sizeof(e->suggestion));
}

static const char *norm_type(const char *raw) {
    if (!raw) return "void";
    if (strcmp(raw, "boolean") == 0) return "bool";
    if (strcmp(raw, "String") == 0) return "string";
    if (strcmp(raw, "integer") == 0) return "int";
    return raw;
}

static AstNode *make_bin(const char *op, AstNode *l, AstNode *r, int line) {
    AstNode *n = ast_new("BinaryExpr", line, 1);
    n->op = xstrdup(op);
    n->left = l;
    n->right = r;
    return n;
}

static AstNode *make_assign(const char *op, AstNode *target, AstNode *val, int line) {
    AstNode *n = ast_new("Assign", line, 1);
    n->op = xstrdup(op);
    n->left = target;
    n->right = val;
    return n;
}
%}

%locations
%error-verbose

%union {
    char *sval;
    AstNode *node;
}

%token <sval> TYPE IDENTIFIER INT_LIT FLOAT_LIT STRING_LIT CHAR_LIT BOOLEAN_LIT
%token IF ELSE WHILE FOR RETURN CLASS NEW
%token PRINTF SCANF COUT CIN ENDL SYS_PRINTLN SYS_PRINT SCANNER_TYPE
%token INC DEC PLUS_ASSIGN MINUS_ASSIGN MUL_ASSIGN DIV_ASSIGN
%token LSHIFT RSHIFT EQ NEQ LTE GTE AND OR

/* Operator precedence & associativity (lowest to highest) */
%right '=' PLUS_ASSIGN MINUS_ASSIGN MUL_ASSIGN DIV_ASSIGN
%left OR
%left AND
%left EQ NEQ
%left '<' '>' LTE GTE
%left '+' '-'
%left '*' '/' '%'
%right '!' UNARY_MINUS
%nonassoc LOWER_THAN_ELSE
%nonassoc ELSE

%type <node> program top_list top_item func_decl param_list param
%type <node> block stmt_list stmt var_decl decl_items decl_item
%type <node> if_stmt while_stmt for_stmt return_stmt io_stmt
%type <node> cout_chain cin_chain scanf_targets arg_list expr expr_opt array_elems

%start program

%%

program
    : top_list {
        g_ast_root = ast_new("Program", 1, 1);
        g_ast_root->dataType = xstrdup(g_dialect);
        g_ast_root->body = $1;
        $$ = g_ast_root;
    }
    | /* empty */ {
        g_ast_root = ast_new("Program", 1, 1);
        g_ast_root->dataType = xstrdup(g_dialect);
        $$ = g_ast_root;
    }
    ;

top_list
    : top_item { $$ = $1; }
    | top_list top_item { $$ = ast_append($1, $2); }
    ;

top_item
    : CLASS IDENTIFIER '{' top_list '}' {
        AstNode *c = ast_new("ClassDecl", @1.first_line, @1.first_column);
        c->name = $2;
        c->body = $4;
        $$ = c;
    }
    | func_decl { $$ = $1; }
    | var_decl  { $$ = $1; }
    ;

func_decl
    : TYPE IDENTIFIER '(' param_list ')' block {
        AstNode *f = ast_new("FunctionDecl", @1.first_line, @1.first_column);
        f->dataType = xstrdup(norm_type($1));
        f->name = $2;
        f->left = $4;
        f->body = $6;
        $$ = f;
    }
    | TYPE IDENTIFIER '(' ')' block {
        AstNode *f = ast_new("FunctionDecl", @1.first_line, @1.first_column);
        f->dataType = xstrdup(norm_type($1));
        f->name = $2;
        f->body = $5;
        $$ = f;
    }
    ;

param_list
    : param { $$ = $1; }
    | param_list ',' param { $$ = ast_append($1, $3); }
    ;

param
    : TYPE IDENTIFIER {
        AstNode *p = ast_new("Param", @1.first_line, @1.first_column);
        p->dataType = xstrdup(norm_type($1));
        p->name = $2;
        $$ = p;
    }
    | TYPE '[' ']' IDENTIFIER {
        AstNode *p = ast_new("Param", @1.first_line, @1.first_column);
        p->dataType = xstrdup(norm_type($1));
        p->name = $4;
        p->isArray = 1;
        $$ = p;
    }
    | TYPE IDENTIFIER '[' ']' {
        AstNode *p = ast_new("Param", @1.first_line, @1.first_column);
        p->dataType = xstrdup(norm_type($1));
        p->name = $2;
        p->isArray = 1;
        $$ = p;
    }
    ;

block
    : '{' stmt_list '}' {
        AstNode *b = ast_new("Block", @1.first_line, @1.first_column);
        b->body = $2;
        $$ = b;
    }
    | '{' '}' {
        $$ = ast_new("Block", @1.first_line, @1.first_column);
    }
    ;

stmt_list
    : stmt { $$ = $1; }
    | stmt_list stmt { $$ = ast_append($1, $2); }
    ;
opt_semi
    : ';'
    /* | */
    ;

stmt
    : block       { $$ = $1; }
    | var_decl    { $$ = $1; }
    | if_stmt     { $$ = $1; }
    | while_stmt  { $$ = $1; }
    | for_stmt    { $$ = $1; }
    | return_stmt { $$ = $1; }
    | io_stmt     { $$ = $1; }
    | expr opt_semi {
        AstNode *s = ast_new("ExprStmt", @1.first_line, @1.first_column);
        s->left = $1;
        $$ = s;
    }
    | ';' { $$ = ast_new("EmptyStmt", @1.first_line, @1.first_column); }
    ;

var_decl
    : TYPE decl_items opt_semi {
        for (AstNode *cur = $2; cur; cur = cur->next) cur->dataType = xstrdup(norm_type($1));
        if (!$2->next) $$ = $2;
        else {
            AstNode *dl = ast_new("DeclList", @1.first_line, @1.first_column);
            dl->body = $2;
            $$ = dl;
        }
    }
    | TYPE '[' ']' IDENTIFIER '=' '{' array_elems '}' opt_semi {
        AstNode *a = ast_new("ArrayDecl", @1.first_line, @1.first_column);
        a->dataType = xstrdup(norm_type($1));
        a->name = $4;
        AstNode *lit = ast_new("ArrayLiteral", @6.first_line, @6.first_column);
        lit->body = $7;
        a->init = lit;
        $$ = a;
    }
    | TYPE '[' ']' IDENTIFIER '=' NEW TYPE '[' expr ']' opt_semi {
        AstNode *a = ast_new("ArrayDecl", @1.first_line, @1.first_column);
        a->dataType = xstrdup(norm_type($1));
        a->name = $4;
        a->left = $9;
        $$ = a;
    }
    | SCANNER_TYPE IDENTIFIER '=' NEW SCANNER_TYPE '(' IDENTIFIER '.' IDENTIFIER ')' opt_semi {
        AstNode *v = ast_new("VarDecl", @1.first_line, @1.first_column);
        v->dataType = xstrdup("Scanner");
        v->name = $2;
        v->init = ast_new("ScannerInit", @4.first_line, @4.first_column);
        $$ = v;
    }
    ;

decl_items
    : decl_item { $$ = $1; }
    | decl_items ',' decl_item { $$ = ast_append($1, $3); }
    ;

decl_item
    : IDENTIFIER {
        AstNode *v = ast_new("VarDecl", @1.first_line, @1.first_column);
        v->name = $1;
        $$ = v;
    }
    | IDENTIFIER '=' expr {
        AstNode *v = ast_new("VarDecl", @1.first_line, @1.first_column);
        v->name = $1;
        v->init = $3;
        $$ = v;
    }
    | IDENTIFIER '[' expr ']' {
        AstNode *a = ast_new("ArrayDecl", @1.first_line, @1.first_column);
        a->name = $1;
        a->left = $3;
        $$ = a;
    }
    | IDENTIFIER '[' expr ']' '=' '{' array_elems '}' {
        AstNode *a = ast_new("ArrayDecl", @1.first_line, @1.first_column);
        a->name = $1;
        a->left = $3;
        AstNode *lit = ast_new("ArrayLiteral", @6.first_line, @6.first_column);
        lit->body = $7;
        a->init = lit;
        $$ = a;
    }
    | IDENTIFIER '[' ']' '=' '{' array_elems '}' {
        AstNode *a = ast_new("ArrayDecl", @1.first_line, @1.first_column);
        a->name = $1;
        AstNode *lit = ast_new("ArrayLiteral", @5.first_line, @5.first_column);
        lit->body = $6;
        a->init = lit;
        $$ = a;
    }
    ;

array_elems
    : expr { $$ = $1; }
    | array_elems ',' expr { $$ = ast_append($1, $3); }
    ;

if_stmt
    : IF '(' expr ')' stmt %prec LOWER_THAN_ELSE {
        AstNode *n = ast_new("IfStmt", @1.first_line, @1.first_column);
        n->cond = $3;
        n->body = $5;
        $$ = n;
    }
    | IF '(' expr ')' stmt ELSE stmt {
        AstNode *n = ast_new("IfStmt", @1.first_line, @1.first_column);
        n->cond = $3;
        n->body = $5;
        n->right = $7;
        $$ = n;
    }
    ;

while_stmt
    : WHILE '(' expr ')' stmt {
        AstNode *n = ast_new("WhileStmt", @1.first_line, @1.first_column);
        n->cond = $3;
        n->body = $5;
        $$ = n;
    }
    ;

for_stmt
    : FOR '(' TYPE IDENTIFIER '=' expr ';' expr_opt ';' expr_opt ')' stmt {
        AstNode *v = ast_new("VarDecl", @3.first_line, @3.first_column);
        v->dataType = xstrdup(norm_type($3));
        v->name = $4;
        v->init = $6;
        AstNode *n = ast_new("ForStmt", @1.first_line, @1.first_column);
        n->init = v;
        n->cond = $8;
        n->upd = $10;
        n->body = $12;
        $$ = n;
    }
    | FOR '(' expr_opt ';' expr_opt ';' expr_opt ')' stmt {
        AstNode *n = ast_new("ForStmt", @1.first_line, @1.first_column);
        n->init = $3;
        n->cond = $5;
        n->upd = $7;
        n->body = $9;
        $$ = n;
    }
    ;

return_stmt
    : RETURN opt_semi { $$ = ast_new("ReturnStmt", @1.first_line, @1.first_column); }
    | RETURN expr opt_semi {
        AstNode *n = ast_new("ReturnStmt", @1.first_line, @1.first_column);
        n->left = $2;
        $$ = n;
    }
    ;

io_stmt
    : PRINTF '(' STRING_LIT ')' opt_semi {
        AstNode *p = ast_new("PrintStmt", @1.first_line, @1.first_column);
        p->op = xstrdup("printf");
        AstNode *fmt = ast_new("Literal", @3.first_line, @3.first_column);
        fmt->dataType = xstrdup("string");
        fmt->val = $3;
        p->left = fmt;
        $$ = p;
    }
    | PRINTF '(' STRING_LIT ',' arg_list ')' opt_semi {
        AstNode *p = ast_new("PrintStmt", @1.first_line, @1.first_column);
        p->op = xstrdup("printf");
        AstNode *fmt = ast_new("Literal", @3.first_line, @3.first_column);
        fmt->dataType = xstrdup("string");
        fmt->val = $3;
        p->left = fmt;
        p->body = $5;
        $$ = p;
    }
    | SCANF '(' STRING_LIT ',' scanf_targets ')' opt_semi {
        AstNode *s = ast_new("ScanStmt", @1.first_line, @1.first_column);
        s->op = xstrdup("scanf");
        s->body = $5;
        $$ = s;
    }
    | COUT cout_chain opt_semi {
        AstNode *p = ast_new("PrintStmt", @1.first_line, @1.first_column);
        p->op = xstrdup("stream");
        p->body = $2;
        $$ = p;
    }
    | CIN cin_chain opt_semi {
        AstNode *s = ast_new("ScanStmt", @1.first_line, @1.first_column);
        s->op = xstrdup("cin");
        s->body = $2;
        $$ = s;
    }
    | SYS_PRINTLN '(' expr_opt ')' opt_semi {
        AstNode *p = ast_new("PrintStmt", @1.first_line, @1.first_column);
        p->op = xstrdup("println");
        p->body = $3;
        p->newline = 1;
        $$ = p;
    }
    | SYS_PRINT '(' expr ')' opt_semi {
        AstNode *p = ast_new("PrintStmt", @1.first_line, @1.first_column);
        p->op = xstrdup("print");
        p->body = $3;
        $$ = p;
    }
    ;

cout_chain
    : LSHIFT expr { $$ = $2; }
    | LSHIFT ENDL {
        AstNode *n = ast_new("Literal", @2.first_line, @2.first_column);
        n->dataType = xstrdup("string");
        n->val = xstrdup("\n");
        $$ = n;
    }
    | cout_chain LSHIFT expr { $$ = ast_append($1, $3); }
    | cout_chain LSHIFT ENDL {
        AstNode *n = ast_new("Literal", @3.first_line, @3.first_column);
        n->dataType = xstrdup("string");
        n->val = xstrdup("\n");
        $$ = ast_append($1, n);
    }
    ;

cin_chain
    : RSHIFT IDENTIFIER {
        AstNode *t = ast_new("ScanTarget", @2.first_line, @2.first_column);
        t->name = $2;
        $$ = t;
    }
    | cin_chain RSHIFT IDENTIFIER {
        AstNode *t = ast_new("ScanTarget", @3.first_line, @3.first_column);
        t->name = $3;
        $$ = ast_append($1, t);
    }
    ;

scanf_targets
    : '&' IDENTIFIER {
        AstNode *t = ast_new("ScanTarget", @2.first_line, @2.first_column);
        t->name = $2;
        $$ = t;
    }
    | IDENTIFIER {
        AstNode *t = ast_new("ScanTarget", @1.first_line, @1.first_column);
        t->name = $1;
        $$ = t;
    }
    | scanf_targets ',' '&' IDENTIFIER {
        AstNode *t = ast_new("ScanTarget", @4.first_line, @4.first_column);
        t->name = $4;
        $$ = ast_append($1, t);
    }
    ;

arg_list
    : expr { $$ = $1; }
    | arg_list ',' expr { $$ = ast_append($1, $3); }
    ;

expr_opt
    : /* empty */ { $$ = NULL; }
    | expr        { $$ = $1; }
    ;

expr
    : IDENTIFIER '=' expr          { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; $$ = make_assign("=", id, $3, @2.first_line); }
    | IDENTIFIER PLUS_ASSIGN expr  { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; $$ = make_assign("+=", id, $3, @2.first_line); }
    | IDENTIFIER MINUS_ASSIGN expr { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; $$ = make_assign("-=", id, $3, @2.first_line); }
    | IDENTIFIER MUL_ASSIGN expr   { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; $$ = make_assign("*=", id, $3, @2.first_line); }
    | IDENTIFIER DIV_ASSIGN expr   { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; $$ = make_assign("/=", id, $3, @2.first_line); }
    | IDENTIFIER '[' expr ']' '=' expr {
        AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1;
        AstNode *acc = ast_new("ArrayAccess", @1.first_line, @1.first_column); acc->left = id; acc->right = $3;
        $$ = make_assign("=", acc, $6, @5.first_line);
    }
    | expr OR expr   { $$ = make_bin("||", $1, $3, @2.first_line); }
    | expr AND expr  { $$ = make_bin("&&", $1, $3, @2.first_line); }
    | expr EQ expr   { $$ = make_bin("==", $1, $3, @2.first_line); }
    | expr NEQ expr  { $$ = make_bin("!=", $1, $3, @2.first_line); }
    | expr '<' expr  { $$ = make_bin("<", $1, $3, @2.first_line); }
    | expr '>' expr  { $$ = make_bin(">", $1, $3, @2.first_line); }
    | expr LTE expr  { $$ = make_bin("<=", $1, $3, @2.first_line); }
    | expr GTE expr  { $$ = make_bin(">=", $1, $3, @2.first_line); }
    | expr '+' expr  { $$ = make_bin("+", $1, $3, @2.first_line); }
    | expr '-' expr  { $$ = make_bin("-", $1, $3, @2.first_line); }
    | expr '*' expr  { $$ = make_bin("*", $1, $3, @2.first_line); }
    | expr '/' expr  { $$ = make_bin("/", $1, $3, @2.first_line); }
    | expr '%' expr  { $$ = make_bin("%", $1, $3, @2.first_line); }
    | '!' expr       { AstNode *u = ast_new("UnaryExpr", @1.first_line, @1.first_column); u->op = xstrdup("!"); u->left = $2; $$ = u; }
    | '-' expr %prec UNARY_MINUS { AstNode *u = ast_new("UnaryExpr", @1.first_line, @1.first_column); u->op = xstrdup("-"); u->left = $2; $$ = u; }
    | INC IDENTIFIER { AstNode *id = ast_new("Identifier", @2.first_line, @2.first_column); id->name = $2; AstNode *u = ast_new("UpdateExpr", @1.first_line, @1.first_column); u->op = xstrdup("++"); u->isPrefix = 1; u->left = id; $$ = u; }
    | DEC IDENTIFIER { AstNode *id = ast_new("Identifier", @2.first_line, @2.first_column); id->name = $2; AstNode *u = ast_new("UpdateExpr", @1.first_line, @1.first_column); u->op = xstrdup("--"); u->isPrefix = 1; u->left = id; $$ = u; }
    | IDENTIFIER INC { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; AstNode *u = ast_new("UpdateExpr", @2.first_line, @2.first_column); u->op = xstrdup("++"); u->isPrefix = 0; u->left = id; $$ = u; }
    | IDENTIFIER DEC { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; AstNode *u = ast_new("UpdateExpr", @2.first_line, @2.first_column); u->op = xstrdup("--"); u->isPrefix = 0; u->left = id; $$ = u; }
    | '(' expr ')'   { $$ = $2; }
    | IDENTIFIER '(' arg_list ')' { AstNode *c = ast_new("CallExpr", @1.first_line, @1.first_column); c->name = $1; c->body = $3; $$ = c; }
    | IDENTIFIER '(' ')'          { AstNode *c = ast_new("CallExpr", @1.first_line, @1.first_column); c->name = $1; $$ = c; }
    | IDENTIFIER '[' expr ']'     { AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1; AstNode *a = ast_new("ArrayAccess", @1.first_line, @1.first_column); a->left = id; a->right = $3; $$ = a; }
    | IDENTIFIER '.' IDENTIFIER '(' ')' {
        AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1;
        AstNode *m = ast_new("MethodCallExpr", @2.first_line, @2.first_column); m->left = id; m->name = $3; $$ = m;
    }
    | IDENTIFIER '.' IDENTIFIER {
        AstNode *id = ast_new("Identifier", @1.first_line, @1.first_column); id->name = $1;
        AstNode *m = ast_new("MemberExpr", @2.first_line, @2.first_column); m->left = id; m->name = $3; $$ = m;
    }
    | IDENTIFIER     { AstNode *n = ast_new("Identifier", @1.first_line, @1.first_column); n->name = $1; $$ = n; }
    | INT_LIT        { AstNode *n = ast_new("Literal", @1.first_line, @1.first_column); n->dataType = xstrdup("int"); n->val = $1; $$ = n; }
    | FLOAT_LIT      { AstNode *n = ast_new("Literal", @1.first_line, @1.first_column); n->dataType = xstrdup("double"); n->val = $1; $$ = n; }
    | STRING_LIT     { AstNode *n = ast_new("Literal", @1.first_line, @1.first_column); n->dataType = xstrdup("string"); n->val = $1; $$ = n; }
    | CHAR_LIT       { AstNode *n = ast_new("Literal", @1.first_line, @1.first_column); n->dataType = xstrdup("char"); n->val = $1; $$ = n; }
    | BOOLEAN_LIT    { AstNode *n = ast_new("Literal", @1.first_line, @1.first_column); n->dataType = xstrdup("bool"); n->val = $1; $$ = n; }
    ;

%%
