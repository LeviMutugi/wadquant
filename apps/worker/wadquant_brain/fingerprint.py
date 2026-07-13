"""Best-effort FASTEXPR tokenizer + canonical AST fingerprint for near-dupe blocking."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from typing import Iterator


# Common FASTEXPR operators / builtins (non-exhaustive, best-effort)
_BUILTIN_OPS = frozenset(
    {
        "abs",
        "log",
        "sign",
        "signed_power",
        "sqrt",
        "inverse",
        "max",
        "min",
        "power",
        "rank",
        "zscore",
        "scale",
        "normalize",
        "quantile",
        "ts_rank",
        "ts_zscore",
        "ts_mean",
        "ts_std",
        "ts_sum",
        "ts_delta",
        "ts_delay",
        "ts_av_diff",
        "ts_argmax",
        "ts_argmin",
        "ts_product",
        "ts_corr",
        "ts_covariance",
        "ts_regression",
        "ts_backfill",
        "group_rank",
        "group_zscore",
        "group_neutralize",
        "group_mean",
        "group_sum",
        "group_std",
        "vec_avg",
        "vec_sum",
        "densify",
        "winsorize",
        "truncate",
        "pasteurize",
        "if_else",
        "where",
    }
)

_TOKEN_RE = re.compile(
    r"""
    (?P<ws>\s+)
    |(?P<number>\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)
    |(?P<ident>[A-Za-z_][A-Za-z0-9_]*)
    |(?P<op>==|!=|<=|>=|\|\||&&|[+\-*/^%<>=!,;])
    |(?P<lparen>\()
    |(?P<rparen>\))
    |(?P<lbrack>\[)
    |(?P<rbrack>\])
    |(?P<comma>,)
    |(?P<other>.)
    """,
    re.VERBOSE,
)


@dataclass(frozen=True)
class Token:
    kind: str
    value: str


def tokenize(expr: str) -> list[Token]:
    tokens: list[Token] = []
    for m in _TOKEN_RE.finditer(expr):
        kind = m.lastgroup or "other"
        if kind == "ws":
            continue
        tokens.append(Token(kind, m.group()))
    return tokens


@dataclass
class Node:
    kind: str
    value: str | None = None
    children: list[Node] | None = None

    def canonical(self) -> str:
        if self.kind == "num":
            # Normalize numeric literals
            try:
                f = float(self.value or "0")
                if f == int(f) and abs(f) < 1e15:
                    return f"N:{int(f)}"
                return f"N:{f:.6g}"
            except ValueError:
                return f"N:{self.value}"
        if self.kind == "ident":
            return f"I:{self.value}"
        if self.kind == "op":
            kids = ",".join(c.canonical() for c in (self.children or []))
            return f"O:{self.value}({kids})"
        if self.kind == "call":
            kids = ",".join(c.canonical() for c in (self.children or []))
            return f"C:{self.value}({kids})"
        if self.kind == "list":
            kids = ",".join(c.canonical() for c in (self.children or []))
            return f"L({kids})"
        return f"U:{self.value}"


class _Parser:
    def __init__(self, tokens: list[Token]) -> None:
        self.tokens = tokens
        self.i = 0

    def peek(self) -> Token | None:
        return self.tokens[self.i] if self.i < len(self.tokens) else None

    def advance(self) -> Token | None:
        t = self.peek()
        if t:
            self.i += 1
        return t

    def parse(self) -> Node:
        if not self.tokens:
            return Node("ident", "")
        node = self.parse_expr()
        return node

    def parse_expr(self) -> Node:
        return self.parse_or()

    def parse_or(self) -> Node:
        left = self.parse_and()
        while self.peek() and self.peek().value in ("||", "or"):
            op = self.advance()
            right = self.parse_and()
            left = Node("op", op.value if op else "||", [left, right])
        return left

    def parse_and(self) -> Node:
        left = self.parse_cmp()
        while self.peek() and self.peek().value in ("&&", "and"):
            op = self.advance()
            right = self.parse_cmp()
            left = Node("op", op.value if op else "&&", [left, right])
        return left

    def parse_cmp(self) -> Node:
        left = self.parse_add()
        while self.peek() and self.peek().value in ("<", ">", "<=", ">=", "==", "!="):
            op = self.advance()
            right = self.parse_add()
            left = Node("op", op.value if op else "==", [left, right])
        return left

    def parse_add(self) -> Node:
        left = self.parse_mul()
        while self.peek() and self.peek().value in ("+", "-"):
            op = self.advance()
            right = self.parse_mul()
            left = Node("op", op.value if op else "+", [left, right])
        return left

    def parse_mul(self) -> Node:
        left = self.parse_pow()
        while self.peek() and self.peek().value in ("*", "/", "%"):
            op = self.advance()
            right = self.parse_pow()
            left = Node("op", op.value if op else "*", [left, right])
        return left

    def parse_pow(self) -> Node:
        left = self.parse_unary()
        if self.peek() and self.peek().value == "^":
            op = self.advance()
            right = self.parse_pow()
            return Node("op", op.value if op else "^", [left, right])
        return left

    def parse_unary(self) -> Node:
        if self.peek() and self.peek().value in ("+", "-", "!"):
            op = self.advance()
            child = self.parse_unary()
            return Node("op", f"u{op.value if op else '-'}", [child])
        return self.parse_primary()

    def parse_primary(self) -> Node:
        t = self.peek()
        if not t:
            return Node("ident", "")
        if t.kind == "number":
            self.advance()
            return Node("num", t.value)
        if t.kind == "ident":
            self.advance()
            name = t.value
            if self.peek() and self.peek().kind == "lparen":
                self.advance()
                args = self.parse_arglist()
                if self.peek() and self.peek().kind == "rparen":
                    self.advance()
                return Node("call", name, args)
            return Node("ident", name)
        if t.kind == "lparen":
            self.advance()
            node = self.parse_expr()
            if self.peek() and self.peek().kind == "rparen":
                self.advance()
            return node
        if t.kind == "lbrack":
            self.advance()
            items = self.parse_arglist(closing="rbrack")
            if self.peek() and self.peek().kind == "rbrack":
                self.advance()
            return Node("list", None, items)
        # skip unknown
        self.advance()
        return Node("ident", t.value)

    def parse_arglist(self, closing: str = "rparen") -> list[Node]:
        args: list[Node] = []
        if self.peek() and self.peek().kind == closing:
            return args
        while True:
            if not self.peek():
                break
            if self.peek().kind == closing:
                break
            args.append(self.parse_expr())
            if self.peek() and self.peek().value == ",":
                self.advance()
                continue
            break
        return args


def parse_fastexpr(expr: str) -> Node:
    tokens = tokenize(expr)
    return _Parser(tokens).parse()


def canonical_form(expr: str) -> str:
    """Whitespace-normalized + AST-canonical form."""
    try:
        return parse_fastexpr(expr).canonical()
    except Exception:
        # Fallback: normalize whitespace + lowercase ops heuristically
        toks = tokenize(expr)
        parts: list[str] = []
        for t in toks:
            if t.kind == "ident" and t.value.lower() in _BUILTIN_OPS:
                parts.append(t.value.lower())
            else:
                parts.append(t.value)
        return " ".join(parts)


def expression_fingerprint(expr: str) -> str:
    """SHA-256 of canonical AST form for near-dupe blocking."""
    canon = canonical_form(expr)
    return hashlib.sha256(canon.encode("utf-8")).hexdigest()


def structural_fingerprint(expr: str) -> str:
    """
    Fingerprint that abstracts field identifiers to placeholders so
    near-duplicates (same structure, different fields) can be detected.
    """
    try:
        tree = parse_fastexpr(expr)
    except Exception:
        return expression_fingerprint(expr)

    counter = {"n": 0}
    mapping: dict[str, str] = {}

    def rewrite(node: Node) -> Node:
        if node.kind == "ident":
            val = node.value or ""
            if val.lower() in _BUILTIN_OPS:
                return Node("ident", val.lower())
            if val not in mapping:
                mapping[val] = f"F{counter['n']}"
                counter["n"] += 1
            return Node("ident", mapping[val])
        if node.kind == "call":
            name = (node.value or "").lower() if (node.value or "").lower() in _BUILTIN_OPS else (node.value or "")
            kids = [rewrite(c) for c in (node.children or [])]
            return Node("call", name, kids)
        if node.children:
            return Node(node.kind, node.value, [rewrite(c) for c in node.children])
        return node

    rewritten = rewrite(tree)
    return hashlib.sha256(rewritten.canonical().encode("utf-8")).hexdigest()


def iter_field_names(expr: str) -> Iterator[str]:
    for t in tokenize(expr):
        if t.kind == "ident" and t.value.lower() not in _BUILTIN_OPS:
            yield t.value
