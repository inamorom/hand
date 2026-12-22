import {valuta,C,linea,curvK,deg,wrap,grafico,maxKink} from './lib';
const f=(x:number)=>+x.toFixed(3);
// massimo giro in 1 mm di linea
const giro=(p:any[])=>{let m=0;for(let i=1;i<p.length-1;i++){let j=i,s=0;while(j<p.length-1&&s<1){s+=Math.hypot(p[j].x-p[j-1].x,p[j].y-p[j-1].y);j++}const a=Math.atan2(p[i].y-p[i-1].y,p[i].x-p[i-1].x),b=Math.atan2(p[j].y-p[j-1].y,p[j].x-p[j-1].x);m=Math.max(m,Math.abs(deg(wrap(b-a))))}return f(m)};
const l=(p:any[])=>({L:{...linea('L',[{x:0,y:0},{x:12,y:8,continuita:'spigolo'},{x:25,y:0},{x:40,y:6}]),passaggi:p}} as any);
for(const F of [0,.01,.05,.2]){const r=valuta(l(F?[{tipo:'tira-verso-un-lato',valori:{forza:F}}]:[]),'L');console.log('forza',F,'gomito secco',f(maxKink(r.strokes[0].spine)),'giro massimo in 1 mm',giro(r.tratti[0].punti),'segmenti',r.strokes[0].spine.length,'prob',r.problemi.length)}
for(const n of [1,2,3]){const r=valuta(l(Array(n).fill({tipo:'vector-field-warp'})),'L');console.log('warp x',n,f(maxKink(r.strokes[0].spine)),giro(r.tratti[0].punti))}
const g0=grafico([[0,1],[1,.4]]),g1=grafico([[0,1.6],[1,1]]);
const go=(come:any)=>{const r=valuta({a:linea('a',[{x:0,y:0},{x:10,y:0}],{lungo:{width:{grafico:g0}}}),b:linea('b',[{x:0,y:0},{x:10,y:0}],{lungo:{width:{grafico:g1}}}),O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'a'}],regole:[{nome:'r',dove:{parte:'a',etichetta:'fine'},cosa:'b',come:{valori:{width:'spigolo'},...come}}]}} as any,'O');
 return r.strokes.map((s:any)=>{const q=s.solvedEnvelopeSplines?.width;return s.id+': '+(q?q.knots.map((k:any)=>f(k.value)).join('->'):s.envelopes?.channels.width?'(non risolto) '+s.envelopes.channels.width.knots.map((k:any)=>k.v).join('->'):'nessuno spessore')}).join(' | ')+' prob '+r.problemi.length};
console.log('normale   ',go({}));console.log('raccordo  ',go({distanza:3}));console.log('capo fine ',go({capo:'fine'}));
const r=valuta({F:{tipo:'linea',nome:'F',forma:{famiglia:'derivative-graph-chain'}}} as any,'F');console.log('derivative-graph-chain via core/index:',r.problemi.map(p=>p.testo),'lunghezza disegnata',r.tratti[0].punti.length);
