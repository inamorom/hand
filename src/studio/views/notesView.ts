import type { PaperKind, PenStrategyId, ProposalFamilyId } from '../../core/index';
import {
  ENGINE_PROPOSAL_MAP,
  PAPER_SHEET_TONES,
  PEN_PRESETS,
  PEN_STRATEGY_ORDER,
  getPaperPhysicalProps,
} from '../../pen/index';
import {
  PAPER_KINDS,
  PAPER_TONE_ORDER,
  type StudioContext,
  type StudioViewController,
} from '../app';
import { getPenProvenance, provAttrs } from '../provenance';

const SEGNO_JSON_SAMPLE = `{
  "id": "herbarium-papaver-stem-01",
  "spine": [
    {
      "p0": { "x": 42.0, "y": 10.0 },
      "p1": { "x": 46.8, "y": 24.5 },
      "p2": { "x": 38.2, "y": 39.0 },
      "p3": { "x": 44.5, "y": 54.0 }
    }
  ],
  "direction": 1,
  "order": 0,
  "widthProfile": [
    { "u": 0.0, "widthMm": 0.56 },
    { "u": 0.5, "widthMm": 0.35 },
    { "u": 1.0, "widthMm": 0.26 }
  ],
  "seed": "erbario-01:stem",
  "penId": "s1-fineliner-308",
  "inkColor": "#17191E",
  "penUpBefore": false,
  "wobble": {
    "normalAmpMm": 0.24,
    "curvatureAmp": 0.04,
    "endpointWindowPower": 2
  },
  "meta": {
    "role": "stem",
    "module": "Gambo_S"
  }
}`;

