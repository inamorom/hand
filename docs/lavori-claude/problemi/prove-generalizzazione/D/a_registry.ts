import * as core from '../../pr17/src/core';
const l = core.listCurveGenerators();
console.log('registry seen by everything importing src/core:', l.length, l.map(d=>d.id).join(' '));
try { core.generateCurve('derivative-graph-chain'); console.log('chain ok'); } catch(e:any){ console.log('CHAIN:', e.message); }
console.log('--- param names for length and angle');
for (const d of l) console.log(d.id.padEnd(28), d.paramSchema.map(f=>f.key+(f.max!==undefined?`[${f.min}..${f.max}]`:'')).join(' '));
console.log('--- waypoints:', l.filter(d=>d.supportsWaypoints).map(d=>d.id).join(' '));
console.log('--- grammar with chain');
const r = core.grammatica.valuta({L:{tipo:'linea',nome:'L',forma:{famiglia:'derivative-graph-chain'}}} as any,'L');
console.log(JSON.stringify(r.problemi), r.strokes[0].spine[0]);
