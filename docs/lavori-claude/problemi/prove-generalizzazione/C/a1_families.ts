import {valuta,C,linea,maxKink,curvK,deg,wrap,lunghezza} from './lib';
console.log('famiglie solo da core/index:',C.listCurveGenerators().map(d=>d.id).join(' '));
const g=(f:string,parametri:any={},seme='a')=>valuta({L:{tipo:'linea',nome:'L',forma:{famiglia:f,parametri}} as any},'L',{seme});
for(const d of C.listCurveGenerators()){
 const r=g(d.id);const s=r.strokes[0];const dead:string[]=[],prob:string[]=[];
 const base=JSON.stringify(s.spine);
 for(const p of d.paramSchema as any[]){
  let v:any;
  if(p.type==='select'){v=p.options.map((o:any)=>o.value).filter((x:any)=>x!==p.default)}
  else if(typeof p.default==='number'){v=[p.min!==undefined&&p.default!==p.min?p.min+(p.default-p.min)*.5:p.default+1, p.max!==undefined?(p.default+p.max)/2:p.default*2+1]}
  else if(typeof p.default==='boolean')v=[!p.default];
  else if(typeof p.default==='string')v=['sin(t)*7'];
  else {v=[JSON.parse(JSON.stringify(p.default),(k,x)=>typeof x==='number'?x*1.7+1:x)]}
  let ch=false;for(const x of v){const q=g(d.id,{[p.key]:x});if(q.problemi.length)prob.push(p.key+':'+q.problemi[0].testo.slice(0,90));if(JSON.stringify(q.strokes[0].spine)!==base)ch=true}
  if(!ch)dead.push(`${p.key}(${p.type})`);
 }
 console.log(d.id,'| segs',s.spine.length,'len',lunghezza(r.tratti[0].punti).toFixed(1),'kink',maxKink(s.spine).toFixed(2),'prob',r.problemi.length,'| senza effetto:',dead.join(',')||'-','|',prob.slice(0,3).join(' ; '));
}
