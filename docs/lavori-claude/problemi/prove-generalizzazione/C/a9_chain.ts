import {valuta,maxKink} from './lib';
import {DERIVATIVE_CHAIN_PRESETS} from '@core/spineChains';
const g=(p:any)=>valuta({F:{tipo:'linea',nome:'F',forma:{famiglia:'derivative-graph-chain',parametri:p}}} as any,'F');
const b=g({});const links=JSON.parse(JSON.stringify(Object.values(DERIVATIVE_CHAIN_PRESETS)[0].params.links));links[0].lengthMm*=2;
console.log('registrata: segmenti',b.strokes[0].spine.length,'prob',b.problemi.length,'kink',maxKink(b.strokes[0].spine).toFixed(1),'| links propri cambiano?',JSON.stringify(g({links}).strokes[0].spine)!==JSON.stringify(b.strokes[0].spine),'prob',g({links}).problemi.length,'| preset cambiano?',Object.keys(DERIVATIVE_CHAIN_PRESETS).map(k=>k+':'+(JSON.stringify(g({preset:k}).strokes[0].spine)!==JSON.stringify(b.strokes[0].spine))).join(' '));
