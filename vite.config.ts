import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(() => {
  const singleFile = process.env.SINGLEFILE === '1';
  return {
    plugins: singleFile ? [viteSingleFile()] : [],
    build: {
      target: 'es2022',
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: !singleFile,
    },
  };
});
