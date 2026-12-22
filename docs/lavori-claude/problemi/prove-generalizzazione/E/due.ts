import { DISEGNI } from '@/composition/disegni';import { grammatica as G } from '@/core';import { fingerprint } from '@/../tests/helpers/fingerprint';
for(const d of DISEGNI)console.log(d.id,fingerprint(G.valuta(d.libreria,d.radice,{seme:'a'}).strokes));
const lib:any={L:{tipo:'linea',nome:'L',forma:{punti:[{x:0,y:0},{x:20,y:0}]}},O:{tipo:'oggetto',nome:'O',parti:[{id:'a',oggetto:'L',ritocchi:{'lungo/width/scala':2}}],regole:[]}};
const s=G.valuta(lib,'O',{seme:'a'});console.log('ritocco solo della scala dello spessore:',JSON.stringify(s.strokes[0].envelopes??null)?.slice(0,120));
