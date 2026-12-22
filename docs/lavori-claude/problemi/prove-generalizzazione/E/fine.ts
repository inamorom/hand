import { grammatica as G, generateCurve, ENVELOPE_CHANNEL_META } from '@/core'; import * as C from '@/core/spineChains';import { evaluateStrokeGeometry, getPenParams, PEN_STRATEGY_ORDER } from '@/pen';
import { fingerprint } from '@/../tests/helpers/fingerprint';
const vis=(e:any)=>fingerprint({c:e.contours,r:e.rasterLayers.map((l:any)=>({b:l.boundsMm,d:l.rgba}))});
const p0=C.DERIVATIVE_CHAIN_PRESETS[Object.keys(C.DERIVATIVE_CHAIN_PRESETS).at(-1)!].params as any;
const g=(p:any)=>G.valuta({L:{tipo:'linea',nome:'L',forma:{famiglia:'derivative-graph-chain',parametri:p}}} as any,'L',{seme:'a'});
const q=JSON.parse(JSON.stringify(p0));q.links[0].knots.forEach((k:any,i:number)=>k.v=k.v*1.5+i);
const a=g(p0),b=g(q),c=g({startAngleDeg:q.startAngleDeg});
console.log('grammatica: catena originale = catena coi grafici cambiati =  catena senza grafici:',fingerprint(a.strokes[0].spine)===fingerprint(b.strokes[0].spine),fingerprint(c.strokes[0].spine)===fingerprint(b.strokes[0].spine),'problemi:',b.problemi.length);
console.log('registro (senza grammatica): cambia?',fingerprint(generateCurve('derivative-graph-chain',p0,{}).spine)!==fingerprint(generateCurve('derivative-graph-chain',q,{}).spine));
// sumi: wetWaterAmount vs wetness
const st=(o:any={})=>({id:'a',spine:[{p0:{x:0,y:0},p1:{x:10,y:6},p2:{x:20,y:-6},p3:{x:30,y:0}}],direction:1,order:0,seed:'1',penId:'s-sumi-wick',inkColor:'#111214',...o}) as any;
const wet=(v:number)=>({envelopes:{channels:{wetness:{channel:'wetness',mode:'manual',mix:1,knots:[{u:0,v},{u:1,v}]}}}});
const area=(e:any)=>{let n=0;for(const l of e.rasterLayers)for(let i=3;i<l.rgba.length;i+=4)n+=l.rgba[i]/255/l.pxPerMm**2;return n.toFixed(2)};
console.log('sumi param acqua 0/1.5:',area(evaluateStrokeGeometry(st({penOverrides:{wetWaterAmount:0}}))),area(evaluateStrokeGeometry(st({penOverrides:{wetWaterAmount:1.5}}))),'| grafico acqua 0/1:',area(evaluateStrokeGeometry(st(wet(0)))),area(evaluateStrokeGeometry(st(wet(1)))));
// partial tilt: strategies with tilt behaviour
// spatterDensity su ruling pen con soglia bassa e curva stretta
const rp=(o:any)=>vis(evaluateStrokeGeometry(st({penId:'s-ruling-pen',penOverrides:o,spine:[{p0:{x:0,y:0},p1:{x:60,y:40},p2:{x:-20,y:40},p3:{x:40,y:0}}]})));
console.log('ruling spatterDensity ha effetto con soglia 0.1:',rp({spatterThreshold:.1,spatterDensity:.2})!==rp({spatterThreshold:.1,spatterDensity:3}));
