import * as m from '../../pr17/src/core/spineRules';
import { generateDerivativeChainSpine } from '../../pr17/src/core/spineChains';
import { fitPolylineToRule3Knots } from '../../pr17/src/spine/graphEditor';
const D=180/Math.PI; const cl=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
// same steps as src/spine/main.ts:4245 unlockToFreeGraph (kappa channel)
const unlock=(r:any)=>{const tel=r.telemetry;const knots=fitPolylineToRule3Knots(tel.map((p:any)=>({u:cl(p.u,0,1),v:p.kappa*D*10})),{maxKnots:7,relTolerance:.02});
 return generateDerivativeChainSpine({startAngleDeg:cl(Math.round(tel[0].thetaRad*D),-180,180),links:[{id:'x',label:'x',lengthMm:cl(Math.round(r.arcLengthMm),10,200),driveOrder:'curvature',scale:1,joinContinuity:'G2',knots}]});};
const cases:any={
 'start-jet default':m.generateStartJetSpine(), 'start-jet 5 onde':m.generateStartJetSpine({swayAmpDegPerCm:80,swayCycles:5,kappaRateDegPerCm2:0,kappaAccelDegPerCm3:0,lengthMm:120}),'start-jet 240mm':m.generateStartJetSpine({lengthMm:240,kappa0DegPerCm:6,kappaRateDegPerCm2:0,kappaAccelDegPerCm3:0}),
 'aesthetic default':m.generateAestheticLawSpine(),'elastica default':m.generateHeavyElasticaSpine(),
 'homing default':m.generateHomingSteeringSpine(),'homing 320 orbita':m.generateHomingSteeringSpine({maxLengthMm:320,orbitBias:1}),
 'bridge mvc':m.generateTwoEndBridgeSpine(),'bridge biarc':m.generateTwoEndBridgeSpine({solver:'biarc'}),'bridge hobby bulge':m.generateTwoEndBridgeSpine({solver:'hobby-g2',bulgeMm:20}),
 'traits default':m.generateShapeTraitsSpine(),'corridor default':m.generateCorridorGlideSpine(),'corridor 320':m.generateCorridorGlideSpine({lengthMm:320})};
for(const k in cases){const r=cases[k],u=unlock(r);const a=r.exit.pos,b=u.exit.pos;console.log(k.padEnd(20),'L',r.arcLengthMm.toFixed(1),'->',u.arcLengthMm.toFixed(1),'tip moved mm',Math.hypot(a.x-b.x,a.y-b.y).toFixed(1),'exit angle drift',((u.telemetry.at(-1)!.thetaRad-r.telemetry.at(-1).thetaRad)*D).toFixed(1));}
