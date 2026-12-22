TESTE.stella=function(r){return [{t:'stacco',l:5},{t:'punto'},{t:'stacco',l:1},{t:'baffi',n:6+Math.floor(r()*3),l:24+r()*12,g:(r()-.5)*50,ap:310}]};
var ORDINE=['stella','gomitolo','rosetta','lobi','colonna','baffi'];
function gira(x){return x.t==='linea'||x.t==='occhiello'}
function T1(t,k){return {t:'testa',su:[t],k:k||1}}
// i segni gia' pronti
var MIEI=[copia(SEGNO),[L(96,-30),L(92,54),T1('gomitolo')],[L(110,-36),L(84,62),T1('rosetta')],[L(70,40),{t:'occhiello',l:84,g:350,a:0,p:'g',v:3},L(64,-50),T1('stella')],[L(120,46),L(60,-70),T1('lobi',1.2)]];
// da mosse a mosse stese: ripetizioni, stacchi, teste, caso. da = da quale mossa viene
function espandi(m,seme,va){var o=[];m.forEach(function(x,i){var r=caso(seme+'/'+i),j,a=(x.caso?.32:0)+(va||0)*.4;function z(q){return 1-q+2*q*r()}
if(x.st)o.push({t:'stacco',l:9,da:i});
if(x.t==='testa'){var t=x.su[Math.floor(r()*x.su.length)],k=x.k*z(a*.6);TESTE[t](caso(va||x.caso?seme+'t'+i:'fermo'+t)).forEach(function(q){q=Object.assign({},q,{da:i});if(q.l)q.l*=k;if(x.mir){if(q.g)q.g*=-1;if(q.a)q.a*=-1}o.push(q)});return}
for(j=0;j<(x.v||1);j++){var q=Object.assign({},x,{da:i});if(gira(q)){q.l*=z(a);q.g*=z(a*.5);if(j){q.a=0;if(q.t==='occhiello')o.push({t:'linea',l:q.l*.16,g:(q.g>0?-1:1)*8,a:0,da:i})}}else if(q.t==='baffi'){q.l*=z(a);if(a)q.n=Math.max(1,Math.round(q.n*z(a*.8)))}o.push(q)}});return o}
function segna(ex,dir){var s=cammina(ex,0,0,dir),d=function(i){return ex[i]?ex[i].da:-1};s.tratti.forEach(function(t){t.di=t.di.map(d)});s.punti.forEach(function(p){p.q=d(p.q)});s.capi.forEach(function(c){c[2]=d(c[2])});return s}
function fino(m,dir,i,tx,ty){var c=copia(m),q;function F(){return capo(segna(espandi(c,'mio',0),dir),i)}
for(q=0;q<14;q++){var p=F(),ex=tx-p[0],ey=ty-p[1];if(Math.hypot(ex,ey)<.4)break;var l=c[i].l,g=c[i].g;c[i].l=l+2;var a=F();c[i].l=l;c[i].g=g+3;var b=F();var A=(a[0]-p[0])/2,B=(b[0]-p[0])/3,C=(a[1]-p[1])/2,D=(b[1]-p[1])/3,T=A*D-B*C;if(Math.abs(T)<1e-3)T=T<0?-1e-3:1e-3;var dl=(D*ex-B*ey)/T,dg=(A*ey-C*ex)/T;c[i].l=Math.min(320,Math.max(8,l+Math.max(-20,Math.min(20,dl))));c[i].g=Math.min(375,Math.max(-375,g+Math.max(-30,Math.min(30,dg))))}return c}
// il gesto a mano libera diventa una fila di mosse
function daMano(px,k){var p=px.map(function(q){return [q[0]/k,-q[1]/k]}),i,j,n;
for(n=0;n<6;n++)p=p.map(function(x,i){return i&&i<p.length-1?[(p[i-1][0]+2*x[0]+p[i+1][0])/4,(p[i-1][1]+2*x[1]+p[i+1][1])/4]:x});
var P=[p[0]],acc=0,PASSO=2;for(i=1;i<p.length;i++){var a=p[i-1],b=p[i],d=Math.hypot(b[0]-a[0],b[1]-a[1]);while(d>0&&acc+d>=PASSO){var u=(PASSO-acc)/d;a=[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];P.push(a);d=Math.hypot(b[0]-a[0],b[1]-a[1]);acc=0}acc+=d}
if(P.length<4)return null;
var th=[],G=180/Math.PI,z;for(i=0;i<P.length-1;i++){z=Math.atan2(P[i+1][1]-P[i][1],P[i+1][0]-P[i][0])*G;if(i){while(z-th[i-1]>180)z-=360;while(z-th[i-1]<-180)z+=360}th.push(z)}
for(n=0;n<2;n++)th=th.map(function(x,i){return i&&i<th.length-1?(th[i-1]+2*x+th[i+1])/4:x});
var N=th.length;function taglia(TOL){var tagli=[0,N-1];(function dp(a,b){var m=0,w=-1;for(var i=a+1;i<b;i++){var e=Math.abs(th[i]-(th[a]+(th[b]-th[a])*(i-a)/(b-a)));if(e>m){m=e;w=i}}if(m>TOL&&b-a>4){tagli.push(w);dp(a,w);dp(w,b)}})(0,N-1);
return tagli.sort(function(a,b){return a-b})}
var prove=[[.5,.22,34],[.5,.22,25],[.5,.22],[.68,.09],[.9,.02]],best=null;
for(n=0;n<prove.length;n++){var r=pezziDa(taglia(prove[n][2]||17),th,P,PASSO,prove[n]);if(r&&(!best||r.err<best.err*.6))best=r;if(best&&best.err<3.4)break}
if(!best)return null;best.m.forEach(function(x){if(x.t==='linea'&&Math.abs(x.g)<3)x.g=0;x.a=Math.round(x.a)});
best.da=P[0];best.a=P[P.length-1];return best}
function pezziDa(tagli,th,P,PASSO,tol){var c=[],i,j;for(i=0;i<tagli.length-1;i++){var A=tagli[i],B=tagli[i+1];if(B>A)c.push({a:A,b:B,g:th[B]-th[A],l:(B-A)*PASSO})}
// pezzetti corti che girano molto = spigolo; pezzi vicini che curvano uguale = uno solo
for(i=0;i<c.length;i++)if(c[i].l<=14&&Math.abs(c[i].g)>40&&c.length>1&&Math.abs(c[i].g)/c[i].l>4)c[i].sp=true;
for(var cambia=true;cambia;){cambia=false;for(i=0;i<c.length-1;i++){var x=c[i],y=c[i+1];if(x.sp||y.sp)continue;var kx=x.g/x.l,ky=y.g/y.l,s=x.g+y.g,q=ky?kx/ky:99;if(((q>tol[0]&&q<1/tol[0])||Math.abs(kx-ky)<tol[1]||x.l<10||y.l<10)&&Math.abs(s)<375){c.splice(i,2,{a:x.a,b:y.b,g:s,l:x.l+y.l});cambia=true;break}}}
var m=[],mete=[],sp=0,dir=null;c.forEach(function(x){if(x.sp){if(m.length)sp+=x.g;return}if(dir===null)dir=th[x.a];var v=Math.max(1,Math.ceil(Math.abs(x.g)/375));for(j=0;j<v;j++){m.push({t:Math.abs(x.g/v)>200?'occhiello':'linea',l:Math.max(8,x.l/v),g:x.g/v,a:j?0:sp});[.33,.67,1].forEach(function(u){mete.push(P[Math.min(P.length-1,Math.round(x.a+(x.b-x.a)*(j+u)/v)+(u===1&&j===v-1?1:0))])});sp=0}});
if(!m.length||m.length>14)return null;
var N=m.length,p=[dir];m.forEach(function(x){p.push(x.l,x.g);if(x.a)p.push(x.a)});
function metti(p){var o=copia(m),z=1;o.forEach(function(x){x.l=p[z++];x.g=p[z++];if(x.a)x.a=p[z++]});return o}
function err(p){var o=metti(p),s=cammina(o,P[0][0],P[0][1],p[0]).tratti[0].pt,k=0,e=[];o.forEach(function(x,i){var n=Math.max(2,Math.round(x.l));[.33,.67,1].forEach(function(u,h){var w=s[Math.min(s.length-1,k+Math.round(n*u))],t=mete[i*3+h];e.push(w[0]-t[0],w[1]-t[1])});k+=n});return e}
function somma(e){return e.reduce(function(a,b){return a+b*b},0)}
var e=err(p),E=somma(e),la=1;for(var g=0;g<26&&la<1e6;g++){var J=p.map(function(v,i){var q=p.slice(),h=2;q[i]+=h;return err(q).map(function(z,k){return (z-e[k])/h})}),M=p.length,T=[];
for(i=0;i<M;i++){T.push([]);for(j=0;j<M;j++)T[i].push(J[i].reduce(function(a,z,k){return a+z*J[j][k]},0));T[i].push(-J[i].reduce(function(a,z,k){return a+z*e[k]},0))}
for(var pr=0;pr<4;pr++){var S=T.map(function(r,i){r=r.slice();r[i]=r[i]*(1+la*.01)+la*.02;return r});for(i=0;i<M;i++){for(j=i+1;j<M;j++){var f=S[j][i]/S[i][i];for(var k=i;k<=M;k++)S[j][k]-=f*S[i][k]}}var d=[];for(i=M-1;i>=0;i--){var v=S[i][M];for(j=i+1;j<M;j++)v-=S[i][j]*d[j];d[i]=v/S[i][i]}
var w=1;m.forEach(function(x){});var q=p.map(function(x,i){return x+Math.max(-40,Math.min(40,d[i]))}),z=1;m.forEach(function(x){q[z]=Math.max(8,q[z]);z+=x.a?3:2});var e2=err(q),E2=somma(e2);if(E2<E){var poco=E-E2<E*.002;p=q;e=e2;E=E2;la*=.3;if(poco)g=99;break}la*=5}if(pr===4)break}
m=metti(p);m.forEach(function(x){x.t=Math.abs(x.g)>200?'occhiello':'linea'});return {m:m,dir:p[0],err:Math.sqrt(E/(N*3))}}
function nomeDi(x){return x.t==='linea'?(Math.abs(x.g)<8?'dritto':'curva'):x.t}
function leggi(x){return x.t==='punto'?'':x.t==='stacco'?Math.round(x.l)+' mm':x.t==='testa'?Math.round(x.k*100)+'%':x.t==='baffi'?x.n+' × '+Math.round(x.l)+' mm':(x.v>1?x.v+' × ':'')+Math.round(x.l)+' mm, '+Math.abs(Math.round(x.g))+'°'}
function largoDi(q){return q.t==='punto'?14:q.t==='stacco'?Math.max(12,q.l):q.t==='testa'?64*q.k:q.l*(gira(q)?q.v||1:1)}
function spartito(m,x0,x1,Z,alt,sc){var tot=0;m.forEach(function(q){tot+=largoDi(q)+5});var k=sc||Math.min(1.5,(x1-x0)/Math.max(1,tot)),x=x0;return {k:k,b:m.map(function(q,i){var w=Math.max(4,largoDi(q)*k),a=Math.max(3,Math.abs(q.g||0)/330*alt),o={i:i,x:x,w:w,c:x+w/2,e:x+w+2.5*k,h:a,y:(q.g||0)>=0?Z-a:Z};x+=w+5*k;return o})}}
// la testa si sposta rigida, lo stelo si piega: cambiano due lunghezze e come si divide la curva
function piega(ex,hh,dir,dx,dy){if(!hh||Math.hypot(dx,dy)<.3)return ex;var c=copia(ex),n=hh;if(n===1){var u=c[0];c.splice(0,1,Object.assign({},u,{l:u.l/2,g:u.g/2}),Object.assign({},u,{l:u.l/2,g:u.g/2,a:0}));n=2}
var A=c[0],B=c[n-1],p=[A.l,B.l,A.g],tot=A.g+B.g,pz=[1,1,1.6],q,i;
function F(v){A.l=v[0];B.l=v[1];A.g=v[2];B.g=tot-v[2];var s=cammina(c.slice(0,n),0,0,dir);return [s.x,s.y]}
var f=F(p),tx=f[0]+dx,ty=f[1]+dy;
for(q=0;q<14;q++){f=F(p);var ex1=tx-f[0],ey=ty-f[1];if(Math.hypot(ex1,ey)<.6)break;var J=[0,1,2].map(function(i){var v=p.slice();v[i]+=2;var g=F(v);return [(g[0]-f[0])/2*pz[i],(g[1]-f[1])/2*pz[i]]});var a=.02,b=0,d=.02;J.forEach(function(j){a+=j[0]*j[0];b+=j[0]*j[1];d+=j[1]*j[1]});var D=a*d-b*b,U=(d*ex1-b*ey)/D,V=(a*ey-b*ex1)/D;
for(i=0;i<3;i++){p[i]+=Math.max(-26,Math.min(26,(J[i][0]*U+J[i][1]*V)*pz[i]))}p[0]=Math.max(8,Math.min(420,p[0]));p[1]=Math.max(8,Math.min(420,p[1]));p[2]=Math.max(-300,Math.min(300,p[2]))}
F(p);return c}
// spessore lungo il segno: nodi [dove 0..1, quanto 0..1, continuita']
function valore(kn,u){for(var i=0;i<kn.length-1;i++){var a=kn[i],b=kn[i+1];if(u<=b[0]){var t=(u-a[0])/Math.max(.001,b[0]-a[0]);if(a[2]==='st')return a[1];if(a[2]==='c2'||b[2]==='c2'){var o=kn[i-1]||a,e=kn[i+2]||b,m0=(b[1]-o[1])/Math.max(.02,b[0]-o[0])*(b[0]-a[0]),m1=(e[1]-a[1])/Math.max(.02,e[0]-a[0])*(b[0]-a[0]);if(a[2]==='c0')m0=b[1]-a[1];if(b[2]==='c0')m1=b[1]-a[1];var t2=t*t,t3=t2*t;return Math.max(0,Math.min(1,(2*t3-3*t2+1)*a[1]+(t3-2*t2+t)*m0+(3*t2-2*t3)*b[1]+(t3-t2)*m1))}
var A=a[2]==='c0',B=b[2]==='c0',s=A&&B?t:A?t*t*(2-t)+t*(1-t)*.5*t:B?t*(1+t-t*t):t*t*(3-2*t);return a[1]+(b[1]-a[1])*Math.max(0,Math.min(1,s))}}return kn[kn.length-1][1]}
function piatto(kn){return kn.every(function(q){return Math.abs(q[1]-kn[0][1])<.01})}
function mm(q){return .7+q*8}
function contorno(s,v,kn,min){var tot=0,c=0,o='';s.tratti.forEach(function(t){tot+=t.pt.length});s.tratti.forEach(function(t){var a=[],b=[],n=t.pt.length;for(var i=0;i<n;i++){var p=t.pt[i],q=t.pt[Math.min(n-1,i+1)],r=t.pt[Math.max(0,i-1)],dx=q[0]-r[0],dy=q[1]-r[1],d=Math.hypot(dx,dy)||1,w=Math.max(min||.5,mm(valore(kn,(c+i)/tot))*v.k/2);a.push((v.ox+v.k*p[0]-dy/d*w).toFixed(1)+' '+(v.oy-v.k*p[1]-dx/d*w).toFixed(1));b.push((v.ox+v.k*p[0]+dy/d*w).toFixed(1)+' '+(v.oy-v.k*p[1]+dx/d*w).toFixed(1))}c+=n;o+='M'+a.join('L')+'L'+b.reverse().join('L')+'Z'});return o}
function pesoCopia(i,s,q,n){var d=Math.abs(i-s);return q===0?1:q===1?(d%2?0:1):q===2?[1,.6,.25][d]||0:d?0:1}
// il foglio: base 380 x 537. Ogni copia nasce sulla linea, le teste non si toccano, gli steli si adattano
function campo(st){var W=380,H=537,m=st.m,n=st.n,hh=0,i;if(!m.length)return {k:1,f:[]};
var ex0=espandi(m,'mio',0);while(hh<ex0.length&&ex0[hh].t==='linea')hh++;var libero=!hh||hh===ex0.length;
var f=[];for(i=0;i<n;i++){var r=caso('p'+st.seme+'-'+i),ex=espandi(m,'c'+st.seme+'-'+i,st.va),spec=st.va>.05&&r()<.5,dir=st.dir;
if(spec){ex.forEach(function(x){if(x.g)x.g*=-1;if(x.a)x.a*=-1});dir=180-dir}dir+=(r()-.5)*30*st.va;
var alt=1+(r()-.5)*.9*st.va;if(hh)for(var j=0;j<hh;j++)ex[j].l*=alt;
var s=cammina(ex,0,0,dir),t=capo(s,hh-1),q={tratti:[],punti:s.punti};if(!hh)t=[0,0];
s.tratti.forEach(function(z){var a=[];z.pt.forEach(function(p,j){if(z.di[j]>=hh)a.push(p)});if(a.length)q.tratti.push({pt:a})});
var b=q.tratti.length||q.punti.length?riquadro(q):[t[0]-4,t[1]-4,t[0]+4,t[1]+4];
f.push({i:i,ex:ex,dir:dir,p:Math.max(.03,Math.min(.97,(i+.5)/n+(n>1?(r()-.5)*.7/n*st.va:0))),cx:(b[0]+b[2])/2,cy:(b[1]+b[3])/2,rr:Math.max(b[2]-b[0],b[3]-b[1])/2,b:riquadro(s)})}
var al=0,la=0,rm=0;f.forEach(function(o){al=Math.max(al,o.b[3]-Math.min(0,o.b[1]));la=Math.max(la,o.b[2]-o.b[0]);rm+=o.rr/n});
var k=Math.min(1.25,H*.74/Math.max(60,al),W*(libero?.5:.8)/Math.max(30,la),Math.sqrt(W*H*.34/(n*Math.PI))/Math.max(4,rm));
f.forEach(function(o){var u=st.off[o.i]||[0,0];o.x0=st.a+(st.b-st.a)*o.p;o.r=Math.max(5,o.rr*k);o.x=o.nx=o.x0+o.cx*k;o.y=o.ny=st.y0+o.cy*k;o.x+=u[0]*k0(st);o.y+=u[1]*k0(st)});
if(!libero)largo(f,6,st.y0+6,W-6,H-6,st.f0,60);
f.forEach(function(o){var dx=(o.x-o.nx)/k,dy=(o.y-o.ny)/k;var e=hh?piega(o.ex,hh,o.dir,dx,dy):o.ex;o.s=cammina(e,hh?0:dx,hh?0:dy,o.dir)});
return {k:k,f:f}}
function k0(){return 1}
