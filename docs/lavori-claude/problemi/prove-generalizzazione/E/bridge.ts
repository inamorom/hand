import { DISEGNI } from '@/composition/disegni';
import { grammatica as G, parseStrokesJson, serializeStrokesJson, listCurveGenerators } from '@/core';
import * as SP from '@/core/scenePopulation';
import { evaluateStrokeGeometry, evaluateScene, sceneToSvg, PEN_PRESETS } from '@/pen';
import { renderCompositionSvg } from '@/compositore/canvasView';
import { fingerprint } from '@/../tests/helpers/fingerprint';
const vis=(e:any)=>fingerprint({c:e.contours,r:e.rasterLayers.map((l:any)=>({b:l.boundsMm,d:l.rgba}))});
const len=(sp:any)=>sp.reduce((a:number,b:any)=>a+Math.hypot(b.p3.x-b.p0.x,b.p3.y-b.p0.y),0);
console.log('## A. disegni -> archetipo del compositore');
const mk=(id:string,lib:any,radice:string,ritocchi?:any)=>({id,label:id,shortLabel:id,description:'',iconSvgPath:'',defaultReachMm:0,defaultLoopCount:1,defaultAspectRatio:1,parts:[{id:'head',label:'h',role:'body',continuity:'G1',defaultRigidity:{rigidity:'rigid',flexibility:0,overlapRule:'forbid',maxOverlaps:0,boundsKind:'obb',paddingMm:1,freedomMode:'free-head'}}],grammarSource:{libreria:lib,radice,ritocchi}} as any);
for(const d of DISEGNI){
 const r=G.valuta(d.libreria,d.radice,{seme:'a'});
 const env=r.strokes.filter(s=>s.envelopes||s.solvedEnvelopeSplines).length, up=r.strokes.filter(s=>s.penUpBefore).length, pov=r.strokes.filter(s=>s.penOverrides).length;
 SP.registerElementArchetype(mk('g:'+d.id,d.libreria,d.radice));
 const spec=SP.addSingleObjectToSpec(SP.createBlankSceneSpec() as any,'g:'+d.id as any,{x:.5,y:.5} as any) as any; const sp2=spec.spec??spec;
 const sol=SP.solveScenePopulation(sp2); const sc=SP.toCompositionScene(sol);
 const env2=sc.strokes.filter(s=>s.envelopes||s.solvedEnvelopeSplines).length;
 console.log(d.id.padEnd(18),'tratti',r.strokes.length,'->',sc.strokes.length,'| con grafico spessore',env,'->',env2,'| penna su',up,'->',sc.strokes.filter(s=>s.penUpBefore).length,'| aperture',r.aperture.length,'-> 0 | arch usato',sol.elements[0]?.archetypeId);
}
console.log('## A2 ritocchi della sorgente');
{const d=DISEGNI[0];const inp:any={instanceId:'x',seed:1,scale:1,reachMm:0,aspectRatio:1,loopCount:1,flexibility:0};
const senza=SP.buildLocalPartsFromGrammar({libreria:d.libreria,radice:d.radice},inp);const con=SP.buildLocalPartsFromGrammar({libreria:d.libreria,radice:d.radice,ritocchi:{'oggetto/grandezza':3,'parte/centro/aperture/corona/quante':3}},inp);
console.log('con ritocchi uguale a senza:',fingerprint(senza)===fingerprint(con),'spine',senza[0].spines.length,con[0].spines.length);
for(const k of ['reachMm','aspectRatio','loopCount','flexibility'])console.log(k,'x3 cambia il disegno della grammatica:',fingerprint(SP.buildLocalPartsFromGrammar({libreria:d.libreria,radice:d.radice},{...inp,[k]:3}))!==fingerprint(senza));}
console.log('## A3 salvataggio e riapertura in una sessione nuova (l archetipo non e registrato)');
{const sp=(SP.addSingleObjectToSpec(SP.createBlankSceneSpec() as any,'g:soffione' as any,{x:.5,y:.5} as any) as any);const spec=sp.spec??sp;const json=JSON.stringify(spec).replaceAll('g:soffione','g:mai-registrato');const s=SP.solveScenePopulation(JSON.parse(json));
console.log('archetipo chiesto g:..., nel json libreria?',/"libreria"/.test(json),'| elemento id',s.elements[0]?.archetypeId,'| nome del corpo disegnato:',SP.getElementArchetype('g:mai-registrato' as any).label);
const a=JSON.stringify(s.elements[0].parts.map(p=>p.spines.length));const sr=(SP.addSingleObjectToSpec(SP.createBlankSceneSpec() as any,'rosetta-stelo' as any,{x:.5,y:.5} as any) as any);const s2=SP.solveScenePopulation(sr.spec??sr);console.log('parti',a,'rosetta',JSON.stringify(s2.elements[0].parts.map(p=>p.spines.length)));}
console.log('## B. scena del compositore -> Studio / grammatica');
{const spec=SP.SCENE_POPULATION_PRESETS[SP.SCENE_PRESET_ORDER[0]];const sol=SP.solveScenePopulation(spec);
const payload=JSON.stringify({spec,telemetry:sol.telemetry});
try{console.log('parseStrokesJson(Copia JSON):',parseStrokesJson(payload).length)}catch(e){console.log('parseStrokesJson(Copia JSON) ERRORE:',(e as Error).message)}
try{const r=G.valuta(JSON.parse(payload) as any,'spec',{seme:'a'});console.log('G.valuta(Copia JSON): tratti',r.strokes.length,r.problemi.map(p=>p.testo).slice(0,2))}catch(e){console.log('G.valuta ERRORE:',(e as Error).message)}
const svg0=renderCompositionSvg(sol,{monochromeBlack:true});
const spec2={...spec,penId:'s2-pocket-brush'} as any;const sol2=SP.solveScenePopulation(spec2);
console.log('spec.penId pennello vs fineliner: SVG del compositore identico:',renderCompositionSvg(sol2,{monochromeBlack:true})===svg0,'| penna in toCompositionScene(solved):',SP.toCompositionScene(sol2).strokes[0].penId,'| larghezze nel SVG:',[...new Set([...svg0.matchAll(/stroke-width="([^"]+)"/g)].map(m=>m[1]))].join(','));
const sc=SP.toCompositionScene(sol);console.log('toCompositionScene strokes',sc.strokes.length,'con envelopes',sc.strokes.filter(s=>s.envelopes).length);}
console.log('## C. JSON dei tratti: cosa si perde');
{const d=DISEGNI.find(x=>x.id==='nastro')??DISEGNI[0];
 for(const d of DISEGNI){const r=G.valuta(d.libreria,d.radice,{seme:'a'});const back=parseStrokesJson(serializeStrokesJson(r.strokes));let diff=0,sol=0;r.strokes.forEach((s,i)=>{if(s.solvedEnvelopeSplines)sol++;if(vis(evaluateStrokeGeometry(s))!==vis(evaluateStrokeGeometry(back[i])))diff++});console.log(d.id.padEnd(18),'tratti',r.strokes.length,'con spline risolte ai giunti',sol,'| diversi dopo salva/riapri',diff)}
 const s:any={...G.valuta(DISEGNI[0].libreria,DISEGNI[0].radice,{seme:'a'}).strokes[0],recordedPressures:[.1,1,.2],recordedTilts:[1,.2,1]};const b:any=parseStrokesJson(serializeStrokesJson([s]))[0];console.log('campi persi:',Object.keys(s).filter(k=>!(k in b)).join(','));}
console.log('## D. famiglie di curve visibili alla grammatica:',listCurveGenerators().map(g=>g.id).join(','));
