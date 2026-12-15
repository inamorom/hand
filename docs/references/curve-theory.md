# Curve Theory, Continuity, Fairness & Perturbation Reference

This document captures the mathematical and artistic foundations for **Part 2 (Lines & Junctions)** and **Part 1 (Pen Engine)** of this project. Its goal is to bridge **visual intuition** (how a hand-drawn line flows, pauses, turns sharply, or wobbles) with **exact geometry** we can encode and visualize reliably.

---

## 1. Core Video References (Freya Holmér — Summer of Math Exposition)

These two visual explainers are our primary shared vocabulary for splines and continuity:

1. **The Beauty of Bézier Curves** (SoME1, 2021)  
   Link: <https://www.youtube.com/watch?v=aVwxzDHniEw>  
   **Key concepts:**
   - **De Casteljau's algorithm:** Recursive linear interpolation (`lerp`) between control points—explains geometrically why curves stay inside their control hull and always hit their endpoints tangent to the first and last handle legs.
   - **Bernstein polynomial basis:** The algebraic weights controlling how strongly each control point pulls at parameter $t \in [0, 1]$.
   - **Derivatives:** Position $\mathbf{P}(t)$, velocity / tangent $\mathbf{P}'(t)$, acceleration $\mathbf{P}''(t)$, and jerk $\mathbf{P}'''(t)$.
   - **Curvature ($\kappa$) & Osculating Circle:** How tightly the curve bends at any point.
   - **Arc-Length Parameterization ($s$):** Why uniform steps in $t$ do **not** produce uniform physical spacing along the curve, and how to re-map $t \leftrightarrow s$ so strokes move at true constant speed (or controlled speed).
   - **Exact Bounding Boxes:** Finding local $x/y$ extrema via $\mathbf{P}'(t) = 0$ (useful for tight layout bounds in Part 3).

2. **The Continuity of Splines** (SoME2, 2022)  
   Link: <https://www.youtube.com/watch?v=jvPPXbo87ds>  
   **Key concepts:**
   - **Basis functions as waves of influence:** Visual proof of how spline segments join seamlessly (or break) by inspecting the smoothness of their basis functions.
   - **Parametric ($C^n$) vs. Geometric ($G^n$) continuity:** Why visual smoothness ($G$) and animation/speed smoothness ($C$) differ.
   - **Spline zoo compared:**
     - **Bézier splines:** Maximum handle control; great for authoring and export (SVG/OTF), though $G^2$/$C^2$ requires explicit handle constraints.
     - **Hermite splines:** Defined directly by endpoints + velocity vectors (naturally fits *"start at this junction moving in this direction"*).
     - **Cardinal & Catmull–Rom splines:** Automatically pass *through* all anchor points; **centripetal Catmull–Rom** avoids self-intersections and overshoot loops when points have uneven spacing.
     - **B-splines & NURBS:** Smooth basis-blended curves (B-splines naturally give $C^2$ smoothness across segments without manually matching handles, though they approximate control points rather than passing through them unless converted/solved).

---

## 2. Continuity ($C^n$ vs. $G^n$) & Curvature ($\kappa$) in Drawing Terms

When two lines meet at a **Junction** (or when segments join inside one line), we choose the exact **continuity level** intentionally:

| Level | Plain-English Meaning | What It Looks Like | When to Use It in Drawing |
| :--- | :--- | :--- | :--- |
| **$G^0$ / $C^0$** | Endpoints touch at the same $(x, y)$ position, but direction jumps abruptly. | A sharp corner, cusp, or V-turn. | Petal tips, thorns, leaf points, sharp cursive reversals (e.g., bottom of `i`, top of `r`), branching stems. |
| **$G^1$** | Both curves point in the **same tangent direction** at the junction, even if handle lengths (drawing speeds) differ. | Visually smooth turn with no corner kink, even when transitioning between a short loop and a long sweep. | Almost all smooth flower stems, petal sides leaving a stem, cursive letter joins where direction matches but stroke scale changes. |
| **$C^1$** | Same tangent direction **and** same derivative magnitude ($\|\mathbf{P}'_-(1)\| = \|\mathbf{P}'_+(0)\|$). | Smooth direction *and* smooth virtual pen speed across the join. | Pen-playback animations, speed-sensitive ink thinning/thickening, continuous cursive strokes where the pen never hesitates. |
| **$G^2$** | Same position, same tangent direction, **and same curvature $\kappa$** (same bending radius $R = 1/|\kappa|$). | Effortless, organic flow with zero hidden "flat spots" or sudden snaps in bending tightness. | Long sweeping *gambo* (stems), graceful S-curves, calligraphic flourishes, letter bowls (`o`, `a`, `g`). |
| **$C^2$** | Same position, velocity, and acceleration vector $\mathbf{P}''$. | Ultra-smooth motion and curvature (though slightly stiffer to constrain manually). | Physics/swaying animations or B-spline spines. |
| **$G^3$** | Continuous rate of change of curvature ($d\kappa/ds$). | Industrial-design "Class-A" surface reflections. | Rarely needed for 2D ink/handwriting; $G^2$ is usually the sweet spot. |

