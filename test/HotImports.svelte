<script module>
	export * from './HotStar.svelte';
	export { default as Named } from './HotNamed.svelte';
</script>

<script lang="ts">
	import type { AnyComponent } from '@fractaldesign/gpuix-fractalsvelte';
	import Static from './HotChild.svelte';
	import './HotSideEffect.svelte';
	import '/abs/HotAbsolute.svelte';
	import 'file:///abs/HotFile.svelte';
	import './ModuleStore.svelte.ts';
	import Shipped from '@fractaldesign/gpuix-fractalsvelte/components/Scroller.svelte';

	const sample = "import Doc from './HotString.svelte'";
	const path = './HotPath.svelte';

	let loaded = $state<AnyComponent | null>(null);
	const lazy = async () => {
		// The compiler keeps a comment in a function body: import Commented from './HotComment.svelte';
		loaded = (await import('./HotLazy.svelte')).default;
	};
</script>

<div>{typeof Static === 'function' ? 'static' : ''}{loaded ? 'lazy' : ''}{typeof lazy === 'function' ? '' : ''}{sample ? '' : ''}{path ? '' : ''}{typeof Shipped === 'function' ? '' : ''}</div>
