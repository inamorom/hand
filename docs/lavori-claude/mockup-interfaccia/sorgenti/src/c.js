const {art,ic,I}=require('./gen');const W=412,H=915,R='#D5281B',N='#111214',CARTA='#E7E7E3';
const DA=`
var ASSI=[{n:'quanto gira',a:'dritto',b:'avvolto',k:'giro'},{n:'quanto è lungo',a:'corto',b:'lungo',k:'lungo'},{n:'quanti occhielli',a:'pochi',b:'tanti',k:'occhi'},{n:'la punta',a:'chiusa',b:'aperta',k:'punta'}];
function lim(x){return Math.max(-1.6,Math.min(1.6,x))}
function segnoDa(p){var g=lim(p.giro||0),l=lim(p.lungo||0),n=Math.max(0,Math.round(1+(p.occhi||0)*1.5)),u=lim(p.punta||0),o=[L(110*(1+l*.5),-30-g*32),L(84*(1+l*.4),66+g*50)],i;for(i=0;i<n;i++){o.push({t:'occhiello',l:(150-i*18)*(1+g*.12),g:292+g*22,a:0,p:'g',io:1});if(i<n-1)o.push(L(26,30))}
return o.concat([L(66*(1+l*.35),36+g*34),{t:'stacco',l:7},{t:'punto'},{t:'stacco',l:1},{t:'baffi',n:Math.max(2,Math.round(4+u*2.5)),l:42+u*8,g:38,ap:Math.max(24,120+u*95)}])}`;
const testaC=(a,b,t,mid='')=>`<div style="position: absolute; left: 12px; right: 12px; top: 40px; display: flex; justify-content: space-between; align-items: center"><a href="${a}" aria-label="Indietro" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic('M19 12H5M11 6l-6 6 6 6',22)}</a>${mid}<a href="${b}" style="height: 48px; padding: 0 20px; background: ${N}; color: #fff; font-weight: 600; display: flex; align-items: center">${t}</a></div>`;
const cella=(w,h,sw,lista='celle')=>`<sc-for list="{{ ${lista} }}" as="c" hint-placeholder-count="9"><button type="button" aria-label="{{ c.nome }}" onClick="{{ c.tocca }}" style="width: ${w}px; height: ${h}px; background: #fff; display: block"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display: block"><path d="{{ c.d }}" fill="none" stroke="${N}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ c.p }}" fill="${N}"></path><path d="{{ c.r }}" fill="none" stroke="${R}" stroke-width="${sw*2.4}" stroke-linecap="round" stroke-linejoin="round"></path></svg></button></sc-for>`;
const griglia=(n,g,x,y,inner)=>`<div style="position: absolute; left: ${x}px; top: ${y}px; display: grid; grid-template-columns: repeat(${n}, max-content); gap: ${g}px">${inner}</div>`;
// ---------- C1
art('C1','C1 · Da cosa parti',W,H,`
<div style="position: absolute; left: 14px; top: 44px; right: 14px; height: 48px; display: flex; align-items: center; justify-content: space-between"><h1 style="margin: 0; font-size: 28px; font-weight: 600; letter-spacing: -0.6px">Quale ti piace?</h1><button type="button" aria-label="Altri dodici" onClick="{{ altri }}" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic(I.dado,26)}</button></div>
<div style="position: absolute; left: 14px; top: 108px; width: 124px; height: 168px; z-index: 1"><a href="Main.dc.html" style="width: 124px; height: 168px; background: #fff; display: flex; flex-direction: column; justify-content: flex-end; padding: 12px; box-sizing: border-box; gap: 6px; font-weight: 600">${ic(I.penna,30)}<span>Disegna tu</span></a></div>
${griglia(3,6,14,108,cella(124,168,1.7))}
<a href="C2.dc.html" style="position: absolute; left: 14px; right: 14px; bottom: 30px; height: 60px; background: ${N}; color: #fff; font-weight: 600; font-size: 17px; display: flex; align-items: center; justify-content: center">Parti da questo</a>`,`
${DA}
class Component extends DCLogic {
constructor(p){super(p);this.state={s:2,sel:5}}
renderVals(){var self=this,st=this.state,c=[],i,k=['baffi','gomitolo','lobi','colonna','rosetta'];
for(i=0;i<12;i++){(function(i){var r=caso('prov'+st.s+'-'+i),m;if(i%2)m=segnoDa({giro:(r()-.5)*2.4,lungo:(r()-.5)*2,occhi:(r()-.4)*1.8,punta:(r()-.5)*2.4});else m=[L(70+r()*60,(r()-.5)*70)].concat(TESTE[k[(i/2+st.s)%5]](r));var s=cammina(m,0,0,90+(r()-.5)*30),v=vista(s,124,168,22);if(v.k>.9)v=vista(s,124,168,34);c.push({nome:'Provino '+i,d:i?dSegno(s,v):'M0 0',p:i?dDot(s,v,1.8):'M0 0',r:i===st.sel?matita(6,5,112,158):'M0 0',tocca:function(){if(i)self.setState({sel:i})}})})(i)}
return {celle:c,altri:function(){self.setState({s:st.s+1,sel:5})}}}}`,true,CARTA);
// ---------- C2
const LOGC=(cw,ch,n,sw)=>`
class Component extends DCLogic {
constructor(p){super(p);this.state={p:{giro:.1,lungo:0,occhi:.1,punta:0},x:0,y:1,passo:1,storia:[{giro:-.8,lungo:-.3,occhi:0,punta:-.7},{giro:-.3,lungo:0,occhi:.1,punta:-.2}]}}
renderVals(){var self=this,st=this.state,ax=ASSI[st.x],ay=ASSI[st.y],c=[],i,j,z=${(n-1)/2},k=9,S=[],passi=[.3,.75,1.3];
for(j=-z;j<=z;j++)for(i=-z;i<=z;i++){var q=Object.assign({},st.p);q[ax.k]+=i*passi[st.passo]${n>3?'*.62':''};q[ay.k]-=j*passi[st.passo]${n>3?'*.62':''};var s=cammina(segnoDa(q)),v=vista(s,${cw},${ch},${Math.round(cw*.13)});k=Math.min(k,v.k);S.push({q:q,s:s,c:!i&&!j})}
S.forEach(function(o,h){var v=vista(o.s,${cw},${ch},0),r=riquadro(o.s);v={k:k,ox:${cw/2}-k*(r[0]+r[2])/2,oy:${ch/2}+k*(r[1]+r[3])/2};c.push({nome:o.c?'Scelto':'Vai verso questo',d:dSegno(o.s,v),p:dDot(o.s,v,1.7),r:o.c?matita(${cw*.05},${ch*.03},${cw*.9},${ch*.94}):'M0 0',tocca:function(){if(!o.c)self.setState({p:o.q,storia:st.storia.concat([st.p]).slice(-${n>3?7:4})})}})});
var gs=cammina(segnoDa(st.p)),gv=vista(gs,${n>3?520:100},${n>3?560:100},${n>3?56:10});
var o={celle:c,gd:dSegno(gs,gv),gp:dDot(gs,gv,3),xa:ax.a,xb:ax.b,ya:ay.a,yb:ay.b,xn:ax.n,yn:ay.n,
cx:function(){var x=(st.x+1)%4;if(x===st.y)x=(x+1)%4;self.setState({x:x})},cy:function(){var y=(st.y+1)%4;if(y===st.x)y=(y+1)%4;self.setState({y:y})},
storia:st.storia.map(function(p,h){var s=cammina(segnoDa(p)),v=vista(s,56,72,7);return {d:dSegno(s,v),p:dDot(s,v,1.3),r:'M0 0',nome:'Torna qui',tocca:function(){self.setState({p:p,storia:st.storia.slice(0,h)})}}})};
[0,1,2].forEach(function(h){o['pb'+h]=st.passo===h?'${N}':'transparent';o['pf'+h]=st.passo===h?'#fff':'${N}';o['ps'+h]=function(){self.setState({passo:h})}});
return o}}`;
const passi=(h,t=['poco','medio','tanto'])=>[6,11,17].map((r,i)=>`<button type="button" aria-label="Salto: ${t[i]}" onClick="{{ ps${i} }}" style="width: ${h}px; height: ${h}px; background: {{ pb${i} }}; color: {{ pf${i} }}; display: flex; align-items: center; justify-content: center"><svg width="36" height="36" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">${[-1,0,1].map(a=>[-1,0,1].map(b=>`<circle cx="${18+a*r*.85}" cy="${18+b*r*.85}" r="1.900"></circle>`).join('')).join('')}</svg></button>`).join('');
art('C2','C2 · Vai verso quello che ti piace',W,H,`
${testaC('C1.dc.html','C3.dc.html','Tieni una parte')}
<div style="position: absolute; left: 0; right: 0; top: 102px; text-align: center; font-weight: 600; font-size: 15px">↑ {{ yb }}</div>
<div style="position: absolute; left: 0; right: 0; top: 656px; padding: 0 14px; display: flex; justify-content: space-between; font-weight: 600; font-size: 15px"><span>← {{ xa }}</span><span>↓ {{ ya }}</span><span>{{ xb }} →</span></div>
${griglia(3,6,14,128,cella(124,170,1.7))}
<div style="position: absolute; left: 14px; right: 14px; top: 700px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px">
<button type="button" onClick="{{ cx }}" style="height: 56px; background: #fff; font-weight: 600; font-size: 15px; display: flex; align-items: center; justify-content: center; gap: 10px">${ic('M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',22)}{{ xn }}</button>
<button type="button" onClick="{{ cy }}" style="height: 56px; background: #fff; font-weight: 600; font-size: 15px; display: flex; align-items: center; justify-content: center; gap: 10px">${ic('M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4',22)}{{ yn }}</button></div>
<div style="position: absolute; left: 14px; right: 14px; top: 780px; display: flex; justify-content: space-between; align-items: flex-end"><div style="display: flex; gap: 6px; height: 72px">${cella(56,72,1.1,'storia')}</div><div style="display: flex">${passi(48)}</div></div>`,DA+LOGC(124,170,3),true,CARTA);
// ---------- C3
art('C3','C3 · Tieni una parte, cambia il resto',W,H,`
${testaC('C2.dc.html','C4.dc.html','Nel foglio')}
<svg width="384" height="350" viewBox="0 0 384 350" role="img" aria-label="Il segno scelto: in rosso le parti che tieni" style="position: absolute; left: 14px; top: 104px; background: #fff"><path d="{{ gt }}" fill="none" stroke="${R}" stroke-width="7" stroke-opacity=".9" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ gd }}" fill="none" stroke="${N}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ gp }}" fill="${N}"></path></svg>
<div style="position: absolute; left: 14px; right: 14px; top: 460px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px"><sc-for list="{{ parti }}" as="p" hint-placeholder-count="4"><button type="button" aria-pressed="{{ p.on }}" onClick="{{ p.tocca }}" style="height: 60px; background: {{ p.bg }}; color: {{ p.fg }}; font-weight: 600; font-size: 14px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{ p.lucc }}"></path></svg><span>{{ p.nome }}</span></button></sc-for></div>
${griglia(3,6,14,532,cella(124,132,1.5))}
<button type="button" onClick="{{ altri }}" style="position: absolute; left: 14px; right: 14px; bottom: 30px; height: 60px; background: #fff; font-weight: 600; font-size: 17px; display: flex; align-items: center; justify-content: center; gap: 12px">${ic(I.dado)}Altri sei</button>`,`
function ge(r){return {stelo:[90+r()*90,-70+r()*60,60+r()*70,20+r()*90],occhiello:[1+Math.floor(r()*3),110+r()*90,280+r()*40,16+r()*30],coda:[36+r()*70,-70+r()*130],punta:[2+Math.floor(r()*6),24+r()*32,40+r()*220]}}
function fa(g){var o=[Object.assign(L(g.stelo[0],g.stelo[1]),{w:0}),Object.assign(L(g.stelo[2],g.stelo[3]),{w:0})],i;for(i=0;i<g.occhiello[0];i++){o.push({t:'occhiello',l:g.occhiello[1]*(1-i*.14),g:g.occhiello[2],a:0,p:'g',w:1});if(i<g.occhiello[0]-1)o.push(Object.assign(L(24,g.occhiello[3]),{w:1}))}o.push(Object.assign(L(g.coda[0],g.coda[1]),{w:2}));return o.concat([{t:'stacco',l:7},{t:'punto'},{t:'stacco',l:1},{t:'baffi',n:g.punta[0],l:g.punta[1],g:38,ap:g.punta[2],w:3}])}
class Component extends DCLogic {
constructor(p){super(p);this.state={g:{stelo:[126,-44,96,78],occhiello:[2,150,292,30],coda:[66,40],punta:[4,42,130]},t:[false,true,false,false],s:7}}
renderVals(){var self=this,st=this.state,N4=['stelo','occhiello','coda','punta'],m=fa(st.g),s=cammina(m),v=vista(s,384,350,34),tr='',c=[],i;m.forEach(function(x,j){if(x.w!=null&&st.t[x.w])tr+=dSegno(s,v,j)});
for(i=0;i<6;i++)(function(i){var r=caso('tieni'+st.s+'-'+i),g=ge(r);N4.forEach(function(n,j){if(st.t[j])g[n]=st.g[n]});var z=cammina(fa(g)),w=vista(z,124,132,15);c.push({nome:'Provino '+(i+1),d:dSegno(z,w),p:dDot(z,w,1.7),r:'M0 0',tocca:function(){self.setState({g:g})}})})(i);
return {gd:dSegno(s,v),gp:dDot(s,v,3),gt:tr,celle:c,altri:function(){self.setState({s:st.s+1})},parti:N4.map(function(n,j){var on=st.t[j];return {nome:n,on:on?'true':'false',bg:on?'${R}':'#fff',fg:on?'#fff':'${N}',lucc:on?'${I.lucc}':'M7 11V8a5 5 0 0 1 9.600-2M5 11h14v9H5z',tocca:function(){var t=st.t.slice();t[j]=!on;self.setState({t:t})}}})}}}`,true,CARTA);
// ---------- C4
art('C4','C4 · Pagine da scegliere',W,H,`
${testaC('C3.dc.html','C1.dc.html','Esporta')}
<div style="position: absolute; left: 0; right: 0; top: 102px; text-align: center; font-weight: 600; font-size: 15px">↑ più fitto</div>
${griglia(3,6,14,128,cella(124,175,1))}
<div style="position: absolute; left: 0; right: 0; top: 672px; padding: 0 14px; display: flex; justify-content: space-between; font-weight: 600; font-size: 15px"><span>← in ordine</span><span>↓ più rado</span><span>in libertà →</span></div>
<div style="position: absolute; left: 14px; right: 14px; top: 716px; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px"><sc-for list="{{ chi }}" as="p" hint-placeholder-count="5"><button type="button" aria-label="{{ p.nome }}" aria-pressed="{{ p.on }}" onClick="{{ p.tocca }}" style="height: 84px; background: #fff; opacity: {{ p.op }}; display: flex; align-items: center; justify-content: center"><svg width="70" height="84" viewBox="0 0 70 84" aria-hidden="true"><path d="{{ p.d }}" fill="none" stroke="${N}" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ p.p }}" fill="${N}"></path><path d="{{ p.r }}" stroke="${R}" stroke-width="3.500" stroke-linecap="round" fill="none"></path></svg></button></sc-for></div>
<button type="button" onClick="{{ altri }}" style="position: absolute; left: 14px; right: 14px; bottom: 30px; height: 60px; background: #fff; font-weight: 600; font-size: 17px; display: flex; align-items: center; justify-content: center; gap: 12px">${ic(I.dado)}Altre nove</button>`,`
function pagina(n,lib,sem,chi,w,h){var f=[],i,r=caso('pag'+sem),q=Math.max(8,Math.min(20,46/Math.sqrt(n)));for(i=0;i<n;i++){var a=(i+.5)/n,riga=i%2;f.push({c:chi[Math.floor(r()*chi.length)%chi.length],s:'z'+sem+i,b:w*(.5+(a-.5)*(.85-lib*.45)),x:w*(.12+.76*a)+(r()-.5)*lib*70,y:h*(.7-riga*.24*(1-lib))+(r()-.5)*lib*h*.62,r:q*(1+(r()-.5)*lib*.9)})}largo(f,6,h*.24,w-6,h-6,-1,60);var v={k:1,ox:0,oy:h},d='',p='';f.forEach(function(o){var t=cammina(TESTE[o.c](caso(o.s))),b=riquadro(t),k=2*o.r/Math.max(b[2]-b[0],b[3]-b[1]),z=fiore(o.c,o.s,o.b,h*.07,o.x,o.y,k);d+=dPunti(z.stelo,v)+dSegno(z.testa,v);p+=dDot(z.testa,v,1.1)});return {d:d,p:p}}
class Component extends DCLogic {
constructor(p){super(p);this.state={n:7,l:.5,s:3,chi:['baffi','gomitolo','rosetta','lobi']}}
renderVals(){var self=this,st=this.state,c=[],i,j;
for(j=1;j>=-1;j--)for(i=-1;i<=1;i++)(function(i,j){var n=Math.max(2,Math.min(16,st.n+j*3)),l=Math.max(0,Math.min(1,st.l+i*.42)),g=pagina(n,l,st.s,st.chi,124,175),me=!i&&!j;c.push({nome:me?'Pagina scelta':'Vai verso questa',d:g.d,p:g.p,r:me?matita(5,4,114,167):'M0 0',tocca:function(){self.setState({n:n,l:l})}})})(i,j);
return {celle:c,altri:function(){self.setState({s:st.s+1})},chi:['baffi','gomitolo','rosetta','lobi','colonna'].map(function(t){var on=st.chi.indexOf(t)>=0,s=cammina(TESTE[t](caso(t+1))),v=vista(s,70,84,14);return {nome:t,on:on?'true':'false',op:on?1:.45,d:dSegno(s,v),p:dDot(s,v,1.6),r:on?'M14 76L56 73':'M0 0',tocca:function(){var l=on?st.chi.filter(function(x){return x!==t}):st.chi.concat([t]);if(l.length)self.setState({chi:l})}}})}}}`,true,CARTA);
module.exports={DA,LOGC,passi,cella,griglia,CARTA,R,N};
