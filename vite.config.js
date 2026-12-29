import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { INDUSTRIES } from './server/industries.js';

// Ship only the first row of curated headliners, so Home can render it before the first API call.
const profiles = JSON.parse(readFileSync(new URL('./server/profiles.json', import.meta.url), 'utf8'));
const headliners = Object.fromEntries(Object.entries(INDUSTRIES).map(([id, industry]) => {
  const pinned = industry.pinned || [];
  const stars = new Map(industry.stars.map(([name, title]) => [title, name]));
  const titles = [...new Set([...pinned, ...stars.keys()])].slice(0, 8);
  return [id, titles.map((title) => ({
    id: title, name: stars.get(title) || title.replaceAll('_', ' '),
    image: profiles[`${industry.lang}|${title}`]?.image || null,
  }))];
}));

const api = `http://localhost:${process.env.API_PORT || 5050}`; // dev.js picks the port

export default defineConfig({
  plugins: [react()],
  define: { __HOME_HEADLINERS__: JSON.stringify(headliners) },
  server: { port: 5280, proxy: { '/api': { target: api, changeOrigin: true }, '/uploads': { target: api, changeOrigin: true }, '/s/': { target: api } } },
});
