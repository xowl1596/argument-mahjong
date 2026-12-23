import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// 결과물은 docs/index.html 파일 하나다. 서버 없이 더블클릭해도 열리고, GitHub Pages가 이 폴더를 그대로 보여 준다.
export default defineConfig({
  base: './',
  build: { outDir: 'docs' },
  plugins: [react(), viteSingleFile()],
})
