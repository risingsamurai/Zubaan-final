import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';

// On-device hand and face tracking (Sign Speak, Head Control): MediaPipe's wasm runtime is served from node_modules at
// /mediapipe-wasm/ in dev and copied into the build, so nothing is fetched from a CDN at run time. The model files live
// in public/models/. The camera frames never leave the browser.
function mediapipeWasm(): Plugin {
  const candidates = [
    path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm'),
    path.resolve(__dirname, '../node_modules/@mediapipe/tasks-vision/wasm'),
  ];
  const dir = () => candidates.find((d) => fs.existsSync(d)) || candidates[0];
  const type = (f: string) => (f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
  return {
    name: 'zubaan-mediapipe-wasm',
    configureServer(server) {
      server.middlewares.use('/mediapipe-wasm', (req, res, next) => {
        const name = decodeURIComponent(String(req.url || '').split('?')[0]).replace(/^\/+/, '');
        if (!/^[\w.-]+$/.test(name)) return next();
        const file = path.join(dir(), name);
        if (!fs.existsSync(file)) return next();
        res.setHeader('Content-Type', type(name));
        res.setHeader('Cache-Control', 'public, max-age=86400');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      const d = dir();
      if (!fs.existsSync(d)) return;
      for (const name of fs.readdirSync(d)) {
        if (!/\.(js|wasm)$/.test(name)) continue;
        this.emitFile({ type: 'asset', fileName: `mediapipe-wasm/${name}`, source: fs.readFileSync(path.join(d, name)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), mediapipeWasm()],
  resolve: {
    alias: {
      '@zubaan/shared': path.resolve(__dirname, '../shared/dist/index.js'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
