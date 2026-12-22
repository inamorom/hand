import {valuta,C,linea,maxKink,curvK,deg,wrap,lunghezza,VARIABILI,grafico} from './lib';
import {CORONE,FIORI,NASTRO,DISEGNI} from '@dis/index';
const f=(x:number)=>+x.toFixed(2);
const pt=(p:any)=>`(${f(p.x)},${f(p.y)})`;
const Stelo=linea('Stelo',[{x:0,y:0},{x:20,y:0}]);
const all={...CORONE,...FIORI,...NASTRO} as any;
const attach=(lib:any,cosa:string,come:any={},extra:any={})=>valuta({...lib,Stelo,O:{tipo:'oggetto',nome:'O',parti:[{id:'s',oggetto:'Stelo'}],regole:[{nome:'r',dove:{parte:'s',etichetta:'fine'},cosa,come,...extra}]}},'O');
// 1. every drawing attached whole to the end of a stem, liscio: angle at joint and gap
console.log('--- disegni interi attaccati alla fine di uno stelo (20,0)->, giunto liscio');
for(const d of DISEGNI)for(const come of [{}, {capo:'fine'}]){const r=attach(d.libreria,d.radice,come as any);const b=r.strokes[1];if(!b)continue;
 const st=come&&(come as any).capo==='fine'?curvK(b.spine[b.spine.length-1],1):curvK(b.spine[0],0);
 const a=(come as any).capo==='fine'?st.ang+Math.PI:st.ang;
 console.log(d.id,JSON.stringify(come),'primo tratto',b.id,'gomito',f(deg(wrap(a))),'distanza dal giunto',f(Math.hypot(st.pos.x-20,st.pos.y)),'prob',r.problemi.map(p=>p.testo).slice(0,2));}
// 2. rigidity: two loose parts, attached liscio vs spigolo: relative distance
console.log('--- oggetto di 2 parti sciolte: distanza tra le parti (deve essere sempre uguale)');
const lib:any={Arco:linea('Arco',[{x:0,y:0},{x:5,y:8},{x:15,y:8}]),Due:{tipo:'oggetto',nome:'Due',parti:[{id:'a',oggetto:'Arco'},{id:'b',oggetto:'Arco',x:15,y:8}],regole:[]}};
for(const come of [{continuita:'spigolo'},{continuita:'liscio'},{continuita:'spigolo',capo:'fine'},{continuita:'liscio',capo:'fine'}] as any[]){const r=attach(lib,'Due',come);const [s,a,b]=r.tratti;
 const dir=(t:any)=>deg(Math.atan2(t.punti.at(-1).y-t.punti[0].y,t.punti.at(-1).x-t.punti[0].x));
 console.log(JSON.stringify(come),'fine a',pt(a.punti.at(-1)),'inizio b',pt(b.punti[0]),'vuoto a-b',f(Math.hypot(a.punti.at(-1).x-b.punti[0].x,a.punti.at(-1).y-b.punti[0].y)),'direzioni a,b',f(dir(a)),f(dir(b)),'prob',r.problemi.length)}
// first part with x,y / angolo
const lib2:any={Arco:Stelo,Spostato:{tipo:'oggetto',nome:'Spostato',parti:[{id:'a',oggetto:'Arco',x:4,y:6,angolo:30}],regole:[]}};
for(const c of ['liscio','spigolo'])  {const r=attach(lib2,'Spostato',{continuita:c});const e=curvK(r.strokes[1].spine[0],0);console.log('prima parte con posa x4 y6 30°,',c,': inizio',pt(e.pos),'invece di (20,0), gomito',f(deg(e.ang)),'legatoInizio',r.tratti[1].legatoInizio,'penUpBefore',r.strokes[1].penUpBefore)}
// 3. capo fine of a chain object
const lib3:any={Tre:{tipo:'oggetto',nome:'Tre',parti:[{id:'a',oggetto:'Stelo'}],regole:[{nome:'c',dove:{etichetta:'fine'},cosa:'Stelo',volte:2,come:{continuita:'spigolo',angolo:30}}]}};
for(const capo of ['inizio','fine']){const r=attach(lib3,'Tre',{capo,continuita:'liscio'});console.log('catena di 3 attaccata per',capo,r.tratti.slice(1).map(t=>pt(t.punti[0])+'->'+pt(t.punti.at(-1))).join(' '), 'giunto in (20,0): capo finale della catena a', pt(r.tratti.at(-1)!.punti.at(-1)))}
// 4. Oggetto vs Linea abilities by address
console.log('--- stesso ritocco su una Linea e su un Oggetto che la contiene');
const L=linea('L',[{x:0,y:0},{x:20,y:0}],{lungo:{width:{grafico:grafico([[0,1],[1,.5]])}}});
const W:any={tipo:'oggetto',nome:'W',parti:[{id:'l',oggetto:'L'}],regole:[]};
const rits:any={'oggetto/grandezza':2,'oggetto/specchiato':true,'oggetto/seme':'z','passaggi/allunga/di':2,'passaggi/piega/gradi':90,'passaggi/di-lato/di':2,'passaggi/tremolio/mm':1,'penna/penna':'s-bic-ballpoint','penna/colore':'#ff0000','penna/verso':'indietro','penna/tremolio':.5,'lungo/width/scala':2,'lungo/pressure/scala':2,'lungo/pressure/grafico':grafico([[0,1],[1,.2]]),'aperture/fine/direzione':45,'aperture/fine/quante':3,'aperture/fine/attacchi':2,'aperture/fine/da':50,'aperture/inizio/quante':0};
const strip=(r:any)=>JSON.stringify([r.strokes,r.aperture.map((a:any)=>({...a,tratto:0}))]);
for(const [k,v] of Object.entries(rits)){const out=['L','W'].map(id=>{const m=(rt:any)=>attach({L,W},id,{}, {ritocchi:rt});const a=m({}),b=m({[k]:v});return (strip(a)!==strip(b)?'cambia':'NIENTE')+(b.problemi.length?' (detto)':'')});console.log(k.padEnd(28),'Linea:',out[0].padEnd(18),'Oggetto:',out[1])}
