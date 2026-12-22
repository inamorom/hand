import {valuta,C,linea,curvK,deg,wrap,elencoPassaggi,passaggio,grafico,lunghezza,maxKink,lineaPiegata} from './lib';
import {CORONE,FIORI,NASTRO,DISEGNI} from '@dis/index';
const f=(x:number)=>+x.toFixed(3);
const pts=(r:any)=>r.tratti.flatMap((t:any)=>t.punti);
const dmax=(a:any[],b:any[],sy=1)=>a.length!==b.length?`n ${a.length}/${b.length}`:f(Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-sy*b[i].y))));
console.log('--- specchio: 1 volta = immagine riflessa, 2 volte = originale, 5 livelli; con ritocco in fondo');
for(const d of DISEGNI){const lib:any={...d.libreria};
 const wrapN=(n:number,m:boolean[])=>{let id=d.radice;for(let i=0;i<n;i++){lib['w'+i+m]={tipo:'oggetto',nome:'w'+i,parti:[{id:'p',oggetto:id}],regole:[],...(m[i]?{specchiato:true}:{})};id='w'+i+m}return id};
 // compare in same path: use mirrored flags with the same wrap depth so percorso is equal
 const base=valuta(lib,wrapN(5,[false,false,false,false,false])),one=valuta(lib,wrapN(5,[true,false,false,false,false])),two=valuta(lib,wrapN(5,[true,false,true,false,false]));
 // percorso contains root name -> make names equal
 console.log(d.id,'1 specchio vs riflesso',dmax(pts(one),pts(base),-1),'2 specchi vs originale',dmax(pts(two),pts(base)));}
console.log('--- comportamenti del registro nella grammatica');
const line=(p:any[])=>({L:{...linea('L',[{x:0,y:0},{x:12,y:8,continuita:'spigolo'},{x:25,y:0},{x:40,y:6}]),passaggi:p}} as any);
const base=valuta(line([]),'L');
for(const b of C.listNodeBehaviors()){const def=passaggio(b.id);const r=valuta(line([{tipo:b.id}]),'L');
 const schema=b.paramSchema.map((q:any)=>q.key);const dead:string[]=[];
 if(def)for(const q of b.paramSchema as any[]){const vs=q.type==='select'?q.options.map((o:any)=>o.value):typeof q.default==='number'?[(q.min??0)+((q.max??10)-(q.min??0))*.3,(q.min??0)+((q.max??10)-(q.min??0))*.8]:typeof q.default==='boolean'?[!q.default]:['x*3'];
   const extra=b.id==='tropism-vector'?{strength:.5}:{};const b0=JSON.stringify(valuta(line([{tipo:b.id,valori:extra}]),'L').strokes);let ch=false;for(const v of vs)if(JSON.stringify(valuta(line([{tipo:b.id,valori:{...extra,[q.key]:v}}]),'L').strokes)!==b0)ch=true;if(!ch)dead.push(q.key)}
 console.log(b.id.padEnd(22),b.category.padEnd(12),def?'passaggio di '+def.posti:'NON disponibile','| cambia',dmax(pts(r),pts(base)),'gomito',f(maxKink(r.strokes[0].spine)),'(era',f(maxKink(base.strokes[0].spine))+')','| spenti',dead.join(',')||'-','| prob',r.problemi.map(p=>p.testo).join(';'))}
