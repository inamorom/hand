import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Le pagine: lo Studio (index.html), la prova (prove.html), lo Spine Lab (spine.html)
// e le versioni dell'interfaccia unica (versioni.html).
// Il file unico offline ne contiene una sola alla volta: ENTRY sceglie quale.
export default defineConfig(() => {
  const singleFile = process.env.SINGLEFILE === '1';
  const entry = process.env.ENTRY ?? 'index.html';
  return {
    plugins: singleFile ? [viteSingleFile()] : [],
    build: {
      target: 'es2022',
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: !singleFile,
      rollupOptions: {
        input: singleFile
          ? resolve(__dirname, entry)
          : {
              index: resolve(__dirname, 'index.html'),
              prove: resolve(__dirname, 'prove.html'),
              spine: resolve(__dirname, 'spine.html'),
              versioni: resolve(__dirname, 'versioni.html'),
            },
      },
    },
  };
});
