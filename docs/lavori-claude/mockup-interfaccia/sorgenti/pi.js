const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();let n=0;
const go=async(f,w,h,fn)=>{const p=await b.newPage({viewport:{width:w,height:h}});p.on('pageerror',e=>console.log(f,'ERR',e.stack.slice(0,300)));p.on('console',m=>m.type()=='error'&&!m.text().includes('{{')&&!/HOLE vuoto:? *$/.test(m.text())&&console.log(f,m.text()));await p.goto('file://'+process.cwd()+'/prev/'+f+'.dc.html');await p.waitForTimeout(200);
const drag=async(a,b,c,d,n=10)=>{await p.mouse.move(a,b);await p.mouse.down();for(let i=1;i<=n;i++)await p.mouse.move(a+(c-a)*i/n,b+(d-b)*i/n);await p.mouse.up();await p.waitForTimeout(60)};
const mano=async(fn,k=70)=>{await p.mouse.move(...fn(0));await p.mouse.down();for(let i=1;i<=k;i++)await p.mouse.move(...fn(i/k));await p.mouse.up();await p.waitForTimeout(80)};
const foto=async(t)=>{await p.screenshot({path:'png/i_'+t+'.png'})};await fn(p,drag,mano,foto);await p.close()};
const M=412,N=915,tab=(p,t)=>p.click(`button:has-text("${t}")`);
await go('Insieme',M,N,async(p,d,m,f)=>{
 await m(u=>u<.35?[200+60*Math.sin(u*9),740-u*700]:u<.72?[205-60*Math.sin((u-.35)/.37*6.28)+(u-.35)*30,430+55*Math.cos((u-.35)/.37*6.28)+0]:[216+(u-.72)*120,485-(u-.72)*900]);await f('1');
 await p.mouse.click(218,560);await p.waitForTimeout(60);await f('2');
 // aggiungi secondo tratto lontano
 await m(u=>[90+90*u,200-40*Math.sin(u*3.1)],30);await f('3');
 await p.click('[aria-label=Annulla]');
 const g=await p.$$('svg[role=img] g');await p.evaluate(()=>0);
 await p.click('[aria-label="Apri la partitura"]');await p.waitForTimeout(50);await f('4');
 await d(60,684,75,640);await f('5');
 await p.click('[aria-label="Più volte"]').catch(e=>console.log('volte',String(e).slice(0,80)));
 await tab(p,'spessore');await d(200,800,200,640);await d(300,800,300,850);await p.click('[aria-label=Spigolo]');await f('6');
 await tab(p,'Foglio');await p.waitForTimeout(60);await f('7');
 await d(200,700,200,650);await p.click('[aria-label="Chiudi la partitura"]');await p.waitForTimeout(60);await f('8')});
await go('Insieme3',M,N,async(p,d,m,f)=>{await d(162,345,90,250);await f('9');await p.click('text=solo questo');await d(240,330,330,200);await p.click('[aria-label="Uno in più"]');await f('10');await d(70,612,130,612);await p.click('[aria-label=Rimescola]');await f('11');await p.click('text=Segno');await p.waitForTimeout(60);await f('12')});
await go('Insieme2',M,N,async(p,d,m,f)=>{await d(214,650,240,600);await f('13');await p.click('[aria-label="Chiudi la partitura"]');await p.waitForTimeout(60);await f('14');await p.click('text=A caso');await p.click('text=Più volte');await f('15')});
await go('Insieme4',1440,900,async(p,d,m,f)=>{await d(557,237,640,200);await f('16');await p.click('[aria-label="Segno nuovo"]');await p.waitForTimeout(50);await f('17');await m(u=>[400+260*u,460-300*u+60*Math.sin(u*12)]);await f('18')});
await b.close()})()
