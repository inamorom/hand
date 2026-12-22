import { valuta } from '../../pr17/src/core/grammatica';
import { DISEGNI } from '../../pr17/src/composition/disegni';
const evalAll=(lib:any,r:string)=>valuta(lib,r,{seme:'a'} as any);
const corner=(s:any)=>{let m=0;for(let i=1;i<s.spine.length;i++){const a=s.spine[i-1],b=s.spine[i];const t1=Math.atan2(a.p3.y-a.p2.y,a.p3.x-a.p2.x),t2=Math.atan2(b.p1.y-b.p0.y,b.p1.x-b.p0.x);let d=Math.abs(t2-t1)*180/Math.PI;d=Math.min(d,360-d);m=Math.max(m,d)}return m};
const base=(c:string,x:any={}):any=>({
 A:{tipo:'linea',nome:'A',forma:{punti:[{x:0,y:0},{x:20,y:5},{x:40,y:0}]},aperture:[{etichetta:'g',quante:3,da:x.da??20,a:80}]},
 B:{tipo:'linea',nome:'B',forma:{punti:[{x:0,y:0},{x:10,y:10},{x:25,y:-4}]}},
 O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'A',x:x.x??0}],regole:[{nome:'r',dove:{etichetta:x.et??'fine'},cosa:'B',come:{continuita:c}}]}});
for(const c of ['spigolo','liscio','liscio-in-curvatura']){const r=evalAll(base(c),'O');console.log(c,r.strokes.map(s=>corner(s).toFixed(1)),r.problemi)}
for(const [n,x] of [['da Valore',{da:{fisso:20,caso:5},et:'g'}],['x Valore',{x:{fisso:20,caso:5},et:'g'}],['ok',{et:'g'}]] as any){const r=evalAll(base('liscio',x),'O');console.log(n,'strokes',r.strokes.length,'NaN',r.strokes.filter((s:any)=>JSON.stringify(s.spine).includes('null')).length,'problemi',r.problemi.length)}
console.log(Object.keys(DISEGNI as any));
