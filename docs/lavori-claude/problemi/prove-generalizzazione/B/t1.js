// area disegnata: usa l'oggetto attivo?
require('./h.js')(async ({ p, S, L, T }) => {
  const sheet = p.locator('[data-testid="composer-canvas-svg"]').first();
  const bb = await sheet.boundingBox();
  const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  const drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); };
  const cnt = (s) => { const m = {}; s.elements.forEach(e => m[e.archetypeId] = (m[e.archetypeId] || 0) + 1); return JSON.stringify(m); };
  // scegli gomitolo dalla libreria
  await p.locator('button:visible', { hasText: /^Oggetti$/ }).first().click().catch(() => {});
  await p.keyboard.press('o'); await p.waitForTimeout(200);
  await T('object-card-gomitolo-spirale').click();
  await p.keyboard.press('a'); await p.waitForTimeout(100);
  await drag(cx - 130, cy - 80, cx + 130, cy + 120);
  let s = await S();
  console.log('zone assegnata:', JSON.stringify(s.spec.zones[0]?.assignedArchetypes), 'typeMix.mode:', s.spec.typeMix.mode, 'nati:', cnt(s));
  await p.screenshot({ path: __dirname + '/t1.png' });
  // cambio dal menu "Mix tipologie" della scheda area
  for (const v of ['stelo-baffi', 'anemone-viticci', '__scene__']) {
    await T('insp-zone-typemix').selectOption(v); s = await S();
    console.log('menu ->', v, '| spec:', JSON.stringify(s.spec.zones[0].assignedArchetypes), '| nati:', cnt(s));
  }
  // esempi: area in piu con gomitolo attivo
  for (const k of ['tre-specie-terreno', 'variazione-tre-specie', 'gomitolo-elicoidale', 'due-fasce-radici', 'nastro-arioso-foglio']) {
    await L('selectPreset', k); await p.waitForTimeout(150);
    const z = (await S()).spec.zones.find(z => z.count > 0 && !z.isSingleObject);
    if (!z) { console.log(k, 'no area'); continue; }
    const before = cnt(await S());
    await L('select', { kind: 'zone', zoneId: z.id }); await p.waitForTimeout(60);
    await T('insp-zone-typemix').selectOption('anemone-viticci');
    s = await S(); console.log(k, s.spec.typeMix.mode, 'zona', z.id, before, '->', cnt(s));
  }
  // oggetto personalizzato
  await L('createBlank'); await p.waitForTimeout(100);
  await p.keyboard.press('o'); await p.waitForTimeout(100);
  await T('btn-new-custom-object').click();
  await T('custom-obj-name').fill('MioFiore');
  await T('btn-save-custom-object').click();
  await p.mouse.click(cx - 150, cy - 200); // piazza singolo
  await p.keyboard.press('a'); await drag(cx - 130, cy - 40, cx + 130, cy + 160);
  s = await S(); console.log('custom:', JSON.stringify(s.spec.customObjects.map(c => c.id)), cnt(s), JSON.stringify(s.spec.zones.map(z => z.assignedArchetypes)));
  // nuovo foglio: la libreria personale resta?
  const nCards = async () => p.locator('[data-testid^="object-card-"]').count();
  await p.keyboard.press('v'); await p.keyboard.press('o'); await p.waitForTimeout(150);
  console.log('schede libreria prima', await nCards());
  await L('createBlank'); await p.waitForTimeout(150); s = await S();
  console.log('dopo nuovo foglio: customObjectCount', s.customObjectCount, 'schede', await nCards(), 'storage', await p.evaluate(() => localStorage.length));
  await L('undo'); await L('selectPreset', 'gomitolo-elicoidale'); s = await S();
  console.log('dopo apertura esempio: customObjectCount', s.customObjectCount);
  console.log('input file nella pagina:', await p.locator('input[type=file]').count(), 'textarea', await p.locator('textarea').count(), 'bottoni import', await p.locator('button', { hasText: /import|carica|apri|incolla/i }).allTextContents());
});
