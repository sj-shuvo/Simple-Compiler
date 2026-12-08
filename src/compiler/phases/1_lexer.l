%{
/*
 * Phase Name: Phase 1 — Lexical Specification (Flex / Lex)
 * Input: Raw C, C++, or Java source code stream
 * Core Algorithm: Macro-expanded regex rules matched via longest-match priority
 * Output: Categorized Token Stream [{ id, type, category, value, line, column }]
 */
%}

DIGIT       [0-9]
LETTER      [a-zA-Z_]
ID          {LETTER}({LETTER}|{DIGIT})*
INT         {DIGIT}+
FLOAT       {DIGIT}+\.{DIGIT}+
WS          [ \t\r\n]+

%%

{WS}                            { return SKIP; }
\/\/[^\n]*                      { return SKIP_COMMENT; }
\/\*([^*]|\*+[^*/])*\*\/        { return SKIP_COMMENT; }
^[ \t]*#[^\n]*                  { return TOKEN(PREPROCESSOR, DIRECTIVE); }

\"(\\.|[^"\\\n])*\"             { return TOKEN(STRING, STRING); }
'(\\.|[^'\\\n])'                { return TOKEN(CHAR, CHAR); }

"int"                           { return TOKEN(TYPE, TYPE); }
"float"                         { return TOKEN(TYPE, TYPE); }
"double"                        { return TOKEN(TYPE, TYPE); }
"char"                          { return TOKEN(TYPE, TYPE); }
"bool"                          { return TOKEN(TYPE, TYPE); }
"boolean"                       { return TOKEN(TYPE, TYPE); }
"string"                        { return TOKEN(TYPE, TYPE); }
"String"                        { return TOKEN(TYPE, TYPE); }
"void"                          { return TOKEN(TYPE, TYPE); }
"long"                          { return TOKEN(TYPE, TYPE); }
"short"                         { return TOKEN(TYPE, TYPE); }
"unsigned"                      { return TOKEN(TYPE, TYPE); }
"auto"                          { return TOKEN(TYPE, TYPE); }

"true"                          { return TOKEN(BOOLEAN, BOOLEAN); }
"false"                         { return TOKEN(BOOLEAN, BOOLEAN); }

"if"                            { return TOKEN(KEYWORD, KEYWORD); }
"else"                          { return TOKEN(KEYWORD, KEYWORD); }
"while"                         { return TOKEN(KEYWORD, KEYWORD); }
"for"                           { return TOKEN(KEYWORD, KEYWORD); }
"do"                            { return TOKEN(KEYWORD, KEYWORD); }
"switch"                        { return TOKEN(KEYWORD, KEYWORD); }
"case"                          { return TOKEN(KEYWORD, KEYWORD); }
"default"                       { return TOKEN(KEYWORD, KEYWORD); }
"break"                         { return TOKEN(KEYWORD, KEYWORD); }
"continue"                      { return TOKEN(KEYWORD, KEYWORD); }
"return"                        { return TOKEN(KEYWORD, KEYWORD); }
"const"                         { return TOKEN(KEYWORD, KEYWORD); }
<c,cpp>"sizeof"                 { return TOKEN(KEYWORD, KEYWORD); }
<c,cpp>"struct"                 { return TOKEN(KEYWORD, KEYWORD); }
<cpp>"using"                    { return TOKEN(KEYWORD, KEYWORD); }
<cpp>"namespace"                { return TOKEN(KEYWORD, KEYWORD); }
<cpp>"std"                      { return TOKEN(KEYWORD, KEYWORD); }
<cpp>"nullptr"                  { return TOKEN(KEYWORD, KEYWORD); }
<cpp,java>"class"               { return TOKEN(KEYWORD, KEYWORD); }
<cpp,java>"public"              { return TOKEN(KEYWORD, KEYWORD); }
<cpp,java>"private"             { return TOKEN(KEYWORD, KEYWORD); }
<cpp,java>"protected"           { return TOKEN(KEYWORD, KEYWORD); }
<cpp,java>"this"                { return TOKEN(KEYWORD, KEYWORD); }
<cpp,java>"new"                 { return TOKEN(KEYWORD, KEYWORD); }
<cpp>"vector"                   { return TOKEN(KEYWORD, KEYWORD); }
<java>"static"                  { return TOKEN(KEYWORD, KEYWORD); }
<java>"final"                   { return TOKEN(KEYWORD, KEYWORD); }
<java>"import"                  { return TOKEN(KEYWORD, KEYWORD); }
<java>"package"                 { return TOKEN(KEYWORD, KEYWORD); }
<java>"null"                    { return TOKEN(KEYWORD, KEYWORD); }

