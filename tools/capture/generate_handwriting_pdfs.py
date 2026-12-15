#!/usr/bin/env python3
"""
generate_handwriting_pdfs.py · Segno B1/B2/B3 Handwriting & Pen-Calibration A4 PDF Kit

Single-source-of-truth generator for Gio's print-ready A4 vector PDF kit and
millimeter-exact layout metadata JSON for automated OpenCV scan slicing.

Outputs:
  1. hand_fase0_scoperta_e_penne_A4.pdf  (5 A4 pages: print/color check, Scala S discovery,
     40 frequent words, Scala M discovery, 6-pen stroke/pressure/tilt/hairpin/G1-G2 calibration)
  2. hand_fase1_cattura_minimo_A4.pdf    (Complete B3 Livello Minimo set in Scala S x = 8 mm:
     Foglio 1 Singole, Foglio 2 Coppie + M+m, Foglio 3 Terne, Foglio P Posizione)
  3. handwriting_capture_layout.json     (Exact mm coordinates & B1 metrics for every box)
  4. Preview PNGs at 150 DPI for visual QA

Coordinate convention (matching Gio's genera_fase0.py):
  - Units: millimeters (mm)
  - Origin: top-left corner of A4 page (210.0 x 297.0 mm)
  - +x right, +y down
  - Font unit conversion (UPM = 1000, x = 400 U):
      u = 400.0 / x_height_mm
      x_font = (x_mm - box.x_mm) * u
      y_font = (box.base_y_mm - y_mm) * u
"""
from __future__ import annotations

import argparse
import csv
import datetime
import html
import json
import math
import random
import re
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from playwright.sync_api import sync_playwright

# ---------------------------------------------------------------------------
# Constants & Segno B1/B2/B3 Typographic Metrics
# ---------------------------------------------------------------------------
KIT_VERSION = "segno-kit-v2"

PAGE_W_MM = 210.0
PAGE_H_MM = 297.0
PAGE_W_PT = PAGE_W_MM * 72.0 / 25.4  # 595.27559 pt
PAGE_H_PT = PAGE_H_MM * 72.0 / 25.4  # 841.88976 pt

# Margins & safe content bounds (leaves generous clearance around 10 mm corner fiducials)
MARGIN_X = 16.0
CONTENT_X0 = MARGIN_X
CONTENT_X1 = PAGE_W_MM - MARGIN_X
CONTENT_W = CONTENT_X1 - CONTENT_X0  # 178.0 mm

HEADER_BOTTOM_Y = 21.0
CONTENT_Y0 = 23.0
CONTENT_Y1 = 279.5  # footer scale bar at 283.5, footer text at 290.0

# 4 Corner Registration Fiducials (exact center coordinates in mm)
FIDUCIAL_SIZE_MM = 8.0
FIDUCIALS_MM: Dict[str, List[float]] = {
    "TL": [10.0, 10.0],
    "TR": [200.0, 10.0],
    "BR": [200.0, 287.0],
    "BL": [10.0, 287.0],
}

# Segno B1 Font Metrics (UPM = 1000)
UPM = 1000
ASC_U = 700
CAP_U = 620
X_U = 400
HIGH_JOIN_U = 400
LOW_JOIN_U = 100
BASE_U = 0
DESC_U = -300

SCALES: Dict[str, Dict[str, float]] = {
    "S": {
        "x_mm": 8.0,
        "u_per_mm": X_U / 8.0,        # 50.0 UPM/mm
        "asc_mm": 14.0,
        "cap_mm": 12.4,
        "high_join_mm": 8.0,
        "low_join_mm": 2.0,
        "base_mm": 0.0,
        "desc_mm": -6.0,
        "row_h_mm": 20.0,
    },
    "M": {
        "x_mm": 12.0,
        "u_per_mm": X_U / 12.0,       # 33.3333 UPM/mm
        "asc_mm": 21.0,
        "cap_mm": 18.6,
        "high_join_mm": 12.0,
        "low_join_mm": 3.0,
        "base_mm": 0.0,
        "desc_mm": -9.0,
        "row_h_mm": 30.0,
    },
}

# Colors
MAGENTA_DROPOUT = "#E0569C"
COLOR_BLACK = "#000000"
COLOR_INK_DARK = "#111111"
COLOR_INK_MUTED = "#4B5563"
COLOR_INK_LIGHT = "#6B7280"

COLOR_TEST_BANDS = [
    ("#E0569C", "Magenta Segno", "#E0569C · consigliato drop-out"),
    ("#38BDF8", "Ciano", "#38BDF8 · attenzione blu/Woody"),
    ("#F472B6", "Rosa tenue", "#F472B6 · magenta chiaro"),
    ("#9CA3AF", "Grigio neutro", "#9CA3AF · controprova acromatica"),
]

TEST_PENS = [
    ("STAEDTLER 308", "pigment liner"),
    ("Lumocolor F", "STAEDTLER"),
    ("Pentel Brush", "Pocket GFKP"),
    ("Woody 880/405", "oltremare"),
    ("Bic Cristal", "sfera olio"),
    ("Gessi / Conté", "secco / taglio"),
]

FONT_SANS = "'Liberation Sans', 'DejaVu Sans', Arial, Helvetica, sans-serif"
FONT_MONO = "'Liberation Mono', 'DejaVu Sans Mono', monospace"

PUNCT_HINTS = {
    ".": "punto",
    ",": "virg.",
    ";": "p.virg",
    ":": "2punti",
    "'": "apost.",
    '"': "virg.\"",
    "-": "tratt.",
    "/": "barra",
    "(": "par.ap",
    ")": "par.ch",
}

DEFAULT_CHROME = "/usr/bin/google-chrome"
DEFAULT_BASE_ARTIFACT = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/"
    "jetski_remote_agents_3p_devbox/8b2651db-8066-4279-bc67-2ae22b8a15e2"
)


def r3(v: float) -> float:
    return round(float(v), 3)


def esc(s: str) -> str:
    return html.escape(s, quote=True)


