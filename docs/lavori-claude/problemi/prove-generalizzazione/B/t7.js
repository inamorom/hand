require('./h.js')(async ({ p, S, L, T }) => {
  await L('selectPreset', 'due-fasce-radici'); await p.waitForTimeout(100); await L('select', { kind: 'zone', zoneId: 'zone-steli' }); await p.waitForTimeout(80);
  for (let i = 0; i < 80; i++) await T('pill-zone-count-inc').click({ force: true }).catch(() => {});
  let s = await S(); console.log('Studio count', s.spec.zones.find(z => z.id === 'zone-steli').count);
  for (const v of ['rules', 'flow']) { await L('setVersion', v); await p.waitForTimeout(150); await L('select', { kind: 'zone', zoneId: 'zone-steli' }); await p.waitForTimeout(100);
    console.log(v, await p.evaluate(() => { const row = [...document.querySelectorAll('.comp-field-row')].find(r => /Numero elementi|Conteggio elementi/.test(r.textContent) && r.querySelector('input[type=range]') && r.querySelectorAll('input').length === 1); const i = row.querySelector('input'); return row.textContent + ' cursore=' + i.value + ' max=' + i.max; })); }
  // ultimo livello: eliminabile?
  for (const v of ['direct', 'rules', 'flow']) { await L('setVersion', 'direct'); await L('createBlank'); await L('setTool', 'draw-zone'); const bb = await p.locator('[data-testid="composer-canvas-svg"]').first().boundingBox(); const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2; await p.mouse.move(x - 50, y); await p.mouse.down(); await p.mouse.move(x + 60, y + 60, { steps: 5 }); await p.mouse.up(); await L('setVersion', v); await p.waitForTimeout(120);
    const vis = await p.evaluate((v) => { const b = v === 'direct' ? document.querySelector('[data-testid="pill-zone-delete"]') : v === 'rules' ? document.querySelector('[data-testid="btn-delete-zone"]') : [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Elimina'); const r = !!b.offsetParent && !b.disabled; b.click(); return r; }, v); s = await S(); console.log('ultima area,', v, 'pulsante visibile', vis, 'aree rimaste', s.spec.zones.length); }
});
