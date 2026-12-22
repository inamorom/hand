import {valuta,C,linea,curvK,deg,wrap,VARIABILI,grafico,lunghezza,variabile} from './lib';
import {CORONE,FIORI,NASTRO} from '@dis/index';
import '@core/envelopes';
const f=(x:number)=>+x.toFixed(3);
const pt=(p:any)=>`(${f(p.x)},${f(p.y)})`;
const S1=linea('S',[{x:0,y:0},{x:10,y:0}]);
console.log('--- A. catena: ritocco di una sola volta');
{const mk=(singoli:any)=>({S:S1,O:{tipo:'oggetto',nome:'O',parti:[{id:'s',oggetto:'S'}],regole:[{nome:'c',dove:{etichetta:'fine'},cosa:'S',volte:5,singoli}]}}) as any;
 for(const s of [{}, {1:{'passaggi/allunga/di':3}},{3:{'passaggi/allunga/di':3}}]){const r=valuta(mk(s),'O');console.log(JSON.stringify(s),'lunghezze',r.tratti.map(t=>f(lunghezza(t.punti))).join(' '),'prob',r.problemi.map(p=>p.testo))}
 const N:any={...NASTRO};const n0=valuta(N,'Nastro ricalcato');N['Nastro ricalcato']=JSON.parse(JSON.stringify(N['Nastro ricalcato']));N['Nastro ricalcato'].regole[0].singoli={3:{'passaggi/allunga/di':20}};const n1=valuta(N,'Nastro ricalcato');N['Nastro ricalcato'].regole[0].singoli={1:{'passaggi/allunga/di':20}};const n2=valuta(N,'Nastro ricalcato');
 for(const [k,n] of [['base',n0],['singoli 3',n1],['singoli 1',n2]] as any)console.log(' nastro ricalcato',k,n.tratti.map((t:any)=>f(lunghezza(t.punti)).toFixed(0)).join(' '),n.problemi.length)}
console.log('--- B. catena che si divide: "a turno" tra le due sorelle');
{const Y=linea('Y',[{x:0,y:0},{x:10,y:0}],{fine:false,aperture:[{etichetta:'fine',quante:2,da:100,a:100}]});
 const r=valuta({Y,O:{tipo:'oggetto',nome:'O',parti:[{id:'s',oggetto:'Y'}],regole:[{nome:'c',dove:{etichetta:'fine'},cosa:'Y',volte:3,come:{continuita:'spigolo',angolo:{turno:[30,-30]}}}]}} as any,'O');
 const starts=new Set(r.tratti.map(t=>pt(t.punti.at(-1))));console.log('tratti',r.tratti.length,'fini distinte',starts.size)}
console.log('--- C. Dove: parti interne e regole che non trovano niente');
{const lib:any={S:S1,G:linea('G',[{x:0,y:0},{x:4,y:0}]),P:{tipo:'oggetto',nome:'P',parti:[{id:'gambo',oggetto:'S'},{id:'foglia',oggetto:'S',y:20}],regole:[]}};
 const R=(dove:any,extra:any={})=>valuta({...lib,O:{tipo:'oggetto',nome:'O',parti:[{id:'pianta',oggetto:'P'}],regole:[{nome:'r',dove,cosa:'G',...extra}]}},'O');
 for(const d of [{parte:'pianta',etichetta:'fine'},{parte:'pianta/foglia',etichetta:'fine'},{parte:'foglia',etichetta:'fine'},{parte:'piannta',etichetta:'fine'},{etichetta:'punta'},{parte:'pianta',etichetta:'fine',quali:[7]}]){const r=R(d);console.log(JSON.stringify(d),'attaccate',r.giunti.length,'prob',r.problemi.length)}
 const r=R({parte:'pianta',etichetta:'fine'},{singoli:{9:{'passaggi/piega/gradi':90}},come:{distnza:5}});console.log('singoli 9 (non esiste) e come.distnza (refuso):',r.giunti.length,'prob',r.problemi.map(p=>p.testo));
 const q=valuta({...lib,O1:{tipo:'oggetto',nome:'O1',parti:[{id:'pianta',oggetto:'P'}],regole:[{nome:'r',dove:{etichetta:'fine'},cosa:'G'}]},O:{tipo:'oggetto',nome:'O',parti:[{id:'o',oggetto:'O1',ritocchi:{'regole/r/come/distnza':5,'regole/r/come/passaggi/tira-verso-un-lato/forza':1}}],regole:[]}},'O');console.log('ritocchi da fuori sul giunto con refuso: prob',q.problemi.length)}
