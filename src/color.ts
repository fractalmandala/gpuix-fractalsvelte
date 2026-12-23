/**
 * CSS Color 4/5 functions GPUI cannot paint. GPUI renders `#hex`, `rgb()`, `hsl()` and a plain
 * `oklch(L C H)` — but `calc()` inside a colour, the relative `oklch(from …)` syntax and
 * `color-mix()` all paint black. Fractalstyler 2.2.1 ships exactly those, so they are reduced to
 * hex or `rgba()` here, at the one point every colour passes through: `style.ts`'s `assign`.
 */

/** 0..255 channels and an alpha in 0..1. */
export interface RGBA {
	r: number;
	g: number;
	b: number;
	a: number;
}

// --- sRGB ↔ OKLab/OKLCH (Björn Ottosson's constants) ------------------------

const srgb_to_linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linear_to_srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** sRGB → OKLab, `[L, a, b]`; the input channels are 0..255. */
function rgb_to_oklab(c: RGBA): [number, number, number] {
	const r = srgb_to_linear(c.r / 255);
	const g = srgb_to_linear(c.g / 255);
	const b = srgb_to_linear(c.b / 255);
	const x = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
	const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
	const z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b;
	const l_ = Math.cbrt(0.8189330101 * x + 0.3618667424 * y - 0.1288597137 * z);
	const m_ = Math.cbrt(0.0329845436 * x + 0.9293118715 * y + 0.0361456387 * z);
	const s_ = Math.cbrt(0.0482003018 * x + 0.2643662691 * y + 0.633851707 * z);
	return [
		0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
		1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
		0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
	];
}

/** OKLab → sRGB, `[r, g, b]` in 0..255, clamped to gamut. */
function oklab_to_rgb(L: number, a: number, b: number): RGBA {
	const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
	const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
	const s_ = L - 0.0894841775 * a - 1.291485548 * b;
	const l = l_ ** 3;
	const m = m_ ** 3;
	const s = s_ ** 3;
	const x = 1.2270138511 * l - 0.5577999807 * m + 0.281256149 * s;
	const y = -0.0405801784 * l + 1.1122568696 * m - 0.0716766787 * s;
	const z = -0.0763812845 * l - 0.4214819784 * m + 1.5861632204 * s;
	const clamp = (v: number) => Math.max(0, Math.min(1, linear_to_srgb(v)));
	return { r: clamp(3.2404542 * x - 1.5371385 * y - 0.4985314 * z) * 255, g: clamp(-0.969266 * x + 1.8760108 * y + 0.041556 * z) * 255, b: clamp(0.0556434 * x - 0.2040259 * y + 1.0572252 * z) * 255, a: 1 };
}

function oklch_to_rgb(L: number, C: number, H: number, alpha: number): RGBA {
	const rad = (H * Math.PI) / 180;
	const out = oklab_to_rgb(L, C * Math.cos(rad), C * Math.sin(rad));
	out.a = alpha;
	return out;
}

/** hsl → sRGB, `h` in degrees, `s`/`l` in 0..1. */
function hsl_to_rgb(h: number, s: number, l: number): [number, number, number] {
	h = ((h % 360) + 360) % 360;
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;
	const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
	return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

// --- arithmetic inside a colour: calc()/clamp()/min()/max() and channel keys --

function eval_expr(expr: string, ch: Record<string, number>): number {
	const s = expr.trim();
	let i = 0;

	const skip = () => {
		while (i < s.length && /\s/.test(s[i])) i++;
	};

	const number = (): number => {
		const m = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)/.exec(s.slice(i));
		if (!m) throw new Error(`not a number: ${s.slice(i)}`);
		i += m[0].length;
		let v = parseFloat(m[0]);
		const unit = /^[a-z%]+/i.exec(s.slice(i));
		if (unit) {
			i += unit[0].length;
			if (unit[0] === '%') v /= 100;
			else if (unit[0] === 'turn') v *= 360;
			else if (unit[0] === 'grad') v *= 0.9;
			else if (unit[0] === 'rad') v = (v * 180) / Math.PI;
		}
		return v;
	};

	const primary = (): number => {
		skip();
		if (s[i] === '(') {
			i++;
			const v = additive();
			skip();
			if (s[i] === ')') i++;
			return v;
		}
		if (s[i] === '+') { i++; return number(); }
		if (s[i] === '-') { i++; return -number(); }
		if (/[a-z]/i.test(s[i] ?? '')) {
			const name = /^[a-z]+/i.exec(s.slice(i))![0];
			i += name.length;
			skip();
			if (s[i] === '(') {
				i++;
				const args: number[] = [];
				skip();
				while (s[i] !== ')') {
					args.push(additive());
					skip();
					if (s[i] === ',') { i++; skip(); }
				}
				i++;
				if (name === 'calc') return args[0];
				if (name === 'clamp') return Math.max(args[0], Math.min(args[1], args[2]));
				if (name === 'min') return Math.min(...args);
				if (name === 'max') return Math.max(...args);
				throw new Error(`unknown function ${name}`);
			}
			if (name in ch) return ch[name];
			throw new Error(`unknown token ${name}`);
		}
		return number();
	};

	const multiplicative = (): number => {
		let v = primary();
		for (;;) {
			skip();
			const op = s[i];
			if (op !== '*' && op !== '/') break;
			i++;
			const r = primary();
			v = op === '*' ? v * r : v / r;
		}
		return v;
	};

	const additive = (): number => {
		let v = multiplicative();
		for (;;) {
			skip();
			const op = s[i];
			if (op !== '+' && op !== '-') break;
			i++;
			const r = multiplicative();
			v = op === '+' ? v + r : v - r;
		}
		return v;
	};

	return additive();
}