# ---------------------------------------------------------------------------
# SVG Page Builder (Single Source of Truth for PDF + Layout JSON)
# ---------------------------------------------------------------------------
@dataclass
class PageBuilder:
    document: str
    page_num: int
    total_pages: int
    page_id: str
    title: str
    meta_fields: str
    instructions: str
    show_footer_ruler: bool = True
    elements: List[str] = field(default_factory=list)
    boxes: List[Dict[str, Any]] = field(default_factory=list)
    rulers: List[Dict[str, Any]] = field(default_factory=list)

    def add(self, svg_snippet: str) -> None:
        self.elements.append(svg_snippet)

    def line(
        self,
        x1: float,
        y1: float,
        x2: float,
        y2: float,
        stroke: str = COLOR_BLACK,
        width: float = 0.2,
        opacity: float = 1.0,
        dash: Optional[str] = None,
        linecap: str = "butt",
    ) -> None:
        attrs = [
            f'x1="{r3(x1)}"',
            f'y1="{r3(y1)}"',
            f'x2="{r3(x2)}"',
            f'y2="{r3(y2)}"',
            f'stroke="{stroke}"',
            f'stroke-width="{r3(width)}"',
            f'stroke-linecap="{linecap}"',
        ]
        if opacity < 1.0:
            attrs.append(f'stroke-opacity="{r3(opacity)}"')
        if dash:
            attrs.append(f'stroke-dasharray="{dash}"')
        self.add(f'<line {" ".join(attrs)}/>')

    def rect(
        self,
        x: float,
        y: float,
        w: float,
        h: float,
        stroke: str = "none",
        stroke_width: float = 0.2,
        stroke_opacity: float = 1.0,
        fill: str = "none",
        fill_opacity: float = 1.0,
        rx: float = 0.0,
        dash: Optional[str] = None,
    ) -> None:
        attrs = [
            f'x="{r3(x)}"',
            f'y="{r3(y)}"',
            f'width="{r3(w)}"',
            f'height="{r3(h)}"',
            f'fill="{fill}"',
            f'stroke="{stroke}"',
        ]
        if fill != "none" and fill_opacity < 1.0:
            attrs.append(f'fill-opacity="{r3(fill_opacity)}"')
        if stroke != "none":
            attrs.append(f'stroke-width="{r3(stroke_width)}"')
            if stroke_opacity < 1.0:
                attrs.append(f'stroke-opacity="{r3(stroke_opacity)}"')
            if dash:
                attrs.append(f'stroke-dasharray="{dash}"')
        if rx > 0:
            attrs.append(f'rx="{r3(rx)}"')
        self.add(f'<rect {" ".join(attrs)}/>')

    def circle(
        self,
        cx: float,
        cy: float,
        r: float,
        stroke: str = "none",
        stroke_width: float = 0.2,
        stroke_opacity: float = 1.0,
        fill: str = "none",
        fill_opacity: float = 1.0,
        dash: Optional[str] = None,
    ) -> None:
        attrs = [
            f'cx="{r3(cx)}"',
            f'cy="{r3(cy)}"',
            f'r="{r3(r)}"',
            f'fill="{fill}"',
            f'stroke="{stroke}"',
        ]
        if fill != "none" and fill_opacity < 1.0:
            attrs.append(f'fill-opacity="{r3(fill_opacity)}"')
        if stroke != "none":
            attrs.append(f'stroke-width="{r3(stroke_width)}"')
            if stroke_opacity < 1.0:
                attrs.append(f'stroke-opacity="{r3(stroke_opacity)}"')
            if dash:
                attrs.append(f'stroke-dasharray="{dash}"')
        self.add(f'<circle {" ".join(attrs)}/>')

    def path(
        self,
        d: str,
        stroke: str = MAGENTA_DROPOUT,
        width: float = 0.2,
        opacity: float = 1.0,
        fill: str = "none",
        fill_opacity: float = 1.0,
        dash: Optional[str] = None,
        linecap: str = "round",
        linejoin: str = "round",
    ) -> None:
        attrs = [
            f'd="{d}"',
            f'fill="{fill}"',
            f'stroke="{stroke}"',
            f'stroke-width="{r3(width)}"',
            f'stroke-linecap="{linecap}"',
            f'stroke-linejoin="{linejoin}"',
        ]
        if fill != "none" and fill_opacity < 1.0:
            attrs.append(f'fill-opacity="{r3(fill_opacity)}"')
        if stroke != "none" and opacity < 1.0:
            attrs.append(f'stroke-opacity="{r3(opacity)}"')
        if dash:
            attrs.append(f'stroke-dasharray="{dash}"')
        self.add(f'<path {" ".join(attrs)}/>')

    def text(
        self,
        x: float,
        y: float,
        content: str,
        size_mm: float = 2.4,
        weight: str = "normal",
        fill: str = COLOR_INK_DARK,
        anchor: str = "start",
        family: str = FONT_SANS,
        letter_spacing: Optional[float] = None,
        transform: Optional[str] = None,
    ) -> None:
        attrs = [
            f'x="{r3(x)}"',
            f'y="{r3(y)}"',
            f'font-family="{family}"',
            f'font-size="{r3(size_mm)}"',
            f'font-weight="{weight}"',
            f'fill="{fill}"',
            f'text-anchor="{anchor}"',
        ]
        if letter_spacing is not None:
            attrs.append(f'letter-spacing="{r3(letter_spacing)}"')
        if transform:
            attrs.append(f'transform="{transform}"')
        self.add(f'<text {" ".join(attrs)}>{esc(content)}</text>')

    def text_highlighted(
        self,
        x: float,
        y: float,
        content: str,
        target_index: int,
        size_mm: float = 2.75,
        family: str = FONT_SANS,
    ) -> None:
        """Render a prompt string with the target character bold + crisp dark contrast."""
        if target_index < 0 or target_index >= len(content):
            self.text(x, y, content, size_mm=size_mm, weight="bold", fill=COLOR_BLACK, family=family)
            return
        pre = content[:target_index]
        mid = content[target_index]
        post = content[target_index + 1 :]
        parts = []
        if pre:
            parts.append(f'<tspan fill="#6B7280" font-weight="normal">{esc(pre)}</tspan>')
        parts.append(
            f'<tspan fill="#000000" font-weight="bold" text-decoration="underline" '
            f'font-size="{r3(size_mm * 1.08)}">{esc(mid)}</tspan>'
        )
        if post:
            parts.append(f'<tspan fill="#6B7280" font-weight="normal">{esc(post)}</tspan>')
        self.add(
            f'<text x="{r3(x)}" y="{r3(y)}" font-family="{family}" '
            f'font-size="{r3(size_mm)}" text-anchor="start">{"".join(parts)}</text>'
        )

    # --- Structural Page Chrome (Fiducials, Header, Footer, Rulers) ---

    def draw_chrome(self) -> None:
        self._draw_fiducials()
        self._draw_header()
        self._draw_footer()

    def _draw_fiducials(self) -> None:
        """Draw 4 high-contrast corner photogrammetric fiducials + 2 mid-edge ticks."""
        for label, (cx, cy) in FIDUCIALS_MM.items():
            arm = FIDUCIAL_SIZE_MM / 2.0  # 4.0 mm
            r_out = 2.7
            r_in = 1.55
            # Crosshair arms (outside inner target ring)
            self.line(cx - arm, cy, cx - r_in, cy, COLOR_BLACK, 0.24)
            self.line(cx + r_in, cy, cx + arm, cy, COLOR_BLACK, 0.24)
            self.line(cx, cy - arm, cx, cy - r_in, COLOR_BLACK, 0.24)
            self.line(cx, cy + r_in, cx, cy + arm, COLOR_BLACK, 0.24)
            # Outer ring
            self.circle(cx, cy, r_out, stroke=COLOR_BLACK, stroke_width=0.22, fill="none")
            # Inner white disc + alternating black quadrants (ideal for OpenCV sub-pixel corner)
            self.circle(cx, cy, r_in, stroke=COLOR_BLACK, stroke_width=0.16, fill="#FFFFFF")
            # Top-right quadrant
            d_q1 = f"M {r3(cx)} {r3(cy)} L {r3(cx)} {r3(cy - r_in)} A {r_in} {r_in} 0 0 1 {r3(cx + r_in)} {r3(cy)} Z"
            # Bottom-left quadrant
            d_q3 = f"M {r3(cx)} {r3(cy)} L {r3(cx)} {r3(cy + r_in)} A {r_in} {r_in} 0 0 1 {r3(cx - r_in)} {r3(cy)} Z"
            self.path(d_q1, stroke="none", fill=COLOR_BLACK, width=0)
            self.path(d_q3, stroke="none", fill=COLOR_BLACK, width=0)
            # Outer corner bracket
            sx = -1 if "L" in label else 1
            sy = -1 if "T" in label else 1
            bx = cx + sx * arm
            by = cy + sy * arm
            self.line(bx, by, bx - sx * 1.4, by, COLOR_BLACK, 0.24)
            self.line(bx, by, bx, by - sy * 1.4, COLOR_BLACK, 0.24)
            # Tiny corner code tucked safely toward outer margin
            tx = cx - sx * 3.2
            ty = cy - sy * 3.0 + (0.5 if sy < 0 else 0.3)
            self.text(tx, ty, label, size_mm=1.25, weight="bold", fill="#444444", anchor="middle", family=FONT_MONO)

        # Mid-height edge registration ticks (flatbed skew check)
        mid_y = PAGE_H_MM / 2.0
        self.line(6.0, mid_y, 10.5, mid_y, COLOR_BLACK, 0.20)
        self.line(PAGE_W_MM - 10.5, mid_y, PAGE_W_MM - 6.0, mid_y, COLOR_BLACK, 0.20)

    def _draw_header(self) -> None:
        # Left title & right page badge between TL (x=6..14) and TR (x=196..204)
        self.text(CONTENT_X0, 10.0, self.title, size_mm=3.15, weight="bold", fill=COLOR_BLACK)
        # Page badge pill on top right
        badge = f"{self.page_id}  ·  {self.page_num}/{self.total_pages}"
        bw = 28.0
        bx = CONTENT_X1 - bw
        self.rect(bx, 6.6, bw, 4.4, stroke=COLOR_BLACK, stroke_width=0.22, fill="#F3F4F6", rx=0.7)
        self.text(bx + bw / 2.0, 9.7, badge, size_mm=2.15, weight="bold", fill=COLOR_BLACK, anchor="middle", family=FONT_MONO)
        # Metadata fill-in line (preserve multi-space fill gaps with NBSP)
        meta_spaced = self.meta_fields.replace("   ", "\u00A0\u00A0\u00A0\u00A0\u00A0").replace("  ", "\u00A0\u00A0")
        self.text(CONTENT_X0, 14.3, meta_spaced, size_mm=2.15, fill="#1F2937")
        # Concise instructions
        self.text(CONTENT_X0, 18.2, self.instructions, size_mm=1.95, fill=COLOR_INK_MUTED)
        # Crisp header separator rule
        self.line(CONTENT_X0, 20.2, CONTENT_X1, 20.2, COLOR_BLACK, 0.20)

    def _draw_footer(self) -> None:
        if self.show_footer_ruler:
            # Compact 100.000 mm verification bar centered between bottom fiducials
            rx0 = (PAGE_W_MM - 100.0) / 2.0  # 55.0 mm -> 155.0 mm
            ry = 284.4
            self.line(rx0, ry, rx0 + 100.0, ry, COLOR_BLACK, 0.18)
            for mm_i in range(0, 101, 5):
                tick_h = 2.0 if mm_i % 10 == 0 else 1.1
                self.line(rx0 + mm_i, ry - tick_h / 2.0, rx0 + mm_i, ry + tick_h / 2.0, COLOR_BLACK, 0.14)
            self.text(rx0 - 1.5, ry + 0.7, "0", size_mm=1.5, fill="#374151", anchor="end", family=FONT_MONO)
            self.text(rx0 + 101.5, ry + 0.7, "100 mm", size_mm=1.5, fill="#374151", anchor="start", family=FONT_MONO)
            self.rulers.append(
                {"orientation": "horizontal_footer", "x1_mm": r3(rx0), "y1_mm": r3(ry), "x2_mm": r3(rx0 + 100.0), "y2_mm": r3(ry), "length_mm": 100.0}
            )
        footer_text = (
            f"0RF · segno  ·  {KIT_VERSION}  ·  {self.page_id} (pag. {self.page_num}/{self.total_pages})  ·  "
            "STAMPA 100% (dimensioni effettive), NO «Adatta alla pagina»  ·  SCANSIONE 600 dpi RGB PNG/TIFF"
        )
        self.text(PAGE_W_MM / 2.0, 290.2, footer_text, size_mm=1.75, fill="#374151", anchor="middle")

    # --- High-Precision Calibration Rulers ---

    def draw_ruler_horizontal(self, x0: float, y0: float, length_mm: float = 100.0, label: str = "") -> None:
        self.line(x0, y0, x0 + length_mm, y0, COLOR_BLACK, 0.22)
        for i in range(int(length_mm) + 1):
            if i % 10 == 0:
                th, sw = 4.2, 0.22
            elif i % 5 == 0:
                th, sw = 2.8, 0.16
            else:
                th, sw = 1.6, 0.12
            self.line(x0 + i, y0, x0 + i, y0 + th, COLOR_BLACK, sw)
            if i % 10 == 0:
                lbl = f"{i // 10}" if i < int(length_mm) else f"{int(length_mm)} mm"
                self.text(x0 + i, y0 + 6.7, lbl, size_mm=1.8, weight="bold" if i in (0, int(length_mm)) else "normal", fill=COLOR_BLACK, anchor="middle", family=FONT_MONO)
        if label:
            self.text(x0, y0 - 1.6, label, size_mm=1.95, weight="bold", fill=COLOR_BLACK)
        self.rulers.append(
            {"orientation": "horizontal", "x1_mm": r3(x0), "y1_mm": r3(y0), "x2_mm": r3(x0 + length_mm), "y2_mm": r3(y0), "length_mm": length_mm}
        )

    def draw_ruler_vertical(self, x0: float, y0: float, length_mm: float = 100.0, label: str = "") -> None:
        self.line(x0, y0, x0, y0 + length_mm, COLOR_BLACK, 0.22)
        for i in range(int(length_mm) + 1):
            if i % 10 == 0:
                tw, sw = 4.2, 0.22
            elif i % 5 == 0:
                tw, sw = 2.8, 0.16
            else:
                tw, sw = 1.6, 0.12
            self.line(x0, y0 + i, x0 + tw, y0 + i, COLOR_BLACK, sw)
            if i % 10 == 0:
                lbl = f"{i // 10}" if i < int(length_mm) else "10 cm"
                self.text(x0 + 5.0, y0 + i + 0.65, lbl, size_mm=1.75, weight="bold" if i in (0, int(length_mm)) else "normal", fill=COLOR_BLACK, anchor="start", family=FONT_MONO)
        if label:
            self.text(
                x0 - 1.8,
                y0 + length_mm / 2.0,
                label,
                size_mm=1.85,
                weight="bold",
                fill=COLOR_BLACK,
                anchor="middle",
                transform=f"rotate(-90 {r3(x0 - 1.8)} {r3(y0 + length_mm / 2.0)})",
            )
        self.rulers.append(
            {"orientation": "vertical", "x1_mm": r3(x0), "y1_mm": r3(y0), "x2_mm": r3(x0), "y2_mm": r3(y0 + length_mm), "length_mm": length_mm}
        )

    # --- Section Banner ---

    def draw_section_banner(self, x: float, y: float, w: float, title: str, subtitle: str = "") -> float:
        """Draws a crisp, lightweight editorial section header; returns bottom y."""
        h = 5.2
        self.rect(x, y, w, h, stroke="none", fill="#F3F4F6", rx=0.6)
        self.rect(x, y, 1.3, h, stroke="none", fill=MAGENTA_DROPOUT)
        self.text(x + 2.8, y + 3.65, title, size_mm=2.35, weight="bold", fill=COLOR_BLACK)
        if subtitle:
            self.text(x + w - 1.5, y + 3.55, subtitle, size_mm=1.85, fill=COLOR_INK_MUTED, anchor="end")
        return y + h

    # --- Core Segno B1 Writing Box ---

    def draw_writing_box(
        self,
        *,
        box_id: str,
        csv_id: str,
        kind: str,
        category: str,
        prompt: str,
        x: float,
        y: float,
        w: float,
        scale: str = "S",
        display_prompt: Optional[str] = None,
        display_id: Optional[str] = None,
        target_index: Optional[int] = None,
        target_char: Optional[str] = None,
        repetition: int = 1,
        repetitions_total: int = 1,
        draw_prompt_above: bool = True,
        left_tag: Optional[str] = None,
        prompt_size_mm: float = 2.65,
        extra_meta: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Draw an exact Segno B1 writing box with magenta #E0569C drop-out guides and log it."""
        sc = SCALES[scale]
        h = sc["row_h_mm"]
        y_asc = y
        y_cap = y + (sc["asc_mm"] - sc["cap_mm"])
        y_high = y + (sc["asc_mm"] - sc["high_join_mm"])
        y_low = y + (sc["asc_mm"] - sc["low_join_mm"])
        y_base = y + sc["asc_mm"]
        y_desc = y + h

        # 1. External prompt strictly ABOVE the box (zero interference in writing area)
        if draw_prompt_above:
            py = y - 1.15
            shown_prompt = prompt if display_prompt is None else display_prompt
            if target_index is not None and 0 <= target_index < len(shown_prompt):
                self.text_highlighted(x + 0.25, py, shown_prompt, target_index, size_mm=prompt_size_mm)
            else:
                self.text(x + 0.25, py, shown_prompt, size_mm=prompt_size_mm, weight="bold", fill=COLOR_INK_DARK)
                if len(shown_prompt) == 1 and shown_prompt in PUNCT_HINTS:
                    self.text(x + 2.6, py, f"({PUNCT_HINTS[shown_prompt]})", size_mm=1.35, fill=COLOR_INK_LIGHT)
            shown_id = box_id if display_id is None else display_id
            if shown_id:
                id_size = 1.28 if (len(shown_id) > 10 and w <= 22.0) else 1.42
                self.text(x + w - 0.2, py, shown_id, size_mm=id_size, fill=COLOR_INK_LIGHT, anchor="end", family=FONT_MONO)

        # Optional left margin tag (e.g. "1/2", "2/2" outside left edge of full-width pangram rows)
        if left_tag:
            self.text(x - 1.2, y_base - sc["x_mm"] * 0.28, left_tag, size_mm=1.65, weight="bold", fill=COLOR_INK_MUTED, anchor="end", family=FONT_MONO)

        # 2. Outer box border (magenta drop-out, subtle opacity)
        self.rect(x, y, w, h, stroke=MAGENTA_DROPOUT, stroke_width=0.16, stroke_opacity=0.36, fill="none")

        # 3. Ascender (+14 / +21 mm) & Descender (-6 / -9 mm) dashed lines (Gio: 1.2 / 0.9 mm)
        self.line(x, y_asc, x + w, y_asc, MAGENTA_DROPOUT, 0.15, opacity=0.58, dash="1.2 0.9")
        self.line(x, y_desc, x + w, y_desc, MAGENTA_DROPOUT, 0.15, opacity=0.58, dash="1.2 0.9")

        # 4. Cap-height (+12.4 / +18.6 mm) side ticks only (Gio convention)
        cap_tick = 2.2 if scale == "S" else 3.0
        self.line(x, y_cap, x + cap_tick, y_cap, MAGENTA_DROPOUT, 0.18, opacity=0.70)
        self.line(x + w - cap_tick, y_cap, x + w, y_cap, MAGENTA_DROPOUT, 0.18, opacity=0.70)

        # 5. x-height / High-join (+8 / +12 mm) continuous line + bold lateral join ticks on left/right edges
        self.line(x, y_high, x + w, y_high, MAGENTA_DROPOUT, 0.20, opacity=0.72)
        self.line(x - 0.50, y_high, x + 1.25, y_high, MAGENTA_DROPOUT, 0.36, opacity=1.0)
        self.line(x + w - 1.25, y_high, x + w + 0.50, y_high, MAGENTA_DROPOUT, 0.36, opacity=1.0)

        # 6. Low-join (+2 / +3 mm) fine dotted line + crisp lateral join ticks on left/right edges
        self.line(x, y_low, x + w, y_low, MAGENTA_DROPOUT, 0.14, opacity=0.48, dash="0.55 1.1")
        self.line(x - 0.50, y_low, x + 1.25, y_low, MAGENTA_DROPOUT, 0.34, opacity=0.95)
        self.line(x + w - 1.25, y_low, x + w + 0.50, y_low, MAGENTA_DROPOUT, 0.34, opacity=0.95)

        # 7. Baseline (0 mm) solid primary magenta anchor
        self.line(x, y_base, x + w, y_base, MAGENTA_DROPOUT, 0.32, opacity=0.95)

        record: Dict[str, Any] = {
            "document": self.document,
            "page": self.page_num,
            "page_id": self.page_id,
            "box_id": box_id,
            "csv_id": csv_id,
            "kind": kind,
            "category": category,
            "scale": scale,
            "prompt": prompt,
            "target_char": target_char,
            "target_index": target_index,
            "repetition": repetition,
            "repetitions_total": repetitions_total,
            "x_mm": r3(x),
            "y_mm": r3(y),
            "w_mm": r3(w),
            "h_mm": r3(h),
            "asc_y_mm": r3(y_asc),
            "cap_y_mm": r3(y_cap),
            "x_y_mm": r3(y_high),
            "high_join_y_mm": r3(y_high),
            "low_join_y_mm": r3(y_low),
            "base_y_mm": r3(y_base),
            "desc_y_mm": r3(y_desc),
            "x_height_mm": r3(sc["x_mm"]),
            "low_join_mm": r3(sc["low_join_mm"]),
            "high_join_mm": r3(sc["high_join_mm"]),
            "fiducials_mm": FIDUCIALS_MM,
        }
        if extra_meta:
            record["meta"] = extra_meta
        self.boxes.append(record)
        return record

    def register_free_box(
        self,
        *,
        box_id: str,
        csv_id: str,
        kind: str,
        category: str,
        prompt: str,
        x: float,
        y: float,
        w: float,
        h: float,
        scale: Optional[str] = None,
        extra_meta: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        record: Dict[str, Any] = {
            "document": self.document,
            "page": self.page_num,
            "page_id": self.page_id,
            "box_id": box_id,
            "csv_id": csv_id,
            "kind": kind,
            "category": category,
            "scale": scale,
            "prompt": prompt,
            "target_char": None,
            "target_index": None,
            "repetition": 1,
            "repetitions_total": 1,
            "x_mm": r3(x),
            "y_mm": r3(y),
            "w_mm": r3(w),
            "h_mm": r3(h),
            "asc_y_mm": None,
            "cap_y_mm": None,
            "x_y_mm": None,
            "high_join_y_mm": None,
            "low_join_y_mm": None,
            "base_y_mm": None,
            "desc_y_mm": None,
            "x_height_mm": r3(SCALES[scale]["x_mm"]) if scale in SCALES else None,
            "low_join_mm": r3(SCALES[scale]["low_join_mm"]) if scale in SCALES else None,
            "high_join_mm": r3(SCALES[scale]["high_join_mm"]) if scale in SCALES else None,
            "fiducials_mm": FIDUCIALS_MM,
        }
        if extra_meta:
            record["meta"] = extra_meta
        self.boxes.append(record)
        return record

    def to_svg(self) -> str:
        inner = "\n".join(self.elements)
        return (
            f'<div class="page" data-page-id="{esc(self.page_id)}" data-page-num="{self.page_num}">\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" '
            f'viewBox="0 0 210 297" shape-rendering="geometricPrecision">\n'
            f'<rect x="0" y="0" width="210" height="297" fill="#FFFFFF"/>\n'
            f'{inner}\n'
            f'</svg>\n'
            f'</div>'
        )


def wrap_html_document(title: str, pages: Sequence[PageBuilder]) -> str:
    body = "\n".join(p.to_svg() for p in pages)
    return f"""<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8"/>
<title>{esc(title)}</title>
<style>
@page {{
  size: 210mm 297mm;
  margin: 0;
}}
* {{
  box-sizing: border-box;
}}
html, body {{
  margin: 0;
  padding: 0;
  width: 210mm;
  background: #FFFFFF;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}}
.page {{
  width: 210mm;
  height: 297mm;
  margin: 0;
  padding: 0;
  overflow: hidden;
  page-break-after: always;
  break-after: page;
}}
.page:last-child {{
  page-break-after: auto;
  break-after: auto;
}}
.page svg {{
  display: block;
  width: 210mm;
  height: 297mm;
}}
</style>
</head>
<body>
{body}
</body>
</html>
"""


# ---------------------------------------------------------------------------
# CSV Loading & Deterministic Shuffling Helpers
# ---------------------------------------------------------------------------
def load_csv_rows(csv_path: Path) -> List[Dict[str, str]]:
    with open(csv_path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def deterministic_shuffle_no_adjacent(items: List[Dict[str, Any]], key_fn, seed: int) -> List[Dict[str, Any]]:
    """Deterministically shuffle items while minimizing/eliminating consecutive duplicates."""
    rng = random.Random(seed)
    pool = list(items)
    rng.shuffle(pool)
    # Greedy repair pass to eliminate adjacent identical keys
    out: List[Dict[str, Any]] = []
    remaining = pool[:]
    while remaining:
        last_k = key_fn(out[-1]) if out else None
        chosen_idx = None
        for idx, it in enumerate(remaining):
            if key_fn(it) != last_k:
                chosen_idx = idx
                break
        if chosen_idx is None:
            chosen_idx = 0
        out.append(remaining.pop(chosen_idx))
    return out


def pack_justified_shelves(
    items: List[Tuple[float, Any]], max_w: float, gap: float
) -> List[List[Tuple[float, float, Any]]]:
    """Shelf-pack variable-width items and justify each full row flush across max_w."""
    rows: List[List[Tuple[float, Any]]] = []
    cur: List[Tuple[float, Any]] = []
    cur_w = 0.0
    for min_w, item in items:
        needed = min_w if not cur else cur_w + gap + min_w
        if cur and needed > max_w + 1e-6:
            rows.append(cur)
            cur = [(min_w, item)]
            cur_w = min_w
        else:
            cur.append((min_w, item))
            cur_w = needed
    if cur:
        rows.append(cur)

    justified: List[List[Tuple[float, float, Any]]] = []
    for r_idx, row in enumerate(rows):
        n = len(row)
        total_min = sum(w for w, _ in row)
        avail = max_w - gap * (n - 1)
        extra = max(0.0, avail - total_min)
        # Justify full rows flush left-to-right; cap stretch on sparse last row
        is_last = r_idx == len(rows) - 1
        max_stretch = total_min * (0.22 if is_last and n <= 2 else 0.45)
        used_extra = min(extra, max_stretch)
        x = 0.0
        placed: List[Tuple[float, float, Any]] = []
        for i, (min_w, item) in enumerate(row):
            # Distribute extra space proportionally to item width
            w_adj = min_w + (used_extra * (min_w / total_min) if total_min > 0 else 0.0)
            if i == n - 1 and not is_last and used_extra == extra:
                w_adj = max_w - x
            placed.append((x, w_adj, item))
            x += w_adj + gap
        justified.append(placed)
    return justified


# ---------------------------------------------------------------------------
# DOCUMENT 1: hand_fase0_scoperta_e_penne_A4.pdf (5 A4 pages)
# ---------------------------------------------------------------------------
def build_fase0_pages(rows: List[Dict[str, str]]) -> List[PageBuilder]:
    doc_name = "hand_fase0_scoperta_e_penne_A4.pdf"
    total_pages = 5
    per_id = {r["id"]: r for r in rows}
    pangrammi = [per_id[f"0-pangramma{i}"] for i in range(1, 6)]
    parole40 = sorted(
        [r for r in rows if r["fase"] == "0" and r["foglio"] == "W-parole"],
        key=lambda r: int(r["rango"]),
    )
    assert len(pangrammi) == 5, f"Expected 5 pangrams, got {len(pangrammi)}"
    assert len(parole40) == 40, f"Expected 40 Fase 0 W-parole, got {len(parole40)}"

    meta_print = "Stampante: ___________________   Carta (g/m²): ____________   Scanner: _______________   Data: __________"
    meta_write = "Penna: ___________________   Punta/colore: ____________   Carta: _______________   Data: __________"

    pages: List[PageBuilder] = []

    # =======================================================================
    # PAGE 1: Verifica Stampa 1:1 & Prova Colori Griglia
    # =======================================================================
    p1 = PageBuilder(
        document=doc_name,
        page_num=1,
        total_pages=total_pages,
        page_id="F0-01",
        title="0RF · SEGNO — FASE 0 · VERIFICA STAMPA 1:1 & PROVA COLORI GRIGLIA",
        meta_fields=meta_print,
        instructions="Stampa questo foglio per primo al 100%, verifica entrambi i righelli da 100,0 mm e testa la rimozione colore con tutte le penne.",
        show_footer_ruler=False,  # Page 1 already features dedicated full H + V 100mm rulers
    )
    p1.draw_chrome()

    # Left panel: Print 1:1 & Scan 600 DPI instructions
    ix, iy, iw, ih = CONTENT_X0, 23.0, 104.0, 44.5
    p1.rect(ix, iy, iw, ih, stroke="#111111", stroke_width=0.25, fill="#FAFAFA", rx=1.0)
    p1.rect(ix, iy, iw, 5.2, stroke="none", fill="#111111", rx=0.8)
    p1.text(ix + 2.5, iy + 3.6, "PROTOCOLLO STAMPA 1:1 & SCANSIONE (OBBLIGATORIO)", size_mm=2.12, weight="bold", fill="#FFFFFF")

    bullets = [
        ("1. STAMPA 100%:", "Imposta «Scala 100% / Dimensioni effettive». Disattiva SEMPRE «Adatta"),
        ("", "alla pagina» o «Riduci pagine grandi». Carta opaca liscia 90–120 g/m²."),
        ("2. VERIFICA 1:1:", "Misura con righello metallico i due righelli da 100,0 mm (orizzontale +"),
        ("", "verticale): tolleranza ±0,3 mm. Annota i valori reali nel riquadro sotto."),
        ("3. SCANSIONE:", "600 dpi ottici, RGB 24-bit (MAI scala di grigi o B/N), PNG o TIFF non"),
        ("", "compresso (MAI JPEG). Disattiva auto-contrasto, nitidezza e pulizie."),
        ("4. COLORE GRIGLIA:", "Il magenta #E0569C viene rimosso digitalmente senza toccare inchiostri"),
        ("", "neri o blu oltremare (Woody). Conferma il miglior drop-out sulle 4 bande."),
    ]
    by = iy + 8.9
    for head, body in bullets:
        if head:
            p1.text(ix + 2.2, by, head, size_mm=1.85, weight="bold", fill=COLOR_BLACK)
            p1.text(ix + 30.0, by, body, size_mm=1.80, fill="#1F2937")
        else:
            p1.text(ix + 30.0, by, body, size_mm=1.80, fill="#1F2937")
        by += 3.8 if not head else 3.45

    # Right panel: Calibration Swatches + B1 Metric Reference Diagram (1:1 exact Scala S)
    rx, ry, rw, rh = ix + iw + 4.0, 23.0, CONTENT_X1 - (ix + iw + 4.0), 44.5  # w = 70.0 mm
    p1.rect(rx, ry, rw, rh, stroke="#D1D5DB", stroke_width=0.22, fill="#FFFFFF", rx=1.0)
    p1.text(rx + 2.5, ry + 4.0, "CAMPIONI CALIBRAZIONE SCANSIONE", size_mm=1.95, weight="bold", fill=COLOR_BLACK)
    swatches = [
        ("Carta", None, 1.0),
        ("Nero", COLOR_BLACK, 1.0),
        ("M100", MAGENTA_DROPOUT, 1.0),
        ("M70", MAGENTA_DROPOUT, 0.70),
        ("M45", MAGENTA_DROPOUT, 0.45),
        ("M25", MAGENTA_DROPOUT, 0.25),
    ]
    sw_w, sw_h, sw_gap = 9.0, 7.2, 1.8
    sx = rx + 3.0
    sy = ry + 6.0
    for name, col, op in swatches:
        if col is None:
            for cx, cy, dx, dy in ((sx, sy, -1, -1), (sx + sw_w, sy, 1, -1), (sx + sw_w, sy + sw_h, 1, 1), (sx, sy + sw_h, -1, 1)):
                p1.line(cx + dx * 0.2, cy, cx + dx * 1.1, cy, COLOR_BLACK, 0.14)
                p1.line(cx, cy + dy * 0.2, cx, cy + dy * 1.1, COLOR_BLACK, 0.14)
        else:
            p1.rect(sx, sy, sw_w, sw_h, stroke="none", fill=col, fill_opacity=op)
        p1.text(sx + sw_w / 2.0, sy + sw_h + 2.4, name, size_mm=1.45, fill="#374151", anchor="middle", family=FONT_MONO)
        sx += sw_w + sw_gap

    # Mini exact 1:1 Scala S B1 metric diagram inside right panel
    p1.text(rx + 2.5, ry + 20.0, "LEGENDA RIGHE B1 · SCALA S (1:1 · UPM 1000)", size_mm=1.78, weight="bold", fill=COLOR_BLACK)
    dx0, dy0, dw = rx + 3.0, ry + 22.0, 26.5
    p1.rect(dx0, dy0, dw, 20.0, stroke=MAGENTA_DROPOUT, stroke_width=0.16, stroke_opacity=0.36)
    p1.line(dx0, dy0, dx0 + dw, dy0, MAGENTA_DROPOUT, 0.15, opacity=0.58, dash="1.2 0.9")
    p1.line(dx0, dy0 + 1.6, dx0 + 2.2, dy0 + 1.6, MAGENTA_DROPOUT, 0.18, opacity=0.70)
    p1.line(dx0 + dw - 2.2, dy0 + 1.6, dx0 + dw, dy0 + 1.6, MAGENTA_DROPOUT, 0.18, opacity=0.70)
    p1.line(dx0, dy0 + 6.0, dx0 + dw, dy0 + 6.0, MAGENTA_DROPOUT, 0.20, opacity=0.72)
    p1.line(dx0 - 0.5, dy0 + 6.0, dx0 + 1.2, dy0 + 6.0, MAGENTA_DROPOUT, 0.34)
    p1.line(dx0 + dw - 1.2, dy0 + 6.0, dx0 + dw + 0.5, dy0 + 6.0, MAGENTA_DROPOUT, 0.34)
    p1.line(dx0, dy0 + 12.0, dx0 + dw, dy0 + 12.0, MAGENTA_DROPOUT, 0.14, opacity=0.48, dash="0.55 1.1")
    p1.line(dx0 - 0.5, dy0 + 12.0, dx0 + 1.2, dy0 + 12.0, MAGENTA_DROPOUT, 0.32)
    p1.line(dx0 + dw - 1.2, dy0 + 12.0, dx0 + dw + 0.5, dy0 + 12.0, MAGENTA_DROPOUT, 0.32)
    p1.line(dx0, dy0 + 14.0, dx0 + dw, dy0 + 14.0, MAGENTA_DROPOUT, 0.32, opacity=0.95)
    p1.line(dx0, dy0 + 20.0, dx0 + dw, dy0 + 20.0, MAGENTA_DROPOUT, 0.15, opacity=0.58, dash="1.2 0.9")
    lx = dx0 + dw + 2.4
    metric_labels = [
        (dy0 + 0.5, "asc  +14,0 mm (700 U)"),
        (dy0 + 2.5, "cap  +12,4 mm (620 U)"),
        (dy0 + 6.5, "x/alto +8,0 mm (400 U)"),
        (dy0 + 12.2, "basso  +2,0 mm (100 U)"),
        (dy0 + 14.8, "base    0,0 mm (0 U)"),
        (dy0 + 20.3, "disc   -6,0 mm (-300 U)"),
    ]
    for ly, ltxt in metric_labels:
        p1.text(lx, ly, ltxt.replace("  ", "\u00A0\u00A0"), size_mm=1.48, fill="#1F2937", family=FONT_MONO)

    # Mid band: Exact Horizontal 100.0 mm Calibration Ruler + Measure fill-in box
    p1.draw_ruler_horizontal(CONTENT_X0, 74.0, 100.0, "RIGHELLO ORIZZONTALE · 100,0 mm ESATTI (verifica con righello metallico)")
    mx, my, mw, mh = CONTENT_X0 + 105.0, 70.5, 54.2, 12.5
    p1.rect(mx, my, mw, mh, stroke="#111111", stroke_width=0.20, fill="#FAFAFA", rx=0.8)
    p1.text(mx + 2.2, my + 3.8, "MISURA REALE STAMPATA (atteso 100,0 mm):", size_mm=1.65, weight="bold", fill=COLOR_BLACK)
    p1.text(mx + 2.2, my + 7.6, "Orizzontale:\u00A0_________\u00A0mm", size_mm=1.8, fill="#1F2937", family=FONT_MONO)
    p1.text(mx + 2.2, my + 11.0, "Verticale:\u00A0\u00A0\u00A0_________\u00A0mm", size_mm=1.8, fill="#1F2937", family=FONT_MONO)

    # Bottom section: 4 Color-Dropout Test Bands x 6 Pen Columns (left/center) + Vertical 100mm Ruler (right)
    table_x = CONTENT_X0
    table_y = 88.0
    label_col_w = 32.0
    pen_col_w = 21.2
    table_w = label_col_w + len(TEST_PENS) * pen_col_w  # 32 + 127.2 = 159.2 mm (ends at 175.2 mm)

    p1.draw_section_banner(
        table_x,
        table_y,
        table_w,
        "PROVA COLORI GRIGLIA — 4 BANDE DROP-OUT × 6 PENNE",
        "Traccia una linea orizzontale continua per colonna attraverso pieno, righe e puntini",
    )

    col_hdr_y = table_y + 7.2
    p1.text(table_x + 1.0, col_hdr_y + 3.0, "COLORE GRIGLIA", size_mm=1.75, weight="bold", fill=COLOR_BLACK)
    for j, (pname, psub) in enumerate(TEST_PENS):
        cx = table_x + label_col_w + j * pen_col_w + pen_col_w / 2.0
        p1.text(cx, col_hdr_y + 2.2, pname, size_mm=1.75, weight="bold", fill=COLOR_BLACK, anchor="middle")
        p1.text(cx, col_hdr_y + 4.7, psub, size_mm=1.4, fill=COLOR_INK_MUTED, anchor="middle")

    grid_top_y = col_hdr_y + 6.4
    band_h = 37.5
    for i, (hex_col, cname, cnote) in enumerate(COLOR_TEST_BANDS):
        ry0 = grid_top_y + i * band_h
        p1.line(table_x, ry0, table_x + table_w, ry0, "#D1D5DB", 0.16)
        p1.rect(table_x + 0.8, ry0 + 3.0, 5.2, band_h - 6.0, stroke="none", fill=hex_col, rx=0.5)
        p1.text(table_x + 7.4, ry0 + 12.5, cname, size_mm=2.15, weight="bold", fill=COLOR_BLACK)
        p1.text(table_x + 7.4, ry0 + 16.5, hex_col, size_mm=1.8, weight="bold", fill="#374151", family=FONT_MONO)
        note_short = cnote.split("·", 1)[1].strip() if "·" in cnote else cnote
        p1.text(table_x + 7.4, ry0 + 20.5, note_short, size_mm=1.45, fill=COLOR_INK_MUTED)
        p1.text(table_x + 7.4, ry0 + 25.0, "100% · 60% · 30%", size_mm=1.35, fill=COLOR_INK_LIGHT, family=FONT_MONO)
        p1.text(table_x + 7.4, ry0 + 28.2, "0,15 · 0,30 · 0,50 mm", size_mm=1.35, fill=COLOR_INK_LIGHT, family=FONT_MONO)

        for j, (pname, _) in enumerate(TEST_PENS):
            cell_x = table_x + label_col_w + j * pen_col_w
            cell_y = ry0 + 1.8
            cell_w = pen_col_w - 1.4
            cell_h = band_h - 3.6
            p1.rect(cell_x + 0.7, cell_y, cell_w, cell_h, stroke=hex_col, stroke_width=0.14, stroke_opacity=0.45)
            p1.rect(cell_x + 1.5, cell_y + 1.4, 3.6, cell_h - 2.8, stroke="none", fill=hex_col, fill_opacity=1.0)
            p1.rect(cell_x + 5.6, cell_y + 1.4, 2.8, cell_h - 2.8, stroke="none", fill=hex_col, fill_opacity=0.60)
            p1.rect(cell_x + 8.9, cell_y + 1.4, 2.4, cell_h - 2.8, stroke="none", fill=hex_col, fill_opacity=0.30)
            for k, sw in enumerate((0.15, 0.30, 0.50)):
                lx = cell_x + 13.0 + k * 2.0
                p1.line(lx, cell_y + 1.4, lx, cell_y + cell_h - 1.4, hex_col, sw, opacity=1.0)
            for k in range(5):
                dy_dot = cell_y + 3.2 + k * (cell_h - 6.4) / 4.0
                p1.circle(cell_x + 18.8, dy_dot, 0.28, fill=hex_col)

            safe_pen = re.sub(r"[^a-z0-9]+", "_", pname.lower()).strip("_")
            safe_col = hex_col.lstrip("#").lower()
            p1.register_free_box(
                box_id=f"color_{safe_col}_{safe_pen}",
                csv_id="0-prova-colori",
                kind="color_test_cell",
                category=f"prova_colori:{hex_col}:{pname}",
                prompt=f"{cname} ({hex_col}) × {pname}",
                x=cell_x + 0.7,
                y=cell_y,
                w=cell_w,
                h=cell_h,
                scale=None,
                extra_meta={"color_hex": hex_col, "color_name": cname, "pen": pname},
            )

    table_bottom_y = grid_top_y + len(COLOR_TEST_BANDS) * band_h
    p1.line(table_x, table_bottom_y, table_x + table_w, table_bottom_y, "#111111", 0.20)
    for j in range(len(TEST_PENS) + 1):
        vx = table_x + label_col_w + j * pen_col_w
        p1.line(vx, col_hdr_y - 0.5, vx, table_bottom_y, "#9CA3AF", 0.12)

    # Vertical 100.0 mm Exact Calibration Ruler on right side (x = 181.5 mm, y = 116.0..216.0 mm)
    p1.draw_ruler_vertical(181.5, 116.0, 100.0, "RIGHELLO VERTICALE · 100,0 mm ESATTI")

    ny = table_bottom_y + 4.5
    p1.rect(CONTENT_X0, ny, CONTENT_W, 18.0, stroke="#D1D5DB", stroke_width=0.2, fill="#FAFAFA", rx=0.8)
    p1.text(CONTENT_X0 + 2.5, ny + 4.2, "COME LEGGERE IL TEST DI RIMOZIONE COLORE (DROP-OUT):", size_mm=1.9, weight="bold", fill=COLOR_BLACK)
    p1.text(
        CONTENT_X0 + 2.5,
        ny + 8.0,
        "• Traccia 2–3 righe orizzontali per ogni casella con la penna della colonna (pressione normale + forte), attraversando pieno 100%/60%/30%, righe e puntini.",
        size_mm=1.78,
        fill="#1F2937",
    )
    p1.text(
        CONTENT_X0 + 2.5,
        ny + 11.6,
        "• Scansiona a 600 dpi RGB e verifica quale banda scompare meglio in post-elaborazione (canale G/M vs inchiostro nero 308/Lumocolor/Pentel/Bic e blu Woody).",
        size_mm=1.78,
        fill="#1F2937",
    )
    p1.text(
        CONTENT_X0 + 2.5,
        ny + 15.2,
        "• Nota Woody 880/405: il ciano #38BDF8 si confonde con il blu oltremare; il magenta #E0569C resta separabile nel canale colore.",
        size_mm=1.78,
        fill="#374151",
    )
    pages.append(p1)

    # =======================================================================
    # PAGE 2: Fase 0 Scoperta — Scala S (x = 8 mm)
    # =======================================================================
    pages.append(_build_fase0_page2_exact(doc_name, total_pages, meta_write, pangrammi))

    # =======================================================================
    # PAGE 3: Fase 0 · 40 Parole Frequenti — Scala S (x = 8 mm)
    # =======================================================================
    p3 = PageBuilder(
        document=doc_name,
        page_num=3,
        total_pages=total_pages,
        page_id="F0-03",
        title="0RF · SEGNO — FASE 0 · 40 PAROLE FREQUENTI · SCALA S (x = 8 mm)",
        meta_fields=meta_write,
        instructions="Scrivi ogni parola nella casella sottostante in corsivo naturale. Le etichette nere restano fuori dall'area di scrittura magenta.",
    )
    p3.draw_chrome()

    # Compact B1 guide legend strip
    p3.draw_section_banner(
        CONTENT_X0,
        22.5,
        CONTENT_W,
        "PRIME 40 PAROLE ITALIANE (CORPUS LEIPZIG · RANGO 1–40)",
        "Guide magenta B1: base 0 · basso +2 · x/alto +8 · cap +12,4 · asc +14 · disc -6 mm",
    )

    # Compute comfortable minimum width per word (generous for Scala S x=8mm)
    word_items: List[Tuple[float, Dict[str, str]]] = []
    for wrow in parole40:
        s = wrow["stringa"]
        min_w = max(25.0, len(s) * 6.8 + 13.0)
        word_items.append((min_w, wrow))

    h_gap = 2.6
    shelves = pack_justified_shelves(word_items, CONTENT_W, h_gap)
    assert len(shelves) <= 10, f"Expected <=10 shelves for 40 words, got {len(shelves)}"
    n_shelves = len(shelves)
    top_start = 29.0
    avail_h = CONTENT_Y1 - top_start  # 250.5 mm
    row_pitch = avail_h / n_shelves   # ~25.05 mm for 10 rows (4.0mm label + 20.0mm box + 1.05mm gap)
    label_strip = 3.8

    for r_idx, row in enumerate(shelves):
        box_y = top_start + r_idx * row_pitch + label_strip
        for x_off, bw, wrow in row:
            rango = int(wrow["rango"])
            p3.draw_writing_box(
                box_id=wrow["id"],
                csv_id=wrow["id"],
                kind="word_box",
                category="fase0:scoperta:S:parole_frequenti",
                prompt=wrow["stringa"],
                x=CONTENT_X0 + x_off,
                y=box_y,
                w=bw,
                scale="S",
                display_prompt=wrow["stringa"],
                display_id=f"W{rango:02d}",
                prompt_size_mm=2.55,
                extra_meta={"rango": rango, "frequenza_pct": wrow.get("frequenza_pct", "")},
            )
    pages.append(p3)

    # =======================================================================
    # PAGE 4: Fase 0 Scoperta — Scala M (x = 12 mm)
    # 3 pangrammi + testo libero + parole chiave in Scala M (Pentel Brush / tratti generosi)
    # =======================================================================
    p4 = PageBuilder(
        document=doc_name,
        page_num=4,
        total_pages=total_pages,
        page_id="F0-04",
        title="0RF · SEGNO — FASE 0 · SCOPERTA SCALA M (x = 12 mm)",
        meta_fields=meta_write,
        instructions="Penna consigliata: Pentel Pocket Brush GFKP / tratti espressivi. Guide B1 Scala M: asc +21 · cap +18,6 · x/alto +12 · basso +3 · base 0 · disc -9 mm.",
    )
    p4.draw_chrome()

    # 1. Freehand box (Scala M)
    fy4 = 22.8
    p4.text(
        CONTENT_X0,
        fy4 + 2.7,
        "0-libero (Scala M) · Testo libero a pennello: 2–3 righe spontanee senza guide per rilevare la scala naturale del pennello.",
        size_mm=2.0,
        weight="bold",
        fill=COLOR_INK_DARK,
    )
    free4_y = fy4 + 3.9
    free4_h = 31.5
    p4.rect(CONTENT_X0, free4_y, CONTENT_W, free4_h, stroke=MAGENTA_DROPOUT, stroke_width=0.22, stroke_opacity=0.50)
    for mm_t in range(0, int(free4_h) + 1, 3):
        tw = 1.6 if mm_t % 12 == 0 else 1.0
        p4.line(CONTENT_X0 - tw, free4_y + mm_t, CONTENT_X0, free4_y + mm_t, "#9CA3AF", 0.14)
    p4.register_free_box(
        box_id="0-libero-M",
        csv_id="0-libero",
        kind="freehand_box",
        category="fase0:scoperta:M:testo_libero",
        prompt="Testo libero Scala M (pennello)",
        x=CONTENT_X0,
        y=free4_y,
        w=CONTENT_W,
        h=free4_h,
        scale="M",
    )

    # 2. Three Italian pangrams in Scala M (30.0 mm exact B1 height each)
    cur_y4 = free4_y + free4_h + 2.8  # 61.0 mm
    for pg_row in pangrammi[:3]:
        pid = pg_row["id"]
        txt = pg_row["stringa"]
        p4.draw_writing_box(
            box_id=f"{pid}-M",
            csv_id=pid,
            kind="pangram_row",
            category="fase0:scoperta:M:pangramma",
            prompt=txt,
            x=CONTENT_X0,
            y=cur_y4 + 3.8,
            w=CONTENT_W,
            scale="M",
            display_prompt=f"{pid}:  {txt}",
            display_id="SCALA M",
            prompt_size_mm=2.25,
        )
        cur_y4 += 3.8 + 30.0 + 2.0  # 35.8 mm per pangram -> ends at 168.4 mm

    # 3. Prime Italian keywords in Scala M across 3 generous flush rows
    kw_ids = ["W-di", "W-che", "W-per", "W-una", "W-della", "W-anche", "W-questo", "W-sono", "W-come", "W-più", "W-gli"]
    kw_rows = [per_id[k] for k in kw_ids]
    kw_banner_y = cur_y4 + 0.8  # ~169.2 mm
    p4.draw_section_banner(
        CONTENT_X0,
        kw_banner_y,
        CONTENT_W,
        "PAROLE CHIAVE IN SCALA M (ASCENDENTI · DISCENDENTI · ACCENTI · ASOLE)",
        "11 parole selezionate · h = 30,0 mm (x = 12 mm)",
    )
    # 3 fixed balanced rows so every word has generous brush width
    kw_layout = [
        [kw_rows[0], kw_rows[1], kw_rows[2], kw_rows[3]],  # di, che, per, una
        [kw_rows[4], kw_rows[5], kw_rows[6]],              # della, anche, questo
        [kw_rows[7], kw_rows[8], kw_rows[9], kw_rows[10]], # sono, come, più, gli
    ]
    kw_top = kw_banner_y + 6.4  # 175.6 mm -> 3 rows x 34.4 = 103.2 -> ends at 278.8 mm!
    kw_gap_x = 3.0
    for r_idx, kgroup in enumerate(kw_layout):
        weights = [max(2.6, len(r["stringa"]) * 0.9 + 1.4) for r in kgroup]
        sum_w = sum(weights)
        avail_w = CONTENT_W - kw_gap_x * (len(kgroup) - 1)
        by = kw_top + r_idx * 34.6 + 3.8
        kx = CONTENT_X0
        for i, r in enumerate(kgroup):
            bw = avail_w * (weights[i] / sum_w)
            if i == len(kgroup) - 1:
                bw = CONTENT_X1 - kx
            p4.draw_writing_box(
                box_id=f"{r['id']}-M",
                csv_id=r["id"],
                kind="word_box",
                category="fase0:scoperta:M:parole_chiave",
                prompt=r["stringa"],
                x=kx,
                y=by,
                w=bw,
                scale="M",
                display_prompt=r["stringa"],
                display_id=r["id"],
                prompt_size_mm=2.6,
            )
            kx += bw + kw_gap_x
    pages.append(p4)

    # =======================================================================
    # PAGE 5: Fase 0 · Calibrazione Tratto, Pressione, Inclinazione & Inviluppi
    # 6 dedicated instrument lanes x 5 calibrated physical test zones
    # =======================================================================
    p5 = PageBuilder(
        document=doc_name,
        page_num=5,
        total_pages=total_pages,
        page_id="F0-05",
        title="0RF · SEGNO — FASE 0 · CALIBRAZIONE TRATTO, PRESSIONE, INCLINAZIONE & INVILUPPI",
        meta_fields="Carta: ___________________   Bilancia precisione: sì / no   Ambiente: _____________   Data: __________",
        instructions="Parti sempre dal pallino magenta ● e termina alla tacca |. Ogni corsia è dedicata a uno strumento fisico (Woody: 3 tracce punta / taglio / bagnato).",
    )
    p5.draw_chrome()

    # Column specifications summing exactly to CONTENT_W = 178.0 mm
    col_specs = [
        ("vel", "A · LENTO vs VELOCE", 36.0),
        ("press", "B · PRESSIONE 0→100%", 40.0),
        ("tilt", "C · INCLINAZIONE 85°→20°", 38.0),
        ("hairpin", "D · TORNANTE HAIRPIN", 30.0),
        ("join", "E · GIUNZIONE G1 / G2", 30.0),
    ]
    col_gap = 1.0  # 36+40+38+30+30 + 4*1 = 178.0 mm exact!
    col_xs: List[float] = []
    cx_acc = CONTENT_X0
    for _, _, cw in col_specs:
        col_xs.append(cx_acc)
        cx_acc += cw + col_gap

    # Column header bar
    hdr_y = 22.2
    hdr_h = 4.6
    for (ckey, clbl, cw), cx0 in zip(col_specs, col_xs):
        p5.rect(cx0, hdr_y, cw, hdr_h, stroke="none", fill="#111111", rx=0.5)
        p5.text(cx0 + cw / 2.0, hdr_y + 3.15, clbl, size_mm=1.75, weight="bold", fill="#FFFFFF", anchor="middle")

    lanes = [
        ("staedtler_308", "1 · STAEDTLER pigment liner 308", "punta: 0,3 / 0,5 mm · tratto tecnico isotropo", False),
        ("lumocolor_f", "2 · STAEDTLER Lumocolor F", "fibra fine permanente · contrasto & bordo", False),
        ("pentel_gfkp", "3 · Pentel Pocket Brush GFKP", "pennello sintetico · modulazione elastica & cuspide", False),
        ("woody_880_405", "4 · STABILO Woody 880/405 (oltremare)", "3 modalità: PUNTA · TAGLIO · BAGNATO (pennello acqua)", True),
        ("bic_cristal", "5 · Bic Cristal", "sfera olio · attrito, pressione, deposito agli angoli", False),
        ("gessi_conte", "6 · Gessi / Conté", "secco granulare · pressione, taglio inclinato, grana carta", False),
    ]

    lane_top = 28.0
    lane_h = 40.2
    lane_gap = 2.0  # 28.0 + 6*40.2 + 5*2.0 = 279.2 mm!

    def draw_start_dot(pg: PageBuilder, x: float, y: float) -> None:
        pg.circle(x, y, 0.55, fill=MAGENTA_DROPOUT)

    def draw_end_tick(pg: PageBuilder, x: float, y: float, angle_deg: float = 0.0, length: float = 2.6) -> None:
        a = math.radians(angle_deg + 90.0)
        dx = math.cos(a) * length / 2.0
        dy = math.sin(a) * length / 2.0
        pg.line(x - dx, y - dy, x + dx, y + dy, MAGENTA_DROPOUT, 0.24)

    for l_idx, (l_slug, l_name, l_sub, is_woody) in enumerate(lanes):
        ly = lane_top + l_idx * (lane_h + lane_gap)
        # Lane title header strip (strictly outside test sub-boxes)
        p5.rect(CONTENT_X0, ly, CONTENT_W, 4.6, stroke="none", fill="#F3F4F6", rx=0.4)
        p5.rect(CONTENT_X0, ly, 1.2, 4.6, stroke="none", fill=MAGENTA_DROPOUT)
        p5.text(CONTENT_X0 + 2.5, ly + 3.25, l_name, size_mm=2.05, weight="bold", fill=COLOR_BLACK)
        p5.text(CONTENT_X1 - 1.5, ly + 3.2, l_sub, size_mm=1.6, fill=COLOR_INK_MUTED, anchor="end")

        by = ly + 5.2
        bh = lane_h - 5.2  # 35.0 mm tall test area!

        for (ckey, clbl, cw), cx0 in zip(col_specs, col_xs):
            p5.rect(cx0, by, cw, bh, stroke=MAGENTA_DROPOUT, stroke_width=0.16, stroke_opacity=0.45)
            tracks_meta: List[Dict[str, Any]] = []

            if ckey == "vel":
                if is_woody:
                    # 3 dedicated Woody modes: punta / taglio / bagnato (lento -> veloce)
                    modes = [("punta (lento→vel)", 7.5), ("taglio (lento→vel)", 17.5), ("bagnato (acqua)", 27.5)]
                    for m_lbl, off_y in modes:
                        ty = by + off_y + 1.8
                        p5.text(cx0 + 1.2, by + off_y - 1.6, m_lbl, size_mm=1.45, weight="bold", fill="#374151")
                        x_a, x_b = cx0 + 2.5, cx0 + cw - 2.5
                        p5.line(x_a, ty, x_b, ty, MAGENTA_DROPOUT, 0.14, opacity=0.45, dash="1.0 1.0")
                        draw_start_dot(p5, x_a, ty)
                        draw_end_tick(p5, x_b, ty)
                        tracks_meta.append({"name": m_lbl, "start": [r3(x_a), r3(ty)], "end": [r3(x_b), r3(ty)]})
                else:
                    # Slow (~4s) vs Fast (~0.5s), two passes each (or 1 slow + 1 medium + 1 fast)
                    speeds = [("LENTO (~4 s)", 8.5), ("MEDIO (~1,5 s)", 18.5), ("VELOCE (~0,4 s)", 28.5)]
                    for s_lbl, off_y in speeds:
                        ty = by + off_y + 1.5
                        p5.text(cx0 + 1.2, by + off_y - 1.8, s_lbl, size_mm=1.45, fill="#374151")
                        x_a, x_b = cx0 + 2.5, cx0 + cw - 2.5
                        p5.line(x_a, ty, x_b, ty, MAGENTA_DROPOUT, 0.14, opacity=0.45, dash="1.0 1.0")
                        draw_start_dot(p5, x_a, ty)
                        draw_end_tick(p5, x_b, ty)
                        tracks_meta.append({"name": s_lbl, "start": [r3(x_a), r3(ty)], "end": [r3(x_b), r3(ty)]})

            elif ckey == "press":
                # Continuous pressure ramp 0% -> 100% (top) and 100% -> 0% (bottom)
                x_a, x_b = cx0 + 3.6, cx0 + cw - 3.8
                # Top ramp 0->100%
                ty1 = by + 11.2
                p5.text(cx0 + 1.2, by + 3.4, "0% → 100% (leggero → forte)", size_mm=1.42, fill="#374151")
                # Faint magenta wedge silhouette illustrating ramp envelope
                wedge1 = (
                    f"M {r3(x_a)} {r3(ty1 - 0.35)} L {r3(x_b)} {r3(ty1 - 2.2)} "
                    f"L {r3(x_b)} {r3(ty1 + 2.2)} L {r3(x_a)} {r3(ty1 + 0.35)} Z"
                )
                p5.path(wedge1, stroke="none", fill=MAGENTA_DROPOUT, fill_opacity=0.12, width=0)
                p5.line(x_a, ty1, x_b, ty1, MAGENTA_DROPOUT, 0.15, opacity=0.55, dash="1.0 0.9")
                draw_start_dot(p5, x_a, ty1)
                draw_end_tick(p5, x_b, ty1)
                for k, pct in enumerate(("0", "25", "50", "75", "100")):
                    tx = x_a + k * (x_b - x_a) / 4.0
                    p5.line(tx, ty1 - 3.2, tx, ty1 - 2.1, MAGENTA_DROPOUT, 0.14, opacity=0.7)
                    p5.text(tx, ty1 - 3.7, f"{pct}%", size_mm=1.2, fill=COLOR_INK_LIGHT, anchor="middle", family=FONT_MONO)
                tracks_meta.append({"name": "pressure_0_to_100", "start": [r3(x_a), r3(ty1)], "end": [r3(x_b), r3(ty1)]})

                # Bottom ramp 100%->0% (or Woody bagnato ramp)
                ty2 = by + 26.2
                lbl2 = "100% → 0% (taglio / bagnato)" if is_woody else "100% → 0% (forte → leggero)"
                p5.text(cx0 + 1.2, by + 19.6, lbl2, size_mm=1.42, fill="#374151")
                wedge2 = (
                    f"M {r3(x_a)} {r3(ty2 - 2.2)} L {r3(x_b)} {r3(ty2 - 0.35)} "
                    f"L {r3(x_b)} {r3(ty2 + 0.35)} L {r3(x_a)} {r3(ty2 + 2.2)} Z"
                )
                p5.path(wedge2, stroke="none", fill=MAGENTA_DROPOUT, fill_opacity=0.12, width=0)
                p5.line(x_a, ty2, x_b, ty2, MAGENTA_DROPOUT, 0.15, opacity=0.55, dash="1.0 0.9")
                draw_start_dot(p5, x_a, ty2)
                draw_end_tick(p5, x_b, ty2)
                tracks_meta.append({"name": "pressure_100_to_0", "start": [r3(x_a), r3(ty2)], "end": [r3(x_b), r3(ty2)]})

            elif ckey == "tilt":
                # Continuous tilt ramp 85° -> 20° (top) + constant angle comparison (bottom)
                x_a, x_b = cx0 + 3.6, cx0 + cw - 3.6
                ty1 = by + 11.2
                p5.text(cx0 + 1.2, by + 3.4, "rampa continua 85° → 20°", size_mm=1.42, fill="#374151")
                p5.line(x_a, ty1, x_b, ty1, MAGENTA_DROPOUT, 0.15, opacity=0.55, dash="1.0 0.9")
                draw_start_dot(p5, x_a, ty1)
                draw_end_tick(p5, x_b, ty1)
                for k, ang in enumerate(("85°", "60°", "40°", "20°")):
                    tx = x_a + k * (x_b - x_a) / 3.0
                    p5.line(tx, ty1 - 3.0, tx, ty1 - 1.8, MAGENTA_DROPOUT, 0.15, opacity=0.75)
                    p5.text(tx, ty1 - 3.5, ang, size_mm=1.25, fill=COLOR_INK_LIGHT, anchor="middle", family=FONT_MONO)
                tracks_meta.append({"name": "tilt_85_to_20", "start": [r3(x_a), r3(ty1)], "end": [r3(x_b), r3(ty1)]})

                ty2 = by + 26.2
                lbl_t2 = "di taglio 25° + pennello umido" if is_woody else "di taglio / azimut ruotato 90°"
                p5.text(cx0 + 1.2, by + 19.6, lbl_t2, size_mm=1.42, fill="#374151")
                p5.line(x_a, ty2, x_b, ty2, MAGENTA_DROPOUT, 0.15, opacity=0.55, dash="1.0 0.9")
                draw_start_dot(p5, x_a, ty2)
                draw_end_tick(p5, x_b, ty2)
                tracks_meta.append({"name": "tilt_edge_or_wet", "start": [r3(x_a), r3(ty2)], "end": [r3(x_b), r3(ty2)]})

            elif ckey == "hairpin":
                # Tight 180° U-hairpin (top) + Sharp 25° cusp reversal (bottom)
                p5.text(cx0 + 1.2, by + 3.4, "tornante 180° (r=2 mm)", size_mm=1.38, fill="#374151")
                hx0, hx1 = cx0 + 4.0, cx0 + cw - 5.5
                hy_top, hy_bot = by + 7.2, by + 11.4
                r_hp = (hy_bot - hy_top) / 2.0
                d_u = f"M {r3(hx0)} {r3(hy_top)} L {r3(hx1)} {r3(hy_top)} A {r3(r_hp)} {r3(r_hp)} 0 0 1 {r3(hx1)} {r3(hy_bot)} L {r3(hx0)} {r3(hy_bot)}"
                p5.path(d_u, stroke=MAGENTA_DROPOUT, width=0.18, opacity=0.68, dash="1.0 0.8")
                draw_start_dot(p5, hx0, hy_top)
                draw_end_tick(p5, hx0, hy_bot, angle_deg=180.0, length=2.2)
                tracks_meta.append({"name": "hairpin_u_180", "start": [r3(hx0), r3(hy_top)], "apex": [r3(hx1 + r_hp), r3((hy_top + hy_bot) / 2.0)], "end": [r3(hx0), r3(hy_bot)]})

                p5.text(cx0 + 1.2, by + 18.8, "cuspide stretta 25°", size_mm=1.38, fill="#374151")
                vx0, vx1 = cx0 + 4.0, cx0 + cw - 3.5
                vy_top, vy_mid, vy_bot = by + 22.0, by + 26.2, by + 30.4
                d_v = f"M {r3(vx0)} {r3(vy_top)} L {r3(vx1)} {r3(vy_mid)} L {r3(vx0)} {r3(vy_bot)}"
                p5.path(d_v, stroke=MAGENTA_DROPOUT, width=0.18, opacity=0.68, dash="1.0 0.8")
                draw_start_dot(p5, vx0, vy_top)
                draw_end_tick(p5, vx0, vy_bot, angle_deg=168.0, length=2.2)
                tracks_meta.append({"name": "hairpin_cusp_25", "start": [r3(vx0), r3(vy_top)], "apex": [r3(vx1), r3(vy_mid)], "end": [r3(vx0), r3(vy_bot)]})

            elif ckey == "join":
                # G1 continuous join (line -> tangent circular arc) & G2 continuous S-inflection curve
                p5.text(cx0 + 1.2, by + 3.4, "G1 · retta→arco (tang.)", size_mm=1.38, fill="#374151")
                gx0 = cx0 + 3.0
                g_mid = cx0 + cw * 0.48
                gx1 = cx0 + cw - 3.0
                gy1 = by + 12.2
                d_g1 = f"M {r3(gx0)} {r3(gy1)} L {r3(g_mid)} {r3(gy1)} C {r3(g_mid + 5.0)} {r3(gy1)} {r3(gx1 - 2.0)} {r3(gy1 - 1.5)} {r3(gx1)} {r3(gy1 - 5.5)}"
                p5.path(d_g1, stroke=MAGENTA_DROPOUT, width=0.18, opacity=0.70, dash="1.0 0.8")
                draw_start_dot(p5, gx0, gy1)
                draw_end_tick(p5, gx1, gy1 - 5.5, angle_deg=-55.0, length=2.2)
                p5.line(g_mid, gy1 + 1.0, g_mid, gy1 + 3.0, MAGENTA_DROPOUT, 0.22, opacity=0.85)
                tracks_meta.append({"name": "join_G1", "start": [r3(gx0), r3(gy1)], "junction": [r3(g_mid), r3(gy1)], "end": [r3(gx1), r3(gy1 - 5.5)]})

                p5.text(cx0 + 1.2, by + 18.8, "G2 · flesso S (curvat.)", size_mm=1.38, fill="#374151")
                gy2 = by + 26.8
                d_g2 = (
                    f"M {r3(gx0)} {r3(gy2 + 3.2)} "
                    f"C {r3(gx0 + 4.5)} {r3(gy2 + 3.2)} {r3(g_mid - 3.2)} {r3(gy2 + 2.8)} {r3(g_mid)} {r3(gy2)} "
                    f"C {r3(g_mid + 3.2)} {r3(gy2 - 2.8)} {r3(gx1 - 4.5)} {r3(gy2 - 3.2)} {r3(gx1)} {r3(gy2 - 3.2)}"
                )
                p5.path(d_g2, stroke=MAGENTA_DROPOUT, width=0.18, opacity=0.70, dash="1.0 0.8")
                draw_start_dot(p5, gx0, gy2 + 3.2)
                draw_end_tick(p5, gx1, gy2 - 3.2, angle_deg=0.0, length=2.2)
                p5.line(g_mid, gy2 + 1.4, g_mid, gy2 + 3.4, MAGENTA_DROPOUT, 0.22, opacity=0.85)
                tracks_meta.append({"name": "join_G2", "start": [r3(gx0), r3(gy2 + 3.2)], "inflection": [r3(g_mid), r3(gy2)], "end": [r3(gx1), r3(gy2 - 3.2)]})

            p5.register_free_box(
                box_id=f"cal_{l_slug}_{ckey}",
                csv_id="0-calibrazione-penne",
                kind="pen_calibration_box",
                category=f"calibrazione:{l_slug}:{ckey}",
                prompt=f"{l_name} · {clbl}",
                x=cx0,
                y=by,
                w=cw,
                h=bh,
                scale=None,
                extra_meta={"instrument": l_name, "instrument_slug": l_slug, "test": ckey, "woody_modes": is_woody, "tracks": tracks_meta},
            )

    pages.append(p5)
    return pages


def _build_fase0_page2_exact(
    doc_name: str, total_pages: int, meta_write: str, pangrammi: List[Dict[str, str]]
) -> PageBuilder:
    p2 = PageBuilder(
        document=doc_name,
        page_num=2,
        total_pages=total_pages,
        page_id="F0-02",
        title="0RF · SEGNO — FASE 0 · SCOPERTA SCALA S (x = 8 mm)",
        meta_fields=meta_write,
        instructions="Penna consigliata: STAEDTLER 308 / Lumocolor F. Inizia dal testo libero (senza guide), poi scrivi i 5 pangrammi ×2 sulle righe B1 magenta.",
    )
    p2.draw_chrome()

    # 1. Freehand natural-scale box (top)
    fy = 22.4
    p2.text(
        CONTENT_X0,
        fy + 2.5,
        "0-libero · Testo libero (fallo per primo): 2–3 righe naturali senza righe (es. un appunto di cantiere) per misurare l'altezza x spontanea.",
        size_mm=1.95,
        weight="bold",
        fill=COLOR_INK_DARK,
    )
    free_y = fy + 3.6  # 26.0 mm
    free_h = 24.0      # ends at 50.0 mm
    p2.rect(CONTENT_X0, free_y, CONTENT_W, free_h, stroke=MAGENTA_DROPOUT, stroke_width=0.22, stroke_opacity=0.52)
    for mm_t in range(0, int(free_h) + 1, 2):
        tw = 1.7 if mm_t % 10 == 0 else 1.0
        p2.line(CONTENT_X0 - tw, free_y + mm_t, CONTENT_X0, free_y + mm_t, "#9CA3AF", 0.14)
    p2.register_free_box(
        box_id="0-libero-S",
        csv_id="0-libero",
        kind="freehand_box",
        category="fase0:scoperta:S:testo_libero",
        prompt="Testo libero (misura naturale)",
        x=CONTENT_X0,
        y=free_y,
        w=CONTENT_W,
        h=free_h,
        scale="S",
        extra_meta={"note": "nessuna guida interna; serve a misurare altezza x naturale e allografi"},
    )

    # 2. Five Italian pangrams x2 on complete Scala S B1 lines
    row_x = CONTENT_X0 + 5.0
    row_w = CONTENT_W - 5.0  # 173.0 mm
    cur_y = free_y + free_h + 2.2  # 52.2 mm
    # 5 blocks * 45.5 mm = 227.5 mm -> 52.2 + 227.5 - 1.3 = 278.4 mm (strictly inside CONTENT_Y1 = 279.5!)
    for pg_row in pangrammi:
        pid = pg_row["id"]
        txt = pg_row["stringa"]
        p2.text(row_x, cur_y + 2.75, f"{pid} (×2):  {txt}", size_mm=2.08, weight="bold", fill=COLOR_BLACK)
        if len(txt) > 50:
            p2.text(CONTENT_X1, cur_y + 2.65, "se lungo, continua su 2 righe", size_mm=1.45, fill=COLOR_INK_MUTED, anchor="end")

        y_rep1 = cur_y + 3.6
        p2.draw_writing_box(
            box_id=f"{pid}-S#1",
            csv_id=pid,
            kind="pangram_row",
            category="fase0:scoperta:S:pangramma",
            prompt=txt,
            x=row_x,
            y=y_rep1,
            w=row_w,
            scale="S",
            repetition=1,
            repetitions_total=2,
            draw_prompt_above=False,
            left_tag="1/2",
        )
        y_rep2 = y_rep1 + 20.0 + 0.6
        p2.draw_writing_box(
            box_id=f"{pid}-S#2",
            csv_id=pid,
            kind="pangram_row",
            category="fase0:scoperta:S:pangramma",
            prompt=txt,
            x=row_x,
            y=y_rep2,
            w=row_w,
            scale="S",
            repetition=2,
            repetitions_total=2,
            draw_prompt_above=False,
            left_tag="2/2",
        )
        cur_y = y_rep2 + 20.0 + 1.3
    return p2


# ---------------------------------------------------------------------------
# DOCUMENT 2: hand_fase1_cattura_minimo_A4.pdf (Livello Minimo B3 · Scala S)
# ---------------------------------------------------------------------------
def _classify_single_char(row: Dict[str, str]) -> str:
    m = row["motivo"].lower()
    if "maiuscol" in m:
        return "maiuscole"
    if "cifr" in m:
        return "cifre"
    if "puntegg" in m:
        return "punteggiatura"
    return "minuscole"


def _paginate_uniform_grid_sections(
    *,
    doc_name: str,
    title: str,
    meta_fields: str,
    instructions: str,
    sections: List[Tuple[str, str, List[Dict[str, Any]]]],
    cols: int,
    h_gap: float,
    v_gap: float,
    label_h: float,
    box_h: float,
    kind: str,
    highlight_target: bool = False,
) -> List[PageBuilder]:
    """Flow multiple titled sections of uniform-width Scala S boxes across A4 pages."""
    box_w = (CONTENT_W - h_gap * (cols - 1)) / cols
    row_h = label_h + box_h
    banner_h = 5.2
    banner_gap = 2.0

    # First lay out pages structurally so we know exact page count later
    page_ops: List[List[Tuple[str, Any]]] = []
    cur_ops: List[Tuple[str, Any]] = []
    cur_y = CONTENT_Y0

    def new_page() -> None:
        nonlocal cur_ops, cur_y
        if cur_ops:
            page_ops.append(cur_ops)
        cur_ops = []
        cur_y = CONTENT_Y0

    for sec_title, sec_sub, items in sections:
        # Chunk section into rows of `cols`
        item_rows = [items[i : i + cols] for i in range(0, len(items), cols)]
        # Need room for banner + at least 1 row on current page
        if cur_ops and cur_y + banner_h + banner_gap + row_h > CONTENT_Y1 + 0.01:
            new_page()
        cur_ops.append(("banner", (cur_y, sec_title, sec_sub)))
        cur_y += banner_h + banner_gap

        for r_idx, row_items in enumerate(item_rows):
            if cur_y + row_h > CONTENT_Y1 + 0.01:
                new_page()
                cur_ops.append(("banner", (cur_y, f"{sec_title} (segue)", sec_sub)))
                cur_y += banner_h + banner_gap
            cur_ops.append(("row", (cur_y, row_items)))
            cur_y += row_h + v_gap

        # Extra breathing space between sections
        cur_y += 1.2

    if cur_ops:
        page_ops.append(cur_ops)

    built_pages: List[PageBuilder] = []
    for ops in page_ops:
        pg = PageBuilder(
            document=doc_name,
            page_num=0,  # filled in final numbering pass
            total_pages=0,
            page_id="",
            title=title,
            meta_fields=meta_fields,
            instructions=instructions,
        )
        for op_type, payload in ops:
            if op_type == "banner":
                by, bt, bs = payload
                pg.draw_section_banner(CONTENT_X0, by, CONTENT_W, bt, bs)
            elif op_type == "row":
                ry, row_items = payload
                box_y = ry + label_h
                for c_idx, it in enumerate(row_items):
                    bx = CONTENT_X0 + c_idx * (box_w + h_gap)
                    pg.draw_writing_box(
                        box_id=it["box_id"],
                        csv_id=it["csv_id"],
                        kind=kind,
                        category=it["category"],
                        prompt=it["prompt"],
                        x=bx,
                        y=box_y,
                        w=box_w,
                        scale="S",
                        display_prompt=it.get("display_prompt", it["prompt"]),
                        display_id=it.get("display_id", it["box_id"]),
                        target_index=it.get("target_index") if highlight_target else None,
                        target_char=it.get("target_char"),
                        repetition=it["repetition"],
                        repetitions_total=it["repetitions_total"],
                        prompt_size_mm=it.get("prompt_size_mm", 2.6),
                        extra_meta=it.get("extra_meta"),
                    )
        built_pages.append(pg)
    return built_pages


def build_fase1_pages(rows: List[Dict[str, str]]) -> List[PageBuilder]:
    doc_name = "hand_fase1_cattura_minimo_A4.pdf"
    meta_write = "Penna: ___________________   Punta: _________   Carta: _______________   Data: __________"
    f1_rows = [r for r in rows if r["fase"] == "1" and int(r["rip_minimo"]) > 0]

    singole_rows = [r for r in f1_rows if r["foglio"] == "1-singole"]
    coppie_rows = [r for r in f1_rows if r["foglio"] == "2-coppie"]
    mm_rows = [r for r in f1_rows if r["foglio"] == "2-maiuscola+minuscola"]
    terne_rows = [r for r in f1_rows if r["foglio"] == "3-terne"]
    pos_rows = [r for r in f1_rows if r["foglio"] == "P-posizione"]

    assert len(singole_rows) == 85, f"Expected 85 singole, got {len(singole_rows)}"
    assert len(coppie_rows) == 95, f"Expected 95 coppie, got {len(coppie_rows)}"
    assert len(mm_rows) == 15, f"Expected 15 M+m, got {len(mm_rows)}"
    assert len(terne_rows) == 41, f"Expected 41 terne, got {len(terne_rows)}"
    assert len(pos_rows) == 34, f"Expected 34 posizione, got {len(pos_rows)}"

    all_pages: List[PageBuilder] = []

    # -----------------------------------------------------------------------
    # FOGLIO 1 — Singole (85 chars -> 256 total boxes: Pass 1 "di fila" + Pass 2 mixed)
    # -----------------------------------------------------------------------
    def make_single_item(r: Dict[str, str], rep: int, mode: str) -> Dict[str, Any]:
        subcat = _classify_single_char(r)
        rep_tot = int(r["rip_minimo"])
        csv_id = r["id"]
        # Compact display ID so it never crowds 20mm box width, while exact csv_id stays in JSON
        short_id = csv_id.replace("1-maiuscola-", "1M-")
        return {
            "box_id": f"{csv_id}#{rep}",
            "csv_id": csv_id,
            "category": f"1-singole:{mode}:{subcat}",
            "prompt": r["stringa"],
            "display_id": f"{short_id}·{rep}/{rep_tot}",
            "target_char": r["stringa"],
            "target_index": 0,
            "repetition": rep,
            "repetitions_total": rep_tot,
            "prompt_size_mm": 2.75,
            "extra_meta": {"motivo": r["motivo"], "order_mode": mode},
        }

    # Pass 1: 1st repetition of all 85 chars "di fila" (canonical order)
    pass1_singole = [make_single_item(r, 1, "di_fila") for r in singole_rows]

    # Pass 2: remaining repetitions (2..rip_minimo), deterministically shuffled by ergonomic group
    rem_min: List[Dict[str, Any]] = []
    rem_mai: List[Dict[str, Any]] = []
    rem_cp: List[Dict[str, Any]] = []
    for r in singole_rows:
        subcat = _classify_single_char(r)
        for rep in range(2, int(r["rip_minimo"]) + 1):
            it = make_single_item(r, rep, "miscelate")
            if subcat == "minuscole":
                rem_min.append(it)
            elif subcat == "maiuscole":
                rem_mai.append(it)
            else:
                rem_cp.append(it)

    shuf_min = deterministic_shuffle_no_adjacent(rem_min, lambda x: x["csv_id"], seed=4201)
    shuf_mai = deterministic_shuffle_no_adjacent(rem_mai, lambda x: x["csv_id"], seed=4202)
    shuf_cp = deterministic_shuffle_no_adjacent(rem_cp, lambda x: x["csv_id"], seed=4203)

    assert len(pass1_singole) + len(shuf_min) + len(shuf_mai) + len(shuf_cp) == 256

    f1_pages = _paginate_uniform_grid_sections(
        doc_name=doc_name,
        title="0RF · SEGNO — FASE 1 · FOGLIO 1: SINGOLE (LIVELLO MINIMO · SCALA S)",
        meta_fields=meta_write,
        instructions="Scrivi un solo carattere al centro di ogni casella. Guide magenta drop-out: base 0 · attacco basso +2 · x/alto +8 · cap +12,4 · asc +14 · disc -6 mm.",
        sections=[
            ("1A · PRIMA PASSATA «DI FILA» — TUTTI GLI 85 CARATTERI (a–z, à–ù, A–Z, È, 0–9, punteggiatura)", "85 caselle · rep 1/N in ordine", pass1_singole),
            ("1B · RIPETIZIONI MISCELATE — MINUSCOLE & ACCENTATE (seme 4201)", f"{len(shuf_min)} caselle · variabilità naturale", shuf_min),
            ("1C · RIPETIZIONI MISCELATE — MAIUSCOLE (seme 4202)", f"{len(shuf_mai)} caselle · variabilità naturale", shuf_mai),
            ("1D · RIPETIZIONI MISCELATE — CIFRE & PUNTEGGIATURA (seme 4203)", f"{len(shuf_cp)} caselle · variabilità naturale", shuf_cp),
        ],
        cols=8,
        h_gap=2.571,  # 8*20 + 7*2.571 = 178.0 mm
        v_gap=2.0,
        label_h=3.8,
        box_h=20.0,
        kind="single_glyph_box",
    )
    all_pages.extend(f1_pages)

    # -----------------------------------------------------------------------
    # FOGLIO 2 — 95 Coppie italiane ×2 (190) + 15 Maiuscola+Minuscola (15) = 205
    # -----------------------------------------------------------------------
    def make_pair_item(r: Dict[str, str], rep: int, mode: str, cat_prefix: str) -> Dict[str, Any]:
        rep_tot = int(r["rip_minimo"])
        csv_id = r["id"]
        disp_id = f"{csv_id}·{rep}/{rep_tot}" if rep_tot > 1 else csv_id
        return {
            "box_id": f"{csv_id}#{rep}" if rep_tot > 1 else csv_id,
            "csv_id": csv_id,
            "category": f"{cat_prefix}:{mode}",
            "prompt": r["stringa"],
            "display_id": disp_id,
            "target_char": r["bersaglio"],
            "target_index": None,
            "repetition": rep,
            "repetitions_total": rep_tot,
            "prompt_size_mm": 2.75,
            "extra_meta": {
                "rango": r.get("rango", ""),
                "frequenza_pct": r.get("frequenza_pct", ""),
                "parola_portatrice": r.get("parola_portatrice", ""),
                "order_mode": mode,
            },
        }

    coppie_pass1 = [make_pair_item(r, 1, "frequenza", "2-coppie") for r in coppie_rows]
    coppie_pass2 = deterministic_shuffle_no_adjacent(
        [make_pair_item(r, 2, "miscelate", "2-coppie") for r in coppie_rows],
        lambda x: x["csv_id"],
        seed=4210,
    )
    mm_items = [make_pair_item(r, 1, "canonico", "2-maiuscola+minuscola") for r in mm_rows]

    f2_pages = _paginate_uniform_grid_sections(
        doc_name=doc_name,
        title="0RF · SEGNO — FASE 1 · FOGLIO 2: 95 COPPIE ITALIANE ×2 + 15 M+m (SCALA S)",
        meta_fields=meta_write,
        instructions="Scrivi le due lettere legate naturalmente, facendo attenzione alla giunzione (tacche laterali +2 mm basso e +8 mm alto).",
        sections=[
            ("2A · 95 COPPIE ITALIANE (80% CORPUS LEIPZIG) — 1ª PASSATA IN ORDINE DI FREQUENZA", "95 caselle · rep 1/2", coppie_pass1),
            ("2B · 95 COPPIE ITALIANE — 2ª PASSATA MISCELATA (seme 4210)", "95 caselle · rep 2/2", coppie_pass2),
            ("2M · 15 COPPIE MAIUSCOLA + MINUSCOLA (attacco iniziale)", "15 caselle · rep 1/1", mm_items),
        ],
        cols=6,
        h_gap=2.6,  # 6*27.5 + 5*2.6 = 178.0 mm exact
        v_gap=2.0,
        label_h=3.8,
        box_h=20.0,
        kind="pair_box",
    )
    all_pages.extend(f2_pages)

    # -----------------------------------------------------------------------
    # FOGLIO 3 — 41 Terne contestuali (target center letter highlighted bold)
    # -----------------------------------------------------------------------
    terne_items: List[Dict[str, Any]] = []
    for r in terne_rows:
        idx = int(r["indice_bersaglio"]) if r["indice_bersaglio"].isdigit() else 1
        terne_items.append(
            {
                "box_id": r["id"],
                "csv_id": r["id"],
                "category": f"3-terne:{r['classe_sinistra']}:{r['classe_destra']}",
                "prompt": r["stringa"],
                "display_prompt": r["stringa"],
                "display_id": r["id"],
                "target_char": r["bersaglio"],
                "target_index": idx,
                "repetition": 1,
                "repetitions_total": 1,
                "prompt_size_mm": 2.8,
                "extra_meta": {
                    "sinistra": r["sinistra"],
                    "destra": r["destra"],
                    "classe_sinistra": r["classe_sinistra"],
                    "classe_destra": r["classe_destra"],
                    "parola_portatrice": r["parola_portatrice"],
                    "motivo": r["motivo"],
                },
            }
        )

    f3_pages = _paginate_uniform_grid_sections(
        doc_name=doc_name,
        title="0RF · SEGNO — FASE 1 · FOGLIO 3: 41 TERNE CONTESTUALI (SCALA S)",
        meta_fields=meta_write,
        instructions="Scrivi l'intera terna legata in un flusso unico. La lettera centrale in grassetto sottolineato nel prompt è il bersaglio nel contesto sinistra/destra.",
        sections=[
            ("3 · 41 TERNE CONTESTUALI — LETTERA CENTRALE BERSAGLIO IN GRASSETTO", "41 caselle · 1 pagina dedicata · Scala S (x = 8 mm)", terne_items),
        ],
        cols=5,
        h_gap=3.0,  # 5*33.2 + 4*3.0 = 178.0 mm exact
        v_gap=2.2,
        label_h=4.0,
        box_h=20.0,
        kind="trigram_box",
        highlight_target=True,
    )
    all_pages.extend(f3_pages)

    # -----------------------------------------------------------------------
    # FOGLIO P — 34 Parole inizio & fine parola (spacious variable-width shelves)
    # -----------------------------------------------------------------------
    pos_ini = [r for r in pos_rows if r["posizione"] == "iniziale"]
    pos_fin = [r for r in pos_rows if r["posizione"] == "finale"]
    assert len(pos_ini) + len(pos_fin) == 34

    def build_pos_page(
        sec_title: str,
        sec_sub: str,
        subset: List[Dict[str, str]],
        add_summary_card: bool = False,
    ) -> PageBuilder:
        pg = PageBuilder(
            document=doc_name,
            page_num=0,
            total_pages=0,
            page_id="",
            title="0RF · SEGNO — FASE 1 · FOGLIO P: 34 PAROLE INIZIO & FINE PAROLA (SCALA S)",
            meta_fields=meta_write,
            instructions="Scrivi la parola intera in corsivo spontaneo. La lettera in grassetto sottolineato nel prompt indica la forma iniziale o finale bersaglio.",
        )
        cur_y = pg.draw_section_banner(CONTENT_X0, CONTENT_Y0, CONTENT_W, sec_title, sec_sub) + 2.4

        # Generous minimum widths so even 7-8 char words ("rispetto", "secondo") have ample writing room
        items: List[Tuple[float, Dict[str, str]]] = []
        for r in subset:
            s = r["stringa"]
            min_w = max(36.0, len(s) * 7.6 + 15.0)
            items.append((min_w, r))
        shelves = pack_justified_shelves(items, CONTENT_W, gap=3.2)

        label_h = 4.0
        v_gap = 3.2
        for shelf in shelves:
            box_y = cur_y + label_h
            for x_off, bw, r in shelf:
                t_idx = int(r["indice_bersaglio"]) if r["indice_bersaglio"].isdigit() else 0
                pg.draw_writing_box(
                    box_id=r["id"],
                    csv_id=r["id"],
                    kind="position_word_box",
                    category=f"P-posizione:{r['posizione']}",
                    prompt=r["stringa"],
                    x=CONTENT_X0 + x_off,
                    y=box_y,
                    w=bw,
                    scale="S",
                    display_prompt=r["stringa"],
                    display_id=r["id"],
                    target_index=t_idx,
                    target_char=r["bersaglio"],
                    repetition=1,
                    repetitions_total=1,
                    prompt_size_mm=2.75,
                    extra_meta={"posizione": r["posizione"], "motivo": r["motivo"]},
                )
            cur_y = box_y + 20.0 + v_gap

        if add_summary_card:
            # Clean kit completion & scan checklist card at bottom of final page
            cy = max(cur_y + 6.0, 224.0)
            ch = 50.0
            pg.rect(CONTENT_X0, cy, CONTENT_W, ch, stroke="#111111", stroke_width=0.22, fill="#FAFAFA", rx=1.0)
            pg.rect(CONTENT_X0, cy, CONTENT_W, 5.2, stroke="none", fill="#111111", rx=0.8)
            pg.text(CONTENT_X0 + 2.5, cy + 3.6, "RIEPILOGO KIT CATTURA FASE 1 (LIVELLO MINIMO B3) & CHECKLIST SCANSIONE", size_mm=2.05, weight="bold", fill="#FFFFFF")

            summary_lines = [
                ("Foglio 1 — Singole (85 caratteri: a–z, à–ù, A–Z, È, 0–9, punt.)", "256 caselle  (85 di fila + 171 miscelate)"),
                ("Foglio 2 — 95 Coppie italiane ×2 + 15 Maiuscola+Minuscola", "205 caselle  (95 freq. + 95 misc. + 15 M+m)"),
                ("Foglio 3 — 41 Terne contestuali (lettera centrale bersaglio)", " 41 caselle  (1 pagina dedicata)"),
                ("Foglio P — 34 Parole inizio & fine parola (20 INI + 14 FIN)", " 34 caselle  (2 pagine spaziose)"),
                ("TOTALE LIVELLO MINIMO B3 (Scala S · x = 8 mm · UPM 1000)", "536 caselle  (coordinate esatte in JSON)"),
            ]
            sy = cy + 9.4
            for left_s, right_s in summary_lines:
                is_tot = left_s.startswith("TOTALE")
                if is_tot:
                    pg.line(CONTENT_X0 + 2.5, sy - 2.6, CONTENT_X1 - 2.5, sy - 2.6, "#9CA3AF", 0.16)
                pg.text(CONTENT_X0 + 2.5, sy, left_s, size_mm=1.9, weight="bold" if is_tot else "normal", fill=COLOR_BLACK)
                pg.text(CONTENT_X1 - 2.5, sy, right_s, size_mm=1.85, weight="bold" if is_tot else "normal", fill="#1F2937", anchor="end", family=FONT_MONO)
                sy += 4.3 if not is_tot else 5.2

            checks = [
                (cy + 34.5, "Tutte le pagine scansionate a 600 dpi RGB 24-bit, PNG/TIFF non compresso (MAI JPEG / B&N)"),
                (cy + 38.8, "Tutti e 4 i crocini di registro (TL, TR, BR, BL) visibili e non tagliati in ogni scansione"),
                (cy + 43.1, "Righello 100 mm di controllo verificato (99,7–100,3 mm) · File JSON accoppiato: handwriting_capture_layout.json"),
            ]
            for c_y, c_txt in checks:
                pg.rect(CONTENT_X0 + 2.5, c_y - 2.1, 2.3, 2.3, stroke="#111111", stroke_width=0.22, fill="#FFFFFF", rx=0.25)
                pg.text(CONTENT_X0 + 6.2, c_y, c_txt, size_mm=1.82, fill="#1F2937")
        return pg

    all_pages.append(
        build_pos_page(
            "P-INI · 20 PAROLE DI INIZIO PAROLA (lettera iniziale bersaglio in grassetto)",
            "20 caselle · forme di attacco iniziale",
            pos_ini,
            add_summary_card=False,
        )
    )
    all_pages.append(
        build_pos_page(
            "P-FIN · 14 PAROLE DI FINE PAROLA (lettera finale bersaglio in grassetto)",
            "14 caselle · forme di uscita finale & accentate finali",
            pos_fin,
            add_summary_card=True,
        )
    )

    # Finalize page numbering and chrome across all Fase 1 pages
    total_p = len(all_pages)
    for idx, pg in enumerate(all_pages, 1):
        pg.page_num = idx
        pg.total_pages = total_p
        pg.page_id = f"F1-{idx:02d}"
        # Prepend chrome elements before page body so chrome stays cleanly anchored
        body_els = pg.elements
        pg.elements = []
        pg.draw_chrome()
        pg.elements.extend(body_els)
        for b in pg.boxes:
            b["page"] = idx
            b["page_id"] = pg.page_id

    return all_pages


# ---------------------------------------------------------------------------
# Geometry Integrity Verification (Zero Overlap / Margin Compliance)
# ---------------------------------------------------------------------------
def verify_page_geometry(pages: Sequence[PageBuilder]) -> None:
    for pg in pages:
        for b in pg.boxes:
            x, y, w, h = b["x_mm"], b["y_mm"], b["w_mm"], b["h_mm"]
            assert x >= CONTENT_X0 - 0.05, f"{pg.page_id} {b['box_id']} x={x} < {CONTENT_X0}"
            assert x + w <= CONTENT_X1 + 0.05, f"{pg.page_id} {b['box_id']} x+w={x+w} > {CONTENT_X1}"
            assert y >= CONTENT_Y0 - 0.05, f"{pg.page_id} {b['box_id']} y={y} < {CONTENT_Y0}"
            assert y + h <= CONTENT_Y1 + 0.5, f"{pg.page_id} {b['box_id']} y+h={y+h} > {CONTENT_Y1}"
            assert w > 5.0 and h > 5.0, f"{pg.page_id} {b['box_id']} degenerate size {w}x{h}"
        # Pairwise overlap check on the same page
        n = len(pg.boxes)
        for i in range(n):
            a = pg.boxes[i]
            ax1, ay1, ax2, ay2 = a["x_mm"], a["y_mm"], a["x_mm"] + a["w_mm"], a["y_mm"] + a["h_mm"]
            for j in range(i + 1, n):
                b = pg.boxes[j]
                bx1, by1, bx2, by2 = b["x_mm"], b["y_mm"], b["x_mm"] + b["w_mm"], b["y_mm"] + b["h_mm"]
                ov_x = min(ax2, bx2) - max(ax1, bx1)
                ov_y = min(ay2, by2) - max(ay1, by1)
                if ov_x > 0.05 and ov_y > 0.05:
                    raise AssertionError(
                        f"Overlap on {pg.page_id}: {a['box_id']} and {b['box_id']} ({ov_x:.2f} x {ov_y:.2f} mm)"
                    )


# ---------------------------------------------------------------------------
# Headless Chrome PDF Print & 150-DPI Preview Rasterization
# ---------------------------------------------------------------------------
def inspect_pdf_binary(pdf_path: Path) -> Dict[str, Any]:
    data = pdf_path.read_bytes()
    mediaboxes = [m.decode("latin1") for m in re.findall(rb"/MediaBox\s*\[[^\]]+\]", data)]
    counts = [int(c) for c in re.findall(rb"/Type\s*/Pages\b[^>]*?/Count\s+(\d+)", data, re.S)]
    page_count = max(counts) if counts else len(mediaboxes)
    # Extract exact vector CTM scale from SkiaPDF content stream (handles leading-dot floats like .23999999)
    num_re = r"(?:\d*\.\d+|\d+)"
    cm_scales: List[float] = []
    for raw_stream in re.findall(rb"stream\r?\n(.*?)\r?\nendstream", data, re.S):
        try:
            dec = zlib.decompress(raw_stream).decode("latin1")
        except Exception:
            continue
        m1 = re.search(rf"({num_re})\s+0\s+0\s+-({num_re})\s+0\s+{num_re}\s+cm", dec)
        if m1:
            s1 = float(m1.group(1))
            for m2 in re.finditer(rf"({num_re})\s+0\s+0\s+({num_re})\s+[0-9.eE+-]+\s+[0-9.eE+-]+\s+cm", dec):
                pt_per_mm = s1 * float(m2.group(1))
                if 2.5 < pt_per_mm < 3.2:
                    cm_scales.append(pt_per_mm)
                    break
            if cm_scales:
                break
    measured_100mm_pt = cm_scales[0] * 100.0 if cm_scales else None
    measured_100mm_mm = (measured_100mm_pt * 25.4 / 72.0) if measured_100mm_pt else None
    return {
        "file": str(pdf_path),
        "bytes": len(data),
        "page_count": page_count,
        "mediabox_unique": sorted(set(mediaboxes)),
        "mediabox_count": len(mediaboxes),
        "vector_100mm_pt": round(measured_100mm_pt, 4) if measured_100mm_pt else None,
        "vector_100mm_mm": round(measured_100mm_mm, 4) if measured_100mm_mm else None,
    }


def render_pdf_and_previews(
    html_content: str,
    pdf_out: Path,
    preview_dir: Optional[Path],
    preview_prefix: str,
    preview_pages: Sequence[int],
    chrome_path: str = DEFAULT_CHROME,
) -> Dict[str, Any]:
    pdf_out.parent.mkdir(parents=True, exist_ok=True)
    if preview_dir is not None:
        preview_dir.mkdir(parents=True, exist_ok=True)

    rendered_pngs: List[str] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=chrome_path,
            args=["--no-sandbox", "--disable-gpu", "--font-render-hinting=none"],
        )
        # 150 DPI exact viewport: 210mm @ 96dpi = 793.70px, dsf = 150/96 = 1.5625 -> 1240 x 1754 px!
        context = browser.new_context(
            viewport={"width": 800, "height": 1130},
            device_scale_factor=150.0 / 96.0,
        )
        page = context.new_page()
        page.set_content(html_content, wait_until="load")
        page.emulate_media(media="print")
        page.pdf(
            path=str(pdf_out),
            format="A4",
            print_background=True,
            margin={"top": "0mm", "right": "0mm", "bottom": "0mm", "left": "0mm"},
            prefer_css_page_size=True,
        )

        # Render requested sample pages to 150-DPI PNG for visual audit
        if preview_dir is not None and preview_pages:
            page.emulate_media(media="screen")
            for pnum in preview_pages:
                loc = page.locator(f'.page[data-page-num="{pnum}"]')
                if loc.count() == 1:
                    out_png = preview_dir / f"{preview_prefix}_p{pnum:02d}.png"
                    loc.screenshot(path=str(out_png), type="png")
                    rendered_pngs.append(str(out_png))
        browser.close()

    info = inspect_pdf_binary(pdf_out)
    info["previews"] = rendered_pngs
    return info


# ---------------------------------------------------------------------------
# Main Orchestration
# ---------------------------------------------------------------------------
def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Segno B1/B2/B3 print-ready A4 PDF kit & layout JSON.")
    parser.add_argument(
        "--csv",
        type=Path,
        default=DEFAULT_BASE_ARTIFACT / "scratch/b2_drive/combinazioni_proposte.csv",
        help="Path to B3 combinazioni_proposte.csv",
    )
    parser.add_argument(
        "--out-fase0",
        type=Path,
        default=DEFAULT_BASE_ARTIFACT / "hand_fase0_scoperta_e_penne_A4.pdf",
        help="Output path for Fase 0 PDF",
    )
    parser.add_argument(
        "--out-fase1",
        type=Path,
        default=DEFAULT_BASE_ARTIFACT / "hand_fase1_cattura_minimo_A4.pdf",
        help="Output path for Fase 1 Livello Minimo PDF",
    )
    parser.add_argument(
        "--out-layout",
        type=Path,
        default=DEFAULT_BASE_ARTIFACT / "scratch/handwriting_capture_layout.json",
        help="Output path for millimeter-exact layout JSON",
    )
    parser.add_argument(
        "--preview-dir",
        type=Path,
        default=DEFAULT_BASE_ARTIFACT / "scratch/pdf_preview",
        help="Directory for 150 DPI preview PNGs",
    )
    parser.add_argument("--chrome", type=str, default=DEFAULT_CHROME, help="Path to Google Chrome executable")
    args = parser.parse_args()

    rows = load_csv_rows(args.csv)

    fase0_pages = build_fase0_pages(rows)
    fase1_pages = build_fase1_pages(rows)

    verify_page_geometry(fase0_pages)
    verify_page_geometry(fase1_pages)

    html_f0 = wrap_html_document("0RF · Segno — Fase 0 Scoperta & Penne (A4)", fase0_pages)
    html_f1 = wrap_html_document("0RF · Segno — Fase 1 Cattura Livello Minimo (A4)", fase1_pages)

    f1_n = len(fase1_pages)
    f1_preview_set = sorted(set([1, 2, 4, 5, 8, 9, f1_n - 1, f1_n]))
    f1_preview_set = [p for p in f1_preview_set if 1 <= p <= f1_n]

    info_f0 = render_pdf_and_previews(
        html_f0,
        args.out_fase0,
        args.preview_dir,
        "fase0",
        preview_pages=[1, 2, 3, 4, 5],
        chrome_path=args.chrome,
    )
    info_f1 = render_pdf_and_previews(
        html_f1,
        args.out_fase1,
        args.preview_dir,
        "fase1",
        preview_pages=f1_preview_set,
        chrome_path=args.chrome,
    )

    all_boxes = [b for p in fase0_pages for b in p.boxes] + [b for p in fase1_pages for b in p.boxes]
    f0_boxes = [b for p in fase0_pages for b in p.boxes]
    f1_boxes = [b for p in fase1_pages for b in p.boxes]

    layout_json = {
        "version": KIT_VERSION,
        "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "source_csv": args.csv.name,
        "coordinate_system": {
            "units": "mm",
            "origin": "top-left",
            "x_axis": "right",
            "y_axis": "down",
            "page_size_mm": [PAGE_W_MM, PAGE_H_MM],
            "page_size_pt": [round(PAGE_W_PT, 4), round(PAGE_H_PT, 4)],
            "font_conversion": "x_font = (x_mm - box.x_mm) * (400 / x_height_mm); y_font = (base_y_mm - y_mm) * (400 / x_height_mm)",
        },
        "metrics_upm": {
            "upm": UPM,
            "asc": ASC_U,
            "cap": CAP_U,
            "x": X_U,
            "high_join": HIGH_JOIN_U,
            "low_join": LOW_JOIN_U,
            "base": BASE_U,
            "desc": DESC_U,
        },
        "scales_mm": SCALES,
        "dropout_color_hex": MAGENTA_DROPOUT,
        "fiducials_mm": {
            **FIDUCIALS_MM,
            "span_x_mm": r3(FIDUCIALS_MM["TR"][0] - FIDUCIALS_MM["TL"][0]),
            "span_y_mm": r3(FIDUCIALS_MM["BL"][1] - FIDUCIALS_MM["TL"][1]),
            "target_size_mm": FIDUCIAL_SIZE_MM,
        },
        "summary": {
            "total_boxes": len(all_boxes),
            "fase0_pages": len(fase0_pages),
            "fase0_boxes": len(f0_boxes),
            "fase1_pages": len(fase1_pages),
            "fase1_boxes": len(f1_boxes),
        },
        "documents": [
            {
                "filename": args.out_fase0.name,
                "pages": len(fase0_pages),
                "box_count": len(f0_boxes),
                "pdf_verification": info_f0,
                "page_summaries": [
                    {
                        "page": p.page_num,
                        "page_id": p.page_id,
                        "title": p.title,
                        "box_count": len(p.boxes),
                        "rulers": p.rulers,
                    }
                    for p in fase0_pages
                ],
            },
            {
                "filename": args.out_fase1.name,
                "pages": len(fase1_pages),
                "box_count": len(f1_boxes),
                "pdf_verification": info_f1,
                "page_summaries": [
                    {
                        "page": p.page_num,
                        "page_id": p.page_id,
                        "title": p.title,
                        "box_count": len(p.boxes),
                        "rulers": p.rulers,
                    }
                    for p in fase1_pages
                ],
            },
        ],
        "boxes": all_boxes,
    }

    args.out_layout.parent.mkdir(parents=True, exist_ok=True)
    args.out_layout.write_text(json.dumps(layout_json, ensure_ascii=False, indent=2), encoding="utf-8")

    print("=== GENERATION COMPLETE ===")
    print(f"Fase 0 PDF : {args.out_fase0} ({info_f0['page_count']} pages, {info_f0['bytes']:,} bytes, {len(f0_boxes)} boxes)")
    print(f"  MediaBox : {info_f0['mediabox_unique']} | 100mm vector = {info_f0['vector_100mm_pt']} pt ({info_f0['vector_100mm_mm']} mm)")
    print(f"Fase 1 PDF : {args.out_fase1} ({info_f1['page_count']} pages, {info_f1['bytes']:,} bytes, {len(f1_boxes)} boxes)")
    print(f"  MediaBox : {info_f1['mediabox_unique']} | 100mm vector = {info_f1['vector_100mm_pt']} pt ({info_f1['vector_100mm_mm']} mm)")
    print(f"Layout JSON: {args.out_layout} ({len(all_boxes)} total boxes)")
    print(f"Previews   : {len(info_f0['previews']) + len(info_f1['previews'])} PNGs in {args.preview_dir}")


if __name__ == "__main__":
    main()
