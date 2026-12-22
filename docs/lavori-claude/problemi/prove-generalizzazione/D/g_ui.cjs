const {chromium}=require('/opt/node22/lib/node_modules/playwright');
(async()=>{const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1500,height:950}}); p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+__dirname+'/web/spine.html'); await p.waitForTimeout(500);
for (const id of ['shape-traits','homing-steering','start-jet','corridor-glide']) {
 const r=await p.evaluate((id)=>{const L=window.__SPINE_LAB__; 
  const before=L.getState().params['derivative-graph-chain'].links.length;
  L.setParadigm(id); const a=L.getState(); const params=a.params[id]; const s1=a.stats; const pathOf=()=>{return document.querySelector('.spine-canvas-host svg, svg')?.innerHTML.length};
  L.unlockToFreeGraph(); const c=L.getState();
  const ch=c.params['derivative-graph-chain'];
  return {id,preset:a.activePresets[id],linksBefore:before,linksAfter:ch.links.length,L1:s1.arcLengthMm,L2:c.stats.arcLengthMm,turn1:s1.totalTurningDeg,turn2:c.stats.totalTurningDeg,k1:s1.maxAbsKappaDegPerCm,k2:c.stats.maxAbsKappaDegPerCm};},id); console.log(JSON.stringify(r));
 if(id==='shape-traits'){ await p.waitForTimeout(300); await p.screenshot({path:__dirname+'/traits_after.png'}); await p.evaluate(()=>window.__SPINE_LAB__.setParadigm('shape-traits')); await p.waitForTimeout(300); await p.screenshot({path:__dirname+'/traits_before.png'}); }
 await p.evaluate(()=>{const L=window.__SPINE_LAB__; L.setParadigm('derivative-graph-chain'); L.selectPreset('chain-g2-g0-g3');});
}
// add-link affordance exists only for paradigm 1
for (const id of ['derivative-graph-chain','start-jet','heavy-elastica','two-end-bridge']) { await p.evaluate(i=>window.__SPINE_LAB__.setParadigm(i),id); await p.waitForTimeout(150); const n=await p.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&/aggiungi|\+ ?tratto|duplica|^\+$/i.test((b.textContent||'')+' '+(b.title||''))).map(b=>(b.textContent||'').trim()+' ['+b.title+']')); console.log(id,'visible add/duplicate link buttons:',JSON.stringify(n)); }
await p.goto('file://'+__dirname+'/web/prove.html'); await p.waitForTimeout(800);
const opts=await p.evaluate(()=>[...document.querySelectorAll('select')].map(s=>[...s.options].map(o=>o.textContent)).filter(o=>o.some(t=>/Hobby|Start-Jet|Elastica|Catena|Hodograph/i.test(t)))); console.log('prove family selects',JSON.stringify(opts[0]||opts));
await b.close();})();
