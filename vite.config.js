import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves this project from https://<user>.github.io/project-signal-motion/
// so production assets need that base path. Local dev keeps serving from "/".
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/project-signal-motion/' : '/',
  plugins: [react()],
  server: { port: 5188, strictPort: true },
}));
