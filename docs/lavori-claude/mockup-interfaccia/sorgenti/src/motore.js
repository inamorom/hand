// Il segno e' una fila di mosse. l = lunghezza (mm), g = quanto gira in tutto (gradi, + a sinistra), a = spigolo prima della mossa, p = 'g' goccia
function caso(s){var h=2166136261;s=String(s);for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return function(){h=Math.imul(h^(h>>>15),2246822507);h=Math.imul(h^(h>>>13),3266489909);h^=h>>>16;return (h>>>0)/4294967296}}
function cammina(mosse,x,y,dir){
  var tratti=[],cur=null,dots=[],box=[],R=Math.PI/180,k=[],who=[],i,j,n;x=x||0;y=y||0;dir=(dir==null?90:dir)*R;
  function apri(q){cur={q:q,pt:[[x,y]],di:[q]};tratti.push(cur)}
  // curvatura campionata e ammorbidita dentro ogni corsa senza stacchi ne' spigoli
  i=0;
  while(i<mosse.length){
    var m=mosse[i];
    if(m.t==='stacco'){if(m.a)dir+=m.a*R;x+=Math.cos(dir)*m.l;y+=Math.sin(dir)*m.l;cur=null;box.push([x,y,i]);i++;continue}
    if(m.t==='punto'){dots.push({x:x,y:y,r:m.r||1.3,q:i});cur=null;box.push([x,y,i]);i++;continue}
    if(m.t==='baffi'){for(j=0;j<m.n;j++){var f=m.n>1?j/(m.n-1)-.5:0,d=dir+f*(m.ap||90)*R,X=x+Math.cos(d)*3.5,Y=y+Math.sin(d)*3.5,g=(m.g||0)*(f<-.1?-1:f>.1?1:.55)*(1-.2*((j*5)%3)),L=m.l*(1-.22*((j*7)%3)/2),t={q:i,pt:[[X,Y]],di:[i]};
        for(n=0;n<L;n++){d+=g*R/L*(1+Math.cos(n/L*3.1));X+=Math.cos(d);Y+=Math.sin(d);t.pt.push([X,Y]);t.di.push(i)}tratti.push(t)}
      box.push([x,y,i]);cur=null;i++;continue}
    if(m.a){dir+=m.a*R;cur=cur&&{q:cur.q,pt:cur.pt,di:cur.di}}
    k=[];who=[];j=i;
    do{m=mosse[j];n=Math.max(2,Math.round(m.l));for(var z=0;z<n;z++){var u=(z+.5)/n,w=m.p==='g'?2*Math.pow(Math.sin(Math.PI*u),2):1+(m.e||0)*Math.cos(2*(u*m.g*R+(m.f||0)));k.push(m.g*R/n*w);who.push(j)}j++}while(j<mosse.length&&!mosse[j].a&&(mosse[j].t==='linea'||mosse[j].t==='occhiello'));
    var liscio=[],W=6;for(z=0;z<k.length;z++){var s=0,c=0;for(var v=-W;v<=W;v++){var o=Math.min(k.length-1,Math.max(0,z+v));s+=k[o];c++}liscio.push(s/c)}
    if(!cur)apri(i);else cur=tratti[tratti.length-1];
    for(z=0;z<k.length;z++){dir+=liscio[z];x+=Math.cos(dir);y+=Math.sin(dir);cur.pt.push([x,y]);cur.di.push(who[z]);if(z===k.length-1||who[z+1]!==who[z])box.push([x,y,who[z]])}
    i=j;
  }
  return {tratti:tratti,punti:dots,capi:box,x:x,y:y,dir:dir/R};
}
function riquadro(s){var a=1e9,b=1e9,c=-1e9,d=-1e9;s.tratti.forEach(function(t){t.pt.forEach(function(p){a=Math.min(a,p[0]);c=Math.max(c,p[0]);b=Math.min(b,p[1]);d=Math.max(d,p[1])})});s.punti.forEach(function(p){a=Math.min(a,p.x);c=Math.max(c,p.x);b=Math.min(b,p.y);d=Math.max(d,p.y)});return [a,b,c,d]}
function vista(s,w,h,m){var r=riquadro(s),k=Math.min((w-2*m)/Math.max(1,r[2]-r[0]),(h-2*m)/Math.max(1,r[3]-r[1]));return {k:k,ox:w/2-k*(r[0]+r[2])/2,oy:h/2+k*(r[1]+r[3])/2}}
function dPunti(p,v){var o='',i;for(i=0;i<p.length;i++)o+=(i?'L':'M')+(v.ox+v.k*p[i][0]).toFixed(1)+' '+(v.oy-v.k*p[i][1]).toFixed(1);return o}
function dSegno(s,v,solo){var o='';s.tratti.forEach(function(t){if(solo==null){o+=dPunti(t.pt,v);return}var run=[];for(var i=0;i<t.pt.length;i++){if(t.di[i]===solo||(t.di[i+1]===solo))run.push(t.pt[i]);else if(run.length){o+=dPunti(run,v);run=[]}}if(run.length)o+=dPunti(run,v)});return o}
function dDot(s,v,rmin){var o='';s.punti.forEach(function(p){var r=Math.max(rmin||1.6,p.r*v.k),x=v.ox+v.k*p.x,y=v.oy-v.k*p.y;o+='M'+(x-r).toFixed(1)+' '+y.toFixed(1)+'a'+r+' '+r+' 0 1 0 '+2*r+' 0a'+r+' '+r+' 0 1 0 '+-2*r+' 0'});return o}
function L(l,g,a){return {t:'linea',l:l,g:g,a:a||0}}
function O(l,g,a,e,f){return {t:'occhiello',l:l,g:g,a:a||0,e:e==null?.5:e,f:f||0}}
var SEGNO=[L(120,-40),L(104,82),{t:'occhiello',l:160,g:292,a:0,p:'g'},L(78,44),{t:'stacco',l:7},{t:'punto'},{t:'stacco',l:1},{t:'baffi',n:3,l:42,g:38,ap:96}];
var NOMI=['stelo','curva','occhiello','coda','stacco','punto','stacco','baffi'];
var TESTE={
 baffi:function(r){var s=r()<.5?-1:1;return [O(84+r()*36,s*(370+r()*50),0,.55,r()*3),L(30+r()*22,-s*(30+r()*50)),{t:'stacco',l:5},{t:'punto'},{t:'baffi',n:3+Math.floor(r()*3),l:24+r()*14,g:38,ap:80+r()*70}]},
 gomitolo:function(r){var s=r()<.5?-1:1,o=[],n=4+Math.floor(r()*2);for(var i=0;i<n;i++){o.push(O(58+r()*62,s*(270+r()*60),0,.6,r()*3));o.push(L(12+r()*16,s*(20+r()*40)))}o.push(L(16+r()*14,-s*50));return o},
 rosetta:function(r){var o=[],n=5,i;for(i=0;i<n;i++){o.push({t:'occhiello',l:54+r()*20,g:252+r()*10,a:i?181+(r()-.5)*12:-30,p:'g'});if(i<n-1)o.push({t:'stacco',l:3})}return o},
 colonna:function(r){var s=r()<.5?-1:1,o=[],i;for(i=0;i<6;i++){o.push(O(34+r()*34,s*(326+r()*40),0,.55,1.4+r()*.6));o.push(L(13+r()*12,s*(18+(r()-.5)*50)))}return o},
 lobi:function(r){var s=r()<.5?-1:1;return [{t:'occhiello',l:78+r()*24,g:s*(236+r()*20),a:0,p:'g'},{t:'occhiello',l:66+r()*24,g:s*(236+r()*20),a:s*190,p:'g'}]}
};
// parte rigida (testa) + parte morbida (stelo) che si adatta da dove nasce a dove sta la testa
function fiore(tipo,seme,x0,y0,x1,y1,k,verso){var r=caso(seme),t=cammina(TESTE[tipo](r),0,0,verso==null?90+(r()-.5)*50:verso),b=riquadro(t),cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2,rag=Math.max(b[2]-b[0],b[3]-b[1])/2*k,rot=(verso==null?0:0);
  var h=[x1-cx*k,y1-cy*k];function T(p){return [h[0]+p[0]*k,h[1]+p[1]*k]}
  var a0=t.tratti[0],d0=[a0.pt[1][0]-a0.pt[0][0],a0.pt[1][1]-a0.pt[0][1]],dl=Math.hypot(d0[0],d0[1])||1,D=Math.hypot(h[0]-x0,h[1]-y0),s=[],i,pie=(r()-.5)*.5;
  var c1=[x0+pie*D*.4,y0+D*.42],c2=[h[0]-d0[0]/dl*D*.38,h[1]-d0[1]/dl*D*.38];
  for(i=0;i<=40;i++){var u=i/40,q=1-u;s.push([q*q*q*x0+3*q*q*u*c1[0]+3*q*u*u*c2[0]+u*u*u*h[0],q*q*q*y0+3*q*q*u*c1[1]+3*q*u*u*c2[1]+u*u*u*h[1]])}
  return {stelo:s,testa:{tratti:t.tratti.map(function(z){return {pt:z.pt.map(T),di:z.di,q:z.q}}),punti:t.punti.map(function(p){var n=T([p.x,p.y]);return {x:n[0],y:n[1],r:p.r*k}})},cx:x1,cy:y1,rag:rag}}

