import {valuta,C,linea,maxKink,curvK,deg,wrap,lunghezza} from './lib';
import '@core/curveGenerators';
import {CORONE,FIORI,NASTRO} from '@dis/index';
const fams=C.listCurveGenerators().map((d:any)=>d.id);
const P:any={};
for(const f of fams)P[f]={tipo:'linea',nome:f,forma:{famiglia:f}};
P['mano-dritta']=linea('mano-dritta',[{x:0,y:0},{x:10,y:0}]);
P['mano-corta']=linea('mano-corta',[{x:0,y:0},{x:3,y:0}]);
P['mano-S']=linea('mano-S',[{x:0,y:0},{x:10,y:6},{x:20,y:0},{x:30,y:5}]);
P['mano-spigolo']=linea('mano-spigolo',[{x:0,y:0},{x:10,y:6,continuita:'spigolo'},{x:20,y:0},{x:30,y:5}]);
P.Occhiello=FIORI.Occhiello;P.Viticcio=CORONE.Viticcio;
const names=Object.keys(P);
const tab:any={};
for(const cont of ['liscio','liscio-pari-velocita','liscio-in-curvatura'])for(const capo of ['inizio','fine']){
 let worstA:any=[0],worstV:any=[0],worstK:any=[0],kinks:any[]=[],len:any[]=[],prob=0,n=0;
 for(const a of names)for(const b of names){
  const lib:any={A:P[a],B:P[b],O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'A'}],regole:[{nome:'r',dove:{parte:'a',etichetta:'fine'},cosa:'B',come:{continuita:cont,capo}}]}};
  const r=valuta(lib,'O');n++;prob+=r.problemi.length;
  const [sa,sb]=r.strokes;const ea=curvK(sa.spine[sa.spine.length-1],1);
  const last=sb.spine[sb.spine.length-1];
  let eb=capo==='inizio'?curvK(sb.spine[0],0):curvK(last,1);
  if(capo==='fine')eb={...eb,ang:wrap(eb.ang+Math.PI),k:-eb.k};
  const da=Math.abs(deg(wrap(ea.ang-eb.ang))), dv=Math.abs(ea.speed-eb.speed)/ea.speed, dk=Math.abs(ea.k-eb.k);
  const sola=valuta(lib,'B');const k0=maxKink(sola.strokes[0].spine);const k1=maxKink(sb.spine);
  const L0=lunghezza(sola.tratti[0].punti),L1=lunghezza(r.tratti[1].punti);
  if(da>worstA[0])worstA=[da,a,b];if(dv>worstV[0])worstV=[dv,a,b];if(dk>worstK[0])worstK=[dk,a,b,ea.k,eb.k];
  if(k1-k0>3)kinks.push([+(k1-k0).toFixed(1),a,b]);
  if(Math.abs(L1/L0-1)>.1)len.push([+(L1/L0).toFixed(2),a,b,L0.toFixed(1)+'->'+L1.toFixed(1)]);
 }
 kinks.sort((x,y)=>y[0]-x[0]);len.sort((x,y)=>Math.abs(Math.log(y[0]))-Math.abs(Math.log(x[0])));
 console.log(`\n${cont} / ${capo}: ${n} coppie, prob ${prob}\n  angolo max`,worstA[0].toFixed(3),worstA.slice(1).join('->'),cont.includes('velocita')?'| velocita max err '+worstV[0].toFixed(3):'',cont.includes('curvatura')?'| dk max '+worstK[0].toExponential(2)+' '+worstK.slice(1).join(' '):'');
 console.log('  gomiti NUOVI dentro la linea attaccata >3 gradi:',kinks.length,JSON.stringify(kinks.slice(0,6)),'mediana',kinks[kinks.length>>1]?.[0]);
 console.log('  lunghezza cambiata >10%:',len.length,JSON.stringify(len.slice(0,6)));
}
