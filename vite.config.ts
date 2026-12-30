/// <reference types="vitest/config" />
import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('cisa-kev.json')) return 'cisa-kev'
          if (id.includes('@xyflow/react')) return 'xyflow'
          if (id.includes('recharts')) return 'recharts'
          if (id.includes('@huggingface/transformers')) return 'transformers'
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/engine/__tests__/**/*.test.ts'],
    coverage: {
      include: ['src/engine/**/*.ts'],
      exclude: ['src/engine/__tests__/**'],
    },
  },
}))