// --- tokenising -------------------------------------------------------------

/** Whitespace-separated, but not inside `(...)`, so `clamp(a, b, c)` stays one token. */
function split_ws(value: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let cur = '';
	for (const c of value) {
		if (c === '(') depth++;
		else if (c === ')') depth--;
		if (depth === 0 && /\s/.test(c)) {
			if (cur !== '') out.push(cur);
			cur = '';
		} else cur += c;
	}
	if (cur.trim() !== '') out.push(cur.trim());
	return out;
}

/** The first top-level `/` separates alpha, as `oklch(L C H / A)`. */
function split_alpha(value: string): { channels: string; alpha: string | null } {
	let depth = 0;
	for (let i = 0; i < value.length; i++) {
		const c = value[i];
		if (c === '(') depth++;
		else if (c === ')') depth--;
		else if (c === '/' && depth === 0) return { channels: value.slice(0, i).trim(), alpha: value.slice(i + 1).trim() };
	}
	return { channels: value.trim(), alpha: null };
}

function split_commas(value: string): string[] {
	const out: string[] = [];
	let depth = 0;
	let cur = '';
	for (const c of value) {
		if (c === '(') depth++;
		else if (c === ')') depth--;
		if (c === ',' && depth === 0) {
			out.push(cur.trim());
			cur = '';
		} else cur += c;
	}
	out.push(cur.trim());
	return out;
}

/** Reads one colour from `value` at `start`: a `#hex`, a keyword, or a function with balanced parens. */
function read_color(value: string, start: number): { color: string; next: number } {
	let i = start;
	while (i < value.length && /\s/.test(value[i])) i++;
	const begin = i;
	if (value[i] === '#') {
		while (i < value.length && !/\s/.test(value[i])) i++;
		return { color: value.slice(begin, i), next: i };
	}
	while (i < value.length && /[a-z0-9-]/i.test(value[i])) i++;
	if (value[i] === '(') {
		let depth = 1;
		i++;
		while (i < value.length && depth > 0) {
			if (value[i] === '(') depth++;
			else if (value[i] === ')') depth--;
			i++;
		}
		return { color: value.slice(begin, i), next: i };
	}
	return { color: value.slice(begin, i), next: i };
}

// --- parsing ----------------------------------------------------------------

/** A bare keyword GPUI may not know how to mix; the ones a design system uses. */
const NAMED: Record<string, RGBA> = {
	transparent: { r: 0, g: 0, b: 0, a: 0 },
	black: { r: 0, g: 0, b: 0, a: 1 },
	white: { r: 255, g: 255, b: 255, a: 1 },
	red: { r: 255, g: 0, b: 0, a: 1 },
	green: { r: 0, g: 128, b: 0, a: 1 },
	lime: { r: 0, g: 255, b: 0, a: 1 },
	blue: { r: 0, g: 0, b: 255, a: 1 },
	yellow: { r: 255, g: 255, b: 0, a: 1 },
	cyan: { r: 0, g: 255, b: 255, a: 1 },
	magenta: { r: 255, g: 0, b: 255, a: 1 },
	gray: { r: 128, g: 128, b: 128, a: 1 },
	grey: { r: 128, g: 128, b: 128, a: 1 }
};

