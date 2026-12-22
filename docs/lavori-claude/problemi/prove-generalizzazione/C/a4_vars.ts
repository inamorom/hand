import {valuta,C,linea,curvK,deg,wrap,VARIABILI,grafico} from './lib';
const f=(x:number)=>+x.toFixed(2);
const strip=(r:any)=>JSON.stringify([r.strokes,r.aperture.map((a:any)=>({...a,tratto:0})),r.giunti.map((g:any)=>({...g,origine:0})),r.ingombri]);
// drawing: root R holds part "o" (object O); all retouches come from outside, at address parte/o/...
const mk=(rit:any):any=>({
 L:linea('L',[{x:0,y:0},{x:20,y:5}],{etichette:['testa'],aperture:[{etichetta:'lungo',quante:4,da:10,a:90,direzione:30,giunto:{distanza:1,stacco:true}}],lungo:{width:{grafico:grafico([[0,1],[1,.5]])}},passaggi:[{tipo:'piega',valori:{gradi:10}},{tipo:'tira-verso-un-lato',valori:{forza:.1}}]}),
 F:{tipo:'linea',nome:'F',forma:{famiglia:'cesaro-curvature',parametri:{lengthMm:30}}},
 M:linea('M',[{x:0,y:0},{x:7,y:3}],{etichette:['testa']}),
 O:{tipo:'oggetto',nome:'O',etichette:['corpo'],parti:[{id:'l',oggetto:'L'},{id:'m',oggetto:'F',x:5,y:-30}],regole:[{nome:'r',dove:{parte:'l',etichetta:'lungo',quali:'pari'},cosa:'M',volte:1}],valori:{v:{valore:1,a:['parte/l/lungo/width/scala']}},passaggi:[{tipo:'non-si-toccano',valori:{margine:0}}]},
 X:{tipo:'oggetto',nome:'X',parti:[],regole:[{nome:'z',dove:{},cosa:'O'}]},
 R:{tipo:'oggetto',nome:'R',parti:[{id:'o',oggetto:'O',ritocchi:rit}],regole:[]}});