{FLOAT}[fFlL]?                  { return TOKEN(FLOAT, NUMBER); }
{INT}[fFlL]?                    { return TOKEN(INT, NUMBER); }
{ID}                            { return TOKEN(IDENTIFIER, IDENTIFIER); }

"<<="                           { return TOKEN(OPERATOR, OPERATOR); }
">>="                           { return TOKEN(OPERATOR, OPERATOR); }
"++"                            { return TOKEN(OPERATOR, OPERATOR); }
"--"                            { return TOKEN(OPERATOR, OPERATOR); }
"+="                            { return TOKEN(OPERATOR, OPERATOR); }
"-="                            { return TOKEN(OPERATOR, OPERATOR); }
"*="                            { return TOKEN(OPERATOR, OPERATOR); }
"/="                            { return TOKEN(OPERATOR, OPERATOR); }
"%="                            { return TOKEN(OPERATOR, OPERATOR); }
"&="                            { return TOKEN(OPERATOR, OPERATOR); }
"|="                            { return TOKEN(OPERATOR, OPERATOR); }
"^="                            { return TOKEN(OPERATOR, OPERATOR); }
"=="                            { return TOKEN(OPERATOR, OPERATOR); }
"!="                            { return TOKEN(OPERATOR, OPERATOR); }
"<="                            { return TOKEN(OPERATOR, OPERATOR); }
">="                            { return TOKEN(OPERATOR, OPERATOR); }
"&&"                            { return TOKEN(OPERATOR, OPERATOR); }
"||"                            { return TOKEN(OPERATOR, OPERATOR); }
"<<"                            { return TOKEN(OPERATOR, OPERATOR); }
">>"                            { return TOKEN(OPERATOR, OPERATOR); }
"::"                            { return TOKEN(OPERATOR, OPERATOR); }
"->"                            { return TOKEN(OPERATOR, OPERATOR); }

"+"                             { return TOKEN(OPERATOR, OPERATOR); }
"-"                             { return TOKEN(OPERATOR, OPERATOR); }
"*"                             { return TOKEN(OPERATOR, OPERATOR); }
"/"                             { return TOKEN(OPERATOR, OPERATOR); }
"%"                             { return TOKEN(OPERATOR, OPERATOR); }
"="                             { return TOKEN(OPERATOR, OPERATOR); }
"<"                             { return TOKEN(OPERATOR, OPERATOR); }
">"                             { return TOKEN(OPERATOR, OPERATOR); }
"!"                             { return TOKEN(OPERATOR, OPERATOR); }
"&"                             { return TOKEN(OPERATOR, OPERATOR); }
"|"                             { return TOKEN(OPERATOR, OPERATOR); }
"^"                             { return TOKEN(OPERATOR, OPERATOR); }
"~"                             { return TOKEN(OPERATOR, OPERATOR); }
"?"                             { return TOKEN(OPERATOR, OPERATOR); }

"("                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
")"                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
"{"                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
"}"                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
"["                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
"]"                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
";"                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
","                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
"."                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
":"                             { return TOKEN(PUNCTUATION, PUNCTUATION); }
"#"                             { return TOKEN(PUNCTUATION, PUNCTUATION); }

%%

/*
 * Subroutines Footer:
 * src/compiler/engine/lexEngine.js loads this .l file via Vite ?raw import,
 * expands {MACRO} definitions, compiles active rules into sticky RegExps,
 * and executes standard Lex longest-match + rule-order tokenization in browser.
 */
