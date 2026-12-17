/**
 * Pagina delle versioni: una barra sottile in alto per passare da una
 * versione all'altra (anche con #foglio, #nodi, …) e sotto la versione scelta.
 */
import { VERSIONI } from './elenco';

const app = document.getElementById('app')!;
app.style.cssText = 'height:100vh;display:flex;flex-direction:column;margin:0';
document.body.style.margin = '0';

const barra = document.createElement('nav');
barra.setAttribute('aria-label', 'Versioni');
barra.style.cssText =
  'display:flex;gap:2px;align-items:center;padding:0 10px;height:30px;flex:none;background:#111214;color:#fff;font:12px system-ui,sans-serif;z-index:1000';
const titolo = document.createElement('span');
titolo.textContent = 'hand · versioni';
titolo.style.cssText = 'opacity:.6;margin-right:12px';
barra.append(titolo);
const bottoni = new Map<string, HTMLButtonElement>();
for (const v of VERSIONI) {
  const b = document.createElement('button');
  b.textContent = v.nome;
  b.title = v.idea;
  b.dataset.versione = v.id;
  b.style.cssText = 'all:unset;cursor:pointer;padding:5px 12px;border-radius:4px';
  b.addEventListener('click', () => {
    location.hash = v.id;
  });
  bottoni.set(v.id, b);
  barra.append(b);
}
const scena = document.createElement('div');
scena.style.cssText = 'flex:1;min-height:0;position:relative;display:flex;flex-direction:column';
app.replaceChildren(barra, scena);

let smonta: (() => void) | null = null;
let giro = 0;
async function vai(): Promise<void> {
  const id = location.hash.slice(1) || VERSIONI[0].id;
  const v = VERSIONI.find((x) => x.id === id) ?? VERSIONI[0];
  const mio = ++giro;
  for (const [k, b] of bottoni) {
    b.style.background = k === v.id ? '#fff' : 'transparent';
    b.style.color = k === v.id ? '#111214' : '#fff';
  }
  smonta?.();
  smonta = null;
  const posto = document.createElement('div');
  posto.style.cssText = 'flex:1;min-height:0;position:relative;display:flex;flex-direction:column';
  scena.replaceChildren(posto);
  const { monta } = await v.carica();
  if (mio !== giro) return;
  smonta = monta(posto);
  document.title = `hand · ${v.nome}`;
}
window.addEventListener('hashchange', () => void vai());
void vai();
