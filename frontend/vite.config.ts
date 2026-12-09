import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { resolve } from 'path';

// mode "demo": gera um único HTML autossuficiente (pré-visualização) com o motor demonstrativo no navegador.
// mode "demo-web": mesmo motor demonstrativo, mas em build multi-arquivo normal (para hospedar na Vercel etc.).
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo' || mode === 'demo-web';
  return {
  plugins: [react(), tailwindcss(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  resolve: { alias: { '@shared': resolve(__dirname, '../backend/src/shared') } },
  define: { __DEMO__: JSON.stringify(demo) },
  build: { outDir: mode === 'demo' ? 'dist-preview' : 'dist', chunkSizeWarningLimit: 3000 },
  server: { port: 5173, host: true, proxy: { '/api': { target: process.env.VITE_PROXY_TARGET || 'http://localhost:3333', changeOrigin: true } }, fs: { allow: ['..'] } },
  };
});
