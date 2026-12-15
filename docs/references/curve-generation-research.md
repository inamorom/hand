# Ricerca Approfondita sulla Generazione Matematica e Generativa di Linee e Curve

> [!NOTE]
> **Scopo di questo documento:** offrire una mappa autorevole, leggibile e operativamente utile delle **8 grandi famiglie matematiche e generative** per progettare linee e curve in `inamorom/hand` — tenendo sempre separati tre piani distinti:
> 1. **Fondamenti matematici** (equazioni, continuità, proprietà strutturali);
> 2. **Intento creativo botanico e calligrafico** (che gesto visivo nasce, dove funziona bene e dove appare rigido o "digitale");
> 3. **Trade-off implementativi** (stabilità numerica, lunghezza d'arco, offset per motori di penna, compatibilità SVG / `.otf` CFF / plotter / Rhino).

---

## Panoramica: Perché Una Sola Famiglia di Curve Non Basta

Nel disegno digitale commerciale si tende a confondere lo **strumento di esportazione** (quasi sempre curve di Bézier cubiche o quadratiche, richieste da SVG, PDF e OpenType `.otf`) con lo **strumento di progettazione**. Ma una Bézier cubica è come un mattone: è eccellente per costruire qualsiasi muro, pessima se devi scolpire a mano una spirale di felce, uno stelo piegato dal peso di una campanula, un prato mosso dal vento o una curva calligrafica $G^2$ priva di punti di flesso accidentali.

In `inamorom/hand` adottiamo una separazione netta tra:
- **Spina Generativa (*Pure Spine*)**: scegli la famiglia matematica più naturale per il gesto o il fenomeno che vuoi evocare (un'equazione intrinseca di curvatura $\kappa(s)$, una spline di Hobby, una linea di flusso in un campo vettoriale, una superformula di Gielis, una curva Pythagorean-Hodograph, un'elastica pesante o una crescita differenziale).
- **Formato Canonico Unificato**: `CurveGeneratorRegistry` traduce ogni famiglia in una rappresentazione comune (`CubicBezier[]` + `SpineSample[]` parametrizzati in lunghezza d'arco fisica in millimetri + `SocketFrame` di ingresso e uscita), così da collegarsi senza attrito ai giunti $G^0/G^1/C^1/G^2$, ai 30 motori di penna, alle 5 carte e agli export SVG / `.otf` / Rhino.

Per il vocabolario di base su continuità ($C^n$ vs $G^n$), pettine di curvatura (*curvature comb*) e deformazione stratificata (*wobble*), questo documento espande direttamente [curve-theory.md](file:///home/antigravity/inamorom/hand/docs/references/curve-theory.md).

---

## Le 8 Famiglie di Generazione di Linee e Curve

---

### 1. Spline & Curve di Controllo

È la famiglia classica del disegno vettoriale e del CAD: la forma nasce da un insieme finito di **punti di controllo o nodi di passaggio** combinati tramite funzioni di base polinomiali (o razionali).

#### 1.1 Fondamenti Matematici

1. **Curve di Bézier Cubiche (`CubicBezier`)**
   Definite da quattro punti $\mathbf{P}_0, \mathbf{P}_1, \mathbf{P}_2, \mathbf{P}_3 \in \mathbb{R}^2$ nella base di Bernstein:
   $$\mathbf{B}(t) = (1-t)^3 \mathbf{P}_0 + 3(1-t)^2 t \mathbf{P}_1 + 3(1-t) t^2 \mathbf{P}_2 + t^3 \mathbf{P}_3, \qquad t \in [0, 1]$$
   Valutabili geometricamente tramite l'**algoritmo di De Casteljau** (interpolazioni lineari annidate), godono di inviluppo convesso e invarianza affine. Le prime due derivate in $t=0$ sono $\mathbf{B}'(0) = 3(\mathbf{P}_1 - \mathbf{P}_0)$ e $\mathbf{B}''(0) = 6(\mathbf{P}_2 - 2\mathbf{P}_1 + \mathbf{P}_0)$, da cui la curvatura esatta all'attacco:
   $$\kappa(0) = \frac{2}{3}\,\frac{(\mathbf{P}_1 - \mathbf{P}_0) \times (\mathbf{P}_2 - \mathbf{P}_1)}{\|\mathbf{P}_1 - \mathbf{P}_0\|^3} = \frac{2}{3}\,\frac{h_\perp}{\|\mathbf{P}_1 - \mathbf{P}_0\|^2}$$
   dove $h_\perp$ è la distanza con segno di $\mathbf{P}_2$ dalla retta tangente $\mathbf{P}_0\mathbf{P}_1$. Invertendo questa relazione si ottiene la formula esatta di raccordo $G^2$ usata in [continuity.ts](file:///home/antigravity/inamorom/hand/src/core/continuity.ts#L112-L154): $h_\perp = \frac{3}{2}\,\kappa_{\text{prev}}\,\|\mathbf{P}_1 - \mathbf{P}_0\|^2$.

2. **Spline $G^2$ di John Hobby (MetaFont / MetaPost, 1986)**
   Dati $m$ nodi ordinati $\mathbf{z}_0, \dots, \mathbf{z}_{m-1}$, tensioni $\tau \ge \frac{3}{4}$ e coefficienti di *curl* $\gamma \ge 0$ agli estremi, Hobby determina automaticamente gli angoli di uscita $\theta_k$ e di ingresso $\phi_{k+1}$ relativi a ciascuna corda $\mathbf{d}_k = \mathbf{z}_{k+1} - \mathbf{z}_k$ imponendo continuità di **curvatura approssimata (*mock curvature*)** nei nodi interni. Ne risulta un **sistema tridiagonale strettamente a diagonale dominante** (per $\tau > \frac{2}{3}$):
   $$d_k\,\theta_{k-1} + (3\tau - 1)(d_{k-1} + d_k)\,\theta_k + d_{k-1}\,\theta_{k+1} = -(3\tau - 1)d_k\,\psi_k - d_{k-1}\,\psi_{k+1}$$
   con compatibilità $G^1$ data da $\theta_k + \phi_k = -\psi_k$ (dove $\psi_k$ è l'angolo di svolta tra corde consecutive). Le lunghezze delle maniglie cubiche sono poi calcolate dalla funzione velocità di Hobby:
   $$\rho(\theta, \phi) = \frac{2 + \sqrt{2}\left(\sin\theta - \frac{1}{16}\sin\phi\right)\left(\sin\phi - \frac{1}{16}\sin\theta\right)(\cos\theta - \cos\phi)}{1 + \frac{\sqrt{5}-1}{2}\cos\theta + \frac{3-\sqrt{5}}{2}\cos\phi}, \qquad \alpha_k = \frac{\rho(\theta_k,\phi_{k+1})}{3\tau}$$
   con guardia `max_velocity = 4` (in [geometry.ts](file:///home/antigravity/inamorom/hand/src/core/geometry.ts#L575-L729)). Il sistema si risolve in tempo lineare $O(n)$ tramite l'algoritmo di Thomas.

3. **Catmull–Rom Centripeta ($\alpha = 0.5$)**
   Spline cubica interpolante a supporto locale ($C^1$) definita sui nodi $\mathbf{P}_i$ con parametrizzazione:
   $$t_{i+1} = t_i + \|\mathbf{P}_{i+1} - \mathbf{P}_i\|^\alpha$$
   - $\alpha = 0$ (*uniforme*): produce cappi e cuspidi quando i punti hanno spaziature irregolari;
   - $\alpha = 0.5$ (*centripeta*): **teorema di Yuksel, Schaefer & Keyser (2011)** — è l'unica scelta che garantisce matematicamente l'assenza di cuspidi e di auto-intersezioni all'interno dei segmenti;
   - $\alpha = 1.0$ (*cordale*): evita cappi ma genera curve visivamente "larghe" e flosce.
   *(Nota: le spline $C^2$ ibride di Cem Yuksel, SIGGRAPH 2020, portano lo stesso principio di interpolazione locale fino alla continuità $C^2$ e riproducono esattamente archi di cerchio.)*

4. **B-Spline Clamped & NURBS Razionali**
   Una B-spline di grado $p$ su un vettore di nodi (*knot vector*) $U = (u_0, \dots, u_{m})$ è combinazione lineare delle funzioni di base di Cox–de Boor $N_{i,p}(u)$:
   $$N_{i,0}(u) = \begin{cases} 1 & u_i \le u < u_{i+1} \\ 0 & \text{altrimenti} \end{cases}, \qquad N_{i,p}(u) = \frac{u - u_i}{u_{i+p} - u_i} N_{i,p-1}(u) + \frac{u_{i+p+1} - u}{u_{i+p+1} - u_{i+1}} N_{i+1,p-1}(u)$$
   Un vettore *clamped* ripete i nodi estremi $p+1$ volte così che la curva inizi in $\mathbf{P}_0$ e termini in $\mathbf{P}_n$ con tangenti lungo il primo e l'ultimo segmento del poligono di controllo, offrendo automaticamente continuità $C^{p-1}$ ($C^2$ per $p=3$) e controllo locale.
   Le **NURBS** (*Non-Uniform Rational B-Splines*) introducono pesi positivi $w_i > 0$ in coordinate proiettive omogenee:
   $$\mathbf{C}(u) = \frac{\sum_{i=0}^{n} N_{i,p}(u)\,w_i\,\mathbf{P}_i}{\sum_{i=0}^{n} N_{i,p}(u)\,w_i}$$
   Aumentare $w_i$ "attira" la curva verso $\mathbf{P}_i$ senza spostarne la posizione. Soprattutto, i pesi permettono la **rappresentazione esatta di tutte le sezioni coniche**: ad esempio, un arco di cerchio di ampiezza $\Delta\theta \in (0, \pi)$ è esattamente una Bézier razionale quadratica ($p=2$) con $w_0 = w_2 = 1$ e $w_1 = \cos(\Delta\theta / 2)$ — risultato impossibile con Bézier polinomiali non razionali.

#### 1.2 Intento Creativo Botanico & Calligrafico

- **Bézier Cubiche:** indispensabili quando l'artista vuole il controllo diretto sulle maniglie di singoli archetipi (occhielli di `a, o, g`, singoli petali asimmetrici), ma difficili da controllare "a regola" in un sistema procedurale perché la lunghezza della maniglia accoppia velocità parametrica e curvatura.
- **Hobby Splines:** nate letteralmente per disegnare lettere (`METAFONT`) e illustrazioni tecniche/organiche (`MetaPost`). Offrono il miglior compromesso tra pochi punti chiave e un flusso organico, rotondo, privo di rigidità: perfette per **gambi a S**, **foglie lanceolate**, **anelli corsivi** e raccordi automatici tra punti con direzioni assegnate. Il parametro *tension* permette di passare fluidamente da un arco teso e scattante ($\tau > 1.5$) a una pancia morbida e botanica ($\tau \approx 0.85\text{--}1.0$).
- **Catmull–Rom Centripeta:** ideale per schizzi a mano libera, traiettorie di stilo campionate o catene di punti che cambiano densità (per esempio un ramo con internodi prima lunghi e poi corti vicino alla cima), perché non si intreccia mai su sé stessa. Tuttavia, essendo solo $C^1$ (non $G^2$), mostra talvolta lievi "appiattimenti" sul pettine di curvatura se osservata ad alto ingrandimento.
- **B-Spline & NURBS:** eccezionali quando si cerca una curva estremamente fluida ($C^2$) che *scorre dolcemente* guidata da una gabbia di controllo (come una spina dorsale flessibile di un gambo lungo o un profilo industriale/architettonico), o quando servono archi perfettamente circolari/ellittici (corolle geometriche, occhielli tipografici neoclassici, ponti verso Rhino/Grasshopper).

#### 1.3 Trade-off Implementativi

- **Parametrizzazione non uniforme:** in tutte le spline polinomiali/razionali il parametro $t$ o $u$ **non è proporzionale ai millimetri percorsi**. Prima di piazzare foglie a metà gambo, calcolare la velocità di pennello o applicare wobble, serve una LUT di lunghezza d'arco (in [geometry.ts](file:///home/antigravity/inamorom/hand/src/core/geometry.ts#L202-L224) usiamo quadratura di Gauss–Legendre a 8 punti).
- **Supporto locale vs globale:** Catmull–Rom e B-spline sono locali (muovere un nodo modifica solo 2–4 segmenti); Hobby è globale (risolve un sistema tridiagonale sull'intera catena, ma l'influenza decade esponenzialmente lontano dal punto mosso, e il costo è trascurabile in $O(n)$).
- **Esportazione:** Bézier cubiche, Hobby e Catmull–Rom producono **nativamente** `CubicBezier[]` pronte per SVG e `.otf` CFF. Le B-spline cubiche polinomiali si convertono *esattamente* in `CubicBezier[]` tramite *knot insertion* (algoritmo di Böhm); le **NURBS razionali** (con $w_i$ non costanti) richiedono invece approssimazione/fitting in `CubicBezier[]` per SVG e font `.otf`, mentre restano native in Rhino 9 / Grasshopper.

---

### 2. Equazioni Intrinseche di Cesàro $\kappa(s)$ & Curve Estetiche

È il cambio di paradigma più potente per il disegno artistico parametrico: invece di specificare *dove passa* la curva in $(x, y)$, si prescrive **come la curva gira** in funzione della distanza percorsa $s$ in millimetri.

#### 2.1 Fondamenti Matematici

Per il **Teorema Fondamentale delle Curve Piane** (Cesàro / Whewell), ogni curva piana regolare è determinata in modo unico — a meno di una traslazione e rotazione rigida iniziale $(x_0, y_0, \theta_0)$ — dalla sua **equazione intrinseca di curvatura** $\kappa = \kappa(s)$ rispetto alla lunghezza d'arco $s \in [0, L]$. La curva si ricostruisce integrando il sistema differenziale di Frenet–Serret 2D:
$$\frac{d\theta}{ds} = \kappa(s), \qquad \frac{dx}{ds} = \cos\theta(s), \qquad \frac{dy}{ds} = \sin\theta(s)$$
Poiché $\|(x'(s), y'(s))\| = \sqrt{\cos^2\theta + \sin^2\theta} \equiv 1$, il parametro $s$ coincide **esattamente** con la lunghezza d'arco fisica. Le quattro classi estetiche fondamentali sono:

1. **Spirali di Eulero / Clotoidi / Spiro (Raph Levien, 2009 & 2021–2024)**
   La curvatura varia **linearmente** con la lunghezza d'arco:
   $$\kappa(s) = a\,s + b \implies \theta(s) = \theta_0 + b\,s + \frac{a}{2}\,s^2$$
   Le coordinate $(x(s), y(s))$ coinvolgono gli **integrali di Fresnel** $C(u) = \int_0^u \cos(\frac{\pi}{2}\tau^2)\,d\tau$ e $S(u) = \int_0^u \sin(\frac{\pi}{2}\tau^2)\,d\tau$.
   - Le **Spiro** (Levien 2009) generalizzano $\kappa(s)$ a polinomi cubici in $s$ ($\kappa(s) = k_0 + k_1 s + \frac{1}{2} k_2 s^2 + \frac{1}{6} k_3 s^3$), ottenendo spline interpolanti fino a continuità $G^4$ e **estensionali** (aggiungere un nodo lungo una curva esistente non ne altera la forma).
   - Nei lavori 2021–2024 di **Raph Levien** (culminati in *GPU-friendly Stroke Expansion*, 2024 con Arman Uguray), archi di spirale di Eulero vengono usati come primitiva intermedia per approssimare qualsiasi Bézier cubica con errore controllato analiticamente, rendendo l'**espansione di tratto (offset parallelo)** incredibilmente pulita, priva di auto-intersezioni spurie e facilmente parallelizzabile.

2. **Log-Aesthetic Curves (LAC / GLAC — Miura, Yoshida & Saito)**
   Definite dalla linearità del *Logarithmic Curvature Graph* (LCG) di pendenza $\alpha$ rispetto al raggio di curvatura $\rho(s) = 1/\kappa(s)$:
   $$\log\!\left(\rho\,\frac{ds}{d\rho}\right) = \alpha \log\rho + c \implies \kappa(s) = \begin{cases} (c_0\,s + c_1)^{-1/\alpha} & \alpha \neq 0 \\ \kappa_0\,e^{-\lambda s} & \alpha = 0 \end{cases}$$
   Questa singola equazione unifica quasi tutte le curve classiche considerate "armoniose" nel design e nella natura:
   - $\alpha = -1$: **Clotoide / Spirale di Eulero** ($\kappa(s) = c_0 s + c_1$);
   - $\alpha = 0$: **Spirale di Nielsen** ($\kappa(s) = \kappa_0 e^{-\lambda s}$);
   - $\alpha = 1$: **Spirale Logaritmica** ($\kappa(s) = (c_0 s + c_1)^{-1}$);
   - $\alpha = 2$: **Evolvente del cerchio** ($\kappa(s) = (c_0 s + c_1)^{-1/2}$).
   Le **GLAC** (*Generalized Log-Aesthetic Curves*) estendono la formulazione per attraversare fluidamente un punto di flesso ($\kappa = 0$), generando curve a S con curvatura strettamente monotona su ciascun ramo.

3. **Trig-Aesthetic Curves (TAC)**
   La curvatura oscilla secondo una legge trigonometrica in lunghezza d'arco:
   $$\kappa(s) = A \cos\!\left(\frac{s}{c} + \phi\right) \implies \theta(s) = \theta_0 + A\,c\left[\sin\!\left(\frac{s}{c} + \phi\right) - \sin\phi\right]$$
   Offrono transizioni a flesso morbide ($C^\infty$ e simmetriche) senza divergenze, con ampiezza massima di deviazione angolare regolata dal singolo prodotto adimensionale $A \cdot c$.

4. **Catenaria in forma intrinseca**
   La forma di una fune omogenea sospesa sotto gravità uniforme ha equazione intrinseca sorprendentemente compatta:
   $$\kappa(s) = \frac{a}{s^2 + a^2} \implies \theta(s) = \theta_0 + \arctan\!\left(\frac{s}{a}\right)$$
   La curvatura è massima al vertice ($s = 0$, dove $\kappa = 1/a$) e decade dolcemente verso zero agli estremi asintotici.

#### 2.2 Perché Prescrivere $\kappa(s)$ Dà il Controllo Visivo Più Naturale su Steli, Petali e Calligrafia

> [!IMPORTANT]
> **La ragione percettiva e motoria fondamentale:** l'occhio umano e la mano del calligrafo **non pensano in coordinate cartesiane $(x, y)$**; percepiscono *quanto rapidamente gira la curva* rispetto alla strada percorsa, e sono sensibilissimi agli sbalzi di $\kappa(s)$ o ai punti di flesso non voluti.

Prescrivere direttamente $\kappa(s)$ e integrare $\theta'(s) = \kappa(s)$ risolve alla radice quattro problemi storici del disegno vettoriale:
1. **Controllo diretto dei flessi:** un punto di flesso esiste *se e solo se* $\kappa(s)$ cambia segno. Vuoi un petalo puro e gonfio? Tieni $\kappa(s) > 0$. Vuoi uno stelo a S elegante? Metti esattamente uno zero di $\kappa(s)$ a $u = 0.55$ (es. clotoide da $+\kappa_0$ a $-\kappa_1$, oppure $\cos(\pi u)$). Zero "ondeggiamenti robotici" accidentali!
2. **Invarianza euclidea e scala di lunghezza esatta:** ruotare, spostare o agganciare la curva a un `SocketFrame` esistente richiede solo di impostare $(x_0, y_0, \theta_0)$ iniziali; la lunghezza $L$ in millimetri è un parametro diretto, non una conseguenza imprevedibile delle maniglie.
3. **Continuità $G^2$ e $G^3$ "gratuita":** se il segmento precedente esce dal `SocketFrame` con curvatura $\kappa_{\text{exit}}$, basta imporre $\kappa_{\text{next}}(0) = \kappa_{\text{exit}}$ per avere un raccordo $G^2$ matematicamente perfetto, senza dover mai inseguire maniglie Bézier che schizzano fuori pagina.
4. **Isomorfismo col gesto calligrafico e con la biomeccanica vegetale:** una mano che ruota il polso a velocità angolare uniforme produce una clotoide ($\kappa$ lineare); un fusto in crescita soggetto a momento flettente lineare o sinusoidale si piega secondo $\kappa(s) = M(s)/(EI)$.

#### 2.3 Trade-off Implementativi

- **Integrazione numerica necessaria:** salvo casi speciali (cerchi, rette, serie di Fresnel per la clotoide), le coordinate $(x(s), y(s))$ non hanno forma chiusa elementare. L'integrazione **Runge–Kutta del 4° ordine (RK4)** sul sistema $(\theta', x', y')$ è però semplicissima, rapidissima ($< 0.1\,\text{ms}$ per 100 campioni) e raggiunge precisione sub-micrometrica.
- **Problema inverso (Vincolare il punto finale $\mathbf{P}_{\text{end}}$):** il principale punto debole delle equazioni intrinseche è che prescrivendo $\kappa(s)$ "in avanti" (*forward shooting*) sai esattamente dove parti ma scopri *dopo* dove arrivi. Se la curva deve atterrare su un punto target esatto (es. un giunto calligrafico o il centro di una corolla), occorre o un piccolo risolutore iterativo (Newton / *shooting* sui parametri $a, b, L$ come in Spiro/Euler) oppure un allineamento di similitudine (*rotazione + scala uniforme*, che scala $\kappa$ di $1/\text{scala}$ mantenendo intatta la forma intrinseca!).
- **Esportazione:** va convertita in `CubicBezier[]` (fitting adattivo sui campioni o approssimazione cubica analitica di archi di Eulero) per SVG e `.otf`.

---

### 3. Campi Vettoriali 2D & Linee di Flusso (Streamlines ODE)

Qui la linea non nasce isolata: è la **traiettoria di una particella immersa in uno spazio vivo di forze e correnti**. È la famiglia regina per composizioni coerenti di molte linee che "respirano insieme".

#### 3.1 Fondamenti Matematici

1. **Integrazione ODE con Runge–Kutta 4 (RK4)**
   Dato un campo vettoriale 2D $\mathbf{V}(x, y) = \big(V_x(x,y),\, V_y(x,y)\big)$, una linea di flusso (*streamline*) parametrizzata a passo costante in lunghezza d'arco $s$ soddisfa l'equazione differenziale ordinaria:
   $$\frac{d\mathbf{p}}{ds} = \hat{\mathbf{V}}(\mathbf{p}) = \frac{\mathbf{V}(\mathbf{p})}{\|\mathbf{V}(\mathbf{p})\|}$$
   Integrando con **RK4** a passo $h = \Delta s$:
   $$\mathbf{k}_1 = \hat{\mathbf{V}}(\mathbf{p}_n), \quad \mathbf{k}_2 = \hat{\mathbf{V}}\!\left(\mathbf{p}_n + \frac{h}{2}\mathbf{k}_1\right), \quad \mathbf{k}_3 = \hat{\mathbf{V}}\!\left(\mathbf{p}_n + \frac{h}{2}\mathbf{k}_2\right), \quad \mathbf{k}_4 = \hat{\mathbf{V}}\!\left(\mathbf{p}_n + h\mathbf{k}_3\right)$$
   $$\mathbf{p}_{n+1} = \mathbf{p}_n + \frac{h}{6}\left(\mathbf{k}_1 + 2\mathbf{k}_2 + 2\mathbf{k}_3 + \mathbf{k}_4\right)$$
   L'errore globale è $O(h^4)$ (rispetto al metodo di Eulero $O(h)$ che introduce deriva centrifuga artificiale e "apre" i vortici chiusi in spirali spurie). L'integrazione si arresta al raggiungimento della lunghezza target `lengthMm`, all'uscita dal dominio o in prossimità di punti critici ($\|\mathbf{V}(\mathbf{p})\| < \varepsilon$).

2. **Curl-Noise privo di divergenza (Bridson et al., SIGGRAPH 2007)**
   Se si genera un campo vettoriale 2D usando due rumori indipendenti $(n_1, n_2)$, le linee tendono ad ammassarsi in "pozzi" artificiali dove $\nabla \cdot \mathbf{V} < 0$. Definendo invece il campo come il **rotore 2D di un potenziale scalare liscio** $\psi(x, y)$ (es. Simplex/Perlin noise o fBm):
   $$\mathbf{V}(x, y) = \nabla \times \psi = \left(\frac{\partial \psi}{\partial y},\; -\frac{\partial \psi}{\partial x}\right)$$
   si ottiene identicamente:
   $$\nabla \cdot \mathbf{V} = \frac{\partial^2 \psi}{\partial x \partial y} - \frac{\partial^2 \psi}{\partial y \partial x} \equiv 0$$
   Il flusso è **incomprimibile**: le linee scorrono parallele, formano gorghi organici e si avvolgono attorno agli ostacoli *senza mai collassare in un singolo punto né creare tagli bruschi*.

3. **Campi Fisici Analitici e Composizione Additiva**
   La linearità della somma vettoriale permette di combinare strati fisici come livelli di Photoshop:
   - **Vortice regolare (Rankine / Lamb–Oseen):** $\mathbf{V}_{\text{vort}}(\mathbf{r}) = \frac{\Gamma}{r^2 + r_c^2}(-y,\, x)$;
   - **Dipolo:** $\mathbf{V}_{\text{dip}}(x, y) = \frac{1}{(r^2 + \varepsilon)^2}\big(x^2 - y^2,\, 2xy\big)$ (crea lobi simmetrici a corolla o farfalla);
   - **Vento + Gravità + Fototropismo:** $\mathbf{V}(x,y) = \mathbf{V}_{\text{vento}}(x,y) + \mathbf{g} + k_{\text{luce}}\,\hat{\mathbf{u}}_{\text{luce}}$;
   - **Ostacoli / `headBounds`:** sommando un termine tangenziale/repulsivo vicino alle teste floreali, le linee di flusso scivolano naturalmente attorno ai fiori senza mai attraversarli.

4. **Spaziatura Uniforme Jobard–Lefer (1997)**
   Per riempire un foglio con decine o centinaia di streamlines senza buchi né sovrapposizioni caotiche, l'algoritmo di Jobard & Lefer fissa due soglie: $d_{\text{sep}}$ (distanza di semina per nuove curve) e $d_{\text{test}} \approx 0.5\,d_{\text{sep}}$ (distanza di arresto). Ogni streamline completata propone nuovi *seed* candidati a distanza $d_{\text{sep}}$ lungo le proprie normali destra e sinistra; una griglia spaziale di passo $d_{\text{sep}}$ verifica le collisioni in tempo $O(1)$.

#### 3.2 Intento Creativo Botanico & Calligrafico

- **Botanica & Paesaggio:** insuperabile per **campi d'erba e prati battuti dal vento**, fasci di steli che si inchinano coerentemente nella stessa direzione, chiome filamentose, cortecce, correnti d'acqua e texture di sfondo che accompagnano la composizione floreale.
- **Astratto B&N & Tratteggio:** le streamlines con spaziatura Jobard–Lefer + `curl-flow` generano immediatamente tavole grafiche in bianco e nero di straordinaria eleganza (estetica incisione su rame, *hatching* tonale, pen plotter), soprattutto se accoppiate a modulazione di spessore legata all'intensità $\|\mathbf{V}\|$ o alla vorticità.
- **Calligrafia:** meno adatta a costruire la struttura portante di un glifo leggibile (che richiede vincoli rigidi di metrica e legatura), ma eccellente come **campo di deformazione (`vector-field-warp`)** che inclina, fa vibrare o trascina nel vento una frase già scritta, oppure per *flourishes* atmosferici.

#### 3.3 Trade-off Implementativi

- **Controllo locale vs globale:** è difficile forzare una streamline pura a passare esattamente per un punto target $B$ partendo da $A$ (se non aggiungendo un termine attrattore dipolare, che però altera la curvatura vicino al bersaglio).
- **Costo e densità nodi:** l'output nativo è una polilinea densa a passo `stepMm` (spesso 80–300 punti per linea). Con `fitCubicChainToSamples` viene compressa in pochi segmenti `CubicBezier[]` lisci senza perdere il carattere del flusso.
- **Stabilità:** vicino ai punti singolari ($\|\mathbf{V}\| \to 0$, centri di vortici o selle) la direzione normalizzata può oscillare rapidamente: occorre sempre una soglia di arresto e un raggio di regolarizzazione $r_c > 0$.

---

### 4. Equazioni Parametriche, Polari & Armoniche

È il linguaggio classico della morfologia matematica e delle simmetrie naturali: una sola espressione analitica in $t$ o $\theta$ racchiude intere famiglie di petali, foglie, corolle, volute e nodi armonici.

#### 4.1 Fondamenti Matematici

1. **Forme Parametriche e Polari Generali**
   $$\mathbf{r}(t) = \big(x(t),\, y(t)\big), \qquad \text{oppure in coordinate polari:} \quad x(\theta) = r(\theta)\cos\theta,\;\; y(\theta) = r(\theta)\sin\theta$$
   con curvatura esatta in coordinate polari data da:
   $$\kappa(\theta) = \frac{r(\theta)^2 + 2\,(r'(\theta))^2 - r(\theta)\,r''(\theta)}{\big(r(\theta)^2 + (r'(\theta))^2\big)^{3/2}}$$

2. **Superformula di Johan Gielis (2003, *American Journal of Botany*)**
   Generalizzazione polare delle superellissi di Lamé con 6 parametri $(m, n_1, n_2, n_3, a, b)$:
   $$r(\theta) = \left( \left|\frac{\cos\!\left(\frac{m\theta}{4}\right)}{a}\right|^{n_2} + \left|\frac{\sin\!\left(\frac{m\theta}{4}\right)}{b}\right|^{n_3} \right)^{-1/n_1}$$
   - $m$ controlla la simmetria rotazionale (numero di lobi/petali; se razionale $m = p/q$, genera curve intrecciate su $2\pi q$);
   - $n_1, n_2, n_3$ regolano la concavità/convessità e l'acutezza delle punte ($n_1 < 1$ produce cuspidi affilate a stella/stigma; $n_2 = n_3 > 2$ crea lobi arrotondati; $n_2 \neq n_3$ introduce asimmetria botanica).

3. **Rodonee / Curve a Rosa (Guido Grandi, 1723)**
   $$r(\theta) = a\cos(k\theta) \qquad \text{(o } a\sin(k\theta)\text{)}$$
   Se $k \in \mathbb{N}$ è dispari disegna $k$ petali in $[0, \pi]$; se $k$ è pari disegna $2k$ petali in $[0, 2\pi]$; se $k = p/q$ è razionale irriducibile crea corolle sovrapposte e rosette intrecciate.

4. **Figure di Lissajous**
   $$x(t) = A\sin(a\,t + \delta), \qquad y(t) = B\sin(b\,t)$$
   Governate dal rapporto di frequenze $a:b$ e dallo sfasamento $\delta$. Chiuse quando $a/b \in \mathbb{Q}$, descrivono oscillazioni armoniche accoppiate di estrema purezza visiva.

5. **Epicicli di Fourier (Serie di Fourier Complessa)**
   $$z(t) = x(t) + i\,y(t) = \sum_{k=-N}^{N} c_k\,e^{i k t}, \qquad c_k = |c_k|\,e^{i\phi_k} \in \mathbb{C}$$
   Ogni curva chiusa regolare è decomponibile in una somma di cerchi rotanti. Modulando ampiezze e fasi di poche armoniche (3–7 termini) si sintetizzano contorni organici continui $C^\infty$; troncando la serie di una silhouette scansionata si ottiene un filtro di semplificazione naturale e privo di spigoli.

6. **Spirali Classiche (Archimedea, Logaritmica/Aurea, Fermat)**
   - **Archimedea:** $r(\theta) = a + b\theta$ — passo radiale costante $\Delta r = 2\pi b$ tra spire successive.
   - **Logaritmica / Equiangolare / Aurea:** $r(\theta) = a\,e^{b\theta}$ (spirale aurea per $b = \frac{2\ln\varphi}{\pi} \approx 0.3063$). È l'unica spirale **auto-simile** e a inclinazione costante tra tangente e raggio ($\cot\psi = b$).
   - **Fermat / Vogel (Fillotassi):** $r_n = c\sqrt{n},\;\theta_n = n \cdot \frac{2\pi}{\varphi^2} \approx n \cdot 137.508^\circ$, legge ottimale di impacchettamento di semi e brattee nei capolini.

#### 4.2 Intento Creativo Botanico & Calligrafico

- **Botanica:** miniera inesauribile per **corolle radiali, calici, sezioni di fusti, sagome di foglie e boccioli a spirale** (felci in schiusura = spirale logaritmica; margherite/cosmee/anemoni = Gielis + rodonee; capolini = Vogel/Fermat).
- **Calligrafia & Ornamento:** le figure di Lissajous, le spirali logaritmiche e gli epicicli a poche armoniche generano **svolazzi rinascimentali (*flourishes* e *cadels*)**, spirali terminali e motivi geometrici continui a linea singola (*single-line drawing*).
- **Limite estetico:** prese "pure", le formule armoniche tradiscono subito una simmetria matematica troppo perfetta. In `inamorom/hand` diventano vive quando si rompono leggermente con **variazione parametrica** (`instance-variation`), **tropismo** o **wobble in spazio di curvatura** (`wobble.ts`).

#### 4.3 Trade-off Implementativi

- **Campionamento e velocità parametrica:** in molte curve polari/parametriche $\|\mathbf{r}'(t)\|$ varia enormemente (per es. vicino all'origine nelle rodonee o sulle punte acute di Gielis). Un campionamento uniforme in $t$ rischia di smussare le punte: occorre campionare fitto (o adattivo sulla curvatura) prima di costruire la LUT in lunghezza d'arco e il fitting cubico.
- **Cuspidi e derivate singolari:** nella Superformula, quando $n_2 < 1$ o $n_3 < 1$ (o $n_1$ molto piccolo), compaiono cuspidi esatte in cui la tangente salta ($G^0$): il fitter deve riconoscere i cambi bruschi di angolo e spezzare il segmento invece di forzare un raccordo $G^1$ che genererebbe anelli indesiderati.
- **Compatibilità:** altissima una volta convertite in `CubicBezier[]` (pochi segmenti bastano per approssimare una spirale aurea o una rosa entro $0.05\,\text{mm}$).

---

### 5. Curve Pythagorean-Hodograph (PH — Rida T. Farouki)

È la famiglia più sofisticata dal punto di vista algebrico, spesso sconosciuta fuori dal mondo CAD/CAM e tipografico avanzato, ma **progettata specificamente per risolvere i due grandi incubi delle curve di Bézier**: la lunghezza d'arco e le curve parallele (offset / espansione di tratto).

#### 5.1 Fondamenti Matematici

Una curva polinomiale piana $\mathbf{r}(t) = (x(t), y(t))$ si dice **Pythagorean-Hodograph (PH)** (Farouki & Sakkalis, 1990) se le componenti della sua derivata prima (l'*odografo*) soddisfano una terna pitagorica polinomiale:
$$x'(t)^2 + y'(t)^2 = \sigma(t)^2$$
per un qualche polinomio reale $\sigma(t)$. La costruzione più elegante usa l'**elevamento al quadrato nel piano complesso** (Farouki, 1994): scelto un polinomio complesso $w(t) = u(t) + i\,v(t)$ di grado $k$, si pone:
$$\mathbf{r}'(t) = w(t)^2 = \big(u(t)^2 - v(t)^2\big) + i\,\big(2\,u(t)\,v(t)\big)$$
Allora il modulo della velocità parametrica è **esattamente un polinomio** privo di radici quadrate:
$$\|\mathbf{r}'(t)\| = \sigma(t) = u(t)^2 + v(t)^2$$
Integrando $\mathbf{r}'(t)$ si ottiene una curva polinomiale di grado dispari $n = 2k + 1$:
- $k = 1 \implies$ **PH Cubica** (grado 3, geometricamente sempre un arco di cubica di Tschirnhausen; priva di flessi);
- $k = 2 \implies$ **PH Quintica** (grado 5, interpola qualsiasi dato di Hermite $C^1/G^1$ con punti di flesso; tra i 4 rami algebrici della radice quadrata complessa si seleziona quello a minima energia elastica).

Da $\sigma(t) = u(t)^2 + v(t)^2$ discendono **tre proprietà matematiche straordinarie**:
1. **Lunghezza d'arco in forma chiusa polinomiale:**
   $$s(t) = \int_0^t \big(u(\tau)^2 + v(\tau)^2\big)\,d\tau$$
   è un polinomio esatto! Nessuna quadratura numerica necessaria per conoscere la lunghezza totale $L = s(1)$ o di qualsiasi sotto-arco.
2. **Curvatura razionale esatta e rilevazione algebrica delle cuspidi di offset:**
   $$\kappa(t) = \frac{2\big(u(t)\,v'(t) - u'(t)\,v(t)\big)}{\big(u(t)^2 + v(t)^2\big)^2}$$
3. **Curve Offset (parallele) Razionali ESATTE:**
   Poiché la normale unitaria $\mathbf{n}(t) = \frac{1}{\sigma(t)}(-y'(t), x'(t))$ è **razionale**, la curva parallela a distanza $d$ (es. il bordo destro o sinistro di un tratto a penna di larghezza $2d$):
   $$\mathbf{r}_d(t) = \mathbf{r}(t) + d\,\mathbf{n}(t)$$
   è **esattamente una curva razionale (NURBS)** di grado $2n - 1$, senza nessuna approssimazione! Al contrario, l'offset di una Bézier cubica generica non è *mai* rappresentabile esattamente né come Bézier polinomiale né come NURBS.

#### 5.2 Intento Creativo Botanico & Calligrafico

- **Tipografia, Espansione di Tratto e Font `.otf`:** è il territorio d'elezione delle PH. Quando espandi una spina calligrafica con una punta rotonda o un pennino, ogni curva PH fornisce bordi di offset algebricamente esatti e permette di individuare *in anticipo* i punti critici dove $|d \cdot \kappa(t)| = 1$ (dove il bordo interno collasserebbe in un cappio o *fold clamp*), ripulendoli con precisione chirurgica.
- **Calligrafia fluida e Plotter / CNC:** la lunghezza d'arco polinomiale rende immediato il controllo della velocità reale della penna ($v(s)$ costante o profilo cinematico Sigma-Lognormal), evitando tremolii di campionamento su plotter fisici o animazioni di scrittura.
- **Botanica:** le PH quintiche producono archi e S-curve di grande eleganza ed energia di flessione bassissima (molto vicini alle elastica e alle spirali di Eulero), ideali per steli puliti a spessore variabile.

#### 5.3 Trade-off Implementativi

- **Grado più alto (Quintiche vs Cubiche):** le PH cubiche sono troppo vincolate per il disegno libero (non ammettono punti di flesso e hanno curvatura simmetrica rispetto al vertice). Le PH quintiche sono flessibilissime, ma hanno grado 5: per esportarle in SVG o `.otf` CFF (che accettano al massimo cubiche) vanno convertite mediante suddivisione / riduzione di grado in 2–4 `CubicBezier[]`.
- **Complessità di formulazione:** il design diretto tramite i polinomi complessi $u(t), v(t)$ non è intuitivo per un artista; bisogna sempre esporre un'interfaccia di alto livello (es. interpolazione Hermite di posizione + tangenti di partenza/arrivo, o preset di forma) e nascondere l'algebra di Farouki sotto il cofano.

---

### 6. Curve Fisiche & Minimizzazione d'Energia

In questa famiglia la forma della curva **non viene disegnata, ma emerge dall'equilibrio fisico** di una lamina flessibile, di un filo appeso o di un gambo vegetale soggetto al proprio peso e al peso del fiore in cima.

#### 6.1 Fondamenti Matematici

1. **Elastica di Bernoulli / Eulero (1691 / 1744)**
   Minimizza l'**energia elastica di flessione** (*bending energy*) di una bacchetta sottile inestensibile di lunghezza $L$ vincolata in posizione e tangente agli estremi:
   $$E_{\text{bend}}[\gamma] = \int_0^L \kappa(s)^2\,ds$$
   La condizione di stazionarietà di Eulero–Lagrange conduce all'equazione del pendolo non-lineare:
   $$\kappa''(s) + \frac{1}{2}\,\kappa(s)^3 = \lambda\,\kappa(s)$$
   le cui soluzioni esatte sono espresse tramite **funzioni ellittiche di Jacobi**. È la curva fisica formata dalle stecche di legno flessibile (*splines*) storicamente usate nella cantieristica navale e nel disegno aeronautico.

2. **Minimum Variation Curve (MVC — Moreton & Séquin, SIGGRAPH 1992)**
   Poiché l'elastica pura non è *estensionale* e tende talvolta a "gonfiarsi" in grandi archi per ridurre la curvatura media, in computer grafica e nel fairing estetico si minimizza spesso l'**energia di variazione di curvatura**:
   $$E_{\text{MVC}}[\gamma] = \int_0^L \big(\kappa'(s)\big)^2\,ds$$
   Una sua versione discreta è già attiva nel cuore di `inamorom/hand` dentro [`connectSocketsFair`](file:///home/antigravity/inamorom/hand/src/core/socket.ts#L107-L206), che ottimizza le lunghezze delle maniglie cubiche tramite ricerca *Golden-section* preservando i vincoli $G^1/G^2$ ai giunti.

3. **Catenarie Generalizzate e Trave Elastica Pesante (*Heavy Elastica* per Gambi Pendenti)**
   Una fune priva di rigidezza flessionale minimizza l'energia gravitazionale $\int_0^L \mu g\,y(s)\,ds$, generando la **catenaria** $y(x) = a\cosh(x/a)$.
   Uno **stelo botanico reale** possiede però sia rigidezza flessionale $B(s) = E\,I(s)$ (spesso decrescente dalla base robusta al collo sottile, es. $I(s) \propto r(s)^4$!), sia massa distribuita $\mu(s)$ lungo lo stelo, sia un peso concentrato $W_{\text{fiore}}$ in cima ($s = L$). Nel sistema destrogiro di `inamorom/hand` (`+x` destra, `+y` su, angolo $\theta(s)$ rispetto a `+x`, verticale $=\pi/2$), l'energia potenziale totale è:
   $$\mathcal{E}[\theta] = \int_0^L \left[\frac{1}{2}\,B(s)\,(\theta'(s))^2 + M_{\text{load}}(s)\,\sin\theta(s)\right] ds, \qquad M_{\text{load}}(s) = W_{\text{fiore}} + \int_s^L \mu(\tau)\,g\,d\tau$$
   L'equazione di Eulero–Lagrange è il problema ai limiti (BVP):
   $$\frac{d}{ds}\!\big(B(s)\,\theta'(s)\big) = M_{\text{load}}(s)\,\cos\theta(s)$$
   con base incastrata nel terreno ($\theta(0) = \theta_{\text{radice}}$) e punta libera a momento nullo ($B(L)\,\theta'(L) = 0 \implies \kappa(L) = 0$).

#### 6.2 Intento Creativo Botanico & Calligrafico

- **Botanica autentica (Gambi pendenti, campanule, spighe, rami di salice):** la *Heavy Elastica* rastremata cattura l'essenza meccanica della botanica reale. Poiché la rigidezza $I(s) \propto r(s)^4$ cala drasticamente con la quarta potenza del raggio, lo stelo parte quasi dritto e fiero dal suolo, poi si piega in modo dolce e asimmetrico sotto il peso della corolla fino a terminare a curvatura nulla sul ricettacolo del fiore. È una grazia che una semplice parabola o una Bézier simmetrica non riescono quasi mai a replicare.
- **Calligrafia & Raccordi Fair:** l'elastica e la MVC rappresentano lo standard aureo per i **ponti di collegamento (*ligatures* / `connectSocketsFair`)** tra lettere corsive e tra moduli astratti, garantendo che la penna non compia mai brusche accelerazioni laterali.

#### 6.3 Trade-off Implementativi

- **Risoluzione BVP / Ottimizzazione iterativa:** a differenza di un integrale in avanti, risolvere un'elastica vincolata ad entrambi gli estremi o una *Heavy Elastica* richiede un metodo di *shooting* (es. RK4 + bisezione/Newton sulla curvatura iniziale $\kappa(0)$ affinché $\kappa(L) = 0$) oppure una discesa del gradiente discreta su una polilinea di $N$ nodi.
- **Biforcazioni (Instabilità di Eulero / Buckling):** uno stelo perfettamente verticale ($\theta_0 = \pi/2$) ha una soluzione simmetrica instabile e due soluzioni simmetriche pendenti a destra/sinistra; in pratica basta introdurre un piccolo angolo di innesco (`droopSeedDeg` o vento laterale) per rendere la soluzione unica, deterministica e velocissima da convergere (5–10 iterazioni di *shooting*).
- **Esportazione:** la curva di equilibrio campionata in $s$ viene tradotta in pochissimi segmenti `CubicBezier[]` (2–5 segmenti per stelo) con errore impercettibile.

---

### 7. Grammatiche Ricorsive & Crescita Differenziale

Tutte le famiglie precedenti modellano principalmente *singole curve* (o flussi paralleli). Questa famiglia modella **sistemi viventi che crescono, si ramificano, competono per lo spazio e si increspano**: topologia e geometria emergono insieme nel tempo.

#### 7.1 Fondamenti Matematici

1. **L-Systems (Aristid Lindenmayer 1968; Przemysław Prusinkiewicz 1990)**
   Una grammatica di riscrittura parallela $G = (V, \omega, P)$ composta da un alfabeto $V$, un assioma iniziale $\omega$ e regole di produzione $P$:
   - **D0L / Stocastici:** riscrittura simultanea di tutti i simboli ad ogni generazione $k$ (con probabilità pesate per evitare alberi clonati);
   - **Parametrici e *Context-Sensitive* (2L):** simboli dotati di stato continuo `F(len, width)` e regole sensibili ai vicini `A < B > C -> ...` (simulano la propagazione di ormoni vegetali come l'auxina lungo il fusto);
   - **Interpretazione Turtle Graphics con pila `[ ... ]`:** `F` avanza tracciando, `+`/`-` ruota, `[` salva lo stato corrente `(pos, angle, width)` (l'esatto analogo discreto dei nostri `SocketFrame`!), `]` ripristina lo stato per aprire un nuovo ramo. Un vettore di **tropismo** $\mathbf{T}$ può ruotare progressivamente la tartaruga a ogni passo verso luce o gravità.

2. **Space Colonization Algorithm (Runions et al., SIGGRAPH 2005 / 2007)**
   Modella la crescita di **venature fogliari** e **chiome arboree** guidata da una distribuzione di punti attrattori $A = \{\mathbf{a}_j\}$ (sorgenti di auxina nella lamina della foglia o luce nello spazio):
   - Ogni attrattore $\mathbf{a}_j$ viene associato al nodo del grafo più vicino $\mathbf{v}_i$ entro un raggio di influenza $D_i$;
   - Ogni nodo $\mathbf{v}_i$ che possiede almeno un attrattore nel suo insieme $S(i)$ genera un nuovo nodo figlio a distanza $D$ lungo la media normalizzata dei vettori verso gli attrattori:
     $$\mathbf{v}_{\text{new}} = \mathbf{v}_i + D\,\frac{\sum_{\mathbf{a} \in S(i)} \frac{\mathbf{a} - \mathbf{v}_i}{\|\mathbf{a} - \mathbf{v}_i\|}}{\left\|\sum_{\mathbf{a} \in S(i)} \frac{\mathbf{a} - \mathbf{v}_i}{\|\mathbf{a} - \mathbf{v}_i\|}\right\|}$$
   - Gli attrattori entro un raggio di uccisione $D_k$ vengono rimossi (per rami ad albero aperto), oppure mantenuti finché più venature vi convergono (per generare **venature reticolate chiuse / anastomosi**).
   - Lo spessore idraulico risale dalle punte alla radice con la **legge di Murray / regola di Leonardo da Vinci**: $r_{\text{padre}}^p = \sum_c r_c^p$ (con $p \in [2, 3]$).

3. **Differential Growth (Crescita Differenziale)**
   Una catena di nodi $\{\mathbf{p}_0, \dots, \mathbf{p}_{N-1}\}$ (aperta o chiusa) evolve ad ogni passo $\Delta t$ sotto tre regole locali:
   - **Attrazione elastica** tra vicini $\mathbf{p}_{i-1}, \mathbf{p}_{i+1}$ (mantiene la continuità della membrana);
   - **Repulsione spaziale** tra tutti i nodi entro un raggio $R_{\text{rep}}$ (impedisce l'auto-intersezione, accelerata tramite quadtree o griglia hash);
   - **Suddivisione adattiva:** quando $\|\mathbf{p}_{i+1} - \mathbf{p}_i\| > l_{\max}$ (o dove la concentrazione di "nutrienti" / luce è più alta) si inserisce un nuovo nodo a metà spigolo.
   Il risultato è un'instabilità elastica geometrica (*buckling* del perimetro) che crea pieghe, lobi e arricciature frattali completamente prive di auto-intersezioni.

#### 7.2 Intento Creativo Botanico & Calligrafico

- **Botanica strutturale:**
  - **L-Systems** per architetture di **infiorescenze** (racemi, pannocchie, ombrelle, cime), **felci**, ramificazioni simpodiali/monopodiali;
  - **Space Colonization** per **venature di foglie realistiche** (che riempiono perfettamente qualsiasi sagoma generata da Hobby o Gielis!) e chiome che evitano spontaneamente le sovrapposizioni;
  - **Differential Growth** per **bordi di petali increspati** (papaveri, garofani, orchidee), foglie arricciate, licheni e coralli organici.
- **Calligrafia:** gli L-Systems parametrici ispirano la composizione gerarchica di glifi e fregi ornamentali modulari; la crescita differenziale può produrre cornici organiche o lettere "viventi/vegetali" sperimentali, ma è ovviamente lontana dalla leggibilità di un corsivo funzionale.

#### 7.3 Trade-off Implementativi

- **Esplosione di vertici e rami:** gli L-Systems crescono esponenzialmente con il numero di iterazioni; la crescita differenziale può produrre migliaia di nodi in pochi secondi. Per restare compatibili con i motori vettoriali e soprattutto con il budget di nodi di un font `.otf`, occorre sempre una fase di **estrazione di catene massimali** (raggruppare gli spigoli in rami continui), **semplificazione** (Ramer–Douglas–Peucker o Visvalingam–Whyatt) e **fitting cubico** (`fitCubicChainToSamples`).
- **Determinismo e Controllo Artistico:** senza un PRNG con seme fisso (`mulberry32` in [prng.ts](file:///home/antigravity/inamorom/hand/src/core/prng.ts)) e limiti espliciti sul numero di iterazioni/nodi, i sistemi emergenti sono difficili da replicare e "addomesticare" in un layout preciso.
- **Mappatura multi-tratto:** a differenza delle Famiglie 1–6 (che generano una singola spina), L-Systems e Space Colonization generano un **grafo o albero di tratti** (`Stroke[]`) con ordini di tracciatura e spessori gerarchici — perfettamente compatibili con la filosofia `composeModuleChain` e `NodeBehaviorRegistry` di `inamorom/hand`.

---

### 8. Curve Implicite & Isolinee ($F(x,y) = 0$, SDF 2D & Marching Squares)

Invece di descrivere *come si muove una penna*, qui si descrive **una mappa altimetrica sul foglio** $F(x, y)$: le curve sono le "linee di costa" a quota zero ($F = 0$) o le curve di livello topografiche ($F = c_k$).

#### 8.1 Fondamenti Matematici

1. **Equazione Implicita e Geometria Differenziale del Livello Zero**
   $$\mathcal{C} = \big\{(x, y) \in \mathbb{R}^2 \mid F(x, y) = 0\big\}$$
   Ovunque $\nabla F \neq \mathbf{0}$, la normale unitaria e la curvatura della curva di livello si ottengono direttamente dalle derivate parziali del campo:
   $$\mathbf{n} = \frac{\nabla F}{\|\nabla F\|}, \qquad \kappa = \nabla \cdot \left(\frac{\nabla F}{\|\nabla F\|}\right) = \frac{F_{xx} F_y^2 - 2 F_{xy} F_x F_y + F_{yy} F_x^2}{\left(F_x^2 + F_y^2\right)^{3/2}}$$
   *(con segno positivo per anelli esterni percorsi in senso antiorario attorno all'interno $F < 0$).*

2. **Signed Distance Fields 2D (SDF — Inigo Quilez)**
   Un campo implicito si dice SDF quando soddisfa l'equazione iconale $\|\nabla F\| = 1$ quasi ovunque: $|F(x, y)|$ misura la **distanza euclidea esatta in millimetri** dal bordo ($F < 0$ dentro, $F > 0$ fuori). Le SDF offrono un'algebra geometrica potentissima:
   - **Booleane esatte:** unione $\min(F_1, F_2)$, intersezione $\max(F_1, F_2)$, sottrazione $\max(F_1, -F_2)$;
   - **Fusioni morbide (*Smooth Minimum* `smin` / Metaballs):**
     $$\text{smin}_k(a, b) = \min(a, b) - \frac{\max(k - |a - b|,\, 0)^2}{4k}$$
     fonde due forme con un raccordo tangente continuo di raggio $k$ mm;
   - **Offset / Erosione / Dilatazione gratuiti:** $F_d(x, y) = F(x, y) - d = 0$ produce l'offset esatto a distanza $d$ **senza mai generare auto-intersezioni o cappi**, gestendo automaticamente le fusioni e gli spacchi topologici!
   - **Domain Warping:** valutare $F\big(\mathbf{p} + \mathbf{w}(\mathbf{p})\big)$ con un campo di rumore liscio $\mathbf{w}$ deforma organicamente l'intero contorno.

3. **Estrazione Vettoriale: Marching Squares**
   Per trasformare il campo scalare $F(x, y)$ in contorni vettoriali chiusi:
   - Si campiona $F$ su una griglia $n_x \times n_y$;
   - I segni ai 4 vertici di ogni cella definiscono $2^4 = 16$ configurazioni topologiche;
   - I punti di attraversamento $F = 0$ lungo gli spigoli si trovano per interpolazione lineare;
   - I due casi ambigui a sella (vertici opposti dello stesso segno) si disambiguano valutando il segno della media al centro cella (*center-average saddle disambiguation*);
   - Gli spigoli estratti vengono concatenati per chiave topologica in anelli chiusi orientati (CCW esterni, CW buchi interni) e semplificati (RDP + eventuale fitting cubico).
   *(Questa esatta pipeline è già implementata in `inamorom/hand` dentro [`extractMarchingSquaresLoops`](file:///home/antigravity/inamorom/hand/src/pen/strategies/hybridGrain.ts#L93-L250) per fondere il bordo dell'inchiostro con la rugosità della carta!)*

#### 8.2 Intento Creativo Botanico & Calligrafico

- **Fusioni organiche, macchie d'inchiostro e grana carta:** insuperabile quando due forme devono *fondersi fluidamente* come gocce d'inchiostro su carta bagnata, buchi lasciati dalla trama fibrosa nel tratto a pastello/carboncino (`s6-hybrid-grain`), o petali carnosi e rizomi che si innestano con giunti morbidi (`smin`).
- **Isolinee & Composizioni Topografiche:** estraendo una famiglia di livelli $F(x, y) = c_1, c_2, \dots, c_m$ si ottengono onde concentriche, anelli di crescita del legno, impronte digitali botaniche e sfondi astratti ipnotici in bianco e nero.
- **Limiti per la calligrafia tradizionale:** le curve implicite descrivono *aree e contorni chiusi*, non un tratto singolo aperto con un inizio, una direzione di scorrimento della penna e un ordine temporale. Non si prestano quindi alla spina di una lettera corsiva scritta in un gesto, ma eccellono come **contorno finale espanso o maschera di texture**.

#### 8.3 Trade-off Implementativi

- **Risoluzione griglia vs angoli acuti:** Marching Squares standard tende a smussare gli spigoli vivi (come punte affilate di foglie o grazie tipografiche) se la cella è troppo larga; serve o una griglia ad alta risoluzione (costo $O(n_x n_y)$) oppure estensioni come *Dual Contouring* che usano il gradiente $\nabla F$.
- **Assenza di cinematica nativa:** gli anelli estratti sono chiusi e privi di parametrizzazione del gesto; per applicarvi una penna sensibile alla velocità/pressione occorre scegliere un punto di cucitura e ricostruire i `SpineSample[]` lungo il perimetro.
- **Budget nodi `.otf`:** Marching Squares grezzo produce centinaia di micro-segmenti; è obbligatorio far seguire semplificazione controllata (`simplifyClosedRing` / RDP) e fitting `CubicBezier[]` (con orientamento rigoroso CCW esterno / CW buchi interni, come richiesto dal contratto di [types.ts](file:///home/antigravity/inamorom/hand/src/core/types.ts#L6-L8)).

---

## Quadro Comparativo Completo delle 8 Famiglie

| Famiglia | Tipo di Controllo | Continuità Naturale | Idoneità Botanica | Idoneità Calligrafica / Corsiva | Compatibilità Offset / Penne / `.otf` CFF | Note Chiave per `inamorom/hand` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1a. Bézier Cubiche** | Punti + 2 maniglie esplicite | $G^0$–$G^1$ nativa; $G^2/C^2$ su vincolo | ★★★☆☆ (manuale) | ★★★★☆ (editing fine glifi) | **★★★★★** (nativa SVG / `.otf` CFF; offset approssimato) | Formato universale di scambio (`CubicBezier[]`) |
| **1b. Hobby Splines** | Punti + direzioni, *tension*, *curl* | **$G^2$** (mock curvature) | **★★★★★** (steli, foglie, boccioli) | **★★★★★** (nata per MetaFont!) | **★★★★★** (output diretto `CubicBezier[]`) | Miglior generatore "a punti" per flusso organico |
| **1c. Catmull–Rom Centripeta** | Solo punti di passaggio ($\alpha=0.5$) | **$C^1$** (no cappi/cuspidi) | ★★★★☆ (schizzi, tracciati) | ★★★☆☆ (leggeri salti di $\kappa$) | **★★★★★** (conversione diretta in `CubicBezier[]`) | Sicurissima su punti irregolari o campionati da stilo |
| **1d. B-Spline & NURBS** | Gabbia di controllo + pesi $w_i$ | **$C^2$** (cubiche) | ★★★★☆ (spine fluide, coniche) | ★★★★☆ (archi circolari esatti) | ★★★☆☆ (B-spline esatta; NURBS richiede fit per `.otf`, nativa Rhino) | Ponte perfetto verso Rhino 9 / Grasshopper |
| **2. Cesàro $\kappa(s)$ & Curve Estetiche** | Leggi di curvatura (Clotoide, LAC, TAC, Catenaria) | **$G^2 / G^3 / C^\infty$** | **★★★★★** (steli a S, petali puri, volute) | **★★★★★** (controllo totale flessi e gesto) | **★★★★☆** ($s$ esatta; Euler eccellente per stroke expansion; fit cubico per `.otf`) | Controllo percettivo supremo; richiede RK4 + eventuale *shooting* |
| **3. Campi Vettoriali & Streamlines** | Campi $(V_x,V_y)$, Curl-Noise, forze fisiche | $C^1\text{--}C^\infty$ (dipende dal campo) | **★★★★★** (prati, vento, fasci, texture) | ★★☆☆☆ (ottima come warp/sfondo, non per glifi) | ★★★☆☆ (polilinee RK4 $\to$ fit cubico; attenzione a singolarità) | Jobard–Lefer + Curl-Noise ideali per tavole B&N e plotter |
| **4. Parametriche, Polari & Armoniche** | Formule $(x(t),y(t))$, Gielis, Rose, Fourier, Spirali | $C^\infty$ (salvo cuspidi $G^0$ volute) | **★★★★★** (corolle, foglie, spirali auree) | ★★★★☆ (*flourishes*, volute, fregi) | ★★★★☆ (richiede campionamento adattivo su cuspidi + fit cubico) | Unica formula = intere specie floreali; da "sporcare" con wobble |
| **5. Pythagorean-Hodograph (PH)** | Polinomi complessi $w(t)^2$ / Hermite $G^1$ | **$C^1/G^2$** (quintiche) | ★★★★☆ (archi e S-curve pulite) | **★★★★★** (tipografia, velocità esatta) | **★★★★★+** (**offset razionali esatti** e lunghezza d'arco polinomiale!) | Regina per espansione tratto e controllo cuspide; quintiche $\to$ cubiche per `.otf` |
| **6. Fisiche & Min. Energia** | Rigidezza $EI(s)$, peso $W$, vincoli agli estremi | **$G^2 / C^2$** | **★★★★★** (gambi pendenti, campanule, spighe) | **★★★★★** (ponti MVC `connectSocketsFair`) | ★★★★☆ (equilibrio campionato $\to$ pochissime `CubicBezier[]`) | *Heavy Elastica* rastremata = realismo meccanico imbattibile |
| **7. Grammatiche & Crescita Diff.** | Regole L-System, attrattori, molle/repulsione | $G^0/G^1$ (discreta $\to$ smussata) | **★★★★★** (venature, alberi, petali arricciati) | ★☆☆☆☆ (sperimentale / fregi) | ★★☆☆☆ (molti rami/nodi: serve semplificazione + fit prima di `.otf`) | Genera strutture multi-tratto (`Stroke[]`) e topologie organiche |
| **8. Implicite, SDF 2D & Marching Squares** | Campo scalare $F(x,y)=0$, booleane, `smin` | $C^\infty$ sul campo; poligonale estratta | ★★★★☆ (fusioni, isolinee, grana carta) | ★★☆☆☆ (contorni/macchie, non spina aperta) | ★★★★☆ (**offset esenti da cappi**; già usata in `hybridGrain.ts`; fit per `.otf`) | Unica famiglia con topologia libera (fusioni e buchi automatici) |

> [!TIP]
> **Guida Rapida alla Scelta Creativa (per Gio):**
> - *Vuoi disegnare uno stelo a S o un glifo corsivo elegante da pochi punti?* $\to$ **Hobby Spline** (Fam. 1) o **Cesàro Clotoide / LAC / TAC** (Fam. 2).
> - *Vuoi uno stelo che si piega realisticamente sotto il peso di una campanula?* $\to$ **Heavy Elastica** (Fam. 6) oppure **Cesàro + `tropism-vector`**.
> - *Vuoi una corolla radiale, un petalo simmetrico o una felce a spirale?* $\to$ **Superformula di Gielis / Rodonee / Spirale Aurea** (Fam. 4).
> - *Vuoi un prato al vento, una trama incisa o un campo astratto B&N?* $\to$ **Curl-Noise + Streamlines Jobard–Lefer** (Fam. 3).
> - *Vuoi venature di foglie reali o bordi di petali increspati?* $\to$ **Space Colonization / Differential Growth** (Fam. 7).
> - *Vuoi la massima perfezione nell'espansione del tratto tipografico o raccordi a energia minima?* $\to$ **Pythagorean-Hodograph** (Fam. 5) + **Euler Stroke Expansion** (Fam. 2) + **`connectSocketsFair`** (Fam. 6).
> - *Vuoi fondere macchie d'inchiostro, buchi di carta o curve topografiche?* $\to$ **SDF 2D + Marching Squares** (Fam. 8).

---

## Libri, Paper e Video Consigliati (Riferimenti Pratici)

La selezione seguente bilancia **intuizione visiva immediata** (video e guide interattive) e **riferimenti definitivi** per ogni famiglia affrontata.

### 1. Video & Guide Interattive (Punto di Partenza Consigliato)
1. **Freya Holmér — *The Beauty of Bézier Curves* (SoME1, 2021)** & ***The Continuity of Splines* (SoME2, 2022)**
   - **Perché guardarli:** sono la migliore spiegazione visiva mai prodotta su De Casteljau, funzioni di base, curvatura, cerchio osculatore, parametrizzazione in lunghezza d'arco e differenza tra continuità $C^n$ e $G^n$ (Bézier, Hermite, Catmull–Rom centripeta, B-spline).
   - **Collegamento diretto:** costituiscono il vocabolario visivo condiviso in [curve-theory.md](file:///home/antigravity/inamorom/hand/docs/references/curve-theory.md).
2. **Pomax — *A Primer on Bézier Curves*** (`pomax.github.io/bezierinfo`, gratuito)
   - **Perché consultarlo:** manuale web interattivo dove ogni formula (derivate, curvature, bounding box esatte, offset, fitting, Catmull–Rom) è accompagnata da diagrammi trascinabili e codice pulito.
3. **Inigo Quilez — *2D Distance Functions*** (`iquilezles.org/articles/distfunctions2d/`, gratuito)
   - **Perché consultarlo:** la bibbia pratica delle **SDF 2D** (Famiglia 8), formule `smin` e operazioni booleane lisce pronte all'uso.

### 2. Libri Fondamentali
4. **Gerald Farin — *Curves and Surfaces for CAGD: A Practical Guide*** *(5ª ed., Morgan Kaufmann, 2002)*
   - **Livello:** universitario accessibile, ricco di figure geometriche.
   - **Perché leggerlo:** è il testo più chiaro e autorevole sulla **Famiglia 1** (Bézier, algoritmo di De Casteljau, B-spline, NURBS razionali e coniche, condizioni di continuità geometrica $G^1/G^2$, *fairing* e pettine di curvatura).
5. **Rida T. Farouki — *Pythagorean-Hodograph Curves: Algebra and Geometry Inseparable*** *(Springer, 2008)*
   - **Livello:** matematico avanzato (algebra complessa e quaternioni), ma strutturato con estrema limpidezza.
   - **Perché leggerlo:** l'opera definitiva sulla **Famiglia 5**: dimostra la costruzione complessa $w(t)^2$, la lunghezza d'arco polinomiale, gli offset razionali esatti, l'interpolazione Hermite $C^1$ quintica e il rilevamento delle cuspidi di offset.
6. **Przemysław Prusinkiewicz & Aristid Lindenmayer — *The Algorithmic Beauty of Plants*** *(Springer, 1990 — PDF gratuito su `algorithmicbotany.org`)*
   - **Livello:** accessibile a designer e artisti, visivamente splendido.
   - **Perché leggerlo:** il testo sacro della **Famiglia 7** e della botanica algoritmica: L-Systems parametrici e stocastici, interpretazione tartaruga, tropismo, phyllotaxis di Vogel, modelli di infiorescenze (racemi, ombrelle, cime) e crescita di foglie e petali.
7. **Donald E. Knuth — *The METAFONTbook*** *(Addison-Wesley, 1986)* & **John D. Hobby — *A User's Manual for MetaPost*** *(PDF gratuito)*
   - **Perché leggerli:** spiegano la filosofia dichiarativa della tipografia parametrica (punti, direzioni, penne ellittiche, tension e curl) da cui discendono le spline di Hobby in `inamorom/hand`.

### 3. Paper Chiave (Ricerca SOTA e Applicazioni Dirette)
8. **Raph Levien — *From Spiral to Spline: Optimal Techniques in Interactive Curve Design*** *(PhD Thesis, UC Berkeley, 2009, `levien.com/phd/thesis.pdf`)* **e** **Raph Levien & Arman Uguray — *GPU-friendly Stroke Expansion*** *(2024; insieme alla serie di saggi di Levien 2021–2024 su Euler Spirals e parallel curves su `raphlinus.github.io`)*
   - **Perché leggerli:** la tesi del 2009 è il riferimento supremo per capire *perché* alcune curve appaiono armoniose all'occhio umano (confronto rigoroso tra Elastica, Spirali di Eulero, Hobby, Spiro ed estensionalità). Il paper **2024 su GPU-friendly Stroke Expansion** mostra come gli archi di Eulero rivoluzionino l'offset e l'espansione di tratti complessi — esattamente l'ispirazione della Proposta A in [engineProposals.ts](file:///home/antigravity/inamorom/hand/src/pen/engineProposals.ts).
9. **Norimasa Yoshida & Takafumi Saito — *Interactive Aesthetic Curve Segments*** *(The Visual Computer, 2006)* & **Kenjiro T. Miura — *A General Equation of Aesthetic Curves and Its Self-Affinity*** *(CAD & Applications, 2006)*
   - **Perché leggerli:** introducono le **Log-Aesthetic Curves (LAC)** e il *Logarithmic Curvature Graph* (Famiglia 2), mostrando come un singolo parametro $\alpha$ governi l'intera gamma da clotoide a spirale logaritmica.
10. **Cem Yuksel, Scott Schaefer & John Keyser — *Parameterization and Applications of Catmull–Rom Curves*** *(CAD, 2011)* & **Cem Yuksel — *A Class of $C^2$ Interpolating Splines*** *(ACM TOG / SIGGRAPH 2020)*
    - **Perché leggerli:** dimostrano la superiorità della Catmull–Rom centripeta ($\alpha=0.5$) e presentano spline locali $C^2$ prive di auto-intersezioni.
11. **Robert Bridson, Jim Hourihan & Marcus Nordenstam — *Curl-Noise for Procedural Fluid Flow*** *(ACM SIGGRAPH, 2007)* & **Bruno Jobard & Wilfrid Lefer — *Creating Evenly-Spaced Streamlines of Arbitrary Density*** *(Eurographics ViSC, 1997)*
    - **Perché leggerli:** le due colonne portanti della **Famiglia 3**: campi privi di divergenza + spaziatura uniforme elegante per incisioni, prati e flussi grafici.
12. **Johan Gielis — *A Generic Geometric Transformation That Unifies a Wide Range of Natural and Abstract Shapes*** *(American Journal of Botany, 2003)*
    - **Perché leggerlo:** l'articolo originale della **Superformula** (Famiglia 4), con decine di esempi botanici reali (sezioni di fusti, foglie, fiori).
13. **Adam Runions et al. — *Modeling and Visualization of Leaf Venation Patterns*** *(SIGGRAPH 2005)* & ***Modeling Trees with a Space Colonization Algorithm*** *(Eurographics NPH, 2007)*
    - **Perché leggerli:** l'algoritmo completo di **Space Colonization** (Famiglia 7) per venature aperte/reticolate e chiome.
14. **Daniel Berio — *AutoGraff: Interactive Stylization of Calligraphic and Graffiti Lettering*** *(PhD Thesis, Goldsmiths, 2021)*
    - **Perché leggerlo:** collega la geometria della spina al modello motorio **Sigma-Lognormal di Plamondon** già usato in [dynamics.ts](file:///home/antigravity/inamorom/hand/src/pen/dynamics.ts) per simulare velocità, pressione e *dwell* della mano reale.

---

## Architettura in `inamorom/hand`: Come `CurveGeneratorRegistry` Unifica Tutte le Famiglie

La forza architetturale di `inamorom/hand` sta nel non legare mai il motore di penna, la continuità dei giunti o l'esportazione `.otf` a una singola tecnica di generazione. Tutto converge in un'unica **doppia rappresentazione canonica**:
- **`spine: CubicBezier[]`** — rappresentazione vettoriale leggera, editabile, ideale per giunti analitici (`G0/G1/C1/G2`), bounding box esatte (`computeSpineBounds`), SVG e compilazione OpenType CFF `.otf`;
- **`samples: SpineSample[]`** — campionamento fisico uniforme in lunghezza d'arco $s \in [0, L]$ (mm) con posizione `pos`, tangente `tangent`, normale sinistra `normal` e curvatura con segno `curvature`, pronto per `wobble.ts`, cinematica (`dynamics.ts`), 1D `envelopes.ts` e i 30 motori di penna.

```mermaid
flowchart LR
    subgraph G["Famiglie di Generazione (CurveGeneratorRegistry)"]
        G1["1. Spline (Bezier, Hobby, Catmull-Rom, NURBS)"]
        G2["2. Cesaro kappa(s) (Euler, LAC, TAC, Catenaria)"]
        G3["3. Streamlines ODE (RK4, Curl-Noise, Vortici)"]
        G4["4. Parametriche & Polari (Gielis, Rose, Fourier)"]
        G5["5. Pythagorean-Hodograph (w(t)^2, s esatta)"]
        G6["6-8. Estensioni (Heavy Elastica, L-Sys/DiffGrowth, SDF)"]
    end

    EXPR["compileMathExpr() sandboxed (Zero eval / Zero new Function)"] --> G2
    EXPR --> G3
    EXPR --> G4

    G1 --> REG["CurveGeneratorRegistry + fitCubicChainToSamples() + Allineamento SocketFrame"]
    G2 --> REG
    G3 --> REG
    G4 --> REG
    G5 --> REG
    G6 --> REG

    REG --> CANON["Output Canonico: CubicBezier[] + SpineSample[] + entry/exit SocketFrame + arcLengthMm + metadata"]
    CANON --> BEH["NodeBehaviorRegistry (continuity, tropism, vector-field-warp, variation, radial-fan, transform)"]
    BEH --> WOB["Pure Spine -> Wobble -> Dynamics + 1D Envelopes"]
    WOB --> PEN["30 Motori Penna + 5 Carte (Proposte A-E)"]
    PEN --> OUT["Canvas Studio / SVG / Plotter / Rhino / .otf CFF"]
```

### I Quattro Pilastri dell'Unificazione

1. **Registro Aperto ed Estensibile (`CurveGeneratorRegistry`)**
   In `src/core/curveGenerators.ts`, ogni generatore si registra tramite `registerCurveGenerator(...)` ed espone uno schema parametrico dichiarativo `paramSchema` (`number | range | select | boolean | string | expr`), interrogabile con `listCurveGenerators`, `getCurveGenerator` e invocabile uniformemente con `generateCurve(id, params)`. Gli **8 generatori built-in** coprono subito in modo modulare le famiglie 1–5:
   - `bezier-control` — Bézier cubica da punti di controllo/parametri;
   - `hobby-spline` — spline $G^2$ di John Hobby (sfruttando [`fitHobbySpline`](file:///home/antigravity/inamorom/hand/src/core/geometry.ts#L602-L729));
   - `catmull-rom` — Catmull–Rom centripeta ($\alpha = 0.5$, priva di cappi);
   - `bspline-nurbs` — B-spline *clamped* e NURBS razionali con pesi $w_i$ per coniche esatte;
   - `cesaro-curvature` — integrazione RK4 di $\theta'(s)=\kappa(s)$ con preset `euler-clothoid`, `log-aesthetic`, `trig-aesthetic`, `catenary` e `custom-kappa`;
   - `parametric-equation` — equazioni vettoriali $(x(t), y(t))$ o polari $r(\theta)$ con preset `gielis-superformula`, `rhodonea-rose`, `golden-spiral`, `lissajous`, `fourier-epicycle`, `catenary-arch` e `custom-vector`;
   - `vector-field-streamline` — integrazione RK4 in campi 2D $(V_x(x,y), V_y(x,y))$ con preset `wind-gravity`, `curl-flow`, `vortex-spiral`, `dipole`, `radial-attractor` e `custom-field`;
   - `pythagorean-hodograph` — curva PH piana costruita via quadrato complesso $\mathbf{r}'(t) = (u(t) + i\,v(t))^2$, che espone in `metadata.exactArcLengthMm` la lunghezza d'arco polinomiale in forma chiusa accanto ai segmenti `CubicBezier[]`.

2. **Compilatore Matematico Sandboxed (`compileMathExpr`)**
   Un parser a discesa ricorsiva puro — **rigorosamente senza `eval()` né `new Function()`** — compila espressioni sicure con operatori (`+ - * / ^ %`, meno unario, parentesi), variabili/costanti (`t, u, s, theta, x, y, pi, tau, e, a, b, c, d`) e funzioni (`sin, cos, tan, asin, acos, atan, atan2, sinh, cosh, tanh, abs, sqrt, pow, exp, log, floor, ceil, min, max, clamp, mix, smoothstep, sign`), con diagnostica di errore pulita e guardie su `NaN`/`Infinity`. In questo modo Gio può sperimentare nuove leggi $\kappa(s)$, nuove equazioni polari o nuovi campi di vento direttamente dai parametri del nodo, senza scrivere codice TypeScript né esporre rischi di sicurezza.

3. **Ponte Universale Campionamento $\to$ `CubicBezier[]` + `SocketFrame`**
   Le famiglie che nascono già polinomiali cubiche (`bezier-control`, `hobby-spline`, `catmull-rom`) producono direttamente `CubicBezier[]` e ricavano `samples: SpineSample[]` attraverso la LUT di lunghezza d'arco a quadratura di Gauss–Legendre a 8 punti ([`buildSpineArcLut`](file:///home/antigravity/inamorom/hand/src/core/geometry.ts#L202-L224) / [`sampleSpineByArcLength`](file:///home/antigravity/inamorom/hand/src/core/geometry.ts#L359-L409)).
   Le famiglie analitiche, numeriche o implicite (NURBS razionali, Cesàro RK4, equazioni parametriche/polari, streamlines RK4, PH quintiche, e in futuro *Heavy Elastica*, *Differential Growth* e isolinee *Marching Squares*) producono una sequenza densa di punti ordinati che `fitCubicChainToSamples(points, maxSegments)` converte in una catena compatta di `CubicBezier[]` tramite stima tangenti Catmull–Rom/Hermite, calcolando poi `entry: SocketFrame`, `exit: SocketFrame` e `arcLengthMm`.
   Inoltre, la **normalizzazione opzionale all'origine** (traslazione dell'inizio in `(0, 0)` e rotazione della tangente iniziale lungo `+x`) consente a qualsiasi curva di "innestarsi" istantaneamente su qualsiasi `SocketFrame` di una composizione esistente ([`composeModuleChain`](file:///home/antigravity/inamorom/hand/src/core/graph.ts#L98-L219)), garantendo continuità `G0/G1/C1/G2` ([`enforceChainContinuity`](file:///home/antigravity/inamorom/hand/src/core/continuity.ts#L49-L154)) e raccordi ad energia minima ([`connectSocketsFair`](file:///home/antigravity/inamorom/hand/src/core/socket.ts#L201-L487)).

4. **Componibilità con `NodeBehaviorRegistry` e Roadmap per le Famiglie 6–8**
   Grazie al formato canonico unificato, la separazione tra **generazione della forma** (`CurveGeneratorRegistry`) e **comportamento nel grafo** (`NodeBehaviorRegistry` in `src/core/nodeBehaviors.ts`) permette combinazioni creative potentissime:
   - Una curva generata con `cesaro-curvature` o `hobby-spline` può essere piegata dalla luce o dal vento tramite i comportamenti componibili `tropism-vector` e `vector-field-warp`, variata su ogni istanza con `instance-variation`, aperta a ventaglio con `radial-fan`, o dotata di ingombro di collisione con `head-collision-tag`.
   - **Mappatura completa delle 8 famiglie su `inamorom/hand`:**

| Famiglia | Stato in `inamorom/hand` | Dove Vive / Come si Aggancia |
| :--- | :--- | :--- |
| **1. Spline & Curve di Controllo** | **Attiva (Core + Registry)** | `bezier-control`, `hobby-spline`, `catmull-rom`, `bspline-nurbs` + [`geometry.ts`](file:///home/antigravity/inamorom/hand/src/core/geometry.ts) |
| **2. Cesàro $\kappa(s)$ & Estetiche** | **Attiva (Registry)** | `cesaro-curvature` (Euler, LAC, TAC, Catenaria, `custom-kappa`) + [`wobble.ts`](file:///home/antigravity/inamorom/hand/src/core/wobble.ts) (perturbazione in spazio $\kappa$) |
| **3. Campi Vettoriali & Streamlines** | **Attiva (Registry + Behavior)** | `vector-field-streamline` (RK4, Curl-Noise, Vortice, Dipolo, Vento+Gravità) + `vector-field-warp` |
| **4. Parametriche, Polari & Armoniche** | **Attiva (Registry)** | `parametric-equation` (Gielis, Rodonee, Spirale Aurea, Lissajous, Fourier, Catenaria, `custom-vector`) |
| **5. Pythagorean-Hodograph (PH)** | **Attiva (Registry)** | `pythagorean-hodograph` (`w(t)^2`, `metadata.exactArcLengthMm` verificata contro LUT Gauss–Legendre) |
| **6. Fisiche & Min. Energia** | **Parzialmente attiva + Estensione nativa** | MVC già attiva in [`connectSocketsFair`](file:///home/antigravity/inamorom/hand/src/core/socket.ts#L201-L487); `heavy-elastica` agganciabile via `registerCurveGenerator` con *shooting* RK4 |
| **7. Grammatiche & Crescita Diff.** | **Estensione nativa su Grafo** | `NodeBehaviorRegistry` + [`composeModuleChain`](file:///home/antigravity/inamorom/hand/src/core/graph.ts#L98-L219) gestiscono già catene annidate e rami; L-Systems / Space Colonization / Differential Growth producono `Stroke[]` / `CubicBezier[]` sullo stesso contratto |
| **8. Implicite, SDF 2D & Isolinee** | **Attiva nel Pen Engine + Estensione Registry** | Marching Squares già attivo in [`hybridGrain.ts`](file:///home/antigravity/inamorom/hand/src/pen/strategies/hybridGrain.ts#L93-L250); un futuro generatore `sdf-isoline` riutilizza lo stesso estrattore + `fitCubicChainToSamples` |

> [!NOTE]
> **Sintesi finale:** separando la matematica generativa (`CurveGeneratorRegistry`), le trasformazioni e i vincoli di composizione (`NodeBehaviorRegistry`, `SocketFrame`, `continuity.ts`), e la fisica del mezzo tracciante (30 strategie di penna + 5 carte + `envelopes.ts`), ogni nuova famiglia di curve che aggiungeremo in futuro erediterà istantaneamente l'intero ecosistema di `inamorom/hand` — dallo zoom microscopico in Studio fino all'export vettoriale SVG e OpenType `.otf`.
