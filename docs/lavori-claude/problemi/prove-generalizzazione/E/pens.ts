import { PEN_STRATEGY_ORDER, PEN_PRESETS, evaluateStrokeGeometry } from '@/pen';
import { makeTestStroke } from '@/../tests/helpers/penTestStrokes';
import { fingerprint } from '@/../tests/helpers/fingerprint';
import type { Stroke, PenStrategyId, EvaluatedStroke, PenParams } from '@/core/types';
const vis=(e:EvaluatedStroke)=>fingerprint({c:e.contours,r:e.rasterLayers.map(l=>({b:l.boundsMm,k:l.kind,d:l.rgba,m:l.blendMode}))});
const ink=(e:EvaluatedStroke)=>{let a=0;for(const c of e.contours)for(const r of c.rings){let s=0;for(let i=0,j=r.length-1;i<r.length;j=i++)s+=r[j].x*r[i].y-r[i].x*r[j].y;a+=s/2*c.opacity}
 for(const l of e.rasterLayers){let s=0;for(let i=3;i<l.rgba.length;i+=4)s+=l.rgba[i];a+=s/255/l.pxPerMm**2}return a};
const run=(pen:PenStrategyId,mod:Partial<Stroke>={},opt:any={},ov?:Partial<PenParams>)=>evaluateStrokeGeometry({...makeTestStroke(pen,'esse'),...mod},ov,{rasterPxPerMm:8,...opt});
const ramp=(ch:string,a:number,b:number)=>({envelopes:{channels:{[ch]:{channel:ch,mode:'manual',mix:1,knots:[{u:0,v:a,continuity:'C1'},{u:1,v:b,continuity:'C1'}]}}}}) as any;
const tests:[string,(p:PenStrategyId)=>EvaluatedStroke][]=[
 ['width',p=>run(p,ramp('width',.3,2.2))],['pressure',p=>run(p,ramp('pressure',.05,1))],['tilt',p=>run(p,ramp('tilt',85,15))],['azimuth',p=>run(p,ramp('azimuth',-90,90))],['speed',p=>run(p,ramp('speed',.2,2))],['wetness',p=>run(p,ramp('wetness',0,1))],
 ['wobble',p=>run(p,{wobble:{normalAmpMm:.6,normalFreq:.2}})],['widthProfile',p=>run(p,{widthProfile:[{u:0,widthMm:.3},{u:1,widthMm:3}]})],
 ['recPress',p=>run(p,{recordedPressures:[.05,.9,.2,1]})],['recTilt',p=>run(p,{recordedTilts:[1.5,.2,1.2,.3]})],
 ['direction',p=>run(p,{direction:-1})],['inkColor',p=>run(p,{inkColor:'#CC2200'})],['seed',p=>run(p,{seed:'altro'})],
 ['paper.kind',p=>run(p,{}, {paperConfig:{kind:PEN_PRESETS[p].paperKind==='laid'?'raw-rice':'laid'}})],['paper.scale',p=>run(p,{}, {paperConfig:{scaleMm:PEN_PRESETS[p].paperScaleMm*2}})],['paper.rough',p=>run(p,{}, {paperConfig:{roughness:2}})],['paper.absorb',p=>run(p,{}, {paperConfig:{absorbency:2}})],['paper.tone',p=>run(p,{}, {paperConfig:{sheetTone:'slate'}})],
];
const ign:Record<string,string[]>={};
for(const p of PEN_STRATEGY_ORDER){const b=run(p);const vb=vis(b),ib=ink(b);const row:string[]=[];for(const [n,f] of tests){const e=f(p);const same=vis(e)===vb;if(same)(ign[n]??=[]).push(p);row.push(same?'  .  ':(100*(ink(e)/ib-1)).toFixed(0).padStart(4)+'%')}
 console.log(p.padEnd(26),row.join(' '))}
console.log(tests.map(t=>t[0]).join(' | '));
for(const [n] of tests)console.log(n,(ign[n]??[]).length,'ignorano:',(ign[n]??[]).join(', '));
// params
console.log('--- params');
const opts:any={paperKind:['laid','raw-rice'],capStyle:['flat','taper-flick'],blendMode:['normal','multiply'],skeletalTemplate:['dry-charcoal','botanical-reed'],secondaryInkColor:['#00AA33','#CC0000']};
const all=new Set<string>();for(const p of PEN_STRATEGY_ORDER)for(const k of Object.keys(PEN_PRESETS[p]))all.add(k);
const skip=new Set(['strategy','label','shortLabel','category','outputKind','proposalFamily','description','provenance']);
const dead:Record<string,number>={},live:Record<string,string[]>={};const deadPer:Record<string,string[]>={};const deadDecl:Record<string,string[]>={};
for(const p of PEN_STRATEGY_ORDER){const vb=vis(run(p));for(const k of all){if(skip.has(k))continue;const cur=(PEN_PRESETS[p] as any)[k];let cands:any[];if(opts[k])cands=opts[k].filter((x:any)=>x!==cur);else if(typeof cur==='number'||cur===undefined){const c=cur??0;cands=[c*1.8+.3,c*.4,c+1,c+8]}else cands=['#00AA33'];
 let changed=false;for(const c of cands){try{if(vis(run(p,{penOverrides:{[k]:c} as any}))!==vb){changed=true;break}}catch(e){changed=true;break}}
 if(changed)(live[k]??=[]).push(p);else{dead[k]=(dead[k]??0)+1;(deadPer[p]??=[]).push(k);if(cur!==undefined)(deadDecl[p]??=[]).push(k)}}}
for(const k of all)if(!skip.has(k))console.log(k.padEnd(22),'vivo in',(live[k]??[]).length,'/30',(live[k]??[]).length<=4?(live[k]??[]).join(','):'');
for(const p of PEN_STRATEGY_ORDER)console.log(p,'morti',(deadPer[p]??[]).length,'di',all.size-skip.size+[...skip].filter(s=>!all.has(s)).length,'| nel preset ma morti:',(deadDecl[p]??[]).length,(deadDecl[p]??[]).join(','));
