// Da una traccia sulla foto a "linea piegata": lunghezza, gradi, grafico della piega.
import { readFileSync, writeFileSync } from 'node:fs';
import { formaDaPunti, lunghezze, piega } from '/home/user/hand/src/prove/grammatica/forma';
const S = '/tmp/claude-0/-home-user/85cf5ed5-db30-5073-b738-5f3ee9235fd9/scratchpad/rico/';
const tracce = JSON.parse(readFileSync(S + 'tracce.json', 'utf8')) as Record<string, number[][]>;
const PX0 = Number(process.argv[2] ?? 10);
const N = Number(process.argv[3] ?? 8);
const fuori: Record<string, unknown> = {};
for (const [nome, t] of Object.entries(tracce)) {
  const PX = nome.startsWith('P_') ? 7.2 : PX0;
  const p = formaDaPunti(t.map(([x, y]) => ({ x: x / PX, y: -y / PX })));
  const s = lunghezze(p);
  const L = s[s.length - 1];
  // direzione srotolata
  const th: number[] = [];
  let prec = 0;
  for (let i = 0; i < p.length - 1; i++) {
    let a = Math.atan2(p[i + 1].y - p[i].y, p[i + 1].x - p[i].x);
    if (i > 0) { while (a - prec > Math.PI) a -= 2 * Math.PI; while (a - prec < -Math.PI) a += 2 * Math.PI; }
    th.push(a); prec = a;
  }
  const at = (u: number) => { const d = u * L; let i = 0; while (i < th.length - 1 && s[i + 1] < d) i++; return th[i]; };
  const fin = Math.min(0.06, 2 / L);
  const a0 = at(fin), a1 = at(1 - fin);
  const tot = ((a1 - a0) * 180) / Math.PI;
  // curvatura media in N fasce, in gradi per mm
  const g: Array<[number, number]> = [];
  for (let k = 0; k < N; k++) {
    const u0 = k / N, u1 = (k + 1) / N;
    const d = ((at(Math.min(1 - 1e-6, u1)) - at(u0)) * 180) / Math.PI / (L / N);
    g.push([+((u0 + u1) / 2).toFixed(3), +d.toFixed(2)]);
  }
  const segno = tot < 0 ? -1 : 1;
  const grafico = g.map(([u, v]) => [u, +(v * segno).toFixed(2)] as [number, number]);
  const nd = Math.ceil(L / 0.4) + 1;
  const dritta = Array.from({ length: nd }, (_, i) => ({ x: (L * i) / (nd - 1), y: 0 }));
  const totG = grafico.reduce((m, [, v]) => m + Math.abs(v) * (L / N), 0) * segno;
  const r0 = piega(dritta, totG, grafico);
  const c = Math.cos(a0), z = Math.sin(a0);
  const r = r0.map((q) => ({ x: q.x * c - q.y * z, y: q.x * z + q.y * c }));
  let scarto = 0;
  for (let i = 0; i < p.length; i += 5) { const j = Math.min(r.length - 1, Math.round((i / (p.length - 1)) * (r.length - 1))); scarto = Math.max(scarto, Math.hypot(p[i].x - r[j].x, p[i].y - r[j].y)); }
  console.log(`${nome}: L=${L.toFixed(1)} mm, gira ${totG.toFixed(0)}° (capi ${((a0 * 180) / Math.PI).toFixed(0)}° → ${((a1 * 180) / Math.PI).toFixed(0)}°), scarto ${scarto.toFixed(1)} mm`);
  console.log('   lungo:', JSON.stringify(grafico));
  fuori[nome] = { L, gradi: totG, lungo: grafico, inizio: (a0 * 180) / Math.PI, fine: (a1 * 180) / Math.PI, da: t[0], ricostruita: r.map((q) => [t[0][0] + q.x * PX, t[0][1] - q.y * PX]), traccia: p.map((q) => [t[0][0] + q.x * PX, t[0][1] - q.y * PX]) };
}
writeFileSync(S + 'misure.json', JSON.stringify(fuori));