function parse_hex(value: string): RGBA | null {
	const m = /^#([0-9a-f]{3,8})$/i.exec(value);
	if (!m) return null;
	const h = m[1];
	const expand = (n: string) => (n.length === 1 ? n + n : n);
	const r = parseInt(expand(h.slice(0, h.length >= 6 ? 2 : 1)), 16);
	const g = parseInt(expand(h.slice(h.length >= 6 ? 2 : 1, h.length >= 6 ? 4 : 2)), 16);
	const b = parseInt(expand(h.slice(h.length >= 6 ? 4 : 2, h.length >= 6 ? 6 : 3)), 16);
	const a = h.length === 4 || h.length === 8 ? parseInt(expand(h.slice(h.length === 8 ? 6 : 3)), 16) / 255 : 1;
	return { r, g, b, a };
}

function parse_rgb(inner: string): RGBA | null {
	const parts = inner.includes(',') ? split_commas(inner) : (() => {
		const { channels, alpha } = split_alpha(inner);
		const list = split_ws(channels);
		if (alpha !== null) list.push(alpha);
		return list;
	})();
	const channel = (s: string): number => {
		const v = eval_expr(s, {});
		return s.trim().endsWith('%') ? (v * 255) : v;
	};
	if (parts.length < 3) return null;
	const a = parts[3] !== undefined ? eval_expr(parts[3], {}) : 1;
	return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]), a: clamp_alpha(a) };
}

function parse_hsl(inner: string): RGBA | null {
	const parts = inner.includes(',') ? split_commas(inner) : (() => {
		const { channels, alpha } = split_alpha(inner);
		const list = split_ws(channels);
		if (alpha !== null) list.push(alpha);
		return list;
	})();
	if (parts.length < 3) return null;
	const h = eval_expr(parts[0], {});
	const s = eval_expr(parts[1], {});
	const l = eval_expr(parts[2], {});
	const a = parts[3] !== undefined ? eval_expr(parts[3], {}) : 1;
	const [r, g, b] = hsl_to_rgb(h, s, l);
	return { r, g, b, a: clamp_alpha(a) };
}

function parse_hwb(inner: string): RGBA | null {
	const { channels, alpha } = split_alpha(inner);
	const list = split_ws(channels);
	if (list.length < 3) return null;
	const h = eval_expr(list[0], {});
	let w = eval_expr(list[1], {});
	let b = eval_expr(list[2], {});
	const a = alpha !== null ? eval_expr(alpha, {}) : 1;
	if (w + b >= 1) {
		const g = w / (w + b);
		return { r: g * 255, g: g * 255, b: g * 255, a: clamp_alpha(a) };
	}
	const [r, gg, bb] = hsl_to_rgb(h, 1, 0.5);
	const k = 1 - w - b;
	return { r: r * k + w * 255, g: gg * k + w * 255, b: bb * k + w * 255, a: clamp_alpha(a) };
}

function parse_oklab(inner: string): RGBA | null {
	const from = /^from\s+/i.exec(inner);
	if (from) {
		const { color, next } = read_color(inner, from[0].length);
		const base = parse_color(color);
		if (!base) return null;
		const [L0, a0, b0] = rgb_to_oklab(base);
		const ch = { l: L0, a: a0, b: b0 };
		const rest = split_alpha(inner.slice(next));
		const list = split_ws(rest.channels);
		const L = list[0] !== undefined ? eval_expr(list[0], ch) : L0;
		const a = list[1] !== undefined ? eval_expr(list[1], ch) : a0;
		const b = list[2] !== undefined ? eval_expr(list[2], ch) : b0;
		const alpha = rest.alpha !== null ? eval_expr(rest.alpha, { ...ch, a: base.a }) : base.a;
		const out = oklab_to_rgb(L, a, b);
		out.a = clamp_alpha(alpha);
		return out;
	}
	const { channels, alpha } = split_alpha(inner);
	const list = split_ws(channels);
	if (list.length < 3) return null;
	const out = oklab_to_rgb(eval_expr(list[0], {}), eval_expr(list[1], {}), eval_expr(list[2], {}));
	out.a = clamp_alpha(alpha !== null ? eval_expr(alpha, {}) : 1);
	return out;
}

