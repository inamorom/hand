require('./h.js')(async ({ p, S, L, T }) => {
  const r = v => Math.round(v * 1000) / 1000;
  const cnt = (s) => { const m = {}; s.elements.forEach(e => m[e.archetypeId] = (m[e.archetypeId] || 0) + 1); return JSON.stringify(m); };
  const setR = (t, v) => p.locator(`[data-testid="${t}"]`).evaluate((e, v) => { const i = e.matches('input') ? e : e.querySelector('input'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }, String(v));
  const ink = () => p.evaluate(() => { const s = document.querySelector('[data-testid="composer-canvas-svg"]'); return [...s.querySelectorAll('path[data-instance-id], [data-instance-id] path')].length; });
  // A. C elimina area e lascia le modifiche: la nuova area le eredita
  for (const v of ['rules', 'flow']) {
    await L('selectPreset', 'due-fasce-radici'); await p.waitForTimeout(80);
    await L('setVersion', v); await p.waitForTimeout(120);
    if (v==='flow') await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>/Aree/.test(b.textContent)&&!/Vista/.test(b.textContent)).click());
    const click = async (re) => p.evaluate((re) => [...document.querySelectorAll('button')].filter(b => new RegExp(re).test(b.textContent.trim()))[0].click(), re);
    if (v === 'rules') await p.evaluate(() => document.querySelector('[data-testid="btn-add-zone"]').click()); else await click('^\\+ Aggiungi$');
    let s = await S(); const nz = s.selection.zoneId;
    // modifica personale via vista Studio
    await L('setVersion', 'direct'); await p.waitForTimeout(100); await L('select', { kind: 'instance', instanceId: nz + ':0' }); await p.waitForTimeout(80);
    await setR('insp-inst-scale', 2.5); await setR('insp-inst-rot', 120);
    await L('setVersion', v); await p.waitForTimeout(100); await L('select', { kind: 'zone', zoneId: nz }); await p.waitForTimeout(80);
    if (v === 'rules') await p.evaluate(() => document.querySelector('[data-testid="btn-delete-zone"]').click()); else await click('^Elimina$');
    s = await S(); console.log(v, 'dopo elimina', nz, 'zone:', s.spec.zones.map(z => z.id).join(','), '| modifiche orfane:', JSON.stringify(s.spec.manualOverrides[nz + ':0'] ?? null));
    if (v === 'rules') await p.evaluate(() => document.querySelector('[data-testid="btn-add-zone"]').click()); else await click('^\\+ Aggiungi$');
    s = await S(); const id2 = s.spec.zones[s.spec.zones.length-1].id; console.log('  nuova area', id2, 'primo oggetto scala', r(s.elements.find(e => e.id === id2 + ':0').scale), 'altri', s.elements.filter(e => e.id.startsWith(id2 + ':') && !e.id.endsWith(':0')).map(e => r(e.scale)).join(' '), 'campi:', JSON.stringify(s.spec.spatialFields.map(f=>f.zoneIds)));
  }
  // B. elimina oggetto personalizzato ancora sul foglio
  await L('setVersion', 'direct'); await L('createBlank'); await p.waitForTimeout(100);
  const bb = await p.locator('[data-testid="composer-canvas-svg"]').first().boundingBox(); const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  await p.keyboard.press('o'); await p.waitForTimeout(100); await T('btn-new-custom-object').click(); await T('custom-obj-body').selectOption('gomitolo'); await T('btn-save-custom-object').click();
  await p.mouse.click(cx, cy); let s = await S(); console.log('piazzato', cnt(s));
  await p.keyboard.press('o'); await p.waitForTimeout(150);
  await p.locator('button[title="Elimina oggetto"]').first().click(); s = await S();
  console.log('eliminata la definizione ->', cnt(s), 'zona chiede', s.spec.zones[0].assignedArchetypes[0].archetypeId);
  await p.screenshot({ path: __dirname + '/t4-del.png' });
  // C. nastro: "Inverti spina" su area con terreno; sposta area con terreno a spina propria
  await L('createBlank'); await p.waitForTimeout(80); await L('setTool', 'draw-zone');
  const drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); };
  await drag(cx - 120, cy - 60, cx + 120, cy + 100);
  s = await S(); const zid = s.selection.zoneId; await T('pill-zone-ground').click();
  const show = async (t) => { const z = (await S()).spec.zones.find(z => z.id === zid); console.log(t, 'area', r(z.origin.x), r(z.origin.y), '| spina', JSON.stringify(z.groundRibbon.spineControlPoints?.map(q => [r(q.x), r(q.y)]) ?? 'automatica')); };
  await show('inizio'); await T('btn-ribbon-add-mid').click(); await show('+ punto');
  await T('btn-ribbon-reverse').click(); await show('inverti spina');
  await p.screenshot({ path: __dirname + '/t4-rev.png' });
  await L('undo'); await L('select', { kind: 'zone', zoneId: zid });
  await L('setOverlays', { zones: true }); await p.waitForTimeout(100);
  // sposta area con vista Regole (cursore X) 
  await L('setVersion', 'rules'); await p.waitForTimeout(150); await L('select', { kind: 'zone', zoneId: zid });
  await p.evaluate(() => { const row = [...document.querySelectorAll('.comp-field-row')].find(r => /Posizione X/.test(r.textContent)); const i = row.querySelector('input'); i.value = '80'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await show('Regole: X=80%'); await p.screenshot({ path: __dirname + '/t4-move.png' });
});
