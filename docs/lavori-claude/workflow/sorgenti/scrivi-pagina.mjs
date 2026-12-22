// node scrivi-pagina.mjs geo.json cartella-penne uscita.html
import {writeFileSync,readFileSync} from 'node:fs'; import {FASI,MAPPA,SEMPRE} from './mappa.mjs';
const [,,GEO,PEN,OUT]=process.argv; const G=JSON.parse(readFileSync(GEO,'utf8'));
const png=n=>'data:image/webp;base64,'+readFileSync(`${PEN}/p_${n}.webp`).toString('base64');
const N=MAPPA.length,nm=k=>MAPPA.filter(m=>m.motore===k).length;
const VISTA={S:['S1','S2','S4','S8','S12'],O:['O1','O2','O3','O4','O7','O10','O11'],F:['F2','F3','F4','F7','F8'],I:['I1','I2','I5'],E:['E1','E2']};
const riga=m=>`<details class="m" id="m-${m.id.toLowerCase()}"><summary><b>${m.nome}</b><span>${m.niente}</span></summary><div><p>Hai davanti: ${m.davanti[0].toLowerCase()+m.davanti.slice(1)}</p><p class="p">Puoi decidere</p><ul>${m.decidi.map(d=>`<li>${d}</li>`).join('')}</ul><p>Vale per: ${m.su[0].toLowerCase()+m.su.slice(1)}</p>${m.indietro==='—'?'':`<p>Per tornare indietro: ${/^(Annulla|A4)/.test(m.indietro)||1?m.indietro[0].toLowerCase()+m.indietro.slice(1):m.indietro}</p>`}${m.chi.includes('proposta')?'<p class="i">Qui c’è un’idea nostra: dimmi se non ti torna.</p>':''}</div></details>`;
const lista=f=>{const t=MAPPA.filter(m=>m.id[0]===f),v=t.filter(m=>VISTA[f].includes(m.id)),a=t.filter(m=>!VISTA[f].includes(m.id));
 return `<div class="lista">${f==='S'?'<p class="leg">Sotto ogni momento c’è scritto cosa succede se non decidi. Tocca per vedere le scelte.</p>':''}${v.map(riga).join('')}${a.length?`<details class="altri"><summary>Altri ${a.length} momenti</summary>${a.map(riga).join('')}</details>`:''}</div>`};
