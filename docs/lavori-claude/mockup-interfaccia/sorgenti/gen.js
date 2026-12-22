const fs=require('fs'),path=require('path');const M=fs.readFileSync(__dirname+'/motore.js','utf8').trim();
const OUT=__dirname+'/../project/';fs.mkdirSync(OUT,{recursive:true});
const boards={};
const F="font-family:Archivo,'Helvetica Neue',Arial,sans-serif";
function art(file,title,w,h,body,js,inter=true,bg='#fff',fg='#111214'){
 fs.writeFileSync(OUT+file+'.dc.html',`<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600&display=swap">
<style>
body{margin:0}
a{color:inherit;text-decoration:none}a:hover{color:inherit}
button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer}
button:focus-visible,a:focus-visible{outline:3px solid #7A86FF;outline-offset:2px}
</style>
</helmet>
<div style="position: relative; width: ${w}px; height: ${h}px; overflow: hidden; background: ${bg}; color: ${fg}; ${F}; font-size: 15px; line-height: 1.25; user-select: none; -webkit-user-select: none">
${body.trim()}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
${M}
${js.trim()}
</script>
</body>
</html>
`);boards[file]={title,w,h,inter}}
const ic=(d,s=24,w=1.8)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;
const I={undo:'M9 6 4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3',dado:'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01',penna:'M4 20c5-1 13-9 15-14 .4-1.200-.8-2.400-2-2C12 6 5 14 4 20Zm0 0 6-6',foglio:'M6 3h12v18H6z',avanti:'M5 12h14M13 6l6 6-6 6',lucc:'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',aperto:'M7 11V8a5 5 0 0 1 9.500-2M5 11h14v9H5z',piu:'M12 5v14M5 12h14',meno:'M5 12h14'};
module.exports={art,ic,I,F,boards,OUT,fs};
