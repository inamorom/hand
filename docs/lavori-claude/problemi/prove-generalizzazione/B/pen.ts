import { SCENE_POPULATION_PRESETS as PR, cloneScenePopulationSpec as cl, solveScenePopulation as so, toCompositionScene } from '../../pr17/src/core/scenePopulation';
import { renderCompositionSvg } from '../../pr17/src/compositore/canvasView';
import { createHash } from 'node:crypto';
const h = (s: string) => createHash('md5').update(s).digest('hex').slice(0, 10);
for (const k of ['tre-specie-terreno', 'due-fasce-radici']) {
  for (const pen of ['s1-fineliner-308', 's-gesso-pastel', 's2-pocket-brush']) {
    const s = cl((PR as any)[k]); s.penId = pen as any; const sol = so(s);
    const svg = renderCompositionSvg(sol, { monochromeBlack: true, includeBackground: true, includeMargins: false });
    const scene = toCompositionScene(sol) as any; const pens = new Set(JSON.stringify(scene).match(/"penId":"[^"]+"/g));
    console.log(k, pen, 'svg', h(svg), 'stroke-width:', [...new Set(svg.match(/stroke-width="[^"]+"/g))].join(' '), '| toCompositionScene penne:', [...pens].join());
  }
}
// duplicato di un'area con campi legati alle aree
const s = cl((PR as any)['tre-specie-terreno']); const z = s.zones.find(z => z.id === 'zone-ceppo-radice')!;
s.zones.push({ ...structuredClone(z), id: 'zone-9' }); s.solver.iterations = 0;
for (const zid of [z.id, 'zone-9']) console.log(zid, so(s).elements.filter(e => e.instanceId.startsWith(zid)).map(e => `${e.archetypeId} scala ${e.scale.toFixed(2)} ansa ${(e as any).loopCount ?? ''} asp ${e.aspectRatio.toFixed(2)}`).join(' | '));