### Curvature ($\kappa$), Inflection Points & Curvature Combs
* **Signed Curvature** in 2D:
  $$\kappa(t) = \frac{x'(t) y''(t) - y'(t) x''(t)}{\left(x'(t)^2 + y'(t)^2\right)^{3/2}}$$
  * $|\kappa| = 0$ means the curve is momentarily straight.
  * Large $|\kappa|$ means a tight bend (small osculating circle radius $R = 1/|\kappa|$).
  * **Inflection point:** Where $\kappa(s)$ crosses $0$ (changes sign from curving left to curving right)—this is the exact anatomical heart of an S-curve stem or cursive stroke. Unwanted accidental inflections are what make digital curves feel "wobbly in a robotic way."
* **Curvature Combs (Essential Studio Debug Overlay):** Drawing little perpendicular needles along the curve whose length equals $\kappa(s)$ (or $\sqrt{|\kappa(s)|}$) lets us immediately *see* if a curve has ugly flat spots, accidental S-wiggles, or sudden $G^2$ jumps at junctions.

### Arc-Length Parameterization ($s \in [0, L]$)
A cubic Bézier's native parameter $t \in [0, 1]$ is **not** proportional to distance along the line. If you move $t$ in steps of `0.1`, points bunch up near slow handles and stretch out across fast spans.
**Rule for our engine:** Before placing mid-stem branches (*"branch a leaf at 45% up the stem"*), applying periodic wobble/jagged teeth, computing pen velocity, or animating ink playback, we build a fast arc-length lookup table (LUT) mapping normalized arc length $u = s / L \in [0, 1] \leftrightarrow t$.

---

## 3. Curve Families Beyond Basic Cubic Béziers

Raw cubic Bézier handles are powerful for final export (SVG, PDF, and OpenType fonts all use Béziers), **but** hand-tuning Bézier handles in rules is clunky and often breaks $G^2$ fairness. Using a higher-level curve solver for the **Pure Spine** and converting to cubic Béziers afterward gives the best of both worlds:

1. **Hobby Splines (John Hobby, 1985 — METAFONT / METAPOST)**
   * **How you control them:** You give points plus optional **directions** (`dir`), **tension** (how tight/slack the curve pulls between points), and **curl** (how flat or curved the ends leave), and a tiny linear solver chooses optimal cubic Bézier handles automatically.
   * **Why it fits this project:** It was literally invented for drawing *strokes and letterforms* by rule! It also supports an inflection-suppressing mode (`...` in MetaPost) that avoids unwanted S-wiggles unless required by endpoint angles.

2. **Euler Splines / Clothoids & Spiro Curves (Raph Levien, *From Spiral to Spline*, 2009)**
   * **Math property:** Curvature varies *linearly* with arc length: $\kappa(s) = a\,s + b$. (Highway exit ramps use clothoids for the same reason—your steering wheel turns at a steady rate, with zero sudden snap.)
   * **Why it fits this project:** Produces exceptionally natural, $G^2$-continuous organic arcs and cursive loops from very few anchor points, and converts cleanly to cubic Béziers for SVG and `.otf` export.

