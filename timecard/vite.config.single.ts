import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const root = path.dirname(fileURLToPath(import.meta.url));
const logo = `data:image/png;base64,${fs.readFileSync(path.join(root, 'public/logo.png')).toString('base64')}`;
const favicon = `data:image/svg+xml,${encodeURIComponent(fs.readFileSync(path.join(root, 'public/favicon.svg'), 'utf8'))}`;

/** One HTML file: script, styles, favicon, and the pharmacy logo are all inside it. */
export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [
    {
      name: 'inline-brand-assets',
      enforce: 'pre',
      transform(code) {
        if (!code.includes('logo.png')) return null;
        return code.replaceAll('logo.png', logo);
      },
      transformIndexHtml(html) {
        return html.replaceAll('./favicon.svg', favicon);
      },
    },
    viteSingleFile({ outputFileName: 'pageland-time-card.html' }),
  ],
  build: {
    outDir: 'dist-single',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: path.resolve(root, 'app.html'),
    },
  },
});
