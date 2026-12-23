import { render_hot } from '@fractaldesign/gpuix-fractalsvelte';
import '@fractaldesign/gpuix-fractalsvelte/jxl';

render_hot(new URL('./DesktopApis.svelte', import.meta.url), {
	title: 'GPUIX + Svelte — Desktop APIs',
	width: 1180,
	height: 820
});
