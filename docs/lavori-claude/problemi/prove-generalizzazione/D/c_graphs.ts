import { evaluateKnotGraph, evaluateParamEnvelope } from '../../pr17/src/core/envelopes';
import { evalSpineGraph } from '../../pr17/src/core/spineRules';
import { leggiGrafico } from '../../pr17/src/core/grammatica';
const cases: any = {
 'nudo {u,v}': [{u:0,v:0},{u:.5,v:1},{u:1,v:0}],
 'C2/auto': [0,1,0].map((v,i)=>({u:i/2,v,continuity:'C2',spanMode:'auto'})),
 'C2/auto plateau': [[0,0],[.3,1],[.6,1],[1,0]].map(([u,v])=>({u,v,continuity:'C2',spanMode:'auto'})),
 'C1/auto': [[0,.85],[.3,1],[.6,1],[1,.2]].map(([u,v])=>({u,v,continuity:'C1',spanMode:'auto'})),
 'C1 plateau 0-1-1-0': [[0,0],[.3,1],[.6,1],[1,0]].map(([u,v])=>({u,v,continuity:'C1',spanMode:'auto'})),
 'C1/smooth': [[0,0],[.3,1],[.6,1],[1,0]].map(([u,v])=>({u,v,continuity:'C1',spanMode:'smooth'})),
 'C2/smooth': [[0,0],[.3,1],[.6,1],[1,0]].map(([u,v])=>({u,v,continuity:'C2',spanMode:'smooth'})),
 'C0/auto': [[0,0],[.3,1],[.6,1],[1,0]].map(([u,v])=>({u,v,continuity:'C0',spanMode:'auto'})),
 'C0/smooth': [[0,0],[.3,1],[.6,1],[1,0]].map(([u,v])=>({u,v,continuity:'C0',spanMode:'smooth'})),
 'C2 poi linear': [{u:0,v:0,continuity:'C2',spanMode:'linear'},{u:.4,v:1,continuity:'C2',spanMode:'auto'},{u:1,v:0,continuity:'C2',spanMode:'auto'}],
 'step': [{u:0,v:0,continuity:'step'},{u:.5,v:1,continuity:'step'},{u:1,v:0,continuity:'step'}],
 'primo nodo a .2': [{u:.2,v:0,continuity:'C2'},{u:.6,v:1,continuity:'C2'},{u:1,v:.3,continuity:'C2'}],
};
for (const [n,k] of Object.entries(cases) as any) {
  let m=0, at=0, a0=0,b0=0, maxA=-9,maxB=-9;
  for (let i=0;i<=400;i++){const u=i/400; const a=evaluateKnotGraph(k,u), b=evalSpineGraph(k,u).value; maxA=Math.max(maxA,a);maxB=Math.max(maxB,b); if(Math.abs(a-b)>m){m=Math.abs(a-b);at=u;a0=a;b0=b;}}
  console.log(n.padEnd(20),'max diff',m.toFixed(3),'at u',at.toFixed(3),'envelopes',a0.toFixed(3),'spine',b0.toFixed(3),'| peak env',maxA.toFixed(3),'peak spine',maxB.toFixed(3));
}
