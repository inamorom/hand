const fs=require('fs');const {performance}=require('perf_hooks');
const src=fs.readFileSync('src/motore.js','utf8')+fs.readFileSync('src/logica.js','utf8')+`
;return {daMano,campo,MIEI,espandi,segna,dSegno,dDot,vista,cammina,contorno,SEGNO,copia,dPunti,T1,L}`;
const E=new Function(src)();
// prova: gesti finti con tremolio
function onda(f,n){const o=[];for(let i=0;i<=n;i++){const p=f(i/n);o.push([p[0]+(Math.random()-.5)*2,p[1]+(Math.random()-.5)*2])}return o}
const G={
 esse:onda(u=>[200+60*Math.sin(u*6.28),700-450*u],90),
 occhiello:onda(u=>{const a=u*Math.PI*2*1.0;return u<.3?[200+u*60,700-u*800]:u<.75?[218+70*Math.sin((u-.3)/.45*6.0)+ (u-.3)*40,460-70*(1-Math.cos((u-.3)/.45*6.0))]:[236+(u-.75)*160,460-(u-.75)*800]},140),
 spigolo:onda(u=>u<.5?[100+300*u,700-600*u]:[250-(u-.5)*200,400-(u-.5)*500],90),
 molle:onda(u=>{const a=u*Math.PI*2*4;return [80+u*230+36*Math.sin(a),500-36*Math.cos(a)-u*100]},260),
 dritto:onda(u=>[200,700-400*u],60),
 spirale:onda(u=>{const a=u*Math.PI*2*2.5,r=10+110*u;return [206+r*Math.cos(a),450+r*Math.sin(a)]},240)};
let h='<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1300" style="background:#fff">',x=0;
for(const g in G){const t=performance.now(),r=E.daMano(G[g],1.32);const dt=performance.now()-t;console.log(g,dt.toFixed(0)+'ms','err',r&&r.err.toFixed(1),r&&r.m.map(q=>q.t[0]+Math.round(q.l)+'/'+Math.round(q.g)+(q.a?'^'+q.a:'')).join(' '));
 const s=E.segna(E.espandi(r.m,'mio',0),r.dir);h+=`<g transform="translate(${x*.5} 0) scale(.6)"><path d="${E.dPunti(G[g].map(p=>[p[0],-p[1]]),{k:1,ox:0,oy:0})}" fill="none" stroke="#f99" stroke-width="7"/>${r.m.map((q,i)=>`<path d="${E.dSegno(s,{k:1.32,ox:r.da[0]*1.32,oy:-r.da[1]*1.32},i)}" fill="none" stroke="${['#111','#2A3BE0','#0a0'][i%3]}" stroke-width="2.4"/>`).join('')}</g>`;x+=500}
x=0;[...E.MIEI,[E.L(90,60),E.L(70,-60),{t:'testa',su:['stella','rosetta','gomitolo'],k:1}]].forEach((m,j)=>{const t=performance.now(),st={m,dir:90,n:[1,7,5,9,6,11][j],seme:3+j,va:j==4?0:.5,a:60,b:320,y0:26,off:j==1?{2:[80,60]}:{},f0:j==1?2:-1},c=E.campo(st);console.log(j,(performance.now()-t).toFixed(0)+'ms','k',c.k.toFixed(2));
 h+=`<g transform="translate(${x*250} 620) scale(.62)"><rect width="380" height="537" fill="none" stroke="#999"/>${c.f.map(o=>{const v={k:c.k,ox:o.x0,oy:537-st.y0};return `<path d="${E.dSegno(o.s,v)}" fill="none" stroke="#111" stroke-width="1.8"/><path d="${E.dDot(o.s,v,2)}"/><circle cx="${o.x}" cy="${537-o.y}" r="${o.r}" fill="none" stroke="#2A3BE0" stroke-opacity=".3"/>`}).join('')}</g>`;x++});
fs.writeFileSync('lt.svg',h+'</svg>');
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1500,height:1000}});await p.setContent('<body style="margin:0">'+h+'</svg>');await p.screenshot({path:'lt.png'});await b.close()})()
