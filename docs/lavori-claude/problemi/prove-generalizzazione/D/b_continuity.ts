import { generateDerivativeChainSpine, DERIVATIVE_CHAIN_PRESETS } from '../../pr17/src/core/spineChains';
const orders = ['angle','curvature','curvature-rate','curvature-accel'] as const;
const kn: any = { angle:[[0,0],[.5,20],[1,70]], curvature:[[0,10],[.5,30],[1,60]], 'curvature-rate':[[0,8],[.5,-4],[1,12]], 'curvature-accel':[[0,3],[.5,-5],[1,6]] };
const L=(id:string,o:any,join:any)=>({id,label:id,lengthMm:40,driveOrder:o,scale:1,joinContinuity:join,knots:kn[o].map(([u,v]:any)=>({u,v,continuity:'C2',spanMode:'auto'}))});
const D=180/Math.PI;
console.log('first link curvature; jump at the joint (default anchor): dTheta deg | dKappa deg/cm | dKappa\' deg/cm2 -> reached');
for (const j of ['G1','G2','G3'] as const) for (const o of orders) {
  const r = generateDerivativeChainSpine({startAngleDeg:0, links:[L('a','curvature','G2'), L('b',o,j)] as any});
  const b = r.linkBoundaries[0];
  const dt=(b.thetaDeg-b.prevThetaRad!*D), dk=(b.kappaRadMm-b.prevKappaRadMm!)*D*10, dd=(b.dkappaDsRadMm2-b.prevDkappaDsRadMm2!)*D*100;
  const got = Math.abs(dt)>.1?'G0':Math.abs(dk)>.05?'G1':Math.abs(dd)>.05?'G2':'G3';
  console.log('asked',j,'link driven by',o.padEnd(16), dt.toFixed(2),'|',dk.toFixed(2),'|',dd.toFixed(2),'-> reached',got, got<j?'<<< LESS THAN ASKED':'');
}
console.log('--- shipped presets');
for (const [k,p] of Object.entries(DERIVATIVE_CHAIN_PRESETS)) {
  const r = generateDerivativeChainSpine(p.params);
  r.linkBoundaries.forEach((b,i)=>{ const dk=(b.kappaRadMm-b.prevKappaRadMm!)*D*10, dd=(b.dkappaDsRadMm2-b.prevDkappaDsRadMm2!)*D*100; console.log(k,'joint',i+1,b.joinContinuity,'order',p.params.links[i+1].driveOrder,'dK',dk.toFixed(2),"dK'",dd.toFixed(2)); });
}
console.log('--- limits');
const many = generateDerivativeChainSpine({startAngleDeg:0, links:Array.from({length:9},(_, i)=>L('l'+i,'curvature','G2')) as any});
console.log('9 links of 40mm asked -> length', many.arcLengthMm, 'joints', many.linkBoundaries.length);
const lon = generateDerivativeChainSpine({startAngleDeg:0, links:[{...L('a','curvature','G2'),lengthMm:500}] as any});
console.log('1 link of 500mm ->', lon.arcLengthMm);
