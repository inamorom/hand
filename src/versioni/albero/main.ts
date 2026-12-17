import type { Monta } from '../tipi';

export const monta: Monta = (radice) => {
  radice.textContent = 'In costruzione: albero';
  return () => {};
};
