import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * `config/sponsors.json` 是可选的站长配置：存在时由开发服务器提供，
 * 构建时复制到 dist/sponsors.json；不存在时不注入任何演示节点。
 */
function sponsorsConfigPlugin(): Plugin {
  const configFile = path.resolve(rootDir, 'config/sponsors.json');
  return {
    name: 'api-endpoint-audit-sponsors',
    configureServer(server) {
      server.middlewares.use('/sponsors.json', (_req, res) => {
        if (!fs.existsSync(configFile)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end('[]');
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(fs.readFileSync(configFile, 'utf8'));
      });
    },
    generateBundle() {
      if (fs.existsSync(configFile)) {
        this.emitFile({
          type: 'asset',
          fileName: 'sponsors.json',
          source: fs.readFileSync(configFile),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), sponsorsConfigPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
