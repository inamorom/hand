#!/usr/bin/env python3
"""
Lightweight Segno B1 §5 8-glyph OTF proof-of-concept builder.

Reads evaluated glyph contours JSON (produced by `evaluatedGlyphsToFontJson` in
`src/pen/exportSvg.ts`) and compiles an OpenType CFF `.otf` font via `ufoLib2`
and `ufo2ft`, including OpenType `calt` contextual alternates for:
  - Cyclic `a -> a.v2 -> a.v3 -> a` variant rotation
  - High-entry `.alta` join substitution (`sub o n' by n.alta;`)

Usage:
  python3 tools/font/build_test_font.py --input contours.json --output out.otf
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Iterable

import ufo2ft
import ufoLib2


def _normalize_ring(raw_ring: Any) -> list[tuple[int, int]]:
    pts: list[tuple[int, int]] = []
    if not isinstance(raw_ring, list):
        return pts

    for item in raw_ring:
        if isinstance(item, (list, tuple)) and len(item) >= 2:
            x, y = int(round(float(item[0]))), int(round(float(item[1])))
        elif isinstance(item, dict) and "x" in item and "y" in item:
            x, y = int(round(float(item["x"]))), int(round(float(item["y"])))
        else:
            continue
        if not pts or pts[-1] != (x, y):
            pts.append((x, y))

    if len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    return pts


def _extract_rings(raw_contours: Any) -> list[list[tuple[int, int]]]:
    rings: list[list[tuple[int, int]]] = []
    if not isinstance(raw_contours, list):
        return rings

    for entry in raw_contours:
        if isinstance(entry, dict) and "rings" in entry:
            for sub in entry["rings"]:
                ring = _normalize_ring(sub)
                if len(ring) >= 3:
                    rings.append(ring)
        else:
            ring = _normalize_ring(entry)
            if len(ring) >= 3:
                rings.append(ring)
    return rings


def _build_features_fea(present_glyphs: set[str]) -> str:
    lines: list[str] = [
        "languagesystem DFLT dflt;",
        "languagesystem latn dflt;",
        "",
    ]

    calt_blocks: list[str] = []

    # High-entry join rule after high-exit letters (sub o n' by n.alta;)
    high_exits = [g for g in ("o", "b", "v", "w", "r") if g in present_glyphs]
    if high_exits and "n" in present_glyphs and "n.alta" in present_glyphs:
        if high_exits == ["o"]:
            calt_blocks.append(
                "  lookup high_entry_join {\n"
                "    sub o n' by n.alta;\n"
                "  } high_entry_join;"
            )
        else:
            lines.append(f"@high_exit = [{' '.join(high_exits)}];")
            calt_blocks.append(
                "  lookup high_entry_join {\n"
                "    sub @high_exit n' by n.alta;\n"
                "  } high_entry_join;"
            )

    if "o" in present_glyphs and "a" in present_glyphs and "a.alta" in present_glyphs:
        calt_blocks.append(
            "  lookup high_entry_a {\n"
            "    sub o a' by a.alta;\n"
            "  } high_entry_a;"
        )

    # Cyclic variant rotation on a / a.v2 / a.v3
    if {"a", "a.v2", "a.v3"}.issubset(present_glyphs):
        calt_blocks.append(
            "  lookup calt_a_adjacent {\n"
            "    sub a a' by a.v2;\n"
            "    sub a.v2 a' by a.v3;\n"
            "  } calt_a_adjacent;"
        )
        mids = [
            g
            for g in ("n", "n.alta", "o", "space")
            if g in present_glyphs
        ]
        if mids:
            lines.append(f"@calt_mid = [{' '.join(mids)}];")
            calt_blocks.append(
                "  lookup calt_a_spaced {\n"
                "    sub a @calt_mid a' by a.v2;\n"
                "    sub a.v2 @calt_mid a' by a.v3;\n"
                "  } calt_a_spaced;"
            )
    elif {"a", "a.v2"}.issubset(present_glyphs):
        calt_blocks.append(
            "  lookup calt_a_pair {\n"
            "    sub a a' by a.v2;\n"
            "  } calt_a_pair;"
        )

    if calt_blocks:
        lines.append("")
        lines.append("feature calt {")
        lines.extend(calt_blocks)
        lines.append("} calt;")

    lines.append("")
    return "\n".join(lines)


def build_otf_from_json(
    data: dict[str, Any],
    output_path: Path,
    family_name: str = "Segno B1 Corsivo",
    style_name: str = "Regular",
    ufo_out_path: Path | None = None,
) -> Path:
    upm = int(data.get("unitsPerEm", 1000))
    ascender = int(data.get("ascender", 700))
    descender = int(data.get("descender", -300))
    x_height = int(data.get("xHeight", 400))
    cap_height = int(data.get("capHeight", 620))

    ufo = ufoLib2.Font()
    ufo.info.familyName = family_name
    ufo.info.styleName = style_name
    ufo.info.unitsPerEm = upm
    ufo.info.ascender = ascender
    ufo.info.descender = descender
    ufo.info.xHeight = x_height
    ufo.info.capHeight = cap_height
    ufo.info.italicAngle = -9.0
    ufo.info.openTypeOS2TypoAscender = ascender
    ufo.info.openTypeOS2TypoDescender = descender
    ufo.info.openTypeOS2TypoLineGap = 0
    ufo.info.openTypeOS2WinAscent = max(ascender + 120, 820)
    ufo.info.openTypeOS2WinDescent = max(abs(descender) + 120, 420)
    ufo.info.openTypeHheaAscender = ascender
    ufo.info.openTypeHheaDescender = descender
    ufo.info.openTypeHheaLineGap = 0

    raw_glyphs: dict[str, Any] = data.get("glyphs", {})
    if not isinstance(raw_glyphs, dict) or not raw_glyphs:
        raise ValueError("Input JSON must contain a non-empty 'glyphs' object")

    ordered_names: list[str] = []
    if ".notdef" in raw_glyphs:
        ordered_names.append(".notdef")
    if "space" in raw_glyphs:
        ordered_names.append("space")
    for name in raw_glyphs.keys():
        if name not in ordered_names:
            ordered_names.append(name)

    for gname in ordered_names:
        gdata = raw_glyphs[gname]
        glyph = ufo.newGlyph(gname)
        glyph.width = int(round(float(gdata.get("advanceWidth", 500))))

        unicode_val = gdata.get("unicode")
        if unicode_val is not None:
            glyph.unicodes = [int(unicode_val)]
        elif isinstance(gdata.get("unicodes"), list):
            glyph.unicodes = [int(u) for u in gdata["unicodes"]]

        rings = _extract_rings(gdata.get("contours", []))
        if rings:
            pen = glyph.getPen()
            for ring in rings:
                pen.moveTo(ring[0])
                for pt in ring[1:]:
                    pen.lineTo(pt)
                pen.closePath()

    ufo.glyphOrder = ordered_names
    present_glyphs = set(ordered_names)
    ufo.features.text = _build_features_fea(present_glyphs)

    if ufo_out_path is not None:
        ufo_out_path.parent.mkdir(parents=True, exist_ok=True)
        ufo.save(ufo_out_path, overwrite=True)

    otf = ufo2ft.compileOTF(
        ufo,
        removeOverlaps=False,
        optimizeCFF=True,
    )
    output_path.parent.mkdir(parents=True, exist_ok=True)
    otf.save(str(output_path))
    return output_path


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Compile Segno B1 glyph contours JSON into an OpenType (.otf) font"
    )
    parser.add_argument(
        "--input",
        required=True,
        type=Path,
        help="Path to contours JSON generated by evaluatedGlyphsToFontJson",
    )
    parser.add_argument(
        "--output",
        required=True,
        type=Path,
        help="Output .otf font path",
    )
    parser.add_argument(
        "--family",
        default="Segno B1 Corsivo",
        help="Font family name",
    )
    parser.add_argument(
        "--style",
        default="Regular",
        help="Font style name",
    )
    parser.add_argument(
        "--ufo-out",
        type=Path,
        default=None,
        help="Optional path to also write the intermediate .ufo directory",
    )

    args = parser.parse_args(list(argv) if argv is not None else None)
    data = json.loads(args.input.read_text(encoding="utf-8"))
    out_path = build_otf_from_json(
        data,
        args.output,
        family_name=args.family,
        style_name=args.style,
        ufo_out_path=args.ufo_out,
    )
    print(f"Wrote OpenType font: {out_path} ({len(data.get('glyphs', {}))} glyphs)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