console.log('passaggi per posto:',['linea','aperture','giunto','oggetto'].map(p=>p+'='+elencoPassaggi(p as any).map(d=>d.tipo)).join(' | '));
console.log('--- passaggi su una linea specchiata = riflesso?');
for(const t of ['tropism-vector','vector-field-warp','curve-transform','tira-verso-un-lato']){const v:any=t==='tropism-vector'?{strength:.5,tx:1,ty:1}:t==='tira-verso-un-lato'?{forza:.5,verso:45}:{};const a=valuta(line([{tipo:t,valori:v}]),'L');const l2=line([{tipo:t,valori:v}]);l2.L.specchiato=true;console.log(t,dmax(pts(valuta(l2,'L')),pts(a),-1))}
console.log('--- forma chiusa a mano e famiglie chiuse');
{const c=(p:any[])=>{const r=valuta({L:linea('L',p)} as any,'L');const s=r.strokes[0].spine;const a=curvK(s.at(-1)!,1),b=curvK(s[0],0);return `vuoto ${f(Math.hypot(a.pos.x-b.pos.x,a.pos.y-b.pos.y))} gomito alla chiusura ${f(deg(wrap(b.ang-a.ang)))}`};
 console.log('cerchio di 4 punti',c([{x:0,y:0},{x:10,y:10},{x:20,y:0},{x:10,y:-10},{x:0,y:0}]));
 console.log('primo e ultimo liscio in curvatura',c([{x:0,y:0,continuita:'liscio-in-curvatura'},{x:10,y:10},{x:20,y:0},{x:10,y:-10},{x:0,y:0,continuita:'liscio-in-curvatura'}]))}
console.log('--- profondita: catena di oggetti uno dentro l altro');
for(const n of [3,5,14,15,16,17,20]){const lib:any={S:linea('S',[{x:0,y:0},{x:10,y:0}])};let id='S';for(let i=0;i<n;i++){lib['o'+i]={tipo:'oggetto',nome:'o'+i,parti:[{id:'p',oggetto:id}],regole:[]};id='o'+i}
 const adr='parte/p/'.repeat(n)+'passaggi/piega/gradi';lib.R={tipo:'oggetto',nome:'R',parti:[{id:'q',oggetto:id,ritocchi:{[adr]:90}}],regole:[]};const r=valuta(lib,'R');console.log(n,'livelli: tratti',r.tratti.length,'gira',r.tratti[0]?f(deg(wrap(curvK(r.strokes[0].spine.at(-1)!,1).ang-curvK(r.strokes[0].spine[0],0).ang))):'-','prob',r.problemi.map(p=>p.testo.slice(0,70)))}
console.log('--- non si toccano: solo il primo passo / due passi');
{for(const mode of ['nessuno','solo testa','testa poi foglia','foglia poi testa']){let tot=0,hid=0;for(let i=0;i<40;i++){
 const T=linea('T',[{x:0,y:0},{x:6,y:0},{x:6,y:6}],{etichette:['testa'],passaggi:[{tipo:'allunga',valori:{di:{fisso:3,caso:2.8}}}]});
 const n1={tipo:'non-si-toccano',nome:'n1',valori:{etichetta:'testa',margine:0,tentativi:40}},n2={tipo:'non-si-toccano',nome:'n2',valori:{etichetta:'foglia',margine:0,tentativi:40}};
 const lib:any={T,F:{...T,etichette:['foglia']},B:linea('B',[{x:0,y:0},{x:90,y:0}],{aperture:[{etichetta:'g',quante:6,direzione:90}]}),C1:{tipo:'oggetto',nome:'C1',parti:[{id:'t',oggetto:'T'}],regole:[{nome:'f',dove:{etichetta:'inizio'},cosa:'F',come:{continuita:'spigolo'}}]},
 O:{tipo:'oggetto',nome:'O',parti:[{id:'b',oggetto:'B'}],regole:[{nome:'r',dove:{etichetta:'g'},cosa:'C1'}],passaggi:mode==='nessuno'?[]:mode==='solo testa'?[n1]:mode==='testa poi foglia'?[n1,n2]:[n2,n1]}};
 const x=valuta(lib,'O',{seme:'s'+i});const te=x.ingombri.filter(q=>q.etichetta==='testa');let c=0;for(let a=0;a<te.length;a++)for(let b=0;b<a;b++)c+=Math.max(0,te[a].raggio+te[b].raggio-Math.hypot(te[a].centro.x-te[b].centro.x,te[a].centro.y-te[b].centro.y));
 if(c>.05){tot++;if(!x.problemi.some(p=>p.testo.includes('«testa»')))hid++}}console.log(mode.padEnd(18),'fogli con teste che si toccano',tot,'/40, senza avviso',hid)}}
