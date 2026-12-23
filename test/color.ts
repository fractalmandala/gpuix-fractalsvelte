/**
 * Fractalstyler 2.2.1 spells its palette in `oklch()` with `calc()` inside, plus relative
 * `oklch(from …)` and `color-mix()` for the fancier classes. GPUI paints a plain `oklch()`
 * but everything else black, so `normalize_color` reduces them to hex/rgba before they reach
 * the window. This checks that reduction on its own, and that the real stylesheet resolves
 * to colours a window can paint.
 */

import { normalize_color } from '../src/color.ts';
import { use_palette } from '@fractaldesign/gpuix-fractalsvelte';
import { mount_headless, find_test_id, settle, check, finish } from '@fractaldesign/gpuix-fractalsvelte/test';

// --- the reduction, on its own ----------------------------------------------
check('plain oklch becomes hex', normalize_color('oklch(0.6 0.25 20)'), '#f1003b');
check('calc() inside oklch is evaluated', normalize_color('oklch(0.995 calc(0.012 * 0.3) 40)'), '#fffdfc');
check('an oklch channel holding a var-less number works', normalize_color('oklch(0.2 0.012 40)'), '#1b1412');
check('alpha survives as rgba()', normalize_color('oklch(1 0 0 / 0.5)'), 'rgba(255, 255, 255, 0.5)');
check('hsl becomes hex', normalize_color('hsl(240 100% 50%)'), '#0000ff');
check('relative oklch(from …) picks dark on a light fill', normalize_color('oklch(from oklch(0.65 0.2 138) clamp(0.2, (0.62 - l) * 1000, 1) 0 0)'), '#161616');
check('and white on a dark fill', normalize_color('oklch(from oklch(0.5 0.25 25) clamp(0.2, (0.62 - l) * 1000, 1) 0 0)'), '#ffffff');
check('color-mix in oklab interpolates', normalize_color('color-mix(in oklab, oklch(1 0 0) 0.6, transparent)'), 'rgba(128, 128, 128, 0.6)');
check('hex passes through', normalize_color('#ff0000'), '#ff0000');
check('so does rgb()', normalize_color('rgb(0 255 0)'), 'rgb(0 255 0)');
check('and a keyword', normalize_color('transparent'), 'transparent');
check('and a gradient', normalize_color('linear-gradient(red, blue)'), 'linear-gradient(red, blue)');

// --- what the real stylesheet makes of it ------------------------------------
// The import is what the starter's own `import './styles/index.css'` does in an app.
await import('../starter/styles/index.css');

use_palette('light');
const Color = (await import('./Color.svelte')).default;
mount_headless(Color, { width: 400, height: 300 });

const color_of = (id: string, key: string) => find_test_id(id)?.style?.[key as never] as string | null | undefined;

check('a token with calc() resolves to a hex, not a var() or oklch()', color_of('bg', 'backgroundColor'), '#fffdfc');
check('text colour resolves to hex', color_of('text', 'color'), '#16100e');
check('the theme colour resolves to hex', color_of('themed', 'backgroundColor'), '#dc4400');
check('the danger colour resolves to hex', color_of('danger', 'color'), '#b71824');

use_palette('dark');
settle();
check('a palette switch restyles to the dark hex', color_of('bg', 'backgroundColor'), '#0f0907');

finish('color', 17);
