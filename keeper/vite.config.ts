import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vitest/config'

// Relative base + hash routes: the build runs from any folder on any static host.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    ...(mode === 'preview'
      ? [viteSingleFile(), { name: 'no-external-links', transformIndexHtml: (html: string) => html.replace(/^.*(rel="(icon|apple-touch-icon|manifest)"|apple-mobile-web-app).*\n/gm, '') }]
      : []),
  ],
  resolve: { alias: { '@domain': new URL('./supabase/functions/_shared/domain', import.meta.url).pathname } },
  build: { outDir: mode === 'preview' ? 'dist-preview' : 'dist', chunkSizeWarningLimit: 900 },
  test: { include: ['src/**/*.test.ts'] },
}))
