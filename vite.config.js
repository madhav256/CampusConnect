import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const portfolioSdk = fileURLToPath(new URL('./src/portfolio/localSdk.js', import.meta.url))
const portfolioCampuses = fileURLToPath(new URL('./src/portfolio/campuses.js', import.meta.url))

export default defineConfig(({ mode }) => {
  const portfolio = mode === 'portfolio'
  return {
    plugins: [react(), tailwindcss(), ...(portfolio ? [{
      name: 'portfolio-no-cloud',
      transformIndexHtml(html) { return html.replace(/\s*<link[^>]+(?:fonts\.googleapis\.com|fonts\.gstatic\.com)[^>]*>/g, '') },
      generateBundle(_options, bundle) {
        for (const entry of Object.values(bundle)) {
          if (entry.type === 'chunk' && Object.keys(entry.modules).some(id => /[/\\]node_modules[/\\](?:@firebase|firebase)[/\\]/.test(id))) {
            this.error('Portfolio build must not contain the Firebase client SDK.')
          }
        }
      },
    }] : [])],
    ...(portfolio ? {
      base: './',
      envPrefix: [],
      resolve: { alias: [
        ...['app', 'auth', 'firestore', 'functions'].map(name => ({ find: 'firebase/' + name, replacement: portfolioSdk })),
        // Static campus labels in cards, profiles and hero components also use the fictional registry.
        { find: /^(?:\.\.\/)+data\/campuses(?:\.js)?$/, replacement: portfolioCampuses },
      ] },
      build: { outDir: 'dist-portfolio' },
    } : {}),
  }
})