function copia(m){return m.map(function(x){return Object.assign({},x)})}
function dito(e,w,h){var r=e.currentTarget.getBoundingClientRect();return [(e.clientX-r.left)*w/r.width,(e.clientY-r.top)*h/r.height]}
function capo(s,i){for(var j=s.capi.length-1;j>=0;j--)if(s.capi[j][2]===i)return s.capi[j];return [0,0]}
function lontano(s,i){var o=null,b=null,m=-1;s.tratti.forEach(function(t){t.pt.forEach(function(p,j){if(t.di[j]!==i)return;if(!o)o=p;var d=Math.hypot(p[0]-o[0],p[1]-o[1]);if(d>m){m=d;b=p}})});return {da:o||[0,0],a:b||[0,0],d:m}}
function segui(mosse,i,tx,ty){var m=copia(mosse),q;for(q=0;q<14;q++){var c=capo(cammina(m),i),ex=tx-c[0],ey=ty-c[1];if(Math.hypot(ex,ey)<.4)break;var l=m[i].l,g=m[i].g;m[i].l=l+2;var a=capo(cammina(m),i);m[i].l=l;m[i].g=g+3;var b=capo(cammina(m),i);var A=(a[0]-c[0])/2,B=(b[0]-c[0])/3,C=(a[1]-c[1])/2,D=(b[1]-c[1])/3,T=A*D-B*C;if(Math.abs(T)<1e-4)T=1e-4;var dl=(D*ex-B*ey)/T,dg=(A*ey-C*ex)/T;m[i].l=Math.min(320,Math.max(12,l+Math.max(-20,Math.min(20,dl))));m[i].g=Math.min(330,Math.max(-330,g+Math.max(-30,Math.min(30,dg))))}return m}
function largo(f,x0,y0,x1,y1,fermo,giri){for(var n=0;n<(giri||60);n++){for(var i=0;i<f.length;i++)for(var j=i+1;j<f.length;j++){var a=f[i],b=f[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,o=a.r+b.r+4-d;if(o>0){var ka=i===fermo?0:j===fermo?1:.5;a.x-=dx/d*o*ka;a.y-=dy/d*o*ka;b.x+=dx/d*o*(1-ka);b.y+=dy/d*o*(1-ka)}}for(i=0;i<f.length;i++){var c=f[i];c.x=Math.min(x1-c.r,Math.max(x0+c.r,c.x));c.y=Math.min(y1-c.r,Math.max(y0+c.r,c.y))}}return f}

function dSpesso(s,v,fn){var tot=0,o='',c=0;s.tratti.forEach(function(t){tot+=t.pt.length});s.tratti.forEach(function(t){var a=[],b=[],n=t.pt.length,i;for(i=0;i<n;i++){var p=t.pt[i],q=t.pt[Math.min(n-1,i+1)],r=t.pt[Math.max(0,i-1)],dx=q[0]-r[0],dy=q[1]-r[1],d=Math.hypot(dx,dy)||1,w=fn((c+i)/tot)/2/v.k;a.push([p[0]-dy/d*w,p[1]+dx/d*w]);b.push([p[0]+dy/d*w,p[1]-dx/d*w])}c+=n;for(i=0;i<n-1;i++)o+='M'+[a[i],a[i+1],b[i+1],b[i]].map(function(p){return (v.ox+v.k*p[0]).toFixed(1)+' '+(v.oy-v.k*p[1]).toFixed(1)}).join('L')+'Z'});return o}
var GREASE='M0.86 0.10C0.55 -0.06 0.12 0.02 0.04 0.38S0.22 0.98 0.55 0.97S1.03 0.70 0.96 0.36S0.62 -0.03 0.30 0.05';
function matita(x,y,w,h){return GREASE.replace(/-?\d*\.?\d+ -?\d*\.?\d+/g,function(m){var q=m.split(' ');return (x+w*q[0]).toFixed(1)+' '+(y+h*q[1]).toFixed(1)})}
