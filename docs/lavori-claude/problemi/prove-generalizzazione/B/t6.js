require('./h.js')(async ({ p, S, L, T }) => {
  const r = v => Math.round(v * 1000) / 1000;
  const drag = async (x0, y0, x1, y1) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await p.mouse.move(x1, y1, { steps: 4 }); await p.mouse.up(); };
  const bb = await p.locator('[data-testid="composer-canvas-svg"]').first().boundingBox(); const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  await L('setTool', 'draw-zone'); await drag(cx - 120, cy - 60, cx + 120, cy + 100); let s = await S();
  await T('pill-zone-ground').click(); await T('btn-ribbon-add-mid').click(); await p.waitForTimeout(80);
  const zo = async () => { const z = (await S()).spec.zones[0]; return JSON.stringify([r(z.origin.x), r(z.origin.y)]) + ' spina ' + JSON.stringify(z.groundRibbon.spineControlPoints.map(q => [r(q.x), r(q.y)])); };
  console.log('prima', await zo());
  // punto interno all'area lontano da nastro/oggetti: provo una griglia
  const pt = await p.evaluate(() => { const poly = document.querySelector('[data-testid="composer-canvas-svg"]'); for (let y = 400; y < 640; y += 6) for (let x = 470; x < 720; x += 6) { const e = document.elementFromPoint(x, y); if (e && e.getAttribute('data-zone-id') && !e.getAttribute('data-handle') && !e.closest('[data-hit-kind]')) return [x, y]; } return null; });
  console.log('punto', pt); if (pt) await drag(pt[0], pt[1], pt[0] + 60, pt[1] + 80);
  console.log('dopo', await zo()); await p.screenshot({ path: __dirname + '/t6.png' });
  // cursori e limiti per lo stesso valore, per versione
  const ranges = () => p.evaluate(() => [...document.querySelectorAll('input[type=range]')].map(i => { const row = i.closest('.comp-field-row, .comp-slider-row, .comp-field-inline') || i.parentElement; return (row.querySelector('.comp-field-label, span')?.textContent || row.textContent).trim().replace(/\s+/g, ' ').slice(0, 34) + ` [${i.min}..${i.max}]`; }).filter(t => !/^\d|^\[/.test(t)).join('; '));
  for (const v of ['direct', 'rules', 'flow']) { await L('setVersion', v); await L('selectPreset', 'due-fasce-radici'); await p.waitForTimeout(150); console.log('\n' + v, await ranges()); }
  // count 80 messo in Studio e riaperto in Flusso
  await L('setVersion', 'direct'); await L('selectPreset', 'nastro-arioso-foglio'); s = await S(); console.log('\nreach presets', JSON.stringify(s.spec.zones.map(z => [z.id, z.count, z.reachMm])));
  // istanza selezionata in Regole / Flusso: controlli propri?
  for (const v of ['rules', 'flow']) { await L('setVersion', v); await L('select', { kind: 'instance', instanceId: s.elements[0].id }); await p.waitForTimeout(120); console.log(v, 'testo pannello su istanza selezionata contiene Scala/Rotazione oggetto?', await p.evaluate(() => [...document.querySelectorAll('button,label,.comp-field-label')].map(e => e.textContent.trim()).filter(t => /^(Scala|Rotazione|Blocca|Archetipo|Rigidità|Tipologia ogg)/.test(t)))); }
});
