const {art,ic,I,fs}=require('./gen');const {chiavi}=require('./b');const {azioni,tondo}=require('./a');
const LOG=fs.readFileSync(__dirname+'/logica.js','utf8').trim();
const BLU='#2A3BE0',CH='#8C97FF',N='#111214',G1='#26282E';
const quali=[['tutti',[0,1,2,3,4,5,6,7]],['uno sì, uno no',[0,2,4,6]],['i vicini',[0,1,7]],['solo questo',[0]]];
const fiorino=(on,k,s)=>`<svg width="${s}" height="${s}" viewBox="-24 -24 48 48" aria-hidden="true">${[0,1,2,3,4,5,6,7].map(i=>`<ellipse cx="0" cy="-14" rx="4.200" ry="7.500" transform="rotate(${i*45})" fill="currentColor" fill-opacity="${on.includes(i)?(k===2&&i?.45:1):0}" stroke="currentColor" stroke-width="1.300"></ellipse>`).join('')}</svg>`;
const az=azioni.concat([['Togli','M12 8H28M17 8V4h6v4M14 8l1.500 16h9L26 8','togli']]);
const cont=[['st','A scalino','M4 16h7V7h9'],['c0','Spigolo','M4 17l8-10 8 10'],['c1','Liscio','M3 17c5 0 5-10 9-10s4 10 9 10'],['c2','Molto liscio','M3 16c6 0 5-8 9-8s3 8 9 8M12 4v.01']];
const se=(v,x,d='false')=>`<sc-if value="{{ ${v} }}" hint-placeholder-val="{{ ${d} }}">${x}</sc-if>`;
const barra=(h)=>`<div style="display: grid; grid-template-columns: repeat(${az.length}, minmax(0, 1fr)); gap: 2px">${az.map(i=>`<button type="button" onClick="{{ ${i[2]} }}" style="height: ${h}px; border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 500; white-space: nowrap; background: {{ ${i[2]}Bg }}; color: {{ ${i[2]}Fg }}"><svg width="40" height="28" viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${i[1]}"></path></svg><span>${i[2]==='volte'?'{{ volteT }}':i[0]}</span></button>`).join('')}</div>`;
const scura=(ev,label,inner,w=44,h=44,bg=G1,fg='#fff')=>`<button type="button" aria-label="${label}" onClick="{{ ${ev} }}" style="width: ${w}px; height: ${h}px; flex: none; border-radius: 12px; background: ${bg}; color: ${fg}; display: flex; align-items: center; justify-content: center">${inner}</button>`;
const mini=az.slice(0,4).map(i=>scura(i[2],i[0],`<svg width="34" height="24" viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${i[1]}"></path></svg>`,46,44,`{{ ${i[2]}Bs }}`,'#fff')).join('');
const contB=cont.map(c=>scura('t_'+c[0],c[1],ic(c[2],24,2),46,44,`{{ tb_${c[0]} }}`)).join('');
const ambB=(s,h,t)=>quali.map((q,i)=>`<button type="button" aria-label="${q[0]}" aria-pressed="{{ on${i} }}" onClick="{{ q${i} }}" style="flex: 1; min-width: 0; height: ${h}px; border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: 13px; font-weight: 500; white-space: nowrap; background: {{ bg${i} }}; color: {{ fg${i} }}">${fiorino(q[1],i,s)}${t?`<span>${q[0]}</span>`:''}</button>`).join('');
const tasti=(w,h)=>chiavi.map((c,i)=>`<button type="button" aria-label="Aggiungi ${c[0]}" onClick="{{ k${i} }}" style="${w?`width: ${w}px; flex: none`:'flex: 1; min-width: 0'}; height: ${h}px; border-radius: 14px; background: ${G1}; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font-size: 12px"><svg width="34" height="34" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="${c[0]==='punto'?6:2.2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${c[1]}"></path></svg>${w?'':`<span>${c[0]}</span>`}</button>`).join('');
const contatore=(chiaro)=>`<button type="button" aria-label="Uno in meno" onClick="{{ meno }}" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic(I.meno)}</button><span style="font-size: 26px; font-weight: 600; min-width: 34px; text-align: center">{{ n }}</span><button type="button" aria-label="Uno in più" onClick="{{ piu }}" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center">${ic(I.piu)}</button>`;
const cursore=(c)=>`<label style="flex: 1; min-width: 0; height: 48px; display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 500"><span style="white-space: nowrap">diversi</span><input type="range" aria-label="Quanto sono diversi tra loro" min="0" max="100" value="{{ vaP }}" onInput="{{ diversi }}" onChange="{{ diversi }}" style="flex: 1; min-width: 0; height: 44px; accent-color: ${c}"></label>`;
const dado=(w,h)=>`<button type="button" aria-label="Rimescola" onClick="{{ rimescola }}" style="width: ${w}px; height: ${h}px; flex: none; border-radius: 16px; background: ${BLU}; color: #fff; display: flex; align-items: center; justify-content: center">${ic(I.dado)}</button>`;
// ---- il disegno: foglio, segno, copie, partitura, tutto in un solo svg
const SVG=(w,h)=>`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Il disegno e sotto la sua partitura" style="position: absolute; left: 0; top: 0; touch-action: none" onPointerDown="{{ giu }}" onPointerMove="{{ muovi }}" onPointerUp="{{ su }}" onPointerCancel="{{ su }}">
<rect x="0" y="0" width="${w}" height="${h}" fill="#fff"></rect>
${se('suFoglio',`<rect x="{{ P.x }}" y="{{ P.y }}" width="{{ P.w }}" height="{{ P.h }}" fill="#fff" stroke="#D5D8E3" stroke-width="1"></rect>
<clipPath id="pagina"><rect x="{{ P.x }}" y="{{ P.y }}" width="{{ P.w }}" height="{{ P.h }}"></rect></clipPath><g clip-path="url(#pagina)"><sc-for list="{{ copie }}" as="c" hint-placeholder-count="3"><g>
<circle cx="{{ c.x }}" cy="{{ c.y }}" r="{{ c.r }}" fill="${BLU}" fill-opacity="{{ c.fo }}"></circle>
<path d="{{ c.d }}" fill="{{ fillInch }}" stroke="{{ c.col }}" stroke-width="{{ cw }}" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ c.p }}" fill="{{ c.col }}"></path>
<circle cx="{{ c.x }}" cy="{{ c.y }}" r="{{ c.rp }}" fill="#fff" fill-opacity="0" style="cursor: grab" onPointerDown="{{ c.prendi }}"></circle></g></sc-for></g>
${se('haCopie',`<path d="{{ terra }}" stroke="${BLU}" stroke-width="3" stroke-linecap="round" fill="none"></path>
<circle cx="{{ ta }}" cy="{{ ty }}" r="22" fill="#fff" fill-opacity="0" onPointerDown="{{ giuA }}" style="cursor: ew-resize"></circle><circle cx="{{ ta }}" cy="{{ ty }}" r="8" fill="${BLU}" stroke="#fff" stroke-width="2.500" style="pointer-events: none"></circle>
<circle cx="{{ tb }}" cy="{{ ty }}" r="22" fill="#fff" fill-opacity="0" onPointerDown="{{ giuB }}" style="cursor: ew-resize"></circle><circle cx="{{ tb }}" cy="{{ ty }}" r="8" fill="${BLU}" stroke="#fff" stroke-width="2.500" style="pointer-events: none"></circle>`)}`)}
${se('suSegno',`
${se('vuoto',`<path d="{{ traccia }}" fill="none" stroke="#C9CCDA" stroke-width="2.500" stroke-dasharray="1 9" stroke-linecap="round"></path><circle cx="{{ ix }}" cy="{{ iy }}" r="26" fill="${BLU}" fill-opacity=".1"></circle><circle cx="{{ ix }}" cy="{{ iy }}" r="8" fill="${BLU}"></circle>`)}
<sc-for list="{{ ombre }}" as="g" hint-placeholder-count="0"><path d="{{ g.d }}" fill="none" stroke="#B9BFF5" stroke-width="1.300" stroke-linecap="round"></path></sc-for>
<path d="{{ voce }}" fill="none" stroke="${BLU}" stroke-opacity="{{ voceO }}" stroke-width="{{ voceW }}" stroke-linecap="round" stroke-linejoin="round"></path>
<path d="{{ inch }}" fill="{{ fillInch }}" stroke="${N}" stroke-width="{{ inchW }}" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ punti }}" fill="${N}"></path>
<path d="{{ voceSu }}" fill="none" stroke="${BLU}" stroke-width="3.800" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ voceP }}" fill="${BLU}"></path>
<sc-for list="{{ parti }}" as="p" hint-placeholder-count="4"><path d="{{ p.d }}" fill="none" stroke="#fff" stroke-opacity="0" stroke-width="32" stroke-linecap="round" style="cursor: pointer; pointer-events: stroke" onPointerDown="{{ p.prendi }}"></path></sc-for>
<path d="{{ mano }}" fill="none" stroke="${N}" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"></path>
${se('pieno',`<circle cx="{{ ix }}" cy="{{ iy }}" r="6" fill="#fff" stroke="${N}" stroke-width="2"></circle>`)}
${se('conPiu',`<g style="cursor: pointer" onPointerDown="{{ cresci }}"><circle cx="{{ px }}" cy="{{ py }}" r="26" fill="#fff" fill-opacity="0"></circle><circle cx="{{ px }}" cy="{{ py }}" r="17" fill="#fff" stroke="${BLU}" stroke-width="2"></circle><path d="{{ pd }}" stroke="${BLU}" stroke-width="2.400" stroke-linecap="round"></path></g>`)}
${se('conMano',`<g style="cursor: grab" onPointerDown="{{ prendiM }}"><circle cx="{{ hx }}" cy="{{ hy }}" r="26" fill="${BLU}" fill-opacity=".12"></circle><circle cx="{{ hx }}" cy="{{ hy }}" r="10" fill="${BLU}" stroke="#fff" stroke-width="2.500"></circle></g>`)}`)}
<path d="{{ pannello }}" fill="${N}" onPointerDown="{{ fermo }}"></path>
${se('sGira',`<path d="{{ zero }}" stroke="#50535C" stroke-width="1"></path>
<sc-for list="{{ barre }}" as="b" hint-placeholder-count="5"><g style="cursor: move" onPointerDown="{{ b.prendi }}">
<path d="{{ b.om }}" fill="none" stroke="{{ b.col }}" stroke-opacity=".6" stroke-width="1.500" stroke-dasharray="3 4"></path>
<path d="{{ b.d }}" fill="{{ b.fill }}" stroke="{{ b.col }}" stroke-width="{{ b.sw }}" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ b.tagli }}" stroke="${N}" stroke-width="3"></path>
<rect x="{{ b.x }}" y="{{ b.ty }}" width="{{ b.w }}" height="{{ b.th }}" fill="#fff" fill-opacity="0"></rect></g></sc-for>
<sc-for list="{{ nodi }}" as="n" hint-placeholder-count="2"><g style="cursor: pointer" onPointerDown="{{ n.tocca }}"><rect x="{{ n.rx }}" y="{{ n.ry }}" width="{{ n.rw }}" height="36" fill="#fff" fill-opacity="0"></rect><path d="{{ n.d }}" fill="${N}" stroke="#fff" stroke-width="2"></path></g></sc-for>`)}
${se('sSpesso',`<g><rect x="{{ S.x }}" y="{{ S.y }}" width="{{ S.w }}" height="{{ S.h }}" rx="10" fill="#1E2025" onPointerDown="{{ nuovoK }}" style="cursor: copy"></rect>
<path d="{{ sottoVoce }}" fill="${CH}" fill-opacity=".28" style="pointer-events: none"></path><path d="{{ area }}" fill="#fff" fill-opacity=".14" style="pointer-events: none"></path><path d="{{ graf }}" fill="none" stroke="#fff" stroke-width="2.200" style="pointer-events: none"></path>
<sc-for list="{{ kn }}" as="q" hint-placeholder-count="2"><g transform="{{ q.tr }}" style="cursor: grab" onPointerDown="{{ q.prendi }}"><circle cx="0" cy="0" r="22" fill="#fff" fill-opacity="0"></circle><path d="{{ q.d }}" fill="${N}" stroke="{{ q.col }}" stroke-width="2.400"></path></g></sc-for></g>`)}
${se('sCopie',`<path d="{{ terra2 }}" stroke="#50535C" stroke-width="1"></path><sc-for list="{{ bcopie }}" as="b" hint-placeholder-count="3"><g style="cursor: ns-resize" onPointerDown="{{ b.prendi }}"><rect x="{{ b.x }}" y="{{ b.y }}" width="{{ b.w }}" height="{{ b.h }}" rx="3" fill="{{ b.col }}"></rect><rect x="{{ b.hx }}" y="{{ b.hy }}" width="{{ b.hw }}" height="{{ b.hh }}" fill="#fff" fill-opacity="0"></rect></g></sc-for>`)}
</svg>
${se('conMano',`<div style="position: absolute; left: {{ bx }}px; top: {{ by }}px; width: 150px; text-align: {{ bal }}; pointer-events: none; color: ${BLU}; font-weight: 600"><span style="display: inline-block; text-align: left; text-shadow: 0 0 4px #fff, 0 0 4px #fff, 0 0 6px #fff"><span style="display: block; font-size: 14px">{{ nome }}</span><span style="display: block; font-size: 18px; line-height: 1.15; white-space: nowrap">{{ mis }}</span></span></div>`)}`;
const carta=(w,h)=>`<sc-for list="{{ teste }}" as="c" hint-placeholder-count="6"><button type="button" aria-label="{{ c.nome }}" aria-pressed="{{ c.on }}" onClick="{{ c.tocca }}" style="flex: 1; min-width: 0; height: ${h}px; border-radius: 16px; background: #fff; box-shadow: {{ c.bordo }}; display: flex; align-items: center; justify-content: center"><svg width="${w}" height="${h-8}" viewBox="0 0 56 72" aria-hidden="true"><path d="{{ c.d }}" fill="none" stroke="{{ c.col }}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ c.p }}" fill="{{ c.col }}"></path></svg></button></sc-for>`;
const miei=(w,h,stile)=>`<sc-for list="{{ miei }}" as="c" hint-placeholder-count="5"><button type="button" aria-label="{{ c.nome }}" onClick="{{ c.tocca }}" style="${stile}; height: ${h}px; border-radius: 16px; background: #fff; box-shadow: inset 0 0 0 1px #DDE0EA; display: flex; align-items: center; justify-content: center"><svg width="${w}" height="${h}" viewBox="0 0 68 100" aria-hidden="true"><path d="{{ c.d }}" fill="none" stroke="${N}" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"></path><path d="{{ c.p }}" fill="${N}"></path></svg></button></sc-for>`;
const nomeMis=`<div style="display: flex; gap: 10px; align-items: baseline; white-space: nowrap; min-width: 0"><span style="font-size: 20px; font-weight: 600; color: ${CH}">{{ nome }}</span><span style="font-size: 15px">{{ mis }}</span></div>`;
const schede=`<button type="button" onClick="{{ tGira }}" style="height: 44px; padding: 0 12px; border-radius: 12px; font-weight: 600; background: {{ tgB }}; color: {{ tgF }}">curve</button><button type="button" onClick="{{ tSpesso }}" style="height: 44px; padding: 0 12px; border-radius: 12px; font-weight: 600; background: {{ tsB }}; color: {{ tsF }}">spessore</button>`;
const CLASSE=(D,ini)=>`
class Component extends DCLogic {
constructor(p){super(p);this.state=Object.assign({scr:'segno',m:[],dir:90,sel:-1,sp:${D},tab:'gira',kn:[[0,.13,'c1'],[1,.13,'c1']],ks:0,n:5,seme:4,va:.5,off:{},f0:-1,amb:0,cs:-1,a:56,b:324,y0:30,tr:null,hist:[]},${ini});this.vis=null}
foto(st){return JSON.stringify({m:st.m,dir:st.dir,kn:st.kn,n:st.n,seme:st.seme,va:st.va,off:st.off,f0:st.f0,a:st.a,b:st.b})}
fai(u){this.setState(Object.assign({hist:this.state.hist.concat([this.foto(this.state)]).slice(-60)},u))}
renderVals(){
var self=this,st=this.state,D=${D},W=${D?1440:412},H=${D?900:915},m=st.m,x=m[st.sel],t=self.t,o={},i;
var suF=D||st.scr==='foglio',suS=D||st.scr==='segno',vuoto=!m.length,sp=st.sp&&!(vuoto&&!D),testaSel=x&&x.t==='testa';
// dove stanno le cose
var aS=D?[120,20,850,490]:sp?[0,96,412,376]:[0,100,412,640],P,Q=D?{x0:140,x1:960,Z:716,A:62}:{x0:20,x1:392,Z:684,A:84};
if(D)P={x:1046,y:40,w:354,h:500};else if(sp)P={x:77,y:96,w:258,h:365};else P={x:16,y:100,w:380,h:537};
var S=D?{x:140,y:800,w:820,h:84}:{x:20,y:586,w:372,h:296},C=D?{x0:1046,x1:1400,y0:800,h:130}:{x0:20,x1:392,y0:786,h:190};
var ex=espandi(m,'mio',0),s=segna(ex,st.dir);
// inquadratura: resta ferma mentre tiri, si rifa' solo se il segno esce
var chi=aS.join()+(vuoto?'v':''),v;
if(vuoto)v=this.vis={k:1.32,ox:aS[0]+aS[2]/2,oy:aS[1]+aS[3]-(D?40:80),chi:chi};
else{var rq=riquadro(s),V=this.vis,mg=D?56:44,fuori=!V||V.chi!==chi||st.rif!==V.rif;if(V&&!fuori){var q0=V.ox+V.k*rq[0],q1=V.ox+V.k*rq[2],q2=V.oy-V.k*rq[3],q3=V.oy-V.k*rq[1];fuori=q0<aS[0]+14||q1>aS[0]+aS[2]-14||q2<aS[1]+6||q3>aS[1]+aS[3]-6||(q3-q2<aS[3]*.3&&q1-q0<aS[2]*.3&&V.k<1.3)}
if(!(t&&V)&&fuori){v=vista(s,aS[2],aS[3],mg);if(v.k>1.45){v={k:1.45,ox:aS[2]/2-1.45*(rq[0]+rq[2])/2,oy:aS[3]/2+1.45*(rq[1]+rq[3])/2}}v.ox+=aS[0];v.oy+=aS[1];v.chi=chi;v.rif=st.rif;this.vis=v}v=this.vis}
function prendi(e,tt){e.stopPropagation();var g=e.currentTarget.ownerSVGElement||e.currentTarget;try{g.setPointerCapture(e.pointerId)}catch(z){}var b=g.getBoundingClientRect();tt.q=[(e.clientX-b.left)*W/b.width,(e.clientY-b.top)*H/b.height];tt.st=self.state;self.t=tt}
// -------- il segno
var pia=piatto(st.kn),tr=st.tr;
Object.assign(o,{suSegno:suS,suFoglio:suF,vuoto:vuoto&&!tr,pieno:!vuoto,inch:'',punti:'',voce:'',voceSu:'',voceP:'',voceO:.22,voceW:16,inchW:pia?Math.max(1.6,mm(st.kn[0][1])*v.k*1.0):.8,fillInch:pia?'none':'${N}',mano:tr?dPunti(tr.map(function(p){return [p[0],-p[1]]}),{k:1,ox:0,oy:0}):'',traccia:'',ombre:[],parti:[],conPiu:false,conMano:false,ix:v.ox,iy:v.oy,hx:0,hy:0,px:0,py:0,pd:'',bx:0,by:0,bal:'left',nome:x?(x.t==='testa'&&x.su.length>1?'testa a caso':nomeDi(x)):'',mis:x?leggi(x):''});
if(vuoto&&suS)o.traccia=dSegno(cammina(SEGNO.slice(0,4)),v);
if(suS&&!vuoto){var sm=st.kn;o.inch=pia?dSegno(s,v):contorno(s,v,sm,.5);o.punti=dDot(s,v,3);
if(x){var dv=dSegno(s,v,st.sel);if(pia)o.voceSu=dv;else o.voce=dv;o.voceP=dDot({punti:s.punti.filter(function(p){return p.q===st.sel})},v,4)}
m.forEach(function(q,i){if(q.t==='stacco')return;var d=dSegno(s,v,i);s.punti.forEach(function(p){if(p.q===i)d+='M'+(v.ox+v.k*p.x)+' '+(v.oy-v.k*p.y)+'h.1'});o.parti.push({d:d,prendi:function(e){prendi(e,{k:'man',i:i,tocco:true});self.setState({sel:i})}})});
if(x&&(x.caso||(testaSel&&x.su.length>1)))for(i=0;i<5;i++){var mo=m.map(function(q,j){return j===st.sel?q:Object.assign({},q,{caso:false})}),g=segna(espandi(mo,'o'+i,0),st.dir);o.ombre.push({d:dSegno(g,v,st.sel)})}
// maniglia
var hp=null;if(x){if(gira(x)&&Math.abs(x.g)<=200)hp=capo(s,st.sel);else if(x.t==='occhiello')hp=lontano(s,st.sel).a;else if(x.t==='stacco'){hp=capo(s,st.sel)}else if(x.t==='baffi'||x.t==='testa')hp=lontanoDaTutti(s,st.sel)}
if(hp&&!tr){o.conMano=true;o.hx=v.ox+v.k*hp[0];o.hy=v.oy-v.k*hp[1];var lu=Math.max((o.nome.length)*8,(o.mis.length)*10)+6,pos=[[o.hx+30,o.hy-22,'left'],[o.hx-180,o.hy-22,'right'],[o.hx-75,o.hy+30,'center'],[o.hx-75,o.hy-74,'center']],mg0=1e9;pos.forEach(function(q,qi){var l=q[2]==='left'?q[0]:q[2]==='right'?q[0]+150-lu:q[0]+75-lu/2,z=qi*2;if(l<aS[0]+4||l+lu>aS[0]+aS[2]-4||q[1]<aS[1]-4||q[1]+44>aS[1]+aS[3]+16)z+=900;s.tratti.concat(s.punti.map(function(p){return {pt:[[p.x,p.y]]}})).forEach(function(T){T.pt.forEach(function(p){var X=v.ox+v.k*p[0],Y=v.oy-v.k*p[1];if(X>l-6&&X<l+lu+6&&Y>q[1]-4&&Y<q[1]+48)z++})});if(z<mg0){mg0=z;o.bx=q[0];o.by=q[1];o.bal=q[2]}});
o.prendiM=function(e){prendi(e,{k:'man',i:st.sel,h:hp})}}else o.prendiM=function(){};
var ul=m[m.length-1];if(ul.t!=='testa'&&ul.t!=='baffi'&&!tr&&!t){var dd=s.dir*Math.PI/180,X=v.ox+v.k*s.x+Math.cos(dd)*42,Y=v.oy-v.k*s.y-Math.sin(dd)*42;if(o.conMano&&Math.hypot(X-o.hx,Y-o.hy)<50){X+=Math.cos(dd)*14;Y-=Math.sin(dd)*14}o.px=Math.max(aS[0]+24,Math.min(aS[0]+aS[2]-24,X));o.py=Math.max(aS[1]+18,Math.min(aS[1]+aS[3]-18,Y));o.conPiu=true;o.pd='M'+(o.px-6)+' '+o.py+'h12M'+o.px+' '+(o.py-6)+'v12'}}
o.cresci=function(e){e.stopPropagation();self.fai({m:m.concat([T1('gomitolo')]),sel:m.length})};
// -------- le teste
o.scegliTesta=!!testaSel&&suS&&(D||!sp);o.teste=testaSel?ORDINE.map(function(k){var u=cammina(TESTE[k](caso('fermo'+k))),w=vista(u,56,72,5),on=x.su.indexOf(k)>=0;return {nome:k,on:on?'true':'false',d:dSegno(u,w),p:dDot(u,w,1.8),col:on?'${BLU}':'${N}',bordo:on?'inset 0 0 0 2.5px ${BLU}':'inset 0 0 0 1px #DDE0EA',tocca:function(){var c=copia(m),l=on?x.su.filter(function(q){return q!==k}):x.su.concat([k]);if(!l.length)return;c[st.sel].su=l;self.fai({m:c})}}}):[];
o.barraGiu=suS&&!sp&&!!x&&!testaSel;
// -------- azioni sulla parte scelta
function cambia(fn){return function(){if(!x)return;var c=copia(m);fn(c[st.sel],c);self.fai({m:c})}}
o.volte=cambia(function(q){if(gira(q)||q.t==='punto')q.v=(q.v||1)%6+1;if(q.t==='baffi')q.n=q.n%9+1});o.specchia=cambia(function(q){if(q.g)q.g*=-1;if(q.a)q.a*=-1;if(q.t==='testa')q.mir=!q.mir});o.stacca=cambia(function(q){q.st=!q.st});o.caso=cambia(function(q){q.caso=!q.caso});
o.togli=function(){if(x)self.fai({m:m.filter(function(q,i){return i!==st.sel}),sel:-1})};
o.volteT=x&&(x.v>1||x.t==='baffi')?(x.t==='baffi'?x.n:x.v)+' volte':'Più volte';
[['volte',x&&x.v>1],['specchia',0],['stacca',x&&x.st],['caso',x&&x.caso],['togli',0]].forEach(function(z){o[z[0]+'Bg']=z[1]?'${BLU}':'transparent';o[z[0]+'Fg']=z[1]?'#fff':'${N}';o[z[0]+'Bs']=z[1]?'${BLU}':'${G1}'});
o.annulla=function(){var h=st.hist.slice(),f=h.pop();if(f)self.setState(Object.assign(JSON.parse(f),{hist:h,sel:-1,cs:-1,tr:null}))};
o.nuovo=function(){self.vis=null;self.fai({m:[],sel:-1,off:{},f0:-1,cs:-1,dir:90,kn:[[0,.13,'c1'],[1,.13,'c1']],scr:'segno'${D?'':",sp:false"}})};
o.vaiS=function(){self.setState({scr:'segno',cs:-1})};o.vaiF=function(){if(m.length)self.setState({scr:'foglio',sel:-1})};
o.sB=st.scr==='segno'?'${N}':'transparent';o.sF=st.scr==='segno'?'#fff':'${N}';o.fB=st.scr==='foglio'?'${N}':'transparent';o.fF=st.scr==='foglio'?'#fff':vuoto?'#8A8D98':'${N}';
o.apri=function(){self.setState({sp:true})};o.chiudi=function(){self.setState({sp:false})};
o.miei=MIEI.map(function(k,j){var u=segna(espandi(k,'mio',0),90),w=vista(u,68,100,11);return {nome:'Parti dal segno '+(j+1),d:dSegno(u,w),p:dDot(u,w,2),tocca:function(){self.vis=null;self.fai({m:copia(k),dir:90,sel:${D}?-1:-1,off:{},f0:-1,cs:-1})}}});
// -------- la partitura del segno
var chiusa=!D&&!sp,suSp=suS&&(D||st.scr==='segno');
o.pannello=D?'M0 560H1440V900H0Z':vuoto?'':sp?'M0 496a24 24 0 0 1 24-24H388a24 24 0 0 1 24 24V915H0Z':'M0 867a24 24 0 0 1 24-24H388a24 24 0 0 1 24 24V915H0Z';
o.fermo=function(e){if(chiusa){e.stopPropagation();o.apri()}};o.chiusa=chiusa&&!vuoto;o.aperta=sp;o.apertaS=sp&&suSp;o.apertaF=sp&&suF;
var Z=Q.Z,A=Q.A;if(chiusa){Z=882;A=22}
o.sGira=suSp&&!vuoto&&(D||chiusa||st.tab==='gira');o.sSpesso=suSp&&!vuoto&&(D||(sp&&st.tab==='spesso'));o.sCopie=suF&&!vuoto&&(D||st.scr==='foglio');
o.zero='M'+(D?Q.x0:0)+' '+Z+'H'+(D?Q.x1:412);
var spa=spartito(m,Q.x0,chiusa?348:Q.x1,Z,A,t&&t.sk);
o.barre=!o.sGira?[]:spa.b.map(function(b,i){var q=m[i],on=i===st.sel,c=on?'${CH}':'#fff',d,R,j,r={x:b.x,w:Math.max(b.w,8),ty:Z-A-10,th:2*A+20,col:c,fill:c,sw:0,om:'',tagli:''};
if(gira(q)){R=Math.min(3,b.w/2);d='M'+b.x+' '+(b.y+R)+'a'+R+' '+R+' 0 0 1 '+R+' '+-R+'h'+(b.w-2*R)+'a'+R+' '+R+' 0 0 1 '+R+' '+R+'v'+Math.max(0,b.h-2*R)+'a'+R+' '+R+' 0 0 1 '+-R+' '+R+'h'+-(b.w-2*R)+'a'+R+' '+R+' 0 0 1 '+-R+' '+-R+'z';for(j=1;j<(q.v||1);j++)r.tagli+='M'+(b.x+b.w*j/q.v)+' '+(b.y-1)+'v'+(b.h+2);if(q.caso&&!chiusa){var z1=b.h*.35+6;r.om='M'+b.x+' '+((q.g>=0?b.y:b.y+b.h)+(q.g>=0?-z1:z1))+'h'+b.w}}
else if(q.t==='punto'){d='M'+(b.c-5)+' '+Z+'a5 5 0 1 0 10 0a5 5 0 1 0-10 0'}
else if(q.t==='stacco'){d='M'+(b.x+2)+' '+(Z-6)+'v12M'+(b.x+b.w-2)+' '+(Z-6)+'v12';r.sw=1.6;r.fill='none'}
else if(q.t==='baffi'){d='';R=Math.min(9,q.n);for(j=0;j<R;j++){var f=R>1?j/(R-1)*2-1:0;d+='M'+(b.x+2)+' '+Z+'C'+(b.x+b.w*.4)+' '+Z+' '+(b.x+b.w*.6)+' '+(Z+f*A*.4)+' '+(b.x+b.w)+' '+(Z+f*A*.55)}r.sw=2.2;r.fill='none'}
else{R=Math.min(b.w/2,A*.8);var u=cammina(TESTE[q.su[0]](caso('fermo'+q.su[0]))),w=vista(u,2*R,2*R,1);w.ox+=b.c-R;w.oy+=Z-R;d=dSegno(u,w)+dDot(u,w,1.5);r.sw=2;r.fill='none';if(q.su.length>1&&!chiusa)r.om='M'+(b.c-R-3)+' '+(Z-R-3)+'h'+(2*R+6)+'v'+(2*R+6)+'h'+-(2*R+6)+'z'}
if(q.st)r.tagli+='M'+(b.x-2.5*spa.k)+' '+(Z-9)+'v18';
r.d=d;r.prendi=function(e){if(chiusa){e.stopPropagation();self.setState({sp:true,sel:i});return}prendi(e,{k:'bar',i:i,sk:spa.k});self.setState({sel:i})};return r});
o.nodi=!o.sGira||chiusa?[]:spa.b.filter(function(b,i){return gira(m[i])&&m[i+1]&&gira(m[i+1])}).map(function(b){var j=b.i+1,a=m[j].a,rw=Math.max(14,Math.min(36,Math.min(b.w,spa.b[j].w)*.8));return {rx:b.e-rw/2,rw:rw,ry:Z-18,d:a?'M'+b.e+' '+(Z-9)+'l9 9-9 9-9-9z':'M'+(b.e-7)+' '+Z+'a7 7 0 1 0 14 0a7 7 0 1 0-14 0',tocca:function(e){e.stopPropagation();var c=copia(m);c[j].a=a?0:c[j].a0||(m[j].g>0?-80:80);if(a)c[j].a0=a;self.fai({m:c})}}});
// -------- lo spessore
o.S=S;o.kn=[];o.graf=o.area=o.sottoVoce='';if(o.sSpesso){var X=function(u){return S.x+14+(S.w-28)*u},Yy=function(q){return S.y+S.h-10-(S.h-20)*q},ga='';for(i=0;i<=200;i++)ga+=(i?'L':'M')+X(i/200).toFixed(1)+' '+Yy(valore(st.kn,i/200)).toFixed(1);o.graf=ga;o.area=ga+'L'+X(1)+' '+(S.y+S.h)+'L'+X(0)+' '+(S.y+S.h)+'Z';
if(x){var tot=0,p0=-1,p1=0;s.tratti.forEach(function(z){z.di.forEach(function(d){if(d===st.sel){if(p0<0)p0=tot;p1=tot}tot++})});if(p0>=0)o.sottoVoce='M'+X(p0/tot)+' '+S.y+'H'+X(p1/tot)+'v'+S.h+'H'+X(p0/tot)+'z'}
var SH={st:'M-7 -7h14v14h-14z',c0:'M0 -9.500l9.500 9.500-9.500 9.500-9.500-9.500z',c1:'M-7.500 0a7.500 7.500 0 1 0 15 0a7.500 7.500 0 1 0-15 0',c2:'M-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0M-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0'};
o.kn=st.kn.map(function(q,i){return {tr:'translate('+X(q[0])+' '+Yy(q[1])+')',d:SH[q[2]],col:i===st.ks?'${CH}':'#fff',prendi:function(e){prendi(e,{k:'kn',i:i});self.setState({ks:i})}}})}
o.nuovoK=function(e){var b=(e.currentTarget.ownerSVGElement).getBoundingClientRect(),u=((e.clientX-b.left)*W/b.width-S.x-14)/(S.w-28),q=1-((e.clientY-b.top)*H/b.height-S.y-10)/(S.h-20),n=st.kn.concat([[Math.max(.01,Math.min(.99,u)),Math.max(0,Math.min(1,q)),'c1']]).sort(function(a,b){return a[0]-b[0]}),j=0;n.forEach(function(z,i){if(st.kn.indexOf(z)<0)j=i});prendi(e,{k:'kn',i:j,gia:true});self.fai({kn:n,ks:j});self.t.st=self.state};
o.ksp=st.ks>0&&st.ks<st.kn.length-1;o.togliK=function(){if(o.ksp)self.fai({kn:st.kn.filter(function(q,i){return i!==st.ks}),ks:0})};
['st','c0','c1','c2'].forEach(function(k){var on=st.kn[st.ks]&&st.kn[st.ks][2]===k;o['t_'+k]=function(){var n=st.kn.map(function(q){return q.slice()});n[st.ks][2]=k;self.fai({kn:n})};o['tb_'+k]=on?'${BLU}':'${G1}'});
o.tabG=st.tab==='gira';o.tabS=!o.tabG;o.tGira=function(){self.setState({tab:'gira'})};o.tSpesso=function(){self.setState({tab:'spesso'})};o.tgB=o.tabG?'#fff':'${G1}';o.tgF=o.tabG?'${N}':'#fff';o.tsB=o.tabS?'#fff':'${G1}';o.tsF=o.tabS?'${N}':'#fff';
[${chiavi.map(c=>c[2]).join(',')}].forEach(function(z,i){o['k'+i]=function(){var q=Object.assign({},z),c=copia(m),j=st.sel>=0&&st.sel<m.length?st.sel+1:m.length;if(i===1&&m.length%2)q.g*=-1;c.splice(j,0,q);self.fai({m:c,sel:j})}});
// -------- il foglio
o.P=P;o.copie=[];o.bcopie=[];o.haCopie=suF&&!vuoto;o.n=st.n;o.vaP=Math.round(st.va*100);o.cw=1.7;o.terra=o.terra2='';o.ta=o.tb=o.ty=0;
var kP=P.w/380,cam=null;if(suF&&!vuoto){var ch=[st.m,st.dir,st.n,st.seme,st.va,st.off,st.a,st.b,st.f0],vecchio=self.memo;if(!vecchio||ch.some(function(z,i){return z!==vecchio.ch[i]}))self.memo={ch:ch,c:campo(st)};cam=self.memo.c;
var kk=cam.k*kP;o.cw=pia?Math.max(1.1,mm(st.kn[0][1])*kk):.5;
cam.f.forEach(function(c){var w={k:kk,ox:P.x+kP*c.x0,oy:P.y+P.h-kP*st.y0},pe=st.cs<0?0:pesoCopia(c.i,st.cs,st.amb,st.n),on=c.i===st.cs,y=P.y+P.h-kP*c.y;
o.copie.push({d:pia?dSegno(c.s,w):contorno(c.s,w,st.kn,.35),p:dDot(c.s,w,1.5),x:P.x+kP*c.x,y:y,r:kP*c.r+4,rp:Math.max(18,kP*c.r+3),fo:on?.12:pe*.07,col:'${N}',prendi:function(e){prendi(e,{k:'cop',i:c.i,cam:cam});self.setState({cs:c.i})}});
var bw=Math.min(28,(C.x1-C.x0)/st.n*.62),bx=C.x0+(C.x1-C.x0)*(c.i+.5)/st.n,h1=chiusa?30:C.h,h2=Math.max(3,(c.y-st.y0)/(537-st.y0)*h1),y0=chiusa?903:C.y0;if(chiusa)bx=20+(bx-20)*.86;bx=Math.max(C.x0,Math.min(C.x1-bw,bx-bw/2));
o.bcopie.push({x:bx,y:y0-h2,w:bw,h:h2,hx:bx-6,hw:bw+12,hy:y0-h1,hh:h1+6,col:on?'${CH}':pe?'#C4CAFF':'#fff',prendi:function(e){if(chiusa){e.stopPropagation();self.setState({sp:true,cs:c.i});return}prendi(e,{k:'bcop',i:c.i,cam:cam});self.setState({cs:c.i})}})});
o.ta=P.x+kP*st.a;o.tb=P.x+kP*st.b;o.ty=P.y+P.h-kP*st.y0+5;o.terra='M'+o.ta+' '+o.ty+'H'+o.tb;o.terra2=chiusa?'':'M'+C.x0+' '+(C.y0+.5)+'H'+C.x1}
o.giuA=function(e){prendi(e,{k:'a'})};o.giuB=function(e){prendi(e,{k:'b'})};
o.foglioGiu=!D&&st.scr==='foglio'&&!sp;o.barraF=!D&&st.scr==='foglio';
o.piu=function(){self.fai({n:Math.min(14,st.n+1)})};o.meno=function(){self.fai({n:Math.max(1,st.n-1),cs:-1})};o.rimescola=function(){self.fai({seme:st.seme+1,off:{},f0:-1,cs:-1})};o.diversi=function(e){self.setState({va:+e.target.value/100})};
[0,1,2,3].forEach(function(i){var on=st.amb===i;o['q'+i]=function(){self.setState({amb:i})};o['on'+i]=on?'true':'false';o['bg'+i]=on?'${BLU}':'transparent';o['fg'+i]=on?'#fff':(D||sp)?'#fff':'${N}'});
o.vuotoG=vuoto&&!tr&&suS;o.testaVuota=vuoto;
// -------- le dita
o.giu=function(e){var g=e.currentTarget,b=g.getBoundingClientRect(),q=[(e.clientX-b.left)*W/b.width,(e.clientY-b.top)*H/b.height];if(q[1]>aS[1]+aS[3]+20||!suS||(D&&(q[0]>1000||q[0]<116))){if(suF)self.setState({cs:-1});return}try{g.setPointerCapture(e.pointerId)}catch(z){}self.t={k:'mano',p:[q],q:q}};
o.muovi=function(e){var t=self.t;if(!t)return;var q=dito(e,W,H),dx=q[0]-t.q[0],dy=q[1]-t.q[1],s0=t.st;
if(t.k==='mano'){var l=t.p[t.p.length-1];if(Math.hypot(q[0]-l[0],q[1]-l[1])<2.5)return;t.p=t.p.concat([q]);if(t.p.length>3)self.setState({tr:t.p,sel:-1});return}
if(!t.via){if(Math.hypot(dx,dy)<4)return;t.via=true;if(!t.gia)t.h0=self.foto(s0)}
function dai(u){if(t.h0){u.hist=s0.hist.concat([t.h0]);t.h0=null}self.setState(u)}
var i=t.i,c;
if(t.k==='man'){c=copia(s0.m);var a=c[i],w=self.vis;if(!t.h){var ss=segna(espandi(s0.m,'mio',0),s0.dir);t.h=gira(a)&&Math.abs(a.g)<=200||a.t==='stacco'?capo(ss,i):a.t==='occhiello'?lontano(ss,i).a:lontanoDaTutti(ss,i)}
if(!t.z){var s1=segna(espandi(s0.m,'mio',0),s0.dir),ce=a.t==='occhiello'?lontano(s1,i).da:inizioDi(s1,i,s0.m);t.z=ce;t.d0=Math.max(4,Math.hypot(t.h[0]-ce[0],t.h[1]-ce[1]));t.an=Math.atan2(t.h[1]-ce[1],t.h[0]-ce[0])}
var X=t.h[0]+dx/w.k,Y=t.h[1]-dy/w.k,rr=Math.hypot(X-t.z[0],Y-t.z[1])/t.d0;
if(a.t==='occhiello')a.l=Math.min(420,Math.max(24,a.l*rr));else if(a.t==='testa')a.k=Math.min(3,Math.max(.25,a.k*rr));else if(a.t==='stacco')a.l=Math.min(120,Math.max(2,a.l*rr));else if(a.t==='baffi'){a.l=Math.min(140,Math.max(8,a.l*rr));var da=(Math.atan2(Y-t.z[1],X-t.z[0])-t.an)*180/Math.PI;da=((da+540)%360)-180;a.ap=Math.min(320,Math.max(10,a.ap+(t.h[0]<t.z[0]?da:-da)*1.6))}else if(gira(a))c=fino(self.state.m.length===c.length?self.state.m:c,s0.dir,i,X,Y);dai({m:c})}
else if(t.k==='bar'){c=copia(s0.m);var a=c[i];if(a.t==='testa')a.k=Math.min(3,Math.max(.25,a.k*(1+(dx-dy)/90)));else{if(a.l)a.l=Math.max(a.t==='stacco'?2:8,Math.min(420,a.l+dx/t.sk/(a.v||1)*(D?1:.9)));if(gira(a)){var ng=a.g-dy*330/Q.A;if(Math.abs(ng)<9)ng=0;a.g=Math.max(-375,Math.min(375,ng));a.t=Math.abs(a.g)>200?'occhiello':'linea';if(a.t==='linea')delete a.p}if(a.t==='baffi')a.n=Math.max(1,Math.min(9,Math.round(a.n-dy/16)))}dai({m:c})}
else if(t.k==='kn'){var n=s0.kn.map(function(z){return z.slice()});n[i][1]=Math.max(0,Math.min(1,n[i][1]-dy/(S.h-20)));if(i&&i<n.length-1)n[i][0]=Math.max(n[i-1][0]+.015,Math.min(n[i+1][0]-.015,n[i][0]+dx/(S.w-28)));dai({kn:n})}
else if(t.k==='a')dai({a:Math.max(12,Math.min(s0.b-20,s0.a+dx/kP))});else if(t.k==='b')dai({b:Math.min(368,Math.max(s0.a+20,s0.b+dx/kP))});
else if(t.k==='cop'||t.k==='bcop'){var of={},ddx=t.k==='cop'?dx/kP:0,ddy=t.k==='cop'?-dy/kP:-dy*(537-st.y0)/C.h;for(var j=0;j<s0.n;j++){var pe=pesoCopia(j,i,s0.amb,s0.n),old=s0.off[j]||[0,0];if(!pe&&s0.f0<0&&!s0.off[j]){}if(pe||s0.off[j])of[j]=[old[0]+ddx*pe,old[1]+ddy*pe]}dai({off:of,f0:i})}};
o.su=function(){var t=self.t;if(!t)return;self.t=null;if(t.k==='mano'){if(t.p.length<8){self.setState({tr:null,sel:-1});return}
var w=self.vis,r=daMano(t.p,w.k);if(!r){self.setState({tr:null});return}
if(vuoto){self.vis={k:w.k,ox:t.p[0][0],oy:t.p[0][1],chi:aS.join(),rif:st.rif};self.fai({m:r.m,dir:r.dir,sel:-1,tr:null,off:{},f0:-1})}
else{var X=(t.p[0][0]-w.ox)/w.k,Y=(w.oy-t.p[0][1])/w.k,L=Math.hypot(X-s.x,Y-s.y),c=copia(m);function giro(z){return ((z%360)+540)%360-180}if(L>7){var an=Math.atan2(Y-s.y,X-s.x)*180/Math.PI;c.push({t:'stacco',l:L,a:giro(an-s.dir)});r.m[0].a=giro(r.dir-an)}else r.m[0].a=Math.abs(giro(r.dir-s.dir))<25?0:giro(r.dir-s.dir);self.fai({m:c.concat(r.m),sel:-1,tr:null})}return}
self.forceUpdate()};
return o}}
function lontanoDaTutti(s,i){var c=inizioDi(s,i),b=c,m=-1;s.tratti.forEach(function(t){t.pt.forEach(function(p,j){if(t.di[j]!==i)return;var d=Math.hypot(p[0]-c[0],p[1]-c[1])+(p[0]-c[0])*.05;if(d>m){m=d;b=p}})});return b}
function inizioDi(s,i){for(var j=0;j<s.capi.length;j++)if(s.capi[j][2]===i)return j?s.capi[j-1]:[0,0];return [0,0]}`;
const tel=(file,title,ini)=>art(file,title,412,915,`${SVG(412,915)}
<div style="position: absolute; left: 12px; right: 12px; top: 40px; display: flex; justify-content: space-between; align-items: center; pointer-events: none">
<div style="pointer-events: auto">${tondo('',ic('M6 3h8l4 4v14H6zM12 10v7M8.500 13.500h7',24),'Foglio nuovo','nuovo','transparent')}</div>
<div style="pointer-events: auto; display: flex; padding: 4px; border-radius: 26px; background: #EEEFF4"><button type="button" onClick="{{ vaiS }}" style="height: 44px; padding: 0 20px; border-radius: 22px; font-weight: 600; background: {{ sB }}; color: {{ sF }}">Segno</button><button type="button" onClick="{{ vaiF }}" style="height: 44px; padding: 0 20px; border-radius: 22px; font-weight: 600; background: {{ fB }}; color: {{ fF }}">Foglio</button></div>
<div style="pointer-events: auto">${tondo('',ic(I.undo),'Annulla','annulla','transparent')}</div></div>
${se('vuotoG',`<p style="position: absolute; left: 20px; bottom: 156px; margin: 0; font-size: 34px; line-height: 1.1; font-weight: 500; letter-spacing: -0.5px; pointer-events: none">Disegna.</p><div style="position: absolute; left: 12px; right: 12px; bottom: 24px; display: flex; gap: 8px">${miei(64,108,'flex: 1; min-width: 0')}</div>`,'true')}
${se('barraGiu',`<div style="position: absolute; left: 12px; right: 12px; top: 744px; background: #fff; border-radius: 22px; box-shadow: 0 0 0 1px #E3E5EE, 0 8px 30px rgba(17,18,20,.08); padding: 5px">${barra(72)}</div>`)}
${se('scegliTesta',`<div style="position: absolute; left: 12px; right: 12px; top: 744px; display: flex; gap: 6px">${carta(52,84)}</div>`)}
${se('foglioGiu',`<div style="position: absolute; left: 12px; right: 12px; top: 648px; display: flex; gap: 2px">${ambB(44,84,true)}</div><div style="position: absolute; left: 12px; right: 12px; top: 744px; height: 84px; display: flex; align-items: center; gap: 8px; border-radius: 22px; box-shadow: 0 0 0 1px #E3E5EE; padding: 0 10px 0 4px">${contatore()}${cursore(BLU)}${dado(52,60)}</div>`)}
${se('chiusa',`<button type="button" aria-label="Apri la partitura" onClick="{{ apri }}" style="position: absolute; right: 8px; bottom: 12px; width: 48px; height: 48px; color: #fff; display: flex; align-items: center; justify-content: center">${ic('M6 14l6-6 6 6',26,2.2)}</button>`)}
${se('apertaS',`<div style="position: absolute; left: 20px; right: 8px; top: 478px; height: 48px; color: #fff; display: flex; align-items: center; justify-content: space-between">${nomeMis}<div style="display: flex">${se('tabG',scura('togli','Togli questa mossa',ic('M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',22),44,48,'transparent'))}${se('tabS',scura('togliK','Togli questo nodo',ic('M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',22),44,48,'transparent'))}${scura('chiudi','Chiudi la partitura',ic('M6 10l6 6 6-6',26,2.2),48,48,'transparent')}</div></div>
<div style="position: absolute; left: 12px; right: 12px; top: 530px; display: flex; justify-content: space-between"><div style="display: flex; gap: 4px">${schede}</div><div style="display: flex; gap: 4px">${se('tabG',mini)}${se('tabS',contB)}</div></div>
${se('tabG',`<div style="position: absolute; left: 12px; right: 12px; bottom: 22px; display: flex; gap: 6px">${tasti(0,84)}</div>`)}`)}
${se('barraF',se('aperta',`<div style="position: absolute; left: 12px; right: 8px; top: 480px; color: #fff; display: flex; gap: 4px; align-items: center">${ambB(40,60,false)}${scura('chiudi','Chiudi la partitura',ic('M6 10l6 6 6-6',26,2.2),48,48,'transparent')}</div><div style="position: absolute; left: 8px; right: 12px; bottom: 26px; height: 64px; color: #fff; display: flex; align-items: center; gap: 8px">${contatore()}${cursore(CH)}${dado(52,56)}</div>`))}`,
LOG+CLASSE(false,ini));
tel('Insieme','1 · Disegna','{}');
tel('Insieme2','2 · La stessa cosa, con la partitura aperta',`{m:copia(SEGNO),sel:2,sp:true}`);
tel('Insieme3','3 · Nel foglio',`{m:[L(96,-30),L(92,54),{t:'testa',su:['gomitolo','stella','rosetta'],k:1}],scr:'foglio',n:7,seme:3,cs:2}`);
// ---------- computer
art('Insieme4','Al computer · segno, foglio e partitura insieme',1440,900,`${SVG(1440,900)}
<div style="position: absolute; left: 20px; top: 20px; display: flex; flex-direction: column; gap: 8px"><button type="button" aria-label="Segno nuovo" onClick="{{ nuovo }}" style="width: 80px; height: 64px; border-radius: 16px; background: #EEEFF4; display: flex; align-items: center; justify-content: center">${ic(I.piu,26)}</button>${miei(56,82,'width: 80px')}</div>
${se('vuotoG',`<p style="position: absolute; left: 140px; top: 32px; margin: 0; font-size: 40px; line-height: 1.1; font-weight: 500; letter-spacing: -0.8px; pointer-events: none">Disegna.</p>`)}
<div style="position: absolute; left: 940px; top: 20px">${tondo('',ic(I.undo),'Annulla','annulla','transparent')}</div>
${se('scegliTesta',`<div style="position: absolute; left: 140px; top: 452px; width: 500px; display: flex; gap: 8px">${carta(60,92)}</div>`)}
<div style="position: absolute; left: 24px; top: 572px; width: 960px; height: 60px; color: #fff; display: flex; align-items: center; justify-content: space-between">${nomeMis}<div style="display: flex; gap: 4px">${mini}${scura('togli','Togli questa mossa',ic('M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',22),46,44)}<span style="width: 18px"></span>${tasti(54,54)}</div></div>
<div style="position: absolute; left: 24px; top: 704px; color: #fff; font-size: 16px; font-weight: 600">curve</div>
<div style="position: absolute; left: 24px; top: 798px; width: 104px; color: #fff"><div style="display: flex; justify-content: space-between; font-size: 16px; font-weight: 600; height: 0"></div><div style="display: grid; grid-template-columns: repeat(2, 46px); gap: 4px">${cont.map(c=>scura('t_'+c[0],c[1],ic(c[2],22,2),46,40,`{{ tb_${c[0]} }}`)).join('')}</div></div>
<div style="position: absolute; left: 1046px; top: 572px; width: 354px; height: 60px; color: #fff; display: flex; gap: 4px; align-items: center">${ambB(42,58,false)}</div>
<div style="position: absolute; left: 1038px; top: 820px; width: 362px; height: 64px; color: #fff; display: flex; align-items: center; gap: 8px">${contatore()}${cursore(CH)}${dado(52,52)}</div>`,
LOG+CLASSE(true,`{m:copia(SEGNO),sel:1,kn:[[0,.08,'c1'],[.34,.42,'c1'],[.62,.1,'c1'],[1,.16,'c1']],ks:1}`));
