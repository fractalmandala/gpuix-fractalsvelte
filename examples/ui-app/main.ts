import { render_hot } from '@fractaldesign/gpuix-fractalsvelte';

render_hot(new URL('./App.svelte', import.meta.url), {
	title: 'Orbit',
	width: 1100,
	height: 720
});