const T:Array<[string,string,any]>=[
 ['linea','parte/l/oggetto/etichette',['x']],['linea','parte/l/oggetto/grandezza',2],['linea','parte/l/oggetto/specchiato',true],['linea','parte/l/oggetto/ingombro',30],
 ['linea','parte/l/forma/punti',[{x:0,y:0},{x:1,y:9}]],['linea','parte/m/forma/famiglia','hobby-spline'],['linea','parte/m/forma/lengthMm',50],['linea','parte/m/forma/kappa0',.2],['linea','parte/m/forma/preset','spiral'],
 ['linea','parte/l/passaggi',[]],['linea','parte/l/passaggi/piega/spento',true],['linea','parte/l/passaggi/allunga/di',2],['linea','parte/l/passaggi/di-lato/di',2],['linea','parte/l/passaggi/piega/lungo',grafico([[0,0],[1,2]])],['linea','parte/l/passaggi/piega/spigoli',grafico([[.5,60]])],['linea','parte/l/passaggi/tremolio/onda',3],['linea','parte/l/passaggi/tira-verso-un-lato/forza',.5],['linea','parte/m/passaggi/tira-verso-un-lato/forza',.5],['linea','parte/l/passaggi/vector-field-warp/strength',.5],
 ['linea','parte/l/lungo/width/grafico',grafico([[0,1],[1,2]])],['linea','parte/m/lungo/width/grafico',grafico([[0,1],[1,2]])],['linea','parte/l/lungo/pressure/grafico',grafico([[0,1],[1,2]])],['linea','parte/l/lungo/pressure/scala',2],
 ['linea','parte/l/aperture/nuovo/quante',3],['linea','parte/l/penna/penna','nessuna'],['linea','parte/l/penna/colore','red'],['linea','parte/l/penna/verso','indietro'],['linea','parte/l/penna/ritocchi',{widthMm:2}],['linea','parte/l/penna/tremolio',1],
 ['gruppo','parte/l/aperture/lungo/quante',6],['gruppo','parte/l/aperture/lungo/da',30],['gruppo','parte/l/aperture/lungo/a',50],['gruppo','parte/l/aperture/lungo/irregolarita',30],['gruppo','parte/l/aperture/lungo/direzione',80],['gruppo','parte/l/aperture/lungo/attacchi',3],['gruppo','parte/l/aperture/lungo/visibile',false],['gruppo','parte/l/aperture/lungo/etichetta','q'],['gruppo','parte/l/aperture/lungo/continuitaPermesse',['spigolo']],['gruppo','parte/l/aperture/lungo/passaggi/tira-verso-un-lato/forza',1],['gruppo','parte/l/aperture/lungo/singole',{2:{dove:77}}],['gruppo','parte/l/aperture/lungo/giunto/distanza',9],
 ['giunto','regole/r/come/continuita','spigolo'],['giunto','regole/r/come/stacco',false],['giunto','regole/r/come/distanza',5],['giunto','regole/r/come/angolo',40],['giunto','regole/r/come/rispettoA','foglio'],['giunto','regole/r/come/capo','fine'],['giunto','regole/r/come/morbidezza',2],['giunto','regole/r/come/passaggi/tira-verso-un-lato/forza',1],['giunto','regole/r/come/passaggi',[{tipo:'tira-verso-un-lato',valori:{forza:1}}]],['giunto','regole/r/come/valori',{width:'liscio'}],
 ['regola','regole/r/dove/parte','m'],['regola','regole/r/dove/etichetta','fine'],['regola','regole/r/dove/quali','dispari'],['regola','regole/r/dove/tranne',true],['regola','regole/r/dove/lato','destra'],['regola','regole/r/dove/soloLibere',false],['regola','regole/r/scelta','F'],['regola','regole/r/cosa/passaggi/piega/gradi',50],['regola','regole/r/singoli',{2:{'giunto/angolo':90}}],['regola','regole/r/volte',2],
 ['oggetto','oggetto/etichette',['k']],['oggetto','oggetto/grandezza',2],['oggetto','oggetto/ingombro',50],['oggetto','oggetto/fuori',['fine']],['oggetto','parte/m/x',50],['oggetto','parte/m/y',50],['oggetto','parte/m/angolo',50],['oggetto','parte/m/oggetto','M'],['oggetto','valori/v',2],['oggetto','passaggi/non-si-toccano/margine',30],
];
const base=strip(valuta(mk({}),'R'));let ok=0;const no:string[]=[],mute:string[]=[];
for(const [c,a,v] of T){const r=valuta(mk({[a]:v}),'R');const ch=strip(r)!==base;if(ch)ok++;else (r.problemi.some(p=>p.testo.includes('non trova'))?no:mute).push(`${c}:${a}`)}
console.log(`indirizzi provati ${T.length}, funzionano ${ok}, rifiutati con avviso ${no.length}, nessun effetto e nessun avviso ${mute.length}`);
console.log('RIFIUTATI\n ',no.join('\n  '));console.log('MUTI\n ',mute.join('\n  '));
// Valore in plain-number fields
console.log('--- Valore scritto in un campo numerico');
const bad=(r:any)=>r.strokes.filter((s:any)=>s.spine.some((q:any)=>!Number.isFinite(q.p0.x+q.p3.y))).length;
const tryv=(n:string,lib:any,root='O')=>{try{const r=valuta(lib,root);console.log(n.padEnd(34),'tratti',r.strokes.length,'con NaN/persi',bad(r),'ingombri',JSON.stringify(r.ingombri.map((i:any)=>i.raggio)),'aperture NaN',r.aperture.filter((a:any)=>!Number.isFinite(a.pos.x)).length,'prob',r.problemi.map((p:any)=>p.testo))}catch(e){console.log(n.padEnd(34),'ERRORE',(e as Error).message)}};
const V={fisso:20,caso:5};
const B=(g:any={},x:any={},p:any={},q:any={},ln:any={})=>({L:linea('L',[{x:0,y:0},{x:50,y:0}],{aperture:[{etichetta:'g',quante:3,direzione:90,...g}],...ln}),M:linea('M',[{x:0,y:0},{x:7,y:3}]),O:{tipo:'oggetto',nome:'O',parti:[{id:'l',oggetto:'L',...p}],regole:[{nome:'r',dove:{etichetta:'g',...q},cosa:'M',...x}]}}) as any;
tryv('riferimento',B());
tryv('gruppo.da = Valore',B({da:V}));tryv('gruppo.a = Valore',B({a:V}));tryv('gruppo.irregolarita = Valore',B({irregolarita:V}));tryv('gruppo.attacchi = Valore',B({attacchi:{fisso:2}}));
tryv('ritocco aperture/g/da = Valore',B({},{},{ritocchi:{'aperture/g/da':V}}));
tryv('singole.dove = Valore',B({singole:{2:{dove:V}}}));tryv('singole.attacchi = Valore',B({singole:{2:{attacchi:{fisso:2}}}}));
tryv('parte.x = Valore',B({},{},{x:V}));tryv('parte.angolo = Valore',B({},{},{angolo:V}));
tryv('quali {ogni:Valore}',B({},{},{},{quali:{ogni:{fisso:2},da:1}}));
tryv('ingombro = Valore',B({},{},{},{},{etichette:['t'],ingombro:V}));
tryv('forma.punti x = Valore',{O:linea('O',[{x:0,y:0},{x:V,y:3}])});
tryv('valore con nome -> aperture/g/da',{...B(),O:{...B().O,valori:{k:{valore:V,a:['parte/l/aperture/g/da']}}}});
tryv('capo = turno',B({},{come:{capo:{turno:['inizio','fine']}}}));
{const r=valuta(B({},{come:{capo:{turno:['inizio','fine','inizio']},continuita:'spigolo'}}),'O');const q=valuta(B({},{come:{continuita:'spigolo'}}),'O');console.log('capo a turno uguale a capo inizio:',JSON.stringify(r.strokes)===JSON.stringify(q.strokes),r.problemi)}
{const r=valuta(B({},{come:{rispettoA:{turno:['foglio','apertura','foglio']},angolo:10}}),'O');const q=valuta(B({},{come:{angolo:10}}),'O');console.log('rispettoA a turno uguale ad apertura:',JSON.stringify(r.strokes)===JSON.stringify(q.strokes),r.problemi)}
