(globalThis as any).document={createElement:()=>({getContext:()=>null,style:{},className:''})};(globalThis as any).window={devicePixelRatio:1};
import { grammatica as G } from '@/core';
import { creaInchiostro } from '@/versioni/foglio/inchiostro';
import { valutaInchiostro } from '@/versioni/banco/penne';
import { calcolaInchiostro } from '@/versioni/albero/penne';
import { CARTA_DI_PARTENZA } from '@/versioni/albero/ponte';
import { evaluateStrokeGeometry, PEN_STRATEGY_ORDER } from '@/pen';
import { parseStrokesJson, serializeStrokesJson } from '@/core';
import { INVENTATI as F } from '@/versioni/foglio/inventati';
import { INVENTATI as B } from '@/versioni/banco/inventati';
import * as L from '@/versioni/lente/inventati';
import { INVENTATI as N } from '@/versioni/nodi/inventati';
import * as A from '@/versioni/albero/inventati';
import { VARIABILI } from '@/core/grammatica/variabili';
import { tutteLeRighe } from '@/prove/modello';
import { DISEGNI } from '@/composition/disegni';
import { fingerprint } from '@/../tests/helpers/fingerprint';
const vis=(e:any)=>fingerprint({c:e.contours,r:e.rasterLayers.map((l:any)=>({b:l.boundsMm,d:l.rgba}))});
const linea=(penna?:any,extra:any={})=>({tipo:'linea',nome:'L',forma:{punti:[{x:0,y:0},{x:15,y:8},{x:40,y:0}]},penna,...extra});
(async()=>{
console.log('## 1 due linee: una col gesso rosso, una con la penna del foglio (fineliner)');
const lib:any={Gesso:{...linea({penna:'s-gesso-pastel',colore:'#CC2200'}),nome:'Gesso'},Normale:{...linea(),nome:'Normale'},Due:{tipo:'oggetto',nome:'Due',parti:[{id:'a',oggetto:'Gesso'},{id:'b',oggetto:'Normale',y:15}],regole:[]}};
const r=G.valuta(lib,'Due',{seme:'a'});const rP=G.valuta(lib,'Due',{seme:'a',penna:'s2-pocket-brush'});
const desc=(ev:any[])=>ev.map(e=>`${e.penId} ${e.inkColor}`).join(' | ');
const ink=creaInchiostro();ink.aggiorna(r.strokes,'s2-pocket-brush','cold-press','white',{larghezza:10,altezza:10,sx:(x:number)=>x,sy:(x:number)=>x,scala:1} as any);
while(ink.mancano()>0)await new Promise(r=>setTimeout(r,20));
console.log('Foglio :',desc(ink.valutati()));
console.log('Banco  :',desc(valutaInchiostro(rP.strokes,{penna:'s2-pocket-brush',carta:'cold-press',tono:'white',rompi:false,ritocchi:{}},8)));
console.log('Albero :',desc(calcolaInchiostro(r.strokes,CARTA_DI_PARTENZA,'s2-pocket-brush',14,'x').ev),'  senza monocromo:',desc(calcolaInchiostro(r.strokes,{...CARTA_DI_PARTENZA,monocromo:false},null,14,'x').ev));
console.log('Banco ritocchi del foglio vincono su quelli della linea:', (()=>{const l:any={X:linea({penna:'s1-fineliner-308',ritocchi:{baseWidthMm:3,maxWidthMm:4}})};const s=G.valuta(l,'X',{seme:'a'}).strokes;const w=(e:any)=>Math.max(...e.leftEdge.map((p:any,i:number)=>Math.hypot(p.x-e.rightEdge[i]?.x,p.y-e.rightEdge[i]?.y)).filter(Number.isFinite)).toFixed(2);const t:any={penna:'s1-fineliner-308',carta:'cold-press',tono:'white',rompi:false,ritocchi:{}};return 'largh. con ritocco della linea '+w(valutaInchiostro(s,t,8)[0])+' mm, col banco Tratto toccato a 0.5: '+w(valutaInchiostro(s,{...t,ritocchi:{baseWidthMm:.5,maxWidthMm:.6}},8)[0])+' mm'})());
console.log('## 2 verso del tracciato');
let ug=0;for(const p of PEN_STRATEGY_ORDER){const mk=(v:any)=>G.valuta({X:linea({penna:p,verso:v},{lungo:{width:{grafico:[{u:0,v:.3},{u:1,v:2}]}}})} as any,'X',{seme:'a'}).strokes[0];const a=mk('avanti'),b=mk('indietro');if(p===PEN_STRATEGY_ORDER[0])console.log('direction',a.direction,b.direction);if(vis(evaluateStrokeGeometry(a,undefined,{rasterPxPerMm:4}))===vis(evaluateStrokeGeometry(b,undefined,{rasterPxPerMm:4})))ug++}
console.log('avanti = indietro in',ug,'penne su 30');
const righe=tutteLeRighe({X:linea()} as any,'X');console.log('riga nella scheda:',righe.filter(x=>/verso/.test(x.indirizzo)).map(x=>x.indirizzo+' «'+x.nome+'»').join(';'));
console.log('## 3 spessore liscio attraverso il giunto, salva/riapri tratti');
{const l:any={A:linea(undefined,{lungo:{width:{grafico:[{u:0,v:1},{u:1,v:2.2}]}}}),B:linea(undefined,{lungo:{width:{grafico:[{u:0,v:.4},{u:1,v:.6}]}}}),O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'A'}],regole:[{nome:'r',dove:{parte:'a',etichetta:'fine'},cosa:'B',come:{valori:{width:'liscio-in-curvatura'}}}]}};
const s=G.valuta(l,'O',{seme:'a'}).strokes;const b=parseStrokesJson(serializeStrokesJson(s));const w=(e:any,i:number)=>{const n=e.leftEdge.length,j=i<0?n+i:i;return Math.hypot(e.leftEdge[j].x-e.rightEdge[j].x,e.leftEdge[j].y-e.rightEdge[j].y).toFixed(3)};
console.log('tratti',s.length,'con spline risolte',s.filter(x=>x.solvedEnvelopeSplines).length,'dopo',b.filter(x=>x.solvedEnvelopeSplines).length);
s.forEach((x,i)=>{const e=evaluateStrokeGeometry(x),f=evaluateStrokeGeometry(b[i]);const k=(ev:any,j:number)=>ev.kinematics.at(j).widthScale?.toFixed(3);console.log(x.id,'moltiplicatore spessore inizio/fine prima',k(e,0),k(e,-1),'dopo',k(f,0),k(f,-1),'uguale',vis(e)===vis(f))});}
console.log('## 4 fiori inventati: dove si aprono, nomi doppi');
const all:[string,any][]=[['foglio',F],['banco',B],['nodi',N]];const nomi:Record<string,string[]>={};const add=(v:string,lb:any)=>{for(const k of Object.keys(lb))(nomi[k]??=[]).push(v)};
for(const [v,a] of all){console.log(v,a.map((x:any)=>x.nome).join(', '));for(const x of a)add(v,x.libreria)}console.log('lente',L.DISEGNI_INVENTATI.map(x=>x.nome).join(', '));add('lente',L.INVENTATI);console.log('albero',Object.keys(A));for(const v of Object.values(A) as any[]){if(Array.isArray(v)){console.log('  ',v.map((x:any)=>x.nome).join(', '));for(const x of v)x.libreria&&add('albero',x.libreria)}}
console.log('chiavi presenti in piu versioni:',Object.entries(nomi).filter(([,v])=>new Set(v).size>1).map(([k,v])=>k+' ['+[...new Set(v)].join(',')+']').join('; '));
console.log('## 5 variabili della mappa senza riga nella scheda completa');
const righeTutte=new Set<string>();for(const d of DISEGNI)for(const id of Object.keys(d.libreria))for(const x of tutteLeRighe(d.libreria,id))righeTutte.add(x.indirizzo);
const re=(m:string)=>new RegExp('^'+m.replace(/<indirizzo>/g,'.+').replace(/<[^>]+>/g,'[^/]+')+'$');
console.log(VARIABILI.filter(v=>v.cosa!=='valore'&&![...righeTutte].some(a=>re(v.indirizzo).test(a))).map(v=>v.cosa+':'+v.indirizzo).join('\n'));
console.log('indirizzi in scheda',righeTutte.size,[...righeTutte].filter(x=>/penna/.test(x)).join(','));
})();