3. **$\kappa$-Curves (Yan et al., SIGGRAPH 2017 — Adobe Illustrator's Curvature Tool)**
   * **Math property:** Interpolating spline built from quadratic Béziers where **local curvature maxima land directly on the anchor points**.
   * **Why it fits this project:** In hand-drawing and flower petals, the control points you mentally aim for are often the *sharpest bends* (the tip or rounded belly of a petal), not inflection points. $\kappa$-curves naturally put curvature peaks right at your anchors.

4. **Cem Yuksel's Class of $C^2$ Interpolating Splines (SIGGRAPH 2020) & Centripetal Catmull–Rom**
   * **Centripetal Catmull–Rom ($\alpha = 0.5$):** Guarantees no cusps or self-intersections inside segments, with simple local control.
   * **Yuksel $C^2$ Hybrid/Elliptical Interpolants:** Guarantees full $C^2$ continuity, local support (moving one point only affects nearby segments), exact circular arcs when points lie on a circle, and zero unintended self-intersections.

5. **Log-Aesthetic Curves (Yoshida & Miura)**
   * **Math property:** Curves whose logarithmic curvature graph ($\log |ds/d\theta|$ vs. $\log \rho$) is linear—generalizing Euler spirals, logarithmic spirals, and circle involutes. Frequently used in botanical curves and elegant industrial sweeps.

6. **Sigma-Lognormal Kinematic Strokes (Plamondon / Daniel Berio's *AutoGraff*, 2021)**
   * **Math property:** Models a stroke not as static geometry, but as the *physics of human hand movement*—a chain of overlapping ballistic wrist/finger impulses toward virtual target points.
   * **Why it fits this project:** Produces authentic cursive velocity profiles (slow at tight bends, fast on straightaways) and natural stroke overshoot/undershoot—especially powerful for **Part 4 (Handwriting)**.

---

## 4. Layered Deformation Theory: Pure Curve → Wobble, Noise & Jaggedness

To keep shapes controllable and easy to modify visually, **never bake wobble directly into the pure anchor rules**. Follow a clean 3-stage pipeline for every stroke:

```text
[1. Pure Spine] ──▶ [2. Arc-Length Resampling] ──▶ [3. Composable Modifiers] ──▶ [4. Pen Engine]
 (Exact math /        (Uniform s ∈ [0, L],            (Wobble, Noise,              (Width, nib,
  G1/G2 anchors)       tangents T(s), normals N(s))    Jaggedness, Windows)         ink raster)
```

### A. Two Distinct Ways to Perturb a Curve

1. **Normal-Offset Perturbation (Displacement Space)**
   $$\mathbf{P}_{\text{mod}}(s) = \mathbf{P}_{\text{pure}}(s) + f(s)\,\mathbf{N}(s)$$
   * Moves points perpendicular to the curve along the unit normal $\mathbf{N}(s)$.
   * **Best for:** Surface wobble, hand tremor, serrated/jagged petals, thorny ridges, sketchy jitter.
   * **Pros:** The stem stays faithful to its intended path from A to B; easy to keep zero error at endpoints.
   * **Watch out for:** If amplitude $|f(s)| > 1/|\kappa(s)|$ on the inside of a tight bend, the offset curve can fold over itself (self-intersect). Clamping or smoothing amplitude proportionally to local curvature prevents ugly pinch loops.

2. **Curvature-Space / Angle-Space Perturbation (Intrinsic Space)**
   $$\theta_{\text{mod}}(s) = \theta_{\text{pure}}(s) + \Delta\theta(s) \quad\text{or}\quad \kappa_{\text{mod}}(s) = \kappa_{\text{pure}}(s) + \Delta\kappa(s)$$
   integrated back into $(x, y)$ positions via $\mathbf{P}'(s) = (\cos\theta_{\text{mod}}(s), \sin\theta_{\text{mod}}(s))$.
   * **Best for:** Making a *gambo* (stem) organically meander, sway, or droop naturally—because perturbing curvature keeps the arc length exact and avoids pinched normal-offset loops!
   * **Endpoint correction:** Because changing angles along the stem shifts where the tip lands, if the stem must still meet a fixed head junction $\mathbf{P}_{\text{end}}$, we apply a smooth rotation+scale alignment (or spring steering toward the target) so the stem hits its destination cleanly while preserving the organic sway in the middle.

### B. Spectrum from Smooth Wobble to Intentional Jaggedness

| Desired Character | Mathematical Signal $f(s)$ or $\Delta\kappa(s)$ | Visual Effect |
| :--- | :--- | :--- |
| **Gentle Organic Sway** | Low-frequency 1D Simplex/Perlin noise or 2–3 summed sine waves (e.g., 1–3 cycles over length $L$). | Graceful botanical bend in a stem or soft petal curve. |
| **Natural Hand Tremor** | 1D **fBm** (Fractional Brownian Motion): layered octaves of smooth noise with decreasing amplitude ($0.5\times$ per octave). | Subtle, lifelike hand variability without looking spiky. |
| **Rhythmic Wavy Edge** | Sine / cosine wave modulated by slow noise in frequency & amplitude. | Ruffled petals, curly leaves, decorative ribbons. |
| **Jagged / Thorny / Serrated** | Triangle, sawtooth, asymmetric shark-fin wave, or sharp **Worley/cellular peaks**; or deliberate $C^0$ polyline jitter where vertices snap to random angle kicks. | Saw-toothed leaves, thorny stems, energetic rough ink sketches. |
| **Asymmetric / One-Sided Rules** | Rectified or thresholded noise (e.g., $\max(0, \text{wave}(s))^p$), only kicking outward along $+\mathbf{N}(s)$. | Thorns pointing outward on one side of a stem, barbs, serrated leaf margins. |

### C. Junction-Safe Envelopes (Window Functions)
If a stem leaves a root dot and arrives at a flower-head junction, applying unmasked noise would yank the endpoints apart and break the drawing's flow!
Multiply the perturbation by an **envelope window** $w(u)$ where $u = s / L \in [0, 1]$:
* **Pin positions at both ends ($C^0$-safe):** $w(u) = \sin(\pi u)$ or $4u(1 - u)$ $\implies w(0) = w(1) = 0$.
* **Pin positions *and* tangents at both ends ($G^1$-safe):** $w(u) = 16\,u^2(1 - u)^2$ or $C^2$ smoothstep ramp-in/ramp-out $\implies w(0) = w(1) = 0$ and $w'(0) = w'(1) = 0$.
* **Free tip (e.g., tapering leaf tip or free-flowing stem end):** Ramp from $0$ at the junction (`u = 0`) up to `1.0` at the tip (`u = 1`) via $w(u) = \text{smoothstep}(0, 0.25, u)$.

---

## 5. Curated Reading & Study Library

### Free Online Interactive Guides & Papers (Best Starting Points)
* **Freya Holmér — *The Beauty of Bézier Curves*** (Video): <https://www.youtube.com/watch?v=aVwxzDHniEw>
* **Freya Holmér — *The Continuity of Splines*** (Video): <https://www.youtube.com/watch?v=jvPPXbo87ds>
* **Pomax — *A Primer on Bézier Curves*** (Interactive web book, free): <https://pomax.github.io/bezierinfo/>  
  *(Every concept—de Casteljau, derivatives, curvature, normals, offsets, Catmull–Rom, arc length—has live draggable diagrams.)*
* **Przemysław Prusinkiewicz & Aristid Lindenmayer — *The Algorithmic Beauty of Plants*** (Free PDF book): <https://algorithmicbotany.org/papers/#abop>  
  *(The classic bible of rule-based botanical growth, phyllotaxis, branching stems, and blossoms.)*
* **Raph Levien — *From Spiral to Spline: Optimal Techniques in Interactive Curve Design*** (Free PhD Thesis PDF): <https://levien.com/phd/thesis.pdf>  
  *(Deep dive into Euler spirals, fairness metrics, extensionality, and why humans find certain curves harmonious.)*
* **John Hobby — *A User's Manual for MetaPost*** (Free PDF): <http://matagalatlante.org/nobre/MetaPost/mpostdocs/mpman.pdf>  
  *(Shows how declarative direction/tension/curl syntax produces clean curves without manual handle dragging.)*
* **Cem Yuksel — *A Class of C² Interpolating Splines*** (Interactive web demo + paper): <https://www.cemyuksel.com/research/interpolating_curves/>
* **Daniel Berio — *AutoGraff*** (Free PhD Thesis PDF): <https://www.enist.org/autograff_thesis.pdf>  
  *(Sigma-Lognormal calligraphic stroke kinematics, skeletal strokes, and stylized handwriting/lettering.)*

### Optional Books (If You Enjoy Deep Reference Reading)
*(Note: You do **not** need to buy or provide any of these for us to build the project—they are purely optional if you enjoy studying the craft yourself.)*
1. **Gerald Farin — *Curves and Surfaces for CAGD: A Practical Guide***  
   The clearest textbook on Béziers, B-splines, NURBS, continuity conditions, and curvature analysis.
2. **Donald E. Knuth — *The METAFONTbook***  
   Knuth's classic book on defining parametric letterforms and strokes via points, directions, pens, and algebraic equations.
3. **Thomas Strothotte & Stefan Schlechtweg — *Non-Photorealistic Computer Graphics: Modeling, Rendering, and Animation*** (or Bruce & Amy Gooch — *Non-Photorealistic Rendering*)  
   Covers artistic line perturbation, skeletal strokes, hatching, ink texture, and stroke stylization.
4. **D'Arcy Wentworth Thompson — *On Growth and Form*** (or **George Stiny — *Shape: Talking about Seeing and Doing***)  
   Inspirational classics on mathematical morphology in botany/nature and formal visual shape rules.
