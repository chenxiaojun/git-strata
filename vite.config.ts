import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  root: 'src/web',
  plugins: [vue(), viteSingleFile({ outputFileName: 'template.html' })],
  build: { modulePreload: false, outDir: '../../dist/web', emptyOutDir: false }
})