function parse_oklch(inner: string): RGBA | null {
	const from = /^from\s+/i.exec(inner);
	if (from) {
		const { color, next } = read_color(inner, from[0].length);
		const base = parse_color(color);
		if (!base) return null;
		const [L0, a0, b0] = rgb_to_oklab(base);
		const C0 = Math.hypot(a0, b0);
		let H0 = (Math.atan2(b0, a0) * 180) / Math.PI;
		if (H0 < 0) H0 += 360;
		const ch = { l: L0, c: C0, h: H0, a: base.a };
		const rest = split_alpha(inner.slice(next));
		const list = split_ws(rest.channels);
		const L = list[0] !== undefined ? eval_expr(list[0], ch) : L0;
		const C = list[1] !== undefined ? eval_expr(list[1], ch) : C0;
		const H = list[2] !== undefined ? eval_expr(list[2], ch) : H0;
		const alpha = rest.alpha !== null ? eval_expr(rest.alpha, ch) : base.a;
		return oklch_to_rgb(L, C, H, clamp_alpha(alpha));
	}
	const { channels, alpha } = split_alpha(inner);
	const list = split_ws(channels);
	if (list.length < 3) return null;
	return oklch_to_rgb(eval_expr(list[0], {}), eval_expr(list[1], {}), eval_expr(list[2], {}), clamp_alpha(alpha !== null ? eval_expr(alpha, {}) : 1));
}

function parse_color_mix(inner: string): RGBA | null {
	const m = /^in\s+([a-z-]+)\s*,\s*(.*)$/i.exec(inner);
	if (!m) return null;
	const space = m[1].toLowerCase();
	const parts = split_commas(m[2]);
	if (parts.length !== 2) return null;
	const read = (s: string) => {
		const { color, next } = read_color(s, 0);
		const rest = s.slice(next).trim();
		return { color, pct: rest === '' ? null : eval_expr(rest, {}) };
	};
	const a = read(parts[0]);
	const b = read(parts[1]);
	const ca = parse_color(a.color);
	const cb = parse_color(b.color);
	if (!ca || !cb) return null;
	const p = a.pct ?? 0.5;
	if (space === 'oklab') {
		const [La, aa, ba] = rgb_to_oklab(ca);
		const [Lb, ab, bb] = rgb_to_oklab(cb);
		const out = oklab_to_rgb(La * p + Lb * (1 - p), aa * p + ab * (1 - p), ba * p + bb * (1 - p));
		out.a = ca.a * p + cb.a * (1 - p);
		return out;
	}
	return { r: ca.r * p + cb.r * (1 - p), g: ca.g * p + cb.g * (1 - p), b: ca.b * p + cb.b * (1 - p), a: ca.a * p + cb.a * (1 - p) };
}

function parse_color(value: string): RGBA | null {
	value = value.trim();
	const open = value.indexOf('(');
	if (open !== -1) {
		const name = value.slice(0, open).trim().toLowerCase();
		const inner = value.slice(open + 1, value.lastIndexOf(')')).trim();
		switch (name) {
			case 'oklch':
				return parse_oklch(inner);
			case 'oklab':
				return parse_oklab(inner);
			case 'hsl':
			case 'hsla':
				return parse_hsl(inner);
			case 'hwb':
				return parse_hwb(inner);
			case 'rgb':
			case 'rgba':
				return parse_rgb(inner);
			case 'color-mix':
				return parse_color_mix(inner);
			default:
				return null;
		}
	}
	if (value.startsWith('#')) return parse_hex(value);
	return NAMED[value.toLowerCase()] ?? null;
}

// --- output -----------------------------------------------------------------

function clamp_alpha(a: number): number {
	return Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 1;
}

function to_hex(c: number): string {
	return Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0');
}

function to_css(c: RGBA): string {
	const a = clamp_alpha(c.a);
	if (a >= 0.9995) return `#${to_hex(c.r)}${to_hex(c.g)}${to_hex(c.b)}`;
	return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Math.round(a * 1000) / 1000})`;
}

/**
 * Reduces a CSS colour to hex or `rgba()`; anything GPUI already paints — hex, keywords, `rgb()`,
 * a gradient or an image — comes back unchanged.
 */
export function normalize_color(input: string): string {
	const value = input.trim();
	if (!/^(oklch|oklab|hsl|hsla|hwb|color-mix)\(/i.test(value)) return input;
	try {
		const parsed = parse_color(value);
		return parsed === null ? input : to_css(parsed);
	} catch {
		return input;
	}
}
