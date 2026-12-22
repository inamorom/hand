const {art,ic,I}=require('./gen');const W=412,H=915,G='#FFD60A',N='#111214';
const chiavi=[['dritto','M8 32V8','{t:"linea",l:70,g:0,a:0}'],['curva','M8 34C8 18 14 9 30 8','{t:"linea",l:80,g:-80,a:0}'],['occhiello','M20 36c3-9 9-14 7-21S12 8 13 16s12 8 20 3','{t:"occhiello",l:150,g:292,a:0,p:"g"}'],['stacco','M20 36V25M20 15V4','{t:"stacco",l:10}'],['punto','M20 20h.01','{t:"punto"}'],['baffi','M20 34C20 24 14 16 6 12M20 34C20 22 20 14 20 5M20 34c0-10 6-18 14-22','{t:"baffi",n:3,l:42,g:38,ap:96}']];
const tasti=(px)=>`<div style="display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px">${chiavi.map((c,i)=>`<button type="button" onClick="{{ k${i} }}" style="height: 84px; border-radius: 14px; background: #26282E; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 12px"><svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="${c[0]==='punto'?6:2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${c[1]}"></path></svg><span>${c[0]}</span></button>`).join('')}</div>`;
const NOMEMOSSA=`function nomeDi(x){return x.t==='linea'?(Math.abs(x.g)<6?'dritto':'curva'):x.t}
function leggi(x){return x.t==='punto'?'':x.t==='stacco'?Math.round(x.l)+' mm':x.t==='baffi'?x.n+' × '+Math.round(x.l)+' mm':Math.round(x.l)+' mm, gira '+Math.abs(Math.round(x.g))+'°'}
function spartito(m,x0,x1,y,alt,sc){var tot=0;m.forEach(function(q){tot+=(q.t==='punto'?14:q.t==='stacco'?Math.max(12,q.l):q.l)+4});var k=sc||Math.min(1.1,(x1-x0)/Math.max(1,tot)),x=x0;return {k:k,b:m.map(function(q,i){var w=(q.t==='punto'?14:q.t==='stacco'?Math.max(12,q.l):q.l)*k,o={i:i,x:x,w:Math.max(3,w),t:q.t,c:x+w/2,suona:q.t==='linea'||q.t==='occhiello',e:x+w+2*k};var a=Math.max(3,Math.abs(q.g||0)/330*alt);o.y=(q.g||0)>=0?y-a:y;o.h=a;x+=w+4*k;return o})}}`;
const testaB=(a,b,t)=>`<div style="position: absolute; left: 12px; right: 12px; top: 40px; display: flex; justify-content: space-between; align-items: center; pointer-events: none"><a href="${a}" aria-label="Indietro" style="pointer-events: auto; width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic('M19 12H5M11 6l-6 6 6 6',22)}</a><a href="${b}" style="pointer-events: auto; height: 48px; padding: 0 20px; border-radius: 10px; background: ${G}; color: ${N}; font-weight: 600; display: flex; align-items: center">${t}</a></div>`;
const barre=(g)=>`<sc-for list="{{ barre }}" as="b" hint-placeholder-count="8"><g style="cursor: ns-resize" onPointerDown="{{ b.prendi }}">
<sc-if value="{{ b.suona }}" hint-placeholder-val="{{ true }}"><rect x="{{ b.x }}" y="{{ b.y }}" width="{{ b.w }}" height="{{ b.h }}" rx="3" fill="{{ b.col }}"></rect></sc-if>
<sc-if value="{{ b.punto }}" hint-placeholder-val="{{ false }}"><circle cx="{{ b.c }}" cy="{{ zero }}" r="6" fill="{{ b.col }}"></circle></sc-if>
<sc-if value="{{ b.baffi }}" hint-placeholder-val="{{ false }}"><path d="{{ b.d }}" stroke="{{ b.col }}" stroke-width="2.200" stroke-linecap="round" fill="none"></path></sc-if>
<rect x="{{ b.x }}" y="{{ su0 }}" width="{{ b.w }}" height="{{ alt2 }}" fill="#fff" fill-opacity="0"></rect></g></sc-for>
<sc-for list="{{ nodi }}" as="n" hint-placeholder-count="2"><g style="cursor: pointer" onPointerDown="{{ n.gira }}"><circle cx="{{ n.x }}" cy="{{ zero }}" r="18" fill="#fff" fill-opacity="0"></circle><path d="{{ n.d }}" fill="${N}" stroke="#fff" stroke-width="2"></path></g></sc-for>`;
const logicaB=(inizio,w,h,ch,Z,ALT,X0,X1,dir)=>`
${NOMEMOSSA}
class Component extends DCLogic {
constructor(p){super(p);this.state={m:${inizio},sel:${inizio==='[]'?-1:2},v:null,k:0}}
renderVals(){
var self=this,st=this.state,m=st.m,s=cammina(m,0,0,${dir}),vv=m.length?vista(s,${w},${ch},${w>500?90:56}):{k:1.2,ox:${w/2},oy:${ch-70}};if(vv.k>${w>500?2.2:1.3}){var r=riquadro(s);vv={k:${w>500?2.2:1.3},ox:${w/2}-${w>500?2.2:1.3}*(r[0]+r[2])/2,oy:${ch-60}+${w>500?2.2:1.3}*r[1]}}var v=st.v||vv;
var Z=${Z},sp=spartito(m,${X0},${X1},Z,${ALT},st.k),x=m[st.sel];
var o={zero:Z,su0:Z-${ALT+14},alt2:${2*ALT+28},vuoto:!m.length,inch:dSegno(s,v),punto:dDot(s,v,3),voce:x?dSegno(s,v,st.sel):'',px:v.ox,py:v.oy,nome:x?nomeDi(x):'',mis:x?leggi(x):'',
barre:sp.b.map(function(b){var q=m[b.i],on=b.i===st.sel;return Object.assign(b,{col:on?'${G}':'#fff',punto:b.t==='punto',baffi:b.t==='baffi',d:Array.from({length:Math.min(9,q.n||0)},function(_,j,n){n=Math.min(9,q.n);var f=n>1?j/(n-1)*2-1:0;return 'M'+(b.x+2)+' '+Z+'C'+(b.x+b.w*.4)+' '+Z+' '+(b.x+b.w*.6)+' '+(Z+f*30)+' '+(b.x+b.w)+' '+(Z+f*44)}).join(''),
prendi:function(e){self.tira={x:e.clientX,y:e.clientY,m:copia(m),i:b.i,f:1};self.setState({sel:b.i,v:v,k:sp.k})}})}),
nodi:sp.b.filter(function(b){return b.suona&&m[b.i+1]&&(m[b.i+1].t==='linea'||m[b.i+1].t==='occhiello')}).map(function(b){var a=m[b.i+1].a;return {x:b.e,d:a?'M'+b.e+' '+(Z-9)+'l9 9-9 9-9-9z':'M'+(b.e-7)+' '+Z+'a7 7 0 1 0 14 0a7 7 0 1 0-14 0',gira:function(e){e.stopPropagation();var c=copia(m);c[b.i+1].a=a?0:-80;self.setState({m:c})}}}),
su:function(){self.tira=null;self.setState({v:null,k:0})},
muovi:function(e){var t=self.tira;if(!t)return;var r=e.currentTarget.getBoundingClientRect(),z=${w}/r.width,dx=(e.clientX-t.x)*z,dy=(e.clientY-t.y)*z,c=copia(t.m),q=c[t.i];if(q.l)q.l=Math.max(8,Math.min(300,q.l+dx/sp.k*.8));if(q.t==='linea'||q.t==='occhiello')q.g=Math.max(-330,Math.min(330,q.g-dy*330/${ALT}));if(q.t==='baffi')q.n=Math.max(1,Math.min(9,Math.round(q.n-dy/14)));self.setState({m:c})},
annulla:function(){self.setState({m:${inizio==='[]'?'m.slice(0,-1)':inizio},sel:-1,v:null,k:0})}};
[${chiavi.map(c=>c[2]).join(',')}].forEach(function(z,i){o['k'+i]=function(){var q=Object.assign({},z);if(i===1&&m.length%2)q.g*=-1;self.setState({m:m.concat([q]),sel:m.length})}});
return o}}`;
const schermoB=(title,file,inizio,back,href,cta)=>art(file,title,W,H,`
<svg width="412" height="915" viewBox="0 0 412 915" role="img" aria-label="Sopra il segno, sotto la sua partitura" style="position: absolute; inset: 0; touch-action: none" onPointerMove="{{ muovi }}" onPointerUp="{{ su }}">
<rect x="0" y="500" width="412" height="415" fill="${N}"></rect>
<path d="{{ voce }}" fill="none" stroke="${G}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"></path>
<path d="{{ inch }}" fill="none" stroke="${N}" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ punto }}" fill="${N}"></path>
<circle cx="{{ px }}" cy="{{ py }}" r="6" fill="#fff" stroke="${N}" stroke-width="2"></circle>
<path d="M0 {{ zero }}H412" stroke="#50535C" stroke-width="1"></path>
${barre()}
</svg>
${testaB(back,href,cta)}
<div style="position: absolute; left: 20px; right: 12px; top: 512px; height: 48px; color: #fff; display: flex; align-items: center; justify-content: space-between"><div style="display: flex; gap: 10px; align-items: baseline"><span style="font-size: 20px; font-weight: 600; color: ${G}">{{ nome }}</span><span style="font-size: 15px">{{ mis }}</span></div><button type="button" aria-label="Annulla" onClick="{{ annulla }}" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic(I.undo,22)}</button></div>
<div style="position: absolute; left: 12px; right: 12px; bottom: 26px">${tasti()}</div>`,logicaB(inizio,W,H,496,680,96,20,392,90));
schermoB('B1 · Foglio bianco','B1','[]','Main.dc.html','B2.dc.html','Avanti');
schermoB('B2 · Il segno è una partitura','B2','copia(SEGNO)','B1.dc.html','B3.dc.html','Ripeti');
// ---------- B3
const modi=[['uguali','M6 24a6 6 0 1 1 12 0a6 6 0 1 1-12 0M22 24a6 6 0 1 1 12 0a6 6 0 1 1-12 0M38 24a6 6 0 1 1 12 0a6 6 0 1 1-12 0'],['crescono','M5 27a3 3 0 1 1 6 0a3 3 0 1 1-6 0M14 24a6 6 0 1 1 12 0a6 6 0 1 1-12 0M30 20a10 10 0 1 1 20 0a10 10 0 1 1-20 0'],['a caso','M5 22a8 8 0 1 1 16 0a8 8 0 1 1-16 0M25 27a3 3 0 1 1 6 0a3 3 0 1 1-6 0M35 23a7 7 0 1 1 14 0a7 7 0 1 1-14 0']];
art('B3','B3 · Come si ripete',W,H,`
<svg width="412" height="915" viewBox="0 0 412 915" role="img" aria-label="Il segno con gli occhielli ripetuti e la sua partitura" style="position: absolute; inset: 0">
<rect x="0" y="500" width="412" height="415" fill="${N}"></rect>
<path d="{{ voce }}" fill="none" stroke="${G}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"></path>
<path d="{{ inch }}" fill="none" stroke="${N}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ punto }}" fill="${N}"></path>
<path d="M0 670H412" stroke="#50535C" stroke-width="1"></path>
<sc-for list="{{ barre }}" as="b" hint-placeholder-count="8"><g><sc-if value="{{ b.suona }}" hint-placeholder-val="{{ true }}"><rect x="{{ b.x }}" y="{{ b.y }}" width="{{ b.w }}" height="{{ b.h }}" rx="3" fill="{{ b.col }}"></rect></sc-if><sc-if value="{{ b.altro }}" hint-placeholder-val="{{ false }}"><circle cx="{{ b.c }}" cy="670" r="4" fill="#fff"></circle></sc-if></g></sc-for>
</svg>
${testaB('B2.dc.html','B4.dc.html','Nel foglio')}
<div style="position: absolute; left: 20px; right: 12px; top: 512px; height: 52px; color: #fff; display: flex; align-items: center; justify-content: space-between"><span style="font-size: 20px; font-weight: 600; color: ${G}">occhiello</span><div style="display: flex; align-items: center"><button type="button" aria-label="Una volta in meno" onClick="{{ meno }}" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic(I.meno,22)}</button><span style="font-size: 26px; font-weight: 600; min-width: 44px; text-align: center">× {{ n }}</span><button type="button" aria-label="Una volta in più" onClick="{{ piu }}" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic(I.piu,22)}</button></div></div>
<div style="position: absolute; left: 12px; right: 12px; bottom: 26px; display: flex; flex-direction: column; gap: 14px; color: #fff">
<label style="display: flex; align-items: center; gap: 14px; height: 48px; padding: 0 8px; font-size: 14px"><span>quanto</span><input type="range" min="0" max="100" value="{{ q }}" onInput="{{ quanto }}" onChange="{{ quanto }}" style="flex: 1; min-width: 0; height: 44px; accent-color: ${G}"></label>
<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px">${modi.map((c,i)=>`<button type="button" onClick="{{ m${i} }}" style="height: 84px; border-radius: 14px; background: {{ bg${i} }}; color: {{ fg${i} }}; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 14px; font-weight: 500"><svg width="56" height="36" viewBox="0 0 56 36" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${c[1]}"></path></svg><span>${c[0]}</span></button>`).join('')}</div></div>`,`
${NOMEMOSSA}
class Component extends DCLogic {
constructor(p){super(p);this.state={n:5,modo:1,q:70}}
renderVals(){
var self=this,st=this.state,m=[L(96,-34),L(60,58)],i,r=caso('rip'+st.n),q=st.q/100;
for(i=0;i<st.n;i++){var u=st.n>1?i/(st.n-1):.5,f=st.modo===0?1:st.modo===1?1-q*.75+u*q*1.6:1-q*.8+r()*q*1.9;m.push({t:'occhiello',l:96*f+14,g:300,a:0,p:'g',io:1});m.push(L(24+10*f,34+(st.modo===2?(r()-.5)*70*q:0)))}
m=m.concat([{t:'stacco',l:7},{t:'punto'},{t:'stacco',l:1},{t:'baffi',n:3,l:34,g:38,ap:110}]);
var s=cammina(m),v=vista(s,412,500,54),voce='',sp=spartito(m,20,392,670,84);v.k>1.35&&(v=vista(s,412,500,90));m.forEach(function(x,j){if(x.io)voce+=dSegno(s,v,j)});
var o={n:st.n,q:st.q,inch:dSegno(s,v),punto:dDot(s,v,3),voce:voce,barre:sp.b.map(function(b){return Object.assign(b,{col:m[b.i].io?'${G}':'#fff',altro:b.t==='punto'})}),
piu:function(){self.setState({n:Math.min(8,st.n+1)})},meno:function(){self.setState({n:Math.max(1,st.n-1)})},quanto:function(e){self.setState({q:+e.target.value})}};
[0,1,2].forEach(function(j){o['m'+j]=function(){self.setState({modo:j})};o['bg'+j]=st.modo===j?'${G}':'#26282E';o['fg'+j]=st.modo===j?'${N}':'#fff'});return o}}`);
// ---------- B4
art('B4','B4 · Il foglio è una partitura',W,H,`
<svg width="412" height="915" viewBox="0 0 412 915" role="img" aria-label="Il foglio, e sotto una riga per ogni oggetto: dove dipingi la barra, lì cresce" style="position: absolute; inset: 0; touch-action: none" onPointerDown="{{ giu }}" onPointerMove="{{ muovi }}" onPointerUp="{{ su }}">
<rect x="0" y="0" width="412" height="915" fill="${N}"></rect><rect x="0" y="0" width="412" height="580" fill="#fff"></rect>
<sc-for list="{{ f }}" as="o" hint-placeholder-count="9"><g><path d="{{ o.sotto }}" fill="none" stroke="${G}" stroke-width="{{ o.sw }}" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ o.d }}" fill="none" stroke="${N}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ o.p }}" fill="${N}"></path></g></sc-for>
<sc-for list="{{ righe }}" as="r" hint-placeholder-count="3"><g><rect x="60" y="{{ r.y }}" width="340" height="84" rx="10" fill="#1E2025"></rect><path d="{{ r.d }}" fill="none" stroke="{{ r.col }}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ r.p }}" fill="{{ r.col }}"></path></g></sc-for>
<sc-for list="{{ barre }}" as="b" hint-placeholder-count="27"><rect x="{{ b.x }}" y="{{ b.y }}" width="28" height="{{ b.h }}" rx="3" fill="{{ b.col }}"></rect></sc-for>
</svg>
${testaB('B3.dc.html','Main.dc.html','Esporta')}`,`
var CHI=['baffi','gomitolo','rosetta'];
class Component extends DCLogic {
constructor(p){super(p);this.state={r:0,v:[[.62,0,.95,0,0,.4,0,.8,0],[0,.45,0,.7,0,0,.98,0,.3],[0,0,.25,0,.55,0,0,0,.72]]}}
renderVals(){
var self=this,st=this.state,H=915,f=[],vv={k:1,ox:0,oy:H},g=[];
st.v.forEach(function(a,r){a.forEach(function(q,c){if(q<.12)return;f.push({r0:r,c:c,x:60+37.8*(c+.5),y:H-575+44+q*400,r:30})})});largo(f,8,H-530,404,H-100,-1,40);
f.forEach(function(o){var t=cammina(TESTE[CHI[o.r0]](caso(CHI[o.r0]+o.c))),b=riquadro(t),k=2*o.r/Math.max(b[2]-b[0],b[3]-b[1]),z=fiore(CHI[o.r0],CHI[o.r0]+o.c,60+37.8*(o.c+.5),H-572,o.x,o.y,k),d=dPunti(z.stelo,vv)+dSegno(z.testa,vv);g.push({d:d,p:dDot(z.testa,vv,2),sotto:o.r0===st.r?d:'',sw:9})});
function dip(e){var q=dito(e,412,915),r=self.r;if(r==null){r=Math.floor((q[1]-598)/96);if(r<0||r>2)return;self.r=r}var c=Math.floor((q[0]-60)/37.8);if(c<0||c>8){self.setState({r:r});return}var n=st.v.map(function(a){return a.slice()}),val=Math.max(0,Math.min(1,1-(q[1]-(602+96*r))/76));n[r][c]=val<.12?0:val;self.setState({v:n,r:r})}
return {f:g,righe:CHI.map(function(t,r){var u=cammina(TESTE[t](caso(t+1))),w=vista(u,44,64,3);w.ox+=8;w.oy+=608+96*r;return {y:598+96*r,d:dSegno(u,w),p:dDot(u,w,1.6),col:r===st.r?'${G}':'#fff'}}),
barre:[].concat.apply([],st.v.map(function(a,r){return a.map(function(q,c){var h=Math.max(2,q*76);return {x:64.900+37.8*c,y:678+96*r-h,h:h,col:q<.12?'#50535C':r===st.r?'${G}':'#fff'}})})),
giu:function(e){if(e.clientY==null)return;self.r=null;self.on=true;dip(e)},muovi:function(e){if(self.on)dip(e)},su:function(){self.on=false;self.r=null}}}}`);
module.exports={barre,NOMEMOSSA,chiavi,logicaB,G,N,tasti};
