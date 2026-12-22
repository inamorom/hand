import * as core from '../../pr17/src/core';
import { DERIVATIVE_CHAIN_PRESETS, generateDerivativeChainSpine } from '../../pr17/src/core/spineChains';
const { valuta } = core.grammatica;
const D=180/Math.PI;
const lin=(n:string,f:string,p:any={}):any=>({tipo:'linea',nome:n,forma:{famiglia:f,parametri:p}});
const end=(s:any)=>{const l=s.spine[s.spine.length-1];return l.p3;};
const rel=(s:any)=>{const a=s.spine[0], e=end(s); const t=Math.atan2(a.p1.y-a.p0.y,a.p1.x-a.p0.x); const dx=e.x-a.p0.x, dy=e.y-a.p0.y; return [dx*Math.cos(-t)-dy*Math.sin(-t), dx*Math.sin(-t)+dy*Math.cos(-t)].map(v=>v.toFixed(2)).join(',');};
console.log('== mixing families in a chain through the grammar');
const fams=['start-jet','aesthetic-law','heavy-elastica','homing-steering','two-end-bridge','shape-traits','corridor-glide'];
for (const c of ['spigolo','liscio','liscio-in-curvatura']) {
 let out:string[]=[];
 for (let i=0;i<fams.length;i++){ const A=fams[i],B=fams[(i+1)%fams.length];
  const lib:any={A:lin('A',A),B:lin('B',B),O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'A'}],regole:[{nome:'r',dove:{parte:'a',etichetta:'fine'},cosa:'B',come:{continuita:c}}]}};
  const r=valuta(lib,'O'); if(r.strokes.length!==2){out.push(A+'>'+B+': '+r.strokes.length+' strokes '+JSON.stringify(r.problemi));continue;}
  const a=r.strokes[0].spine.at(-1)!, b=r.strokes[1].spine[0];
  const dt=(Math.atan2(b.p1.y-b.p0.y,b.p1.x-b.p0.x)-Math.atan2(a.p3.y-a.p2.y,a.p3.x-a.p2.x))*D;
  const dk=(core.evalCubicCurvature(b,0)-core.evalCubicCurvature(a,1))*D*10;
  out.push(`${A}>${B} gap ${Math.hypot(b.p0.x-a.p3.x,b.p0.y-a.p3.y).toFixed(3)} dT ${dt.toFixed(1)} dK ${dk.toFixed(2)} ${r.problemi.length?JSON.stringify(r.problemi):''}`);
 }
 console.log(c+'\n  '+out.join('\n  '));
}
console.log('== heavy-elastica: does weight still pull DOWN on the sheet? tip relative to its own start frame, for 3 attachment angles');
for (const ang of [0,90,180,270]) for (const fam of ['heavy-elastica','start-jet']) {
  const p = fam==='start-jet'?{leanPull:2,leanAngleDeg:-90,kappa0DegPerCm:0,kappaRateDegPerCm2:0,kappaAccelDegPerCm3:0}:{};
  const lib:any={A:lin('A',fam,p),O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'A',angolo:ang}],regole:[]}};
  const r=valuta(lib,'O'); const s=r.strokes[0]; const a=s.spine[0], e=end(s);
  console.log(fam,'placed at',ang,'tip in own frame',rel(s),'| tip dy on sheet',(e.y-a.p0.y).toFixed(1));
}
console.log('== raw generator with real start angle');
for (const ra of [0,90,180,270]) { const r=core.generateCurve('heavy-elastica',{rootAngleDeg:ra}); const e=r.exit.pos; console.log('rootAngle',ra,'tip',e.x.toFixed(1),e.y.toFixed(1)); }
console.log('== length: same request through registry / direct');
import('../../pr17/src/core/spineRules').then(m=>{
 const G:any={ 'start-jet':m.generateStartJetSpine,'aesthetic-law':m.generateAestheticLawSpine,'heavy-elastica':m.generateHeavyElasticaSpine,'homing-steering':m.generateHomingSteeringSpine,'corridor-glide':m.generateCorridorGlideSpine};
 for (const k in G) console.log(k,'asked 600 mm ->',G[k]({lengthMm:600,maxLengthMm:600,targetX:5000,targetY:5000}).arcLengthMm.toFixed(1));
 console.log('chain link 600 ->',generateDerivativeChainSpine({links:[{...DERIVATIVE_CHAIN_PRESETS['stem-to-curl-g3'].params.links[0],lengthMm:600}]}).arcLengthMm);
 console.log('tight curl, asked kappa 200 deg/cm const:');
 console.log(' start-jet maxK', (m.generateStartJetSpine({lengthMm:40,kappa0DegPerCm:900,kappaRateDegPerCm2:0,kappaAccelDegPerCm3:0}).maxAbsKappa*D*10).toFixed(0));
 console.log(' chain maxK', (generateDerivativeChainSpine({links:[{id:'a',label:'a',lengthMm:40,driveOrder:'curvature',scale:1,joinContinuity:'G2',knots:[{u:0,v:900},{u:1,v:900}]}]}).maxAbsKappa*D*10).toFixed(0));
 console.log(' aesthetic', (m.generateAestheticLawSpine({lengthMm:40,kappaStartDegPerCm:900,kappaEndDegPerCm:900}).maxAbsKappa*D*10).toFixed(0));
});
console.log('== chain via registry by importing it: links passes? lengthScale, presets');
const links=[{...DERIVATIVE_CHAIN_PRESETS['stem-to-curl-g3'].params.links[0],lengthMm:33}];
const viaReg=core.generateCurve('derivative-graph-chain',{startAngleDeg:0,links});
console.log('generateCurve with links ->',viaReg.arcLengthMm.toFixed(1),'(asked 33)');
const g=valuta({L:lin('L','derivative-graph-chain',{links})} as any,'L');
const sL=g.strokes[0]; console.log('same links through grammar ->',core.spineArcLength(sL.spine).toFixed(1), JSON.stringify(g.problemi));
