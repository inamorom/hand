# Handoff Instructions for Claude Code

Welcome! This repository (`inamorom/hand`) is the shared home for a four-part parametric drawing and handwriting project:

1. **Part 1 — Pen Engine:** Turning a 1D vector curve ("spine") into a physical pen stroke (closed 2D vector outline + optional textured ink rasterization).
2. **Part 2 — Connected-Flow Shape Builder:** Defining shapes (starting with botanical flowers and vegetables) as an ordered graph of **Lines & Junctions** with parametric rules so strokes flow logically from one to the next.
3. **Part 3 — Scene Compositor:** Placing multiple procedural objects into a scene while enforcing spatial rules (e.g., stems starting from a root zone, flower heads never overlapping).
4. **Part 4 — Handwriting & Font Generation:** Modeling connected cursive letterforms with the same stroke/junction engine, supporting both live parametric rendering and installable OpenType (`.otf` / `.ttf`) export.

---

## Where to Put Your Prior Part 1 Work

The user has already started exploring **Part 1 (vector curve → pen shape / rasterized stroke)** in a previous Claude Code session. Please organize and place everything useful from that prior session inside `docs/handoff/` in this repository:

```text
docs/handoff/
├── SUMMARY.md        <-- Required: structured summary of Part 1 findings (see template below)
├── notes.md          <-- Optional: verbatim excerpts, prompt logs, or math notes worth preserving
├── code/             <-- Prototype scripts, shaders, stroke algorithms, configs, or tests
└── assets/           <-- Sample input curves, reference sketches, and rendered test images
```

### 1. Create `docs/handoff/SUMMARY.md`
Please write a clear, structured summary covering:
1. **Visual Aesthetic & Pen Behavior Targeted:** What kind of physical pen/ink look the user wanted (e.g., fineliner, fountain pen nib, brush taper, bleed, pressure/velocity response).
2. **Algorithms, Math & Libraries Explored:** Every approach tried for sweeping/expanding a vector curve into a pen outline or rasterizing it (e.g., variable-width ribbons, nib stamping, shader/canvas approaches, curve representations).
3. **What Worked vs. What Failed:** What produced good visual results, what caused artifacts (cusp folds, kinks, performance bottlenecks, blurry edges), and why.
4. **Architectural Decisions & Open Questions:** Any data formats, coordinate systems, parameter choices, or unresolved trade-offs discovered during those experiments.
5. **Inventory of Files:** A brief list describing each file placed into `docs/handoff/code/` and `docs/handoff/assets/`.

### 2. Populate `docs/handoff/code/`
- Copy in any working or experimental scripts, stroke prototypes, shaders, test harnesses, or configuration files from the previous session.
- **Do NOT commit** `node_modules/`, virtual environments (`venv/`), build caches, compiled binaries, or any `.env` / secret files.

### 3. Populate `docs/handoff/assets/`
- Copy in any sample test outputs, reference drawings, or comparison images.
- Keep individual files well under **10 MB** (GitHub strictly blocks files ≥ 100 MB and recommends keeping total repository size under 1 GB). Avoid committing large videos or huge uncompressed bitmaps.

### 4. Optional: `docs/handoff/notes.md`
- If there are important design explanations, formulas, or user feedback from the prior Claude Code conversation that don't fit cleanly in `SUMMARY.md`, paste them here.

---

## Git Instructions

After adding your files under `docs/handoff/`:
1. Pull the latest `main` first (`git pull origin main`) if you haven't already.
2. Stage and commit your handoff files to `main` (or push a branch named `handoff/claude-part1` if you prefer not to commit directly to `main`).
3. Push to `origin` (`git push origin main` or `git push -u origin handoff/claude-part1`).

Do **not** scaffold the main application yet—the next session will review your handoff materials together with the user before finalizing the app architecture.
