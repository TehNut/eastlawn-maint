import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	// better-auth lists svelte as a peer, so it would be bundled with all of kysely and its unused
	// dialects. It's a runtime dependency, so load it from node_modules instead.
	ssr: { external: ['better-auth'] },
	server: { allowedHosts: ['komi.hippogriff-ide.ts.net'] }
});
