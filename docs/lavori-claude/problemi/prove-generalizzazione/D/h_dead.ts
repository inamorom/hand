import * as core from '../../pr17/src/core';
import '../../pr17/src/core/spineChains';
import { withLineFamily, withLineFamilyParam } from '../../pr17/src/core/pieces';
const base:any={kind:'primitive',id:'L',name:'L',spine:[{p0:{x:0,y:0},p1:{x:5,y:0},p2:{x:10,y:0},p3:{x:15,y:0}}],openings:[]};
const pts=(s:any)=>s.flatMap((c:any)=>[c.p0,c.p1,c.p2,c.p3]);
const diff=(a:any,b:any)=>a.length!==b.length?99:Math.max(...pts(a).map((p:any,i:number)=>Math.hypot(p.x-pts(b)[i].x,p.y-pts(b)[i].y)));
for(const d of core.listCurveGenerators()){ const l=withLineFamily(base,d.id); const dead:string[]=[];
 for(const f of d.paramSchema){ if(!/angle/i.test(f.key)) continue; const n=withLineFamilyParam(l,f.key,25); dead.push(f.key+' -> max move '+diff(l.spine,n.spine).toFixed(3)+' mm'); }
 if(dead.length)console.log(d.id,dead.join(' ; '));}
const wp=[{x:0,y:0},{x:20,y:30},{x:60,y:-10},{x:90,y:40}];
const len=(r:any)=>core.spineArcLength(r.strokes[0].spine).toFixed(1);
const g=(p:any)=>core.grammatica.valuta({L:{tipo:'linea',nome:'L',forma:{famiglia:'hobby-spline',parametri:p}}} as any,'L');
const a=g({waypoints:wp}),b=g({});
console.log('grammar hobby-spline with waypoints',len(a),'without',len(b),'problems',a.problemi.length,'| direct',core.generateCurve('hobby-spline',{waypoints:wp}).arcLengthMm.toFixed(1));
// is a mirrored / closed / start-pos param present?
console.log('families with mirror param',core.listCurveGenerators().filter(d=>d.paramSchema.some(f=>/mirror|flip|specch/i.test(f.key))).length);
