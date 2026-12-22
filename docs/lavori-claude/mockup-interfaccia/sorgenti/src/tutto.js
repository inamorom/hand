const g=require('./gen');['a','b','c','d','insieme'].forEach(x=>{try{require('./'+x)}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;console.log('manca',x)}});
g.fs.writeFileSync(__dirname+'/../boards.json',JSON.stringify(g.boards));console.log(Object.keys(g.boards).join(' '));
