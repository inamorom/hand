const {art,ic,I}=require('./gen');const W=412,H=915,BLU='#2A3BE0';
const tondo=(extra,inner,label,ev,bg='#fff')=>`<button type="button" aria-label="${label}" onClick="{{ ${ev} }}" style="width: 48px; height: 48px; border-radius: 24px; display: flex; align-items: center; justify-content: center; background: ${bg}; ${extra}">${inner}</button>`;
// ---------- A1
art('Main','A1 · Foglio bianco',W,H,`
<svg width="412" height="915" viewBox="0 0 412 915" role="img" aria-label="Foglio bianco su cui disegnare" style="position: absolute; inset: 0; touch-action: none; cursor: crosshair" onPointerDown="{{ giu }}" onPointerMove="{{ muovi }}" onPointerUp="{{ su }}">
<rect x="0" y="0" width="412" height="915" fill="#fff"></rect>
<sc-if value="{{ vuoto }}" hint-placeholder-val="{{ true }}">
<path d="{{ traccia }}" fill="none" stroke="#C9CCDA" stroke-width="2" stroke-dasharray="1 9" stroke-linecap="round"></path>
<circle cx="{{ ix }}" cy="{{ iy }}" r="26" fill="${BLU}" fill-opacity=".1"></circle>
<circle cx="{{ ix }}" cy="{{ iy }}" r="7" fill="${BLU}"></circle>
</sc-if>
<path d="{{ inch }}" fill="none" stroke="#111214" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path>
<sc-if value="{{ fatto }}" hint-placeholder-val="{{ false }}">
<circle cx="{{ ax }}" cy="{{ ay }}" r="8" fill="#fff" stroke="${BLU}" stroke-width="2.500"></circle>
<circle cx="{{ bx }}" cy="{{ by }}" r="8" fill="${BLU}"></circle>
</sc-if>
</svg>
<div style="position: absolute; left: 20px; right: 12px; top: 44px; display: flex; justify-content: space-between; align-items: center">
<button type="button" onClick="{{ formato }}" style="height: 48px; display: flex; align-items: center; gap: 10px; font-weight: 500"><svg width="20" height="28" viewBox="0 0 20 28" fill="none" stroke="currentColor" stroke-width="1.800" aria-hidden="true"><path d="{{ foglino }}"></path></svg><span>{{ nome }}</span></button>
${tondo('',ic(I.undo),'Annulla','via')}
</div>
<div style="position: absolute; left: 20px; right: 20px; bottom: 34px; display: flex; justify-content: space-between; align-items: flex-end">
<sc-if value="{{ vuoto }}" hint-placeholder-val="{{ true }}">
<p style="margin: 0; font-size: 30px; line-height: 1.1; font-weight: 500; letter-spacing: -0.5px">Disegna.</p>
</sc-if>
<sc-if value="{{ fatto }}" hint-placeholder-val="{{ false }}">
<button type="button" onClick="{{ via }}" style="height: 56px; padding: 0 20px; border-radius: 28px; background: #EEEFF4; font-weight: 500">Rifai</button>
</sc-if>
<a href="A2.dc.html" style="height: 56px; padding: 0 24px; border-radius: 28px; background: #111214; color: #fff; font-weight: 500; display: flex; align-items: center; gap: 10px">{{ vai }}</a>
</div>`,`
class Component extends DCLogic {
constructor(p){super(p);this.state={pt:[],fatto:false,f:0}}
renderVals(){
var v={k:1.32,ox:206,oy:756},s=cammina(SEGNO),p=this.state.pt,f=this.state.f,self=this;
return {vuoto:!p.length,fatto:this.state.fatto,traccia:dSegno(s,v),ix:v.ox,iy:v.oy,inch:dPunti(p,{k:1,ox:0,oy:0}).replace(/ -/g,' -'),
ax:p.length?p[0][0]:0,ay:p.length?-p[0][1]:0,bx:p.length?p[p.length-1][0]:0,by:p.length?-p[p.length-1][1]:0,
nome:['A4','A4 largo','Quadrato'][f],foglino:['M2 2h16v24H2z','M0 6h20v15H0z','M1 5h18v18H1z'][f],vai:this.state.fatto?'Tienilo':'I miei segni',
formato:function(){self.setState({f:(f+1)%3})},via:function(){self.setState({pt:[],fatto:false})},
giu:function(e){var q=dito(e,412,915);self.giu=true;try{e.currentTarget.setPointerCapture(e.pointerId)}catch(x){}self.setState({pt:[[q[0],-q[1]]],fatto:false})},
muovi:function(e){if(!self.giu)return;var q=dito(e,412,915),l=self.state.pt[self.state.pt.length-1];if(l&&Math.hypot(q[0]-l[0],-q[1]-l[1])<4)return;self.setState({pt:self.state.pt.concat([[q[0],-q[1]]])})},
su:function(){if(!self.giu)return;self.giu=false;var a=self.state.pt;if(a.length<6){self.setState({pt:[],fatto:false});return}for(var n=0;n<8;n++)a=a.map(function(x,i){return i&&i<a.length-1?[(a[i-1][0]+2*x[0]+a[i+1][0])/4,(a[i-1][1]+2*x[1]+a[i+1][1])/4]:x});self.setState({pt:a,fatto:true})}
}}}`);
// ---------- A2
const barra=(items)=>`<div style="display: grid; grid-template-columns: repeat(${items.length}, minmax(0, 1fr)); gap: 4px">${items.map(i=>`<button type="button" onClick="{{ ${i[2]} }}" style="height: 76px; border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 500; background: {{ ${i[2]}Bg }}; color: {{ ${i[2]}Fg }}"><svg width="40" height="28" viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${i[1]}"></path></svg><span>${i[0]}</span></button>`).join('')}</div>`;
const azioni=[['Più volte','M2 24C8 24 10 14 8 9S1 6 3 12s10 9 13 1-6-10-6-3 9 13 13 5-5-11-6-3 8 12 20 5','volte'],['Gira di là','M20 3v22M16 22C6 20 4 8 11 7s6 9 1 9M24 22c10-2 12-14 5-15s-6 9-1 9','specchia'],['Stacca','M2 22c6 0 10-3 12-8M24 12c2-5 6-8 14-8M19 13.500h.01','stacca'],['A caso','M4 25C8 14 12 9 22 5M4 25C9 17 16 12 27 11M4 25c7-5 14-7 26-6','caso']];
const SEGNOJS=`
function pezzi(s,v,sel){return NOMI.map(function(n,i){return {i:i,nome:n}}).filter(function(o){return o.nome!=='stacco'&&o.nome!=='punto'})}`;
function manoJs(w,h,v,extra=''){return `
class Component extends DCLogic {
constructor(p){super(p);this.state={m:copia(SEGNO),sel:2,n:1,st:false,caso:false}}
mosse(m){var st=this.state,o=[],s=st.sel;m.forEach(function(x,i){if(i===s&&st.st&&s<4)o.push({t:'stacco',l:9,da:-1});o.push(Object.assign({da:i},x));if(i===s&&x.t!=='baffi')for(var q=1;q<st.n;q++){o.push(Object.assign({da:i},x,{l:x.l*(1-.17*q),f:q}))}});return o}
renderVals(){
var self=this,st=this.state,v=${v},m=st.m,sel=st.sel,mm=this.mosse(m),s=cammina(mm),tutte=[],voce='';
mm.forEach(function(x,i){if(x.da===sel)voce+=dSegno(s,v,i)});
[0,1,2,3,7].forEach(function(i){var d='';mm.forEach(function(x,j){if(x.da===i)d+=dSegno(s,v,j)});tutte.push({d:d,prendi:function(e){e.stopPropagation();self.setState({sel:i,n:1,st:false})}})});
var js=-1;mm.forEach(function(x,j){if(x.da===sel&&js<0)js=j});
var hx,hy,x=m[sel];if(sel===2){var z=lontano(s,js);hx=z.a[0];hy=z.a[1]}else if(sel===7){var t=s.tratti[s.tratti.length-1];hx=t.pt[t.pt.length-1][0];hy=t.pt[t.pt.length-1][1]}else{var c=capo(s,js);hx=c[0];hy=c[1]}
hx=v.ox+v.k*hx;hy=v.oy-v.k*hy;
var ombre=[];if(st.caso)for(var q=0;q<6;q++){var r=caso('o'+q),mo=copia(mm);mo.forEach(function(x){if(x.da===sel){x.l*=.65+r()*.7;if(x.g)x.g*=.8+r()*.4;if(x.ap)x.ap*=.6+r()}});ombre.push({d:dSegno(cammina(mo),v)})}
var a=cammina(mm).tratti[0].pt[0],bx=Math.max(10,Math.min(${w}-150,(sel===2?hx<v.ox+v.k*lontano(s,js).da[0]:hx>${w}-160)?hx-150:hx+30)),mis=sel===2?Math.round(lontano(s,js).d)+' mm':Math.round(x.l)+' mm',o={
inch:dSegno(s,v),punto:dDot(s,v,3),voce:voce,tutte:tutte,ombre:ombre,hx:hx,hy:hy,bx:bx,by:Math.min(${h}-250,Math.max(100,hy-26)),nome:sel===2?'occhiello, largo':sel===7?'baffi, lunghi':NOMI[sel]+', lungo',mis:mis,ix:v.ox+v.k*a[0],iy:v.oy-v.k*a[1],
giu:function(e){self.tira=true;try{e.currentTarget.setPointerCapture(e.pointerId)}catch(x){}},su:function(){self.tira=false},
muovi:function(e){if(!self.tira)return;var q=dito(e,${w},${h}),X=(q[0]-v.ox)/v.k,Y=(v.oy-q[1])/v.k,m=copia(self.state.m);
if(sel===2){var z=lontano(s,js),d=Math.hypot(X-z.da[0],Y-z.da[1]);m[2].l=Math.min(330,Math.max(50,m[2].l*Math.max(.6,Math.min(1.6,d/Math.max(4,z.d)))))}
else if(sel===7){var d2=Math.hypot(X-s.x,Y-s.y),an=Math.atan2(Y-s.y,X-s.x)*180/Math.PI,di=((s.dir-an+540)%360)-180;m[7].l=Math.min(110,Math.max(10,d2));m[7].ap=Math.min(300,Math.max(16,Math.abs(di)*2))}
else if(!self.state.st&&self.state.n===1)m=segui(m,sel,X,Y);self.setState({m:m})},
annulla:function(){self.setState({m:copia(SEGNO),n:1,st:false,caso:false})},
volte:function(){self.setState({n:st.n%3+1})},specchia:function(){var m=copia(st.m);if(m[sel].g)m[sel].g*=-1;self.setState({m:m})},stacca:function(){self.setState({st:!st.st})},caso:function(){self.setState({caso:!st.caso})}};
function acc(k,on){o[k+'Bg']=on?'${BLU}':'transparent';o[k+'Fg']=on?'#fff':'#111214'}
acc('volte',st.n>1);acc('specchia',false);acc('stacca',st.st);acc('caso',st.caso);${extra}
return o}}`}
const segnoSvg=(w,h,sw)=>`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Il segno, con le maniglie sopra" style="position: absolute; left: 0; top: 0; touch-action: none" onPointerMove="{{ muovi }}" onPointerUp="{{ su }}" onPointerDown="{{ giu }}">
<rect x="0" y="0" width="${w}" height="${h}" fill="#fff" fill-opacity="0"></rect>
<sc-for list="{{ ombre }}" as="g" hint-placeholder-count="0"><path d="{{ g.d }}" fill="none" stroke="#B9BFF5" stroke-width="1.300" stroke-linecap="round"></path></sc-for>
<path d="{{ inch }}" fill="none" stroke="#111214" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"></path>
<path d="{{ punto }}" fill="#111214"></path>
<path d="{{ voce }}" fill="none" stroke="${BLU}" stroke-width="${sw+1.4}" stroke-linecap="round" stroke-linejoin="round"></path>
<sc-for list="{{ tutte }}" as="p" hint-placeholder-count="5"><path d="{{ p.d }}" fill="none" stroke="#fff" stroke-opacity="0" stroke-width="34" stroke-linecap="round" style="cursor: pointer; pointer-events: stroke" onPointerDown="{{ p.prendi }}"></path></sc-for>
<circle cx="{{ ix }}" cy="{{ iy }}" r="6" fill="#fff" stroke="#111214" stroke-width="2"></circle>
<circle cx="{{ hx }}" cy="{{ hy }}" r="26" fill="${BLU}" fill-opacity=".12" style="cursor: grab"></circle>
<circle cx="{{ hx }}" cy="{{ hy }}" r="10" fill="${BLU}" stroke="#fff" stroke-width="2.500" style="cursor: grab"></circle>
</svg>
<div style="position: absolute; left: {{ bx }}px; top: {{ by }}px; pointer-events: none; color: ${BLU}; font-weight: 600; background: rgba(255,255,255,.88); padding: 4px 8px; border-radius: 8px"><div style="font-size: 14px">{{ nome }}</div><div style="font-size: 22px; line-height: 1.1">{{ mis }}</div></div>`;
const testa=(a,b)=>`<div style="position: absolute; left: 12px; right: 12px; top: 44px; display: flex; justify-content: space-between; align-items: center"><a href="${a}" style="height: 48px; padding: 0 12px; display: flex; align-items: center; gap: 8px; font-weight: 500">${ic('M19 12H5M11 6l-6 6 6 6',22)}</a>${b}</div>`;
const avanti=(href,t)=>`<a href="${href}" style="height: 48px; padding: 0 20px; border-radius: 24px; background: #111214; color: #fff; font-weight: 500; display: flex; align-items: center">${t}</a>`;
art('A2','A2 · Il segno in mano',W,H,`${segnoSvg(W,H,2.4)}
${testa('Main.dc.html',`<div style="display: flex; gap: 8px">${tondo('',ic(I.undo),'Annulla','annulla')}${avanti('A3.dc.html','Attacca')}</div>`)}
<div style="position: absolute; left: 12px; right: 12px; bottom: 24px; background: #fff; border-radius: 22px; box-shadow: 0 0 0 1px #E3E5EE, 0 8px 30px rgba(17,18,20,.08); padding: 6px">${barra(azioni)}</div>`,manoJs(W,H,'{k:1.32,ox:206,oy:756}'));
// ---------- A3
art('A3','A3 · Cosa cresce sulla punta',W,H,`
<svg width="412" height="915" viewBox="0 0 412 915" role="img" aria-label="Il segno con in blu quello che sta per crescere" style="position: absolute; inset: 0">
<sc-for list="{{ altre }}" as="g" hint-placeholder-count="0"><path d="{{ g.d }}" fill="none" stroke="#B9BFF5" stroke-width="1.500" stroke-linecap="round"></path></sc-for>
<path d="{{ base }}" fill="none" stroke="#111214" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"></path>
<path d="{{ nuovo }}" fill="none" stroke="{{ col }}" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"></path>
<path d="{{ nuovoP }}" fill="{{ col }}"></path>
<circle cx="{{ tx }}" cy="{{ ty }}" r="22" fill="${BLU}" fill-opacity=".12"></circle><circle cx="{{ tx }}" cy="{{ ty }}" r="7" fill="${BLU}"></circle>
</svg>
${testa('A2.dc.html',avanti('A3b.dc.html','Avanti'))}
<div style="position: absolute; left: 0; right: 0; bottom: 24px; display: flex; flex-direction: column; gap: 12px">
<div style="display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; padding: 0 12px">
<sc-for list="{{ carte }}" as="c" hint-placeholder-count="5"><button type="button" aria-label="{{ c.nome }}" aria-pressed="{{ c.on }}" onClick="{{ c.tocca }}" style="height: 92px; border-radius: 16px; background: #fff; box-shadow: {{ c.bordo }}; display: flex; align-items: center; justify-content: center"><svg width="68" height="80" viewBox="0 0 68 80" aria-hidden="true"><path d="{{ c.d }}" fill="none" stroke="{{ c.col }}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ c.p }}" fill="{{ c.col }}"></path></svg></button></sc-for>
</div>
<div style="display: flex; gap: 8px; padding: 0 12px">
<button type="button" onClick="{{ fissa }}" style="flex: 1; height: 56px; border-radius: 28px; background: ${BLU}; color: #fff; font-weight: 600; font-size: 16px">{{ testo }}</button>
<button type="button" aria-label="Un altro a caso" onClick="{{ altro }}" style="width: 56px; height: 56px; border-radius: 28px; background: #EEEFF4; display: flex; align-items: center; justify-content: center">${ic(I.dado)}</button>
</div></div>`,`
class Component extends DCLogic {
constructor(p){super(p);this.state={on:['gomitolo','baffi'],seme:3,fatto:false}}
renderVals(){
var self=this,st=this.state,v={k:1.2,ox:200,oy:706},base=SEGNO.slice(0,4),b=cammina(base),scelto=st.on[st.seme%st.on.length];
function con(t,q){var u=cammina(TESTE[t](caso(t+q)),b.x,b.y,b.dir);return u}
var n=con(scelto,st.seme);
return {base:dSegno(b,v),nuovo:dSegno(n,v),nuovoP:dDot(n,v,3),col:st.fatto?'#111214':'${BLU}',tx:v.ox+v.k*b.x,ty:v.oy-v.k*b.y,
altre:st.fatto?[]:st.on.filter(function(t){return t!==scelto}).map(function(t){return {d:dSegno(con(t,st.seme),v)}}),
testo:st.fatto?'Attaccato':st.on.length>1?'Attacca, a caso fra '+st.on.length:'Attacca',
fissa:function(){self.setState({fatto:!st.fatto})},altro:function(){self.setState({seme:st.seme+1,fatto:false})},
carte:['baffi','gomitolo','rosetta','colonna','lobi'].map(function(t){var u=cammina(TESTE[t](caso(t+1))),w=vista(u,68,80,8),on=st.on.indexOf(t)>=0;return {nome:t,on:on?'true':'false',d:dSegno(u,w),p:dDot(u,w,2),col:on?'${BLU}':'#111214',bordo:on?'0 0 0 2.5px ${BLU}':'0 0 0 1px #DDE0EA',
tocca:function(){var l=on?st.on.filter(function(x){return x!==t}):st.on.concat([t]);if(l.length)self.setState({on:l,seme:on?st.seme:st.seme+(l.length-1-st.seme%l.length+l.length)%l.length,fatto:false})}}})}
}}`);
// ---------- A3b
const quali=[['tutti',[0,1,2,3,4,5,6,7]],['uno sì, uno no',[0,2,4,6]],['sfuma',[0,1,7]],['solo questo',[0]]];
const fiorino=(on,k)=>`<svg width="48" height="48" viewBox="-24 -24 48 48" aria-hidden="true">${[0,1,2,3,4,5,6,7].map(i=>`<ellipse cx="0" cy="-14" rx="4.200" ry="7.500" transform="rotate(${i*45})" fill="currentColor" fill-opacity="${on.includes(i)?(k===2&&i?.45:1):0}" stroke="currentColor" stroke-width="1.300"></ellipse>`).join('')}</svg>`;
art('A3b','A3b · Tutti, alcuni o solo questo',W,H,`
<svg width="412" height="915" viewBox="0 0 412 915" role="img" aria-label="Un fiore di otto petali: in blu quelli che cambiano quando tiri" style="position: absolute; inset: 0; touch-action: none" onPointerDown="{{ giu }}" onPointerMove="{{ muovi }}" onPointerUp="{{ su }}">
<path d="M208 392C216 470 176 560 204 742" fill="none" stroke="#111214" stroke-width="2.400" stroke-linecap="round"></path>
<sc-for list="{{ petali }}" as="p" hint-placeholder-count="8"><path d="{{ p.d }}" fill="${BLU}" fill-opacity="{{ p.fo }}" stroke="{{ p.col }}" stroke-width="{{ p.w }}" stroke-linecap="round" stroke-linejoin="round" style="cursor: pointer" onPointerDown="{{ p.prendi }}"></path></sc-for>
<circle cx="{{ hx }}" cy="{{ hy }}" r="28" fill="${BLU}" fill-opacity=".12" style="cursor: grab"></circle><circle cx="{{ hx }}" cy="{{ hy }}" r="10" fill="${BLU}" stroke="#fff" stroke-width="2.500" style="cursor: grab"></circle>
</svg>
${testa('A3.dc.html',`<div style="display: flex; gap: 8px">${tondo('',ic(I.undo),'Annulla','annulla')}${avanti('A4.dc.html','Nel foglio')}</div>`)}
<div style="position: absolute; left: 12px; right: 12px; bottom: 24px; background: #fff; border-radius: 22px; box-shadow: 0 0 0 1px #E3E5EE, 0 8px 30px rgba(17,18,20,.08); padding: 6px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px">${quali.map((q,i)=>`<button type="button" aria-pressed="{{ on${i} }}" onClick="{{ q${i} }}" style="height: 96px; border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; font-size: 13px; font-weight: 500; white-space: nowrap; background: {{ bg${i} }}; color: {{ fg${i} }}">${fiorino(q[1],i)}<span>${q[0]}</span></button>`).join('')}</div>`,`
class Component extends DCLogic {
constructor(p){super(p);this.state={l:[118,112,120,114,119,113,117,115],sel:1,q:0}}
peso(i,sel,q){var d=Math.min((i-sel+8)%8,(sel-i+8)%8);return q===0?1:q===1?(d%2?0:1):q===2?[1,.62,.25,0,0][d]:d?0:1}
renderVals(){var self=this,st=this.state,cx=208,cy=372,r=caso('petalo');
function geo(i){var a=(-90+i*45+(r()-.5)*7)*Math.PI/180;return a}
var A=[0,1,2,3,4,5,6,7].map(geo),o={petali:st.l.map(function(l,i){var a=A[i],w=this.peso(i,st.sel,st.q),c=Math.cos(a),s=Math.sin(a),b=[cx+c*15,cy+s*15],k=(l-15)*1.333,z=26+l*.3;function P(u,v){return (b[0]+c*u-s*v).toFixed(1)+' '+(b[1]+s*u+c*v).toFixed(1)}
return {d:'M'+P(0,-2)+'C'+P(k*.98,-z)+' '+P(k*1.02,z)+' '+P(-3,4),fo:.13*w,col:w?'${BLU}':'#111214',w:w?2.8:2.2,prendi:function(){self.setState({sel:i})}}},this)};
o.hx=cx+Math.cos(A[st.sel])*st.l[st.sel];o.hy=cy+Math.sin(A[st.sel])*st.l[st.sel];
o.giu=function(e){var q=dito(e,412,915);self.t={q:q,l:st.l.slice()};try{e.currentTarget.setPointerCapture(e.pointerId)}catch(x){}};o.su=function(){self.t=null};
o.muovi=function(e){if(!self.t)return;var q=dito(e,412,915),n=self.state.sel,d=(q[0]-self.t.q[0])*Math.cos(A[n])+(q[1]-self.t.q[1])*Math.sin(A[n]);self.setState({l:self.t.l.map(function(l,i){return Math.max(34,Math.min(190,l+d*self.peso(i,n,st.q)))})})};
o.annulla=function(){self.setState({l:[118,112,120,114,119,113,117,115]})};
[0,1,2,3].forEach(function(i){var on=st.q===i;o['q'+i]=function(){self.setState({q:i})};o['on'+i]=on?'true':'false';o['bg'+i]=on?'${BLU}':'transparent';o['fg'+i]=on?'#fff':'#111214'});return o}}`);
// ---------- A4
art('A4','A4 · Nel foglio',W,H,`
<svg width="412" height="915" viewBox="0 0 412 915" role="img" aria-label="Il foglio con gli oggetti: si sposta la testa e lo stelo segue" style="position: absolute; inset: 0; touch-action: none" onPointerMove="{{ muovi }}" onPointerUp="{{ su }}">
<rect x="16" y="108" width="380" height="${540+100}" fill="#fff" stroke="#D5D8E3" stroke-width="1"></rect>
<sc-for list="{{ f }}" as="o" hint-placeholder-count="7"><g>
<path d="{{ o.stelo }}" fill="none" stroke="{{ o.cs }}" stroke-width="{{ o.w }}" stroke-linecap="round"></path>
<circle cx="{{ o.x }}" cy="{{ o.y }}" r="{{ o.r }}" fill="${BLU}" fill-opacity="{{ o.fo }}" stroke="${BLU}" stroke-opacity="{{ o.so }}" stroke-width="1.500" stroke-dasharray="4 5"></circle>
<path d="{{ o.testa }}" fill="none" stroke="#111214" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ o.punti }}" fill="#111214"></path>
<circle cx="{{ o.x }}" cy="{{ o.y }}" r="{{ o.r }}" fill="#fff" fill-opacity="0" style="cursor: grab" onPointerDown="{{ o.prendi }}"></circle>
</g></sc-for>
<path d="{{ terra }}" stroke="${BLU}" stroke-width="3" stroke-linecap="round" fill="none"></path>
<circle cx="{{ ta }}" cy="712" r="24" fill="#fff" fill-opacity="0" onPointerDown="{{ giuA }}" style="cursor: ew-resize"></circle><circle cx="{{ ta }}" cy="712" r="9" fill="${BLU}" stroke="#fff" stroke-width="2.500" style="pointer-events: none"></circle>
<circle cx="{{ tb }}" cy="712" r="24" fill="#fff" fill-opacity="0" onPointerDown="{{ giuB }}" style="cursor: ew-resize"></circle><circle cx="{{ tb }}" cy="712" r="9" fill="${BLU}" stroke="#fff" stroke-width="2.500" style="pointer-events: none"></circle>
</svg>
${testa('A3b.dc.html',`<a href="Main.dc.html" style="height: 48px; padding: 0 20px; border-radius: 24px; background: #111214; color: #fff; font-weight: 500; display: flex; align-items: center">Esporta</a>`)}
<div style="position: absolute; left: 12px; right: 12px; bottom: 30px; display: flex; gap: 10px; align-items: center">
<div style="flex: 1; height: 76px; border-radius: 22px; box-shadow: 0 0 0 1px #E3E5EE; display: flex; align-items: center; justify-content: space-between; padding: 0 10px">
<button type="button" aria-label="Uno in meno" onClick="{{ meno }}" style="width: 52px; height: 52px; display: flex; align-items: center; justify-content: center">${ic(I.meno)}</button>
<span style="font-size: 34px; font-weight: 500; letter-spacing: -1px">{{ quanti }}</span>
<button type="button" aria-label="Uno in più" onClick="{{ piu }}" style="width: 52px; height: 52px; display: flex; align-items: center; justify-content: center">${ic(I.piu)}</button>
</div>
<button type="button" onClick="{{ risemina }}" style="height: 76px; padding: 0 22px; border-radius: 22px; background: ${BLU}; color: #fff; font-weight: 600; display: flex; align-items: center; gap: 10px">${ic(I.dado)}Risemina</button>
</div>`,`
var TIPI=['baffi','gomitolo','lobi','rosetta','baffi','colonna','gomitolo','lobi','baffi','rosetta','gomitolo'];
function semina(n,s){var r=caso('s'+s),f=[],i;for(i=0;i<n;i++){f.push({t:TIPI[i%TIPI.length],s:s+'-'+i,p:(i+.5)/n,x:40+r()*330,y:360+r()*400,r:n>8?34:44-n*.6})}f.forEach(function(o,i){var q=((i*5)%n+.5)/n;o.x=60+q*290+(r()-.5)*50;o.y=390+((i*3)%n)/n*370+(r()-.5)*40});return largo(f,26,330,386,797)}
class Component extends DCLogic {
constructor(p){super(p);this.state={n:7,seme:4,a:110,b:300,sel:1,f:semina(7,4)}}
renderVals(){
var self=this,st=this.state,H=915,v={k:1,ox:0,oy:H};
var f=st.f.map(function(o,i){var x0=st.a+(st.b-st.a)*o.p,t=cammina(TESTE[o.t](caso(o.s))),b=riquadro(t),k=2*o.r/Math.max(b[2]-b[0],b[3]-b[1]),q=fiore(o.t,o.s,x0,H-712+4,o.x,o.y,k*.96),on=i===st.sel;
return {x:o.x,y:H-o.y,r:o.r+3,stelo:dPunti(q.stelo,v),testa:dSegno(q.testa,v),punti:dDot(q.testa,v,2),cs:on?'${BLU}':'#111214',w:on?2.6:1.7,fo:on?.09:0,so:on?.8:0,prendi:function(){self.tira=['f',i];self.setState({sel:i})}}});
return {f:f,quanti:st.n,ta:st.a,tb:st.b,terra:'M'+st.a+' 712L'+st.b+' 712',
giuA:function(){self.tira=['a']},giuB:function(){self.tira=['b']},su:function(){self.tira=null},
muovi:function(e){var t=self.tira;if(!t)return;var q=dito(e,412,915);if(t[0]==='a')self.setState({a:Math.max(34,Math.min(st.b-40,q[0]))});else if(t[0]==='b')self.setState({b:Math.min(378,Math.max(st.a+40,q[0]))});else{var g=st.f.map(function(o){return Object.assign({},o)});g[t[1]].x=q[0];g[t[1]].y=H-q[1];self.setState({f:largo(g,20,240,392,803,t[1],30)})}},
piu:function(){var n=Math.min(11,st.n+1);self.setState({n:n,f:semina(n,st.seme),sel:-1})},meno:function(){var n=Math.max(1,st.n-1);self.setState({n:n,f:semina(n,st.seme),sel:-1})},risemina:function(){self.setState({seme:st.seme+1,f:semina(st.n,st.seme+1),sel:-1})}
}}}`);
module.exports={segnoSvg,manoJs,barra,azioni,tondo,BLU};
