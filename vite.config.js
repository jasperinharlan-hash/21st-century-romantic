import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [{
    name: 'cinema-shell',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const read = (file) => readFileSync(resolve(__dirname, 'src', file), 'utf8');
        return html.replace('<!-- cinema-shell -->', () =>
          `<style>${read('styles/critical-shell.css')}</style>\n  <script>${read('boot.js')}</script>`);
      },
    },
  }, {
    name: 'cinema-preload-head',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const preloads = [];
        const stripped = html.replace(
          /[ \t]*<link\b[^>]*\brel=(?:"modulepreload"|'modulepreload'|modulepreload)[^>]*>[ \t]*\r?\n?/gi,
          (match) => {
            preloads.push(match.trim());
            return '';
          },
        );
        if (preloads.length === 0) return html;
        const block = preloads.map((tag) => `  ${tag}`).join('\n');
        const viewportRe = /(<meta\b[^>]*\bname=(?:"viewport"|'viewport'|viewport)[^>]*>)/i;
        if (viewportRe.test(stripped)) {
          return stripped.replace(viewportRe, (_, meta) => `${meta}\n${block}`);
        }
        return stripped.replace(/(<head\b[^>]*>)/i, (_, head) => `${head}\n${block}`);
      },
    },
  }],
  root: 'src',
  base: './',
  publicDir: '../assets-static',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2020',
    chunkSizeWarningLimit: 750,
    rolldownOptions: {
      input: {
        main: resolve(__dirname, 'src/index.html'),
      },
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'three-vendor',
              test: /[\\/]node_modules[\\/]three[\\/]/,
              priority: 20,
            },
            {
              name: 'cinema-core',
              test: /[\\/]src[\\/](scene|lib|data)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