console.log('--- D. non si toccano');
{const lib:any={T:linea('T',[{x:0,y:0},{x:6,y:0},{x:6,y:6}],{etichette:['testa'],passaggi:[{tipo:'allunga',valori:{di:{fisso:3,caso:2.8}}}]}),
  B:linea('B',[{x:0,y:0},{x:60,y:0}],{aperture:[{etichetta:'g',quante:7,direzione:90}]})};
 const O=(passi:any[],extra:any={},parti:any[]=[{id:'b',oggetto:'B'}])=>({...lib,...extra,O:{tipo:'oggetto',nome:'O',parti,regole:[{nome:'r',dove:{etichetta:'g'},cosa:'T'}],passaggi:passi}}) as any;
 const r=valuta(O([{tipo:'non-si-toccano',valori:{margine:2,tentativi:60}}]),'O',{seme:'b',spiega:true});
 const m=new Map<string,Set<any>>();for(const v of r.valori){const k=v.percorso+'|'+v.indirizzo;(m.get(k)??m.set(k,new Set()).get(k)!).add(v.valore)}
 const dup=[...m].filter(([,s])=>s.size>1);console.log('spiega: valori raccontati',r.valori.length,'variabili con piu di un valore diverso',dup.length,'esempio',dup[0]?.[0],[...(dup[0]?.[1]??[])].slice(0,5).map(f));
 // two lines crossing without label; loose parts
 const r2=valuta({...lib,O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'T'},{id:'b',oggetto:'T',x:1}],regole:[],passaggi:[{tipo:'non-si-toccano',valori:{margine:2}}]}},'O');console.log('due parti sciolte sovrapposte: ingombri',JSON.stringify(r2.ingombri.map(i=>[f(i.centro.x),f(i.raggio)])),'prob',r2.problemi.length);
 // two steps
 let hid=0,tot=0;const Two:any={...lib,T2:{...lib.T,etichette:['testa','foglia']}};
 // labels on two lines: alternate
 for(let i=0;i<40;i++){const L:any={...lib,F:{...lib.T,etichette:['foglia']},C1:{tipo:'oggetto',nome:'C1',parti:[{id:'t',oggetto:'T'}],regole:[{nome:'f',dove:{etichetta:'inizio'},cosa:'F',come:{angolo:{fisso:0,caso:90}}}]}};
  const x=valuta({...L,O:{tipo:'oggetto',nome:'O',parti:[{id:'b',oggetto:'B'}],regole:[{nome:'r',dove:{etichetta:'g',},cosa:'C1'}],passaggi:[{tipo:'non-si-toccano',nome:'n1',valori:{etichetta:'testa',margine:0,tentativi:40}},{tipo:'non-si-toccano',nome:'n2',valori:{etichetta:'foglia',margine:0,tentativi:40}}]}},'O',{seme:'s'+i});
  const te=x.ingombri.filter(q=>q.etichetta==='testa');let c=0;for(let a=0;a<te.length;a++)for(let b=0;b<a;b++)c+=Math.max(0,te[a].raggio+te[b].raggio-Math.hypot(te[a].centro.x-te[b].centro.x,te[a].centro.y-te[b].centro.y));
  if(c>.05){tot++;if(!x.problemi.some(p=>p.testo.includes('«testa»')))hid++}}
 console.log('due "non si toccano" (testa, foglia), 40 semi: teste che si toccano alla fine',tot,'di cui senza avviso',hid)}
console.log('--- E. valori al giunto per canale');
{const ch=['width','pressure','tilt','azimuth','speed','wetness'];
 const g0=grafico([[0,1],[1,.4]]),g1=grafico([[0,1.6],[1,1]]);
 const val=(st:any,c:string,u:number)=>{const s=st.solvedEnvelopeSplines?.[c];return s?'risolto':'no'};
 for(const c of ch){const a=linea('a',[{x:0,y:0},{x:10,y:0}],{lungo:{[c]:{grafico:g0}}}),b=linea('b',[{x:0,y:0},{x:10,y:0}],{lungo:{[c]:{grafico:g1}}});
  const run=(come:any,gruppo:any={},cosa='b',extra:any={})=>valuta({a:{...a,fine:gruppo},b,O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'a'}],regole:[{nome:'r',dove:{etichetta:'fine'},cosa,come:{valori:{[c]:'liscio'},...come}},...(extra.regole??[])]}} as any,'O');
  const ok=(r:any)=>r.strokes.map((s:any)=>val(s,c,0)).join('/')+(r.problemi.length?' detto':'');
  console.log(c.padEnd(9),'normale',ok(run({})),'| distanza 3 penna giu (raccordo)',ok(run({distanza:3})),'| capo fine',ok(run({capo:'fine'})),'| due rami alla stessa fine',ok(run({}, {attacchi:2},'b',{regole:[{nome:'r2',dove:{etichetta:'fine'},cosa:'b',come:{angolo:20,continuita:'spigolo',valori:{[c]:'liscio'}}}]})));}
 const r=valuta({a:linea('a',[{x:0,y:0},{x:10,y:0}],{lungo:{width:{grafico:g0}},aperture:[{etichetta:'m',quante:1,direzione:40}]}),b:linea('b',[{x:0,y:0},{x:10,y:0}],{lungo:{width:{grafico:g1}}}),O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'a'}],regole:[{nome:'r',dove:{etichetta:'m'},cosa:'b',come:{valori:{width:'liscio'}}},{nome:'i',dove:{etichetta:'inizio'},cosa:'b',come:{valori:{width:'liscio'}}}]}} as any,'O');console.log('ramo a meta linea / attaccato all inizio:',r.strokes.map((s:any)=>val(s,'width',0)).join('/'),'prob',r.problemi.length)}
console.log('--- F. raccordo');
{const arc=linea('arc',[{x:0,y:0},{x:10,y:5},{x:20,y:0}],{penna:{penna:'s-bic-ballpoint',colore:'#f00',tremolio:.4,ritocchi:{nibWidthMm:3}},lungo:{width:{grafico:grafico([[0,1],[1,2.5]])}}});
 const r=valuta({arc,O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'arc'}],regole:[{nome:'r',dove:{etichetta:'fine'},cosa:'arc',come:{continuita:'liscio-in-curvatura',distanza:8}}]}} as any,'O');
 for(const s of r.strokes)console.log(s.id,'penna',s.penId,s.inkColor,'ritocchi',JSON.stringify(s.penOverrides),'tremolio',JSON.stringify(s.wobble),'spessore ai capi',JSON.stringify(s.envelopes?.channels.width?.knots.map((k:any)=>k.v)),'k inizio',f(curvK(s.spine[0],0).k),'k fine',f(curvK(s.spine.at(-1)!,1).k))}
