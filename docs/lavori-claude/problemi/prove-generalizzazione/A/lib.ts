export * from '../../pr17/src/core/scenePopulation';
import * as P from '../../pr17/src/core/scenePopulation';
export const KINDS = Object.keys(P.BUILTIN_ARCHETYPES);
export const hash = (s: any) => { const t = JSON.stringify(s, (k, v) => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(16); };
export const geo = (sol: any) => sol.elements.map((e: any) => e.parts.map((p: any) => p.spines));
export const body = (sol: any) => sol.elements.map((e: any) => e.parts.filter((p: any) => p.role !== 'connector').map((p: any) => p.spines));
export const conn = (sol: any) => sol.elements.map((e: any) => e.parts.filter((p: any) => p.role === 'connector').map((p: any) => p.spines));
export function blank(extra: any = {}) { const s: any = P.createBlankSceneSpec({ format: 'a3' }); Object.assign(s, extra); return s; }
export function zone(shape: any, n: number, x: any = {}) { return { ...P.createDefaultSpawnZone(shape, 0), id: 'z', count: n, ...x }; }
export function single(id: string, over: any = {}, anchor = { x: .5, y: .3 }, head = { x: .5, y: .5 }) {
  const r = P.addSingleObjectToSpec(blank(), id, anchor, head, { zoneId: 'z' });
  if (Object.keys(over).length) r.spec.manualOverrides['z:0'] = { instanceId: 'z:0', ...over };
  return r.spec; }
export const maxd = (a: any, b: any) => { const f = (x: any): number[] => { const o: number[] = []; JSON.stringify(x, (k, v) => { if (typeof v === 'number') o.push(v); return v; }); return o; }; const A = f(a), B = f(b); if (A.length !== B.length) return `struttura ${A.length}/${B.length} numeri`; let m = 0; for (let i = 0; i < A.length; i++) m = Math.max(m, Math.abs(A[i] - B[i])); return m.toFixed(3) + ' mm'; };
