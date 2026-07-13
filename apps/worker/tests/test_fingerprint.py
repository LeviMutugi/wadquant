"""Tests for FASTEXPR AST fingerprint."""

from wadquant_brain.fingerprint import (
    canonical_form,
    expression_fingerprint,
    parse_fastexpr,
    structural_fingerprint,
    tokenize,
)


def test_tokenize_basic():
    toks = tokenize("rank(ts_delta(close, 10))")
    kinds = [t.kind for t in toks]
    assert "ident" in kinds
    assert "lparen" in kinds
    assert "number" in kinds


def test_parse_and_canonical():
    tree = parse_fastexpr("rank(close + open)")
    c = tree.canonical()
    assert "C:rank" in c
    assert "O:+" in c


def test_expression_fingerprint_stable():
    a = expression_fingerprint("rank(ts_delta(close, 10))")
    b = expression_fingerprint("rank( ts_delta( close , 10 ) )")
    assert a == b


def test_expression_fingerprint_differs():
    a = expression_fingerprint("rank(close)")
    b = expression_fingerprint("rank(volume)")
    assert a != b


def test_structural_fingerprint_near_dupe():
    a = structural_fingerprint("rank(ts_delta(close, 10))")
    b = structural_fingerprint("rank(ts_delta(open, 10))")
    # Same structure, different fields → same structural fingerprint
    assert a == b
    # But exact fingerprints differ
    assert expression_fingerprint("rank(ts_delta(close, 10))") != expression_fingerprint(
        "rank(ts_delta(open, 10))"
    )


def test_structural_differs_on_ops():
    a = structural_fingerprint("rank(ts_delta(close, 10))")
    b = structural_fingerprint("rank(ts_mean(close, 10))")
    assert a != b


def test_canonical_form_fallback_safe():
    # Should not raise on weird input
    c = canonical_form("")
    assert isinstance(c, str)