export function createNotesView(
  container: HTMLElement,
  ctx: StudioContext,
): StudioViewController {
  let proposalFilter: ProposalFamilyId | 'all' = 'all';

  const paperRowsHtml = PAPER_KINDS.map((kind: PaperKind) => {
    const p = getPaperPhysicalProps(kind);
    return `
      <tr>
        <td><strong>${ctx.escapeHtml(p.label)}</strong><br /><code>${kind}</code></td>
        <td class="badge-mono">${p.defaultScaleMm.toFixed(2)} mm</td>
        <td class="badge-mono">${p.roughness.toFixed(2)}</td>
        <td class="badge-mono">${p.absorbency.toFixed(2)}</td>
        <td class="badge-mono">${p.anisotropy.toFixed(2)}</td>
        <td class="badge-mono">${p.fiberBiasDeg}°</td>
      </tr>
    `;
  }).join('');

  const toneRowsHtml = PAPER_TONE_ORDER.map((tone) => {
    const spec = PAPER_SHEET_TONES[tone];
    const modeHtml = spec.isDark
      ? '<span class="badge badge-accent">Dark Ground (Opaque Gesso + Lifted Ink)</span>'
      : tone === 'white'
        ? '<span class="badge badge-teal">Pure White Default (#FFFFFF · Zero Wash)</span>'
        : '<span class="badge badge-teal">Light Ground (Multiply + Tactile Grain)</span>';
    return `
      <tr>
        <td><span class="swatch-inline" style="background:${spec.hex};"></span><strong>${ctx.escapeHtml(spec.name)}</strong></td>
        <td><code>${tone}</code></td>
        <td class="badge-mono">${spec.hex}</td>
        <td>${modeHtml}</td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="notes-layout">
      <div class="atelier-card" ${provAttrs('agent-sota-expansion', 'Catalogo completo dei 30 motori tratto con famiglia Proposal A–E, buste di spessore e tag di calibrazione.')}>
        <div class="card-header">
          <div>
            <h2 class="card-title">Complete 30-Engine Tratto Reference Catalog</h2>
            <p class="card-subtitle">All ${PEN_STRATEGY_ORDER.length} parametric strategies grouped by SOTA Proposal (A–E), category, physical width envelope, and calibration provenance.</p>
          </div>
          <div class="chip-row" data-role="notes-prop-filter">
            <button type="button" class="chip is-active" data-nprop="all">All (30)</button>
            ${(['A', 'B', 'C', 'D', 'E'] as const)
              .map(
                (f) =>
                  `<button type="button" class="chip" data-nprop="${f}">Proposal ${f}</button>`,
              )
              .join('')}
          </div>
        </div>
        <div class="table-scroll">
          <table class="atelier-table" data-testid="notes-engines-table">
            <thead>
              <tr>
                <th>Engine</th>
                <th>Proposal</th>
                <th>Group / Category</th>
                <th>Output</th>
                <th>Width (min / base / max)</th>
                <th>Default Ink</th>
                <th>Provenance</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody data-role="engines-tbody"></tbody>
          </table>
        </div>
      </div>

      <div class="notes-two-col">
        <div class="atelier-card" ${provAttrs('agent-math-infra', '5 substrati carta parametrici con height-field toroidale 512×512 in coordinate mondo.')}>
          <div class="card-header">
            <div>
              <h3 class="card-title">5 Parametric Paper Substrates</h3>
              <p class="card-subtitle">Seamless 512×512 toroidal world-space height fields shared across all intersecting strokes.</p>
            </div>
          </div>
          <div class="table-scroll">
            <table class="atelier-table" data-testid="notes-papers-table">
              <thead>
                <tr>
                  <th>Paper Substrate</th>
                  <th>Scale</th>
                  <th>Roughness</th>
                  <th>Absorbency</th>
                  <th>Anisotropy</th>
                  <th>Fiber Bias</th>
                </tr>
              </thead>
              <tbody>${paperRowsHtml}</tbody>
            </table>
          </div>
        </div>

        <div class="atelier-card" ${provAttrs('user-explicit', '5 fondi carta d’archivio: Bianco Puro #FFFFFF di default e Ardesia #1F242E per i Gessi, più Cotone, Bristol e Kraft.')}>
          <div class="card-header">
            <div>
              <h3 class="card-title">5 Archival Sheet Tones</h3>
              <p class="card-subtitle">Controls sheet chroma, pulp grain modulation, and opaque-chalk vs multiply-ink compositing.</p>
            </div>
          </div>
          <div class="table-scroll">
            <table class="atelier-table">
              <thead>
                <tr>
                  <th>Sheet Tone</th>
                  <th>ID</th>
                  <th>Base Hex</th>
                  <th>Compositing Mode</th>
                </tr>
              </thead>
              <tbody>${toneRowsHtml}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="notes-two-col">
        <div class="atelier-card" style="display:flex;flex-direction:column;gap:10px;" ${provAttrs('agent-math-infra', 'Modello fisico Kubelka-Munk a due flussi (Curtis 1997) scelto dall’agente per miscele sottrattive autentiche.')}>
          <h3 class="card-title">Kubelka-Munk Optical Pigment Mixing</h3>
          <p style="margin:0;font-size:13px;color:var(--text-secondary);">
            Additive sRGB interpolation turns blue + warm yellow into muddy neutral gray. In <code>src/pen/pigment.ts</code>,
            wet washes, Pilot Parallel two-tone gradients, and STABILO woody compression convert linear reflectance <code>R</code>
            into Kubelka-Munk absorption-to-scattering ratio <code>K/S</code>, mix additively in <code>K/S</code> space, and invert back:
          </p>
          <div class="equation-block">K/S = (1 - R)² / (2 · R)
R   = 1 / (1 + K/S + √((K/S)² + 2 · K/S))
R_total = R_layer + (T_layer² · R_paper) / (1 - R_layer · R_paper)</div>
          <p style="margin:0;font-size:13px;color:var(--text-secondary);">
            Opaque chalks (<code>s-gesso-pastel</code>, <code>s-gesso-conte</code>) use high scattering <code>S</code> and
            <code>normal</code> (<code>source-over</code>) compositing so ivory and sanguine chalks sit luminously on dark Drafting Slate
            without inverting ink tones.
          </p>
        </div>

        <div class="atelier-card" style="display:flex;flex-direction:column;gap:10px;" ${provAttrs('agent-math-infra', 'Smearing direzionale Rudolf-Mould-Neufeld, fold clamping anti-piega e divisione non distruttiva dividePureSpine.')}>
          <h3 class="card-title">Rudolf Wax Smearing &amp; Evolute Fold Clamping</h3>
          <p style="margin:0;font-size:13px;color:var(--text-secondary);">
            <strong>Rudolf-Mould-Neufeld Directional Wax Smear (<code>woodyWax.ts</code>):</strong>
            As the wax bevel traverses world-space paper tooth <code>h(x, y)</code>, prominent crests abrade wax onto the tip load
            and smear it forward along local stroke tangent <code>T(s)</code> into leeward valleys while deepening cobalt optical density.
          </p>
          <div class="equation-block">Deposit(x, y) ∝ max(0, h(x, y) - threshold(pressure)) + smear · Load_prev(x - ΔT)
Inner Fold Clamp:  w_inner(s) ≤ 0.92 / |κ(s)|   (zero bow-tie self-intersections)</div>
          <p style="margin:0;font-size:13px;color:var(--text-secondary);">
            <strong>Non-Destructive Botanical Geometry:</strong> <code>dividePureSpine(spine, count)</code> samples leaf stations strictly
            along the pure analytical Bezier spine so toggling division dots never alters stem shape or socket continuity.
          </p>
        </div>
      </div>

      <div class="notes-two-col">
        <div class="atelier-card" style="display:flex;flex-direction:column;gap:10px;" ${provAttrs('user-inherited', 'Contratto JSON condiviso Segno (coordinate mm right-handed) recuperato da condivisi-decisioni.md.')}>
          <div class="card-header" style="margin-bottom:0;">
            <div>
              <h3 class="card-title">Shared Segno JSON Stroke Contract</h3>
              <p class="card-subtitle">Right-handed mm coordinates (+x right, +y up). Single source of truth for SVG, Rhino 9, Plotters, and .otf fonts.</p>
            </div>
            <button type="button" class="btn btn-sm" data-role="copy-segno-json">Copy Snippet</button>
          </div>
          <pre class="code-block"><code>${ctx.escapeHtml(SEGNO_JSON_SAMPLE)}</code></pre>
        </div>

        <div class="atelier-card" style="display:flex;flex-direction:column;gap:10px;" ${provAttrs('parametric-hypothesis', 'Protocollo Fase 0 per calibrare ogni parametro ipotetico dalle scansioni fisiche a 600 DPI delle penne di Gio.')}>
          <h3 class="card-title">Gio's Phase 0 Physical Calibration Scan Guide</h3>
          <p style="margin:0;font-size:13px;color:var(--text-secondary);">
            Every parameter tagged <span class="badge badge-hypothesis">hypothesis</span> in <code>PEN_PRESETS</code> is designed to graduate to
            <span class="badge badge-measured">measured</span> from a single calibrated A4 flatbed scan of your physical studio tools:
          </p>
          <ol class="checklist">
            <li><strong>Scan Setup:</strong> 600 DPI (or 1200 DPI macro) lossless PNG/TIFF on your target 300g cold-press cotton &amp; smooth Bristol sheets with a crisp 50 mm physical steel ruler in frame for exact <code>px/mm</code> registration.</li>
            <li><strong>STAEDTLER pigment liner 308 (0.3 mm):</strong> Draw 5 straight lines (slow/normal/fast), 2 tight coils, and 3 dwell-dots to measure actual <code>baseWidthMm</code>, <code>edgeRoughnessMm</code> (LER RMS), and <code>dwellPoolFactor</code>.</li>
            <li><strong>STAEDTLER Lumocolor F 318:</strong> Draw an X-crossing grid and a 1-second pause dot to measure <code>haloWidthMul</code>, <code>haloAlpha</code>, and multiply overlap darkening.</li>
            <li><strong>Pentel Pocket Brush GFKP:</strong> Draw a slow-to-fast S-curve pressure ramp + rapid dry-brush flick to calibrate logistic belly min/max width, <code>bristleLagMm</code>, and <code>dryBrushThreshold</code>.</li>
            <li><strong>STABILO woody 880/405 Ultramarine:</strong> Draw pointed vs flat-tilted side rubs (3–10 mm) at light/medium/heavy pressure, then pass a damp brush over half the strip to calibrate <code>waxSmearAmount</code>, <code>pressureFill</code>, and <code>wetWaterAmount</code> backrun rim darkening.</li>
            <li><strong>Bic Cristal &amp; Gessi on Ardesia:</strong> Add a light-to-heavy cross-hatch gradient (Bic) plus ivory &amp; sanguine gesso swipes on dark slate to calibrate <code>globIntensity</code>, <code>chalkOpacity</code>, and <code>dustScatterMm</code>.</li>
          </ol>
        </div>
      </div>
    </div>
  `;

  const tbody = container.querySelector<HTMLElement>('[data-role="engines-tbody"]')!;
  const filterBtns = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-nprop]'));
  const copyBtn = container.querySelector<HTMLButtonElement>('[data-role="copy-segno-json"]')!;

  function renderEnginesTable(): void {
    const filtered = PEN_STRATEGY_ORDER.filter((penId) => {
      if (proposalFilter === 'all') return true;
      return (PEN_PRESETS[penId].proposalFamily ?? 'D') === proposalFilter;
    });

    tbody.innerHTML = filtered
      .map((penId: PenStrategyId) => {
        const p = PEN_PRESETS[penId];
        const fam = p.proposalFamily ?? 'D';
        const propName = ENGINE_PROPOSAL_MAP[fam]?.name ?? `Proposal ${fam}`;
        const grp = ctx.getPenGroup(penId);
        const provVals = Object.values(p.provenance);
        const mCount = provVals.filter((v) => v === 'measured').length;
        const mfgCount = provVals.filter((v) => v === 'manufacturer').length;
        const hypCount = provVals.filter((v) => v === 'hypothesis').length;

        const penProv = getPenProvenance(penId);
        return `
          <tr ${provAttrs(penProv.id, penProv.reason, true)}>
            <td>
              <strong>${ctx.escapeHtml(p.shortLabel)}</strong>
              <div class="card-subtitle" style="margin:0;">${ctx.escapeHtml(p.label)} · <code>${penId}</code></div>
            </td>
            <td title="${ctx.escapeHtml(propName)}"><span class="badge badge-accent">Proposal ${fam}</span></td>
            <td>${ctx.escapeHtml(grp.shortLabel)}<br /><span class="card-subtitle">${p.category}</span></td>
            <td><span class="badge">${p.outputKind}</span></td>
            <td class="badge-mono">${p.minWidthMm.toFixed(2)} / <strong>${p.baseWidthMm.toFixed(2)}</strong> / ${p.maxWidthMm.toFixed(2)} mm</td>
            <td class="badge-mono"><span class="swatch-inline" style="background:${p.defaultInkColor};"></span>${p.defaultInkColor}</td>
            <td>
              <div class="chip-row" style="gap:4px;">
                ${mCount > 0 ? `<span class="badge badge-measured">${mCount}M</span>` : ''}
                ${mfgCount > 0 ? `<span class="badge badge-manufacturer">${mfgCount}S</span>` : ''}
                ${hypCount > 0 ? `<span class="badge badge-hypothesis">${hypCount}H</span>` : ''}
              </div>
            </td>
            <td><button type="button" class="btn btn-sm btn-teal" data-notes-inspect="${penId}">Lab →</button></td>
          </tr>
        `;
      })
      .join('');

    for (const btn of Array.from(tbody.querySelectorAll<HTMLButtonElement>('[data-notes-inspect]'))) {
      btn.addEventListener('click', () => {
        const id = btn.dataset.notesInspect as PenStrategyId;
        if (id) ctx.inspectPenInLab(id);
      });
    }
  }

  for (const btn of filterBtns) {
    btn.addEventListener('click', () => {
      proposalFilter = (btn.dataset.nprop as ProposalFamilyId | 'all') ?? 'all';
      for (const b of filterBtns) b.classList.toggle('is-active', b === btn);
      renderEnginesTable();
    });
  }

  copyBtn.addEventListener('click', () => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(SEGNO_JSON_SAMPLE).then(
        () => ctx.showToast('Copied Segno JSON contract snippet to clipboard'),
        () => ctx.showToast('Clipboard blocked — copy directly from code block'),
      );
    } else {
      ctx.showToast('Select and copy directly from the code block');
    }
  });

  renderEnginesTable();

  return {
    onActivate: () => {},
    onPaperChange: () => {},
    onThemeChange: () => {},
    getState: () => ({
      proposalFilter,
      documentedEngines: PEN_STRATEGY_ORDER.length,
      documentedPapers: PAPER_KINDS.length,
    }),
    getMetrologySummary: () => ({
      strokeCount: 0,
      totalNodes: 0,
      totalComputeMs: 0,
    }),
  };
}