const L=f=>FASI.find(x=>x.id===f), n=f=>MAPPA.filter(m=>m.id[0]===f).length;
const sez=(f,id,testo,fig,cls='')=>`<section class="band ${cls}" id="${id}"><div class="w"><header><h2>${L(f).nome}</h2><p class="q">${L(f).domanda}</p><p>${testo}</p></header>${fig}${lista(f)}</div></section>`;
const chip=(g,t,o)=>`<fieldset><legend>${t}</legend>${o.map(([v,l])=>`<button type="button" data-g="${g}" data-v="${v}" aria-pressed="false">${l}</button>`).join('')}</fieldset>`;
const html=`<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dove puoi decidere</title>
<meta name="claude:search" content="Mappa illustrata di un percorso di disegno parametrico: dal foglio bianco al file, tutti i momenti in cui chi disegna può decidere qualcosa. Un fiore a linea nera viene seguito in cinque fasi: segno, oggetto, foglio, inchiostro, esporta. Si toccano cinque domande e il fiore cambia. In bianco, nero e blu. Workflow, decision map.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;650;750&display=swap">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#111214);--ink:light-dark(#111214,#f4f4f2);--mu:light-dark(#5b5e68,#a9acb8);--li:light-dark(#dcdee6,#33353d);--bl:light-dark(#2a3be0,#9aa4ff)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}html{scroll-padding-top:64px}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 Archivo,Univers,"Helvetica Neue",Arial,sans-serif;overflow-x:clip}
.band{padding:clamp(36px,5vw,72px) max(5vw,18px)}.w{max-width:1140px;margin:auto}
h1{font-size:clamp(38px,6vw,56px);line-height:1.02;font-weight:750;margin:0 0 14px;letter-spacing:-.02em;text-wrap:balance}
h2{font-size:clamp(34px,5vw,48px);line-height:1.05;font-weight:750;margin:0 0 6px;letter-spacing:-.02em}
h3{font-size:22px;line-height:1.2;font-weight:650;margin:0 0 8px}p{margin:0 0 12px;max-width:62ch}.q{font-size:21px;font-weight:650;line-height:1.25}
.carta{background:#fff;border-radius:4px;display:block;width:100%;height:auto;box-shadow:0 0 0 1px var(--li)}
#cima .w{display:grid;gap:22px}#cima svg{overflow:visible;width:100%;height:auto;max-width:560px;margin:auto;display:block}
#cima .inch{stroke:var(--ink)}#cima .pt{fill:var(--ink)}
nav{display:flex;gap:4px;overflow-x:auto;padding:0 max(5vw,18px);border-block:1px solid var(--li);background:var(--bg);z-index:3}
nav a{flex:none;color:var(--ink);text-decoration:none;font-weight:650;padding:13px 10px;font-size:16px}nav a span{color:var(--mu);font-weight:500}nav a:hover{color:var(--bl)}
.inch{fill:none;stroke:#111214;stroke-width:.62;stroke-linecap:round;stroke-linejoin:round}.pt{fill:#111214}.blu{stroke:#2a3be0}.pal{stroke:#c9ccda}
.tre{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:22px 0 0;padding:0;list-style:none}.tre li p{font-size:14px;line-height:1.35;margin:8px 0 0}.tre b{display:block;font-weight:650;font-size:16px;line-height:1.2;margin-bottom:3px}.tre svg{aspect-ratio:3/4}
.str{display:grid;gap:28px;margin-top:34px}.str>div>div{display:flex;gap:8px;margin-bottom:12px}.str svg{flex:1}
.chiave{background:#2a3be0;color:#fff;--li:transparent;--mu:#d6daff;--ink:#fff}
.gioco{display:grid;gap:18px;margin:8px 0 30px}fieldset{border:0;padding:0;margin:0 0 14px;display:flex;flex-wrap:wrap;gap:8px}legend{font-weight:650;padding:0 0 7px;font-size:18px}
button{font:500 16px/1.1 inherit;font-family:inherit;min-height:44px;padding:0 15px;border:1.5px solid #ffffff80;border-radius:22px;background:none;color:#fff;cursor:pointer}
button[aria-pressed=true]{background:#fff;color:#2a3be0;border-color:#fff;font-weight:650}button:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid var(--bl);outline-offset:2px}.chiave :focus-visible{outline-color:#fff}
.az{display:flex;gap:8px;flex-wrap:wrap}.az button{background:#111214;border-color:#111214}.az button:disabled{opacity:.4}
#frase{font-size:19px;font-weight:650;line-height:1.35;margin:12px 0 0}
.lista{margin-top:22px}.leg{color:var(--mu);font-size:15px}.m{border-top:1px solid color-mix(in srgb,currentColor 22%,transparent)}
.lista>:last-child{border-bottom:1px solid color-mix(in srgb,currentColor 22%,transparent)}
summary{cursor:pointer;list-style:none;padding:13px 34px 13px 0;position:relative}summary::-webkit-details-marker{display:none}
summary::after{content:"";position:absolute;right:6px;top:20px;width:9px;height:9px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}[open]>summary::after{transform:rotate(225deg);top:25px}
summary b{display:block;font-weight:650;font-size:18px;line-height:1.3}summary span{color:var(--mu);font-size:16px;line-height:1.4;display:block}
.m>div{padding:0 0 14px;font-size:16px}.m>div p{margin:0 0 8px}.m .p{font-weight:650;margin-bottom:2px}.m ul{margin:0 0 10px;padding-left:20px}.i{color:var(--mu)}
.altri{border-top:1px solid color-mix(in srgb,currentColor 22%,transparent)}.altri>summary{font-weight:650;color:var(--bl)}.chiave .altri>summary{color:#fff}
.pen{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.pen img{width:100%;display:block;background:#fff;border-radius:4px;box-shadow:0 0 0 1px var(--li)}figure{margin:0}figcaption{font-size:15px;color:var(--mu);margin-top:6px;line-height:1.35}
.due{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.crop{aspect-ratio:1;border-radius:4px;background:#fff;box-shadow:0 0 0 1px var(--li);overflow:hidden;position:relative}.crop img{position:absolute;width:400%;max-width:none;right:0;top:0}.crop svg{width:100%;height:100%;display:block}
.sem{display:grid;gap:18px;margin-top:20px}.sem h3{margin-bottom:4px}.sem p{margin:0}
.barra{display:flex;height:16px;margin:18px 0 10px;gap:3px}.barra i{display:block;background:var(--ink)}.barra i:nth-child(2){background:var(--bl);opacity:.75}.barra i:nth-child(3){background:var(--li)}
@media(min-width:760px){nav{position:sticky;top:0}#cima .w{grid-template-columns:5fr 6fr;align-items:center}#cima p{font-size:19px}.tre{gap:20px}.tre li p{font-size:16px}.tre b{font-size:19px}.tre svg{aspect-ratio:1}.str{grid-template-columns:4fr 6fr;gap:40px}.sem{grid-template-columns:repeat(2,minmax(0,1fr));gap:26px 48px}
.gioco{grid-template-columns:5fr 6fr;align-items:start;gap:40px}.sf>.w{display:grid;grid-template-columns:5fr 6fr;gap:0 48px;align-items:start}.sf header{grid-column:1/-1}.sf .lista{margin-top:0}}
</style></head><body>
<section class="band" id="cima"><div class="w"><div><h1>Dove puoi decidere</h1><p>Dal foglio bianco al file ci sono ${N} momenti in cui la scelta è tua. In ognuno c’è già qualcosa di scelto, quindi puoi anche tirare dritto e tornarci dopo.</p><p>Li seguiamo su un fiore tuo, quello lungo della cascata, ricalcato dalla foto.</p></div><svg id="eroe" viewBox="-12 -116 108 124" role="img" aria-label="Il fiore lungo di Gio con cinque domande appuntate: da dove parte, quanto gira, si stacca, quanti baffi, quanto è spessa"></svg></div></section>
<nav aria-label="Fasi">${FASI.map(f=>`<a href="#${f.nome.toLowerCase()}">${f.nome} <span>${n(f.id)}</span></a>`).join('')}</nav>
${sez('S','segno','Una linea sola, circa 188 mm senza mai staccare la penna.','<figure><svg class="carta" id="fsegno" viewBox="0 0 100 160" role="img" aria-label="La linea lunga con un occhiello acceso e sotto il grafico di dove gira stretto"></svg><figcaption>Tocchi un pezzo e si accende. Sotto, la striscia nera è la stessa linea stesa: alta dove stringe, bassa dove si distende.</figcaption></figure>','sf')}
<section class="band" style="padding-top:0"><div class="w"><h2 style="font-size:clamp(28px,4vw,40px)">Dal segno all’oggetto non c’è un salto</h2><p>Un segno è già un oggetto, fatto di un pezzo solo. Quando ci cresce sopra qualcosa, i pezzi diventano due. Segno, oggetto e foglio sono la stessa cosa vista da tre distanze: tocchi due volte per avvicinarti, torni indietro per allontanarti.</p>
<ol class="tre"><li><svg class="carta" id="d1" viewBox="14 -106 34 34" role="img" aria-label="Da vicino: una linea e i suoi punti"></svg><p><b>Vicino: il segno</b>Una linea e le sue mosse.</p></li><li><svg class="carta" id="d2" viewBox="-15 -110 110 110" role="img" aria-label="Un passo indietro: i pezzi del fiore"></svg><p><b>Un passo indietro: l’oggetto</b>I pezzi e come si attaccano.</p></li><li><svg class="carta" id="d3" viewBox="-19 -114 118 118" role="img" aria-label="Ancora indietro: tre fiori sul foglio"></svg><p><b>Ancora indietro: il foglio</b>Tanti oggetti, e lo spazio tra loro.</p></li></ol>
<div class="str"><div><div><svg class="carta" id="a1" viewBox="0 -110 80 114"></svg><svg class="carta" id="a2" viewBox="0 -110 80 114"></svg></div><h3>Prima tutto, poi i pezzi</h3><p>Disegni il fiore di seguito, come a penna. Poi metti un pallino dove finisce un pezzo. È quello che hai fatto tu sulle tavole.</p></div><div><div><svg class="carta" id="b1" viewBox="0 -110 80 114"></svg><svg class="carta" id="b2" viewBox="0 -110 80 114"></svg><svg class="carta" id="b3" viewBox="0 -110 80 114"></svg></div><h3>Un pezzo alla volta</h3><p>Disegni la linea, tocchi il “+” in punta e disegni quello che viene dopo. Le due strade arrivano nello stesso posto, e puoi mescolarle.</p></div></div></div></section>
<section class="band chiave" id="oggetto"><div class="w"><h2>Oggetto</h2><p class="q">Cinque domande bastano per attaccare qualunque cosa</p><p>Provale: il fiore cambia.</p>
<div class="gioco"><div><svg class="carta" id="palco" viewBox="-8 -122 106 128" role="img" aria-labelledby="frase"></svg><p id="frase" aria-live="polite"></p></div><div>
${chip('dove','Dove cresce?',[['punta','in punta'],['lungo','lungo la linea']])}${chip('cosa','Cosa cresce?',[['baffo','un baffo'],['occhiello','un occhiello'],['fiore','un altro fiore'],['misto','a caso tra i tre']])}${chip('come','Come si attacca?',[['vuoto','salta un vuoto'],['punta','fa una punta'],['liscio','continua']])}${chip('n','Quante volte?',[['1','1'],['3','3'],['5','5'],['9','9']])}${chip('div','Quanto sono diversi?',[['0','uguali'],['1','un po’'],['2','molto']])}
<div class="az"><button type="button" id="dado">Un altro tiro</button><button type="button" id="tuo">Torna al tuo</button></div></div></div>
${lista('O')}</div></section>
${sez('F','foglio','Tre fiori partono quasi dallo stesso punto: due a occhielli e quello lungo.','<figure><svg class="carta" id="ffoglio" viewBox="-30 -128 132 150" role="img" aria-label="La cascata: tre fiori, con un alone attorno alle teste e la linea da cui partono"></svg><figcaption>In blu quello che regoli sul foglio: da dove partono, e lo spazio che ogni testa vuole per sé.</figcaption></figure>','sf')}
${sez('I','inchiostro','La penna si cambia quando vuoi e non tocca mai la forma.',`<div class="pen">${[['fine','Linea fine, com’è all’inizio'],['pennello','Pennello Pentel'],['woody','Woody asciutto']].map(p=>`<figure><img src="${png(p[0])}" alt="Il fiore lungo disegnato con: ${p[1]}"><figcaption>${p[1]}</figcaption></figure>`).join('')}</div>`,'sf')}
${sez('E','esporta','Esce sempre quello che hai davanti, senza guide e senza cornice.',`<div class="due"><figure><div class="crop"><svg id="vett" viewBox="51 -106.5 21 21" aria-hidden="true"></svg></div><figcaption>SVG o PDF: linea pulita, si riapre altrove</figcaption></figure><figure><div class="crop"><img src="${png('woody')}" alt=""></div><figcaption>PNG: l’inchiostro vero, con la grana</figcaption></figure></div>`,'sf')}
<section class="band" style="border-top:1px solid var(--li)"><div class="w"><h2 style="font-size:clamp(28px,4vw,40px)">Vale in ogni momento</h2><div class="sem">${SEMPRE.map(s=>`<div><h3>${s[0]}</h3><p>${s[1].replace(/ ?\(#[^)]*\)/g,'')}</p></div>`).join('')}</div>
<div class="barra" role="img" aria-label="Stato del motore">${["c'è",'in parte','manca'].map(k=>`<i style="width:${nm(k)/N*100}%"></i>`).join('')}</div><p>Di questi ${N} momenti, ${nm("c'è")} il motore li sa già fare, ${nm('in parte')} li fa a metà, ${nm('manca')} mancano.</p></div></section>
<script>{
const G=${JSON.stringify({f:G.fiore.t.map(t=>t.p),c:G.cascata.t.map(t=>[t.l,t.p])})};
const $=i=>document.getElementById(i),R=Math.PI/180,P=p=>'M'+p.map(q=>q[0].toFixed(2)+' '+q[1].toFixed(2)).join('L');
const ink=(p,c='')=>'<path class="inch '+c+'" d="'+P(p)+'"/>',dot=(q,r=.95,c='pt')=>'<circle class="'+c+'" cx="'+q[0]+'" cy="'+q[1]+'" r="'+r+'"/>';
const nodo=(q,t,r=3.4,dx=0,dy=0)=>'<circle cx="'+(q[0]+dx)+'" cy="'+(q[1]+dy)+'" r="'+r+'" fill="#2a3be0" stroke="#fff" stroke-width=".7"/>'+(t?'<text x="'+(q[0]+dx)+'" y="'+(q[1]+dy+r*.42)+'" text-anchor="middle" fill="#fff" font-weight="650" font-size="'+r*1.25+'">'+t+'</text>':'');
const piu=q=>'<circle cx="'+q[0]+'" cy="'+q[1]+'" r="5" fill="#fff" stroke="#2a3be0" stroke-width="1"/><path d="M'+(q[0]-2.3)+' '+q[1]+'h4.6M'+q[0]+' '+(q[1]-2.3)+'v4.6" stroke="#2a3be0" stroke-width="1"/>';
const LI=G.f[0],PU=G.f[1][0],BA=G.f.slice(2),TUTTO=ink(LI)+dot(PU)+BA.map(b=>ink(b)).join('');
// lunghezza e direzione lungo la linea
const S=[0];for(let i=1;i<LI.length;i++)S.push(S[i-1]+Math.hypot(LI[i][0]-LI[i-1][0],LI[i][1]-LI[i-1][1]));const LT=S.at(-1);
const a=(u)=>{const s=u*LT;let i=1;while(i<S.length-1&&S[i]<s)i++;const k=(s-S[i-1])/(S[i]-S[i-1]),p=LI[i-1],q=LI[i];return{p:[p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k],d:Math.atan2(q[1]-p[1],q[0]-p[0])}};
const pezzo=(u,v,n=60)=>Array.from({length:n+1},(_,i)=>a(u+(v-u)*i/n).p);
const giro=(u,v)=>{let t=0,p=a(u).d;for(let i=1;i<=200;i++){const d=a(u+(v-u)*i/200).d;let e=d-p;while(e>Math.PI)e-=2*Math.PI;while(e<-Math.PI)e+=2*Math.PI;t+=e;p=d}return t/R};
// eroe
const et=(q,x,y,t,an)=>'<path d="M'+q[0]+' '+q[1]+'L'+x+' '+y+'" stroke="var(--bl)" stroke-width=".45"/><circle cx="'+q[0]+'" cy="'+q[1]+'" r="1.7" fill="var(--bl)"/><text x="'+(x+(an==='end'?-1.5:1.5))+'" y="'+(y+1.6)+'" text-anchor="'+an+'" fill="var(--bl)" font-weight="650" font-size="5">'+t+'</text>';
$('eroe').innerHTML=TUTTO+et(LI[0],20,3,'Da dove parte?','start')+et(a(.3).p,52,-38,'Quanto è spessa?','start')+et(a(.68).p,3,-74,'','end')+'<text x="-11" y="-76" fill="var(--bl)" font-weight="650" font-size="5"><tspan x="-11">Quanto</tspan><tspan x="-11" dy="5.6">gira?</tspan></text>'+et([(LI.at(-1)[0]+PU[0])/2,(LI.at(-1)[1]+PU[1])/2],47,-78,'Si stacca?','start')+et(BA[1][Math.floor(BA[1].length*.7)],72,-108,'Quanti?','start');
// segno: occhiello acceso + partitura vera
const U0=.5,U1=.86,oc=pezzo(U0,U1),st=$('fsegno'),of='translate(8 112)';let B='';const nb=36,gi=[];for(let i=0;i<nb;i++)gi.push(giro(i/nb,(i+1)/nb));if(gi.reduce((x,y)=>x+y,0)<0)gi.forEach((g,i)=>gi[i]=-g);const mx=Math.max(...gi.map(Math.abs));
gi.forEach((g,i)=>{const h=Math.max(.5,Math.abs(g)/mx*20),on=(i+.5)/nb>U0&&(i+.5)/nb<U1;B+='<rect x="'+(8+i*84/nb)+'" y="'+(g>=0?150-h:150)+'" width="'+(84/nb-.4)+'" height="'+h+'" fill="'+(on?'#8c97ff':'#fff')+'"/>'});
const h=a(.68).p,gr=Math.abs(giro(U0,U1)).toFixed(0);
st.innerHTML='<g transform="'+of+'">'+ink(LI)+'<path class="inch blu" stroke-width="1" style="stroke-width:1.1" d="'+P(oc)+'"/>'+nodo(h,'',2.4)+dot(LI[0],1.3)+'<text y="-80" fill="#2a3be0" font-size="4.6" font-weight="650"><tspan x="40">occhiello</tspan><tspan x="40" dy="6">'+((U1-U0)*LT).toFixed(0)+' mm, '+gr+'°</tspan></text></g><rect y="122" width="100" height="38" fill="#111214"/>'+B;
// tre distanze
const c1=a(.5).p,c2=a(.86).p,fine=LI.at(-1);
$('d1').innerHTML='<g style="--w:1">'+ink(LI)+'<path class="inch blu" style="stroke-width:.9" d="'+P(oc)+'"/>'+[.5,.6,.7,.78,.86].map(u=>'<circle cx="'+a(u).p[0]+'" cy="'+a(u).p[1]+'" r="1" fill="#fff" stroke="#2a3be0" stroke-width=".5"/>').join('')+'</g>';
$('d2').innerHTML=TUTTO+nodo(a(.3).p,'1',4.6,9,0)+nodo(PU,'2',4.6,-3,-9)+nodo(BA[2].at(-1),'3',4.6,6,3);
const CAS=(f)=>G.c.map(([l,p],i)=>l==='Puntino'?dot(p[0],.95,'pt'):ink(p,f&&i>=6?'blu':'')).join('');
$('d3').innerHTML='<rect x="-11" y="-112" width="80" height="113" fill="none" stroke="#c9ccda" stroke-width=".5"/><g transform="translate(1 -4) scale(.92)">'+CAS(1)+'</g>';
// due strade
$('a1').innerHTML=TUTTO;$('a2').innerHTML=TUTTO+nodo(a(.3).p,'1',6,10,0)+nodo(PU,'2',6,-2,13)+nodo(BA[2].at(-1),'3',6,1,10);
const ultimo=a(1),q=k=>[fine[0]+Math.cos(ultimo.d)*k,fine[1]+Math.sin(ultimo.d)*k];
$('b1').innerHTML=ink(LI)+piu(q(9));$('b2').innerHTML=ink(LI)+dot(PU,1.2)+piu([PU[0]+9,PU[1]]);$('b3').innerHTML=TUTTO;
// il gioco
const NIENTE={dove:'punta',cosa:'baffo',come:'vuoto',n:'3',div:'1'};let s={...NIENTE},mio=true,seme=1;
const rnd=k=>{let x=Math.imul(k*7919+seme*104729,2654435761)>>>0;x^=x>>>15;x=Math.imul(x,2246822519)>>>0;x^=x>>>13;return(x>>>0)/4294967296*2-1};
const cresci=(p,d0,d1,L,gira,forma,liscio)=>{let x=p[0],y=p[1],o=[[x,y]],m=70;for(let i=0;i<m;i++){const u=(i+.5)/m,e=liscio?Math.min(1,u/.4):1,v=e*e*(3-2*e),g=forma==='occhiello'?(u<.25?0:u>.9?1:(u-.25)/.65)*gira:Math.sin(u*Math.PI*1.4)*gira,t=d0+(d1-d0)*v+g*R;x+=Math.cos(t)*L/m;y+=Math.sin(t)*L/m;o.push([x,y])}return o};
const nasce=(o,k)=>{const c=s.cosa==='misto'?['baffo','occhiello','fiore'][Math.floor((rnd(k*9+7)+1)*1.499)]:s.cosa,D=[0,.16,.42][s.div],l=1+rnd(k*9+1)*D*1.3,g=1+rnd(k*9+2)*D,an=o.dir+rnd(k*9+3)*D*50*R,li=s.come==='liscio',gp=s.come==='vuoto'?2.4:0,p=[o.p[0]+Math.cos(an)*gp,o.p[1]+Math.sin(an)*gp],lato=o.lato*(D>.3&&rnd(k*9+4)>.4?-1:1);
 if(c==='baffo')return ink(cresci(p,o.tan,an,15*l,26*g*lato,'b',li));
 if(c==='occhiello')return ink(cresci(p,o.tan,an,36*l,400*g*lato,'occhiello',li));
 const b=cresci(p,o.tan,an,11*l,16*lato,'b',li),e=b.at(-1),f=b.at(-4),dd=Math.atan2(e[1]-f[1],e[0]-f[0]),r=[e[0]+Math.cos(dd)*2.2,e[1]+Math.sin(dd)*2.2];
 return ink(b)+dot(r,.8)+[-70,-35,0,35,70].map((z,i)=>{const t=dd+z*R,j=(4.6+rnd(k*31+i)*D*3);return ink([[r[0]+Math.cos(t)*1.6,r[1]+Math.sin(t)*1.6],[r[0]+Math.cos(t)*(1.6+j),r[1]+Math.sin(t)*(1.6+j)]])}).join('')};
const NOMI={punta:'In punta',lungo:'Lungo la linea',baffo:['un baffo','baffi'],occhiello:['un occhiello','occhielli'],fiore:['un altro fiore','altri fiori'],misto:['un pezzo a caso','pezzi a caso'],vuoto:'dopo un vuoto',puntac:'a punta',liscio:'senza staccare la penna'};
const disegna=()=>{const n=+s.n;let o='';if(mio)o=TUTTO;else{const st=s.come==='vuoto',c=s.dove==='punta';o=ink(LI);
 if(c){const pu=st?PU:fine;o+=dot(pu);const am=n===1?0:n===3?42:n===5?70:150;for(let k=0;k<n;k++)o+=nasce({p:pu,tan:ultimo.d,dir:ultimo.d+(n===1?0:-am+2*am*k/(n-1))*R,lato:k<(n-1)/2?-1:1},k+1)}
 else for(let k=0;k<n;k++){const u=n===1?.3:.1+.8*k/(n-1),z=a(u),l=k%2?1:-1;o+=dot(z.p,1.1,'pb')+nasce({p:z.p,tan:z.d,dir:z.d+l*60*R,lato:l},k+1)}}
 $('palco').innerHTML=o;$('frase').textContent=mio?'Il tuo fiore, com’è nella foto: in punta, dopo un vuoto, un puntino e tre baffi un po’ diversi.':NOMI[s.dove]+', '+(n===1?NOMI[s.cosa][0]:n+' '+NOMI[s.cosa][1])+', '+(s.come==='punta'?'a punta':NOMI[s.come])+(n===1?'':s.div==='0'?', tutti uguali':s.div==='1'?', un po’ diversi':', molto diversi')+'.';
 document.querySelectorAll('[data-g]').forEach(b=>b.setAttribute('aria-pressed',s[b.dataset.g]===b.dataset.v));$('dado').disabled=mio||(s.div==='0'&&s.cosa!=='misto');$('tuo').disabled=mio};
document.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{s[b.dataset.g]=b.dataset.v;mio=false;disegna()});
$('dado').onclick=()=>{seme++;disegna()};$('tuo').onclick=()=>{s={...NIENTE};mio=true;disegna()};disegna();
// foglio
const teste=[[1,2],[4,5],[7,8,9,10]].map(ii=>{const q=ii.flatMap(i=>G.c[i][1]),x=q.map(z=>z[0]),y=q.map(z=>z[1]),A=Math.min(...x),Z=Math.max(...x),C=Math.min(...y),D=Math.max(...y);return[(A+Z)/2,(C+D)/2,Math.max(Z-A,D-C)/2+2]});
$('ffoglio').innerHTML='<rect x="-24" y="-124" width="120" height="142" fill="none" stroke="#c9ccda" stroke-width=".6"/>'+teste.map(t=>'<circle cx="'+t[0]+'" cy="'+t[1]+'" r="'+t[2]+'" fill="#2a3be0" fill-opacity=".1"/>').join('')+CAS(0)+'<path d="M-3 4H12" stroke="#2a3be0" stroke-width="1"/>'+nodo([-3,4],'',2)+nodo([12,4],'',2);
// uscita vettoriale
$('vett').innerHTML='<g>'+[LI,...BA].map(p=>'<path d="'+P(p)+'" fill="none" stroke="#111214" stroke-width=".35"/>'+p.filter((_,i)=>i%3===0||i===p.length-1).map(z=>'<rect x="'+(z[0]-.2)+'" y="'+(z[1]-.2)+'" width=".4" height=".4" fill="#fff" stroke="#2a3be0" stroke-width=".12"/>').join('')).join('')+dot(PU,.4)+'</g>';
}</script></body></html>`;
const [t1,t2]=html.split('<script>{');const tip=t1.replace(/>([^<]+)</g,(m,x)=>'>'+x.replace(/(\p{L})'/gu,'$1’').replace(/"([^"]*)"/g,'“$1”')+'<');
const st=t1.indexOf('<style>'),en=t1.indexOf('</style>');const fin=t1.slice(0,en)+tip.slice(tip.indexOf('</style>'))+'<script>{'+t2;writeFileSync(OUT,fin);console.log(html.length);
