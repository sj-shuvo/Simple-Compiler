%{
/*
 * Phase Name: Phase 2 — Syntax Specification (Bison / Yacc)
 * Input: Token stream emitted by Phase 1 (1_lexer.l)
 * Core Algorithm: CFG rule validation + dynamic %left/%right precedence climbing
 * Output: Unified JSON Abstract Syntax Tree (AST)
 */
%}

%token TYPE IDENTIFIER INT FLOAT STRING CHAR BOOLEAN
%token PREPROCESSOR
%token IF ELSE WHILE DO FOR SWITCH CASE DEFAULT BREAK CONTINUE RETURN
%token STRUCT CLASS USING NAMESPACE STD PUBLIC PRIVATE PROTECTED STATIC FINAL CONST NEW IMPORT PACKAGE VOID
%token SCANNER VECTOR THIS SIZEOF NULL_LIT

/* Operator precedence & associativity (lowest to highest) */
%right '=' '+=' '-=' '*=' '/=' '%=' '&=' '|=' '^=' '<<=' '>>='
%right '?' ':'
%left '||'
%left '&&'
%left '|'
%left '^'
%left '&'
%left '==' '!='
%left '<' '<=' '>' '>='
%left '<<' '>>'
%left '+' '-'
%left '*' '/' '%'
%right '!' '~' UNARY_MINUS

%%

program
    : top_level_list
    ;

top_level_list
    : top_level_item
    | top_level_list top_level_item
    ;

top_level_item
    : PREPROCESSOR
    | using_directive
    | import_directive
    | class_decl
    | struct_decl
    | function_decl
    | var_decl
    ;

using_directive
    : USING NAMESPACE IDENTIFIER ';'
    ;

import_directive
    : IMPORT IDENTIFIER ';'
    ;

class_decl
    : CLASS IDENTIFIER '{' class_members '}'
    ;

struct_decl
    : STRUCT IDENTIFIER '{' struct_members '}' ';'
    ;

function_decl
    : TYPE IDENTIFIER '(' param_list ')' block
    ;

block
    : '{' statement_list '}'
    ;

statement_list
    : /* empty */
    | statement_list statement
    ;

statement
    : block
    | var_decl
    | if_stmt
    | while_stmt
    | do_while_stmt
    | for_stmt
    | switch_stmt
    | return_stmt
    | break_stmt
    | continue_stmt
    | expr_stmt
    ;

var_decl
    : TYPE IDENTIFIER ';'
    | TYPE IDENTIFIER '=' expr ';'
    ;

if_stmt
    : IF '(' expr ')' statement
    | IF '(' expr ')' statement ELSE statement
    ;

while_stmt
    : WHILE '(' expr ')' statement
    ;

do_while_stmt
    : DO statement WHILE '(' expr ')' ';'
    ;

for_stmt
    : FOR '(' expr_opt ';' expr_opt ';' expr_opt ')' statement
    ;

switch_stmt
    : SWITCH '(' expr ')' '{' case_list '}'
    ;

return_stmt
    : RETURN ';'
    | RETURN expr ';'
    ;

break_stmt
    : BREAK ';'
    ;

continue_stmt
    : CONTINUE ';'
    ;

expr_stmt
    : expr ';'
    | ';'
    ;

expr
    : IDENTIFIER '=' expr
    | expr '?' expr ':' expr
    | expr '||' expr
    | expr '&&' expr
    | expr '|' expr
    | expr '^' expr
    | expr '&' expr
    | expr '==' expr
    | expr '!=' expr
    | expr '<' expr
    | expr '<=' expr
    | expr '>' expr
    | expr '>=' expr
    | expr '<<' expr
    | expr '>>' expr
    | expr '+' expr
    | expr '-' expr
    | expr '*' expr
    | expr '/' expr
    | expr '%' expr
    | '!' expr
    | '-' expr
    | '(' expr ')'
    | IDENTIFIER
    | INT
    | FLOAT
    | STRING
    | CHAR
    | BOOLEAN
    ;

%%

/*
 * Subroutines Footer:
 * src/compiler/engine/yaccEngine.js loads this .y file via Vite ?raw import,
 * parses %token declarations, builds the live %left/%right precedence table,
 * enforces active grammar productions & terminators, and builds the AST.
 */
