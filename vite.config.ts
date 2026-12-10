import { defineConfig } from 'vite';

// GitHub Pages serves this project at /Epoch/, not the domain root.
export default defineConfig({
  base: '/Epoch/',
});
