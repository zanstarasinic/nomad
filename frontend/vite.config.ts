import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// App version from package.json plus the git commit it was built from (shown in the sidebar).
const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string
let commit = process.env.APP_COMMIT ?? ''
if (!commit) try { commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { /* not a git checkout */ }

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version), __APP_COMMIT__: JSON.stringify(commit) },
  server: { host: 'localhost', port: 5173, strictPort: true, proxy: { '/api': process.env.NOMAD_API ?? 'http://127.0.0.1:8000' } },
})
