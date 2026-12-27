export type FormationName = "scatter" | "river" | "trees" | "circuit" | "memory" | "pulse" | "lift" | "constellation" | "contact";

export interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface Layout {
	width: number;
	height: number;
	box: Box;
	boxes: Record<FormationName, Box>;
	compact: boolean;
}

export interface Grid {
	cols: number;
	rows: number;
	x0: number;
	y0: number;
	sx: number;
	sy: number;
}

export interface Formation {
	x: Float32Array;
	y: Float32Array;
	tone: Float32Array;
	weight: Float32Array;
	links: Uint32Array;
	slot: Uint32Array;
	grid?: Grid;
	spin?: { cx: number; cy: number; rate: number; radius: number };
}

type Pt = [number, number];

export const mulberry32 = (seed: number) => {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};

const gauss = (rng: () => number) => {
	const u = Math.max(rng(), 1e-9);
	return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
};

class Builder {
	x: Float32Array;
	y: Float32Array;
	tone: Float32Array;
	weight: Float32Array;
	count = 0;
	links: number[] = [];
	tags: number[] = [];
	grid?: Grid;
	spin?: Formation["spin"];

	readonly n: number;
	readonly rng: () => number;

	constructor(n: number, rng: () => number) {
		this.n = n;
		this.rng = rng;
		this.x = new Float32Array(n);
		this.y = new Float32Array(n);
		this.tone = new Float32Array(n);
		this.weight = new Float32Array(n);
	}

	get free() {
		return this.n - this.count;
	}

	push(x: number, y: number, tone: number, weight: number, tag = -1) {
		if (this.count >= this.n) return -1;
		const i = this.count++;
		this.x[i] = x;
		this.y[i] = y;
		this.tone[i] = tone;
		this.weight[i] = weight;
		this.tags[i] = tag;
		return i;
	}

	ambient(layout: Layout) {
		const { rng } = this;
		while (this.count < this.n) {
			this.push(rng() * layout.width, rng() * layout.height, rng() < 0.08 ? 0.6 : 0, 0.14 + rng() * 0.16);
		}
	}

	finish(layout: Layout): Formation {
		const { n, rng } = this;
		const keys = new Float32Array(n);
		const order = new Uint32Array(n);
		for (let i = 0; i < n; i++) {
			keys[i] = this.x[i] / layout.width + (rng() - 0.5) * 0.5;
			order[i] = i;
		}
		order.sort((a, b) => keys[a] - keys[b]);
		const inverse = new Uint32Array(n);
		const out: Formation = {
			x: new Float32Array(n),
			y: new Float32Array(n),
			tone: new Float32Array(n),
			weight: new Float32Array(n),
			links: new Uint32Array(this.links.length),
			slot: inverse,
			grid: this.grid,
			spin: this.spin,
		};
		for (let i = 0; i < n; i++) {
			const s = order[i];
			inverse[s] = i;
			out.x[i] = this.x[s];
			out.y[i] = this.y[s];
			out.tone[i] = this.tone[s];
			out.weight[i] = this.weight[s];
		}
		for (let i = 0; i < this.links.length; i++) out.links[i] = inverse[this.links[i]];
		return out;
	}
}

const sampleLine = (
	b: Builder,
	pts: Pt[],
	count: number,
	spread: number,
	tone: number,
	weight: number,
	closed = false,
) => {
	if (count <= 0 || pts.length < 2) return;
	const path = closed ? [...pts, pts[0]] : pts;
	const cum = [0];
	for (let i = 1; i < path.length; i++) {
		cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
	}
	const total = cum[cum.length - 1];
	if (total <= 0) return;
	let seg = 1;
	for (let j = 0; j < count; j++) {
		const d = ((j + 0.5) / count) * total;
		while (seg < cum.length - 1 && cum[seg] < d) seg++;
		const span = cum[seg] - cum[seg - 1] || 1;
		const t = (d - cum[seg - 1]) / span;
		const ax = path[seg - 1][0], ay = path[seg - 1][1];
		const bx = path[seg][0], by = path[seg][1];
		const dx = bx - ax, dy = by - ay;
		const len = Math.hypot(dx, dy) || 1;
		const off = gauss(b.rng) * spread;
		b.push(ax + dx * t + (-dy / len) * off, ay + dy * t + (dx / len) * off, tone, weight);
	}
};

const lengthOf = (pts: Pt[]) => {
	let l = 0;
	for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
	return l;
};

const circle = (cx: number, cy: number, r: number, rx = 1, ry = 1, steps = 48): Pt[] => {
	const out: Pt[] = [];
	for (let i = 0; i < steps; i++) {
		const a = (i / steps) * Math.PI * 2;
		out.push([cx + Math.cos(a) * r * rx, cy + Math.sin(a) * r * ry]);
	}
	return out;
};

const inside = (box: Box, x: number, y: number, pad = 0) =>
	x >= box.x + pad && x <= box.x + box.w - pad && y >= box.y + pad && y <= box.y + box.h - pad;

const scatter = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { box } = layout;
	const cx = box.x + box.w * 0.5;
	const cy = box.y + box.h * 0.5;
	const R = Math.min(box.w * (layout.compact ? 0.64 : 0.4), box.h * 0.64);
	const arms = 3;
	const body = Math.round(n * 0.74);
	for (let k = 0; k < body; k++) {
		const r = Math.pow(rng(), 0.72) * R;
		const spin = (r / R) * 3.6;
		const a = (k % arms) * ((Math.PI * 2) / arms) + spin + gauss(rng) * 0.2 * (1 - r / R * 0.4);
		const x = cx + Math.cos(a) * r * 1.25 + gauss(rng) * (4 + r * 0.05);
		const y = cy + Math.sin(a) * r * 0.86 + gauss(rng) * (4 + r * 0.05);
		const core = 1 - r / R;
		b.push(x, y, core > 0.7 ? 1 : rng() < 0.08 ? 0.5 : 0, 0.3 + core * 0.7);
	}
	b.spin = { cx, cy, rate: 0.07, radius: R };
	b.ambient(layout);
	return b.finish(layout);
};

const river = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { box, compact } = layout;
	const step = Math.max(8, box.w / 60);
	const trace = (start: Pt, heading: number, steps: number, bias: number): Pt[] => {
		const pts: Pt[] = [start];
		let a = heading;
		let [x, y] = start;
		for (let i = 0; i < steps; i++) {
			a += (rng() - 0.5) * 0.55 + Math.sin(i * 0.17 + heading * 3) * 0.06;
			a += (bias - a) * 0.1;
			x += Math.cos(a) * step;
			y += Math.sin(a) * step;
			if (!inside(box, x, y)) break;
			pts.push([x, y]);
		}
		return pts;
	};

	const bias = Math.atan2(box.h * 0.75, box.w);
	const main = trace([box.x + box.w * 0.02, box.y + box.h * 0.12], bias, 90, bias);
	const paths: { pts: Pt[]; spread: number; weight: number }[] = [{ pts: main, spread: compact ? 5 : 7, weight: 1 }];
	const grow = (parent: Pt[], depth: number, branches: number) => {
		for (let i = 0; i < branches; i++) {
			const at = Math.floor(parent.length * (0.12 + 0.76 * ((i + rng() * 0.6) / branches)));
			const origin = parent[Math.min(parent.length - 1, Math.max(0, at))];
			const prev = parent[Math.max(0, at - 1)];
			const base = Math.atan2(origin[1] - prev[1], origin[0] - prev[0]);
			const side = i % 2 === 0 ? 1 : -1;
			const heading = base + side * (0.7 + rng() * 0.5);
			const pts = trace(origin, heading, Math.round(26 / depth + rng() * 20), heading);
			if (pts.length < 4) continue;
			paths.push({ pts, spread: depth === 1 ? 3.6 : 2.2, weight: depth === 1 ? 0.85 : 0.65 });
			if (depth < 2) grow(pts, depth + 1, 2);
		}
	};
	grow(main, 1, compact ? 4 : 5);

	const total = paths.reduce((s, p) => s + lengthOf(p.pts) * (0.6 + p.spread * 0.12), 0);
	const budget = Math.round(n * 0.58);
	for (const p of paths) {
		const share = Math.round((budget * lengthOf(p.pts) * (0.6 + p.spread * 0.12)) / total);
		sampleLine(b, p.pts, share, p.spread, 1, p.weight);
	}

	const ripples = [
		[0.22, 0.78],
		[0.82, 0.3],
		[0.55, 0.55],
	];
	for (const [rx, ry] of ripples) {
		const cx = box.x + box.w * rx;
		const cy = box.y + box.h * ry;
		const base = Math.min(box.w, box.h) * (compact ? 0.05 : 0.04);
		for (let ring = 1; ring <= 3; ring++) {
			const r = base * ring * ring * 0.62 + base * 0.4;
			sampleLine(b, circle(cx, cy, r, 1, 0.5, 64), Math.round(n * 0.008 * ring), 0.8, 0.85, 0.95 - ring * 0.18, true);
		}
	}

	const drops: Pt[] = [
		[0.12, 0.24],
		[0.9, 0.62],
		[0.4, 0.9],
		[0.7, 0.12],
		[0.32, 0.46],
	];
	for (const [dx, dy] of drops) {
		const R = (compact ? 10 : 14) + rng() * 9;
		const cx = box.x + box.w * dx;
		const cy = box.y + box.h * dy;
		const shape: Pt[] = [];
		for (let i = 0; i < 40; i++) {
			const t = (i / 40) * Math.PI * 2;
			shape.push([cx + R * Math.sin(t) * Math.sin(t / 2), cy - R * Math.cos(t)]);
		}
		sampleLine(b, shape, Math.round(n * 0.013), 0.6, 1, 1, true);
		b.push(cx, cy + R * 0.25, 1, 1);
	}

	b.ambient(layout);
	return b.finish(layout);
};

const trees = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { box, compact } = layout;
	const baseX = box.x + box.w * 0.5;
	const baseY = box.y + box.h * 0.86;

	for (let i = 0; i < 6; i++) {
		const rx = box.w * (0.1 + i * 0.075);
		const pts = circle(baseX, baseY + 4, rx, 1, 0.16, 90);
		const cut = Math.floor(rng() * 80);
		const arc = [...pts.slice(cut), ...pts.slice(0, cut)].slice(0, 70);
		sampleLine(b, arc, Math.round(n * 0.03), 0.7, 0.15 + i * 0.05, 0.55);
	}

	const roots = compact ? 5 : 9;
	for (let r = 0; r < roots; r++) {
		let x = baseX + (rng() - 0.5) * 12;
		let y = baseY + 6;
		let a = Math.PI / 2 + (r / (roots - 1) - 0.5) * 2.1;
		const pts: Pt[] = [[x, y]];
		const steps = 12 + Math.floor(rng() * 12);
		for (let i = 0; i < steps; i++) {
			a += (rng() - 0.5) * 0.6;
			x += Math.cos(a) * box.h * 0.022;
			y += Math.abs(Math.sin(a)) * box.h * 0.02 + 2;
			if (!inside(box, x, y)) break;
			pts.push([x, y]);
		}
		sampleLine(b, pts, Math.round(n * 0.022), 0.9, 0.55, 0.55);
	}

	const pins: Pt[] = [
		[0.1, 0.22],
		[0.9, 0.3],
		[0.82, 0.72],
		[0.2, 0.62],
	];
	for (const [px, py] of pins) {
		const R = compact ? 11 : 16;
		const cx = box.x + box.w * px;
		const cy = box.y + box.h * py;
		const shape: Pt[] = [];
		for (let i = 0; i < 36; i++) {
			const t = (i / 36) * Math.PI * 2;
			shape.push([cx + R * Math.sin(t) * Math.sin(t / 2), cy + R * Math.cos(t)]);
		}
		sampleLine(b, shape, Math.round(n * 0.017), 0.5, 1, 1, true);
		sampleLine(b, circle(cx, cy - R * 0.28, R * 0.28, 1, 1, 12), 10, 0, 1, 1, true);
	}

	b.ambient(layout);
	return b.finish(layout);
};

const circuit = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { box, compact } = layout;
	const pitch = box.w / (compact ? 9 : 13);
	const cx = box.x + box.w / 2;
	const cy = box.y + box.h / 2;
	const icW = pitch * 3.2;
	const icH = pitch * 2.4;
	const left = cx - icW / 2, right = cx + icW / 2, top = cy - icH / 2, bottom = cy + icH / 2;

	const traces: Pt[][] = [];
	const pads: Pt[] = [];
	const pinTone: Pt[] = [];

	const route = (start: Pt, dir: Pt, jog: number): Pt[] => {
		const [dx, dy] = dir;
		const a = pitch * (0.6 + Math.floor(rng() * 2));
		const j = pitch * (0.5 + rng() * 0.8);
		const c = pitch * (0.6 + Math.floor(rng() * 3) * 0.7);
		const sx = dx !== 0 ? 1 : 0;
		const p1: Pt = [start[0] + dx * a, start[1] + dy * a];
		const p2: Pt = sx ? [p1[0] + dx * j, p1[1] + jog * j] : [p1[0] + jog * j, p1[1] + dy * j];
		const p3: Pt = [p2[0] + dx * c, p2[1] + dy * c];
		return [start, p1, p2, p3];
	};
	const fit = (pts: Pt[]) => {
		const out: Pt[] = [pts[0]];
		for (let i = 1; i < pts.length; i++) {
			if (!inside(box, pts[i][0], pts[i][1], 4)) break;
			out.push(pts[i]);
		}
		return out;
	};

	const sidePins = compact ? 4 : 5;
	for (let i = 0; i < sidePins; i++) {
		const y = top + ((i + 0.5) / sidePins) * icH;
		const jog = rng() < 0.5 ? -1 : 1;
		pinTone.push([left, y], [right, y]);
		traces.push(fit(route([left, y], [-1, 0], jog)), fit(route([right, y], [1, 0], -jog)));
	}
	const capPins = compact ? 3 : 4;
	for (let i = 0; i < capPins; i++) {
		const x = left + ((i + 0.5) / capPins) * icW;
		const jog = rng() < 0.5 ? -1 : 1;
		pinTone.push([x, top], [x, bottom]);
		traces.push(fit(route([x, top], [0, -1], jog)), fit(route([x, bottom], [0, 1], -jog)));
	}
	for (const t of traces) if (t.length > 1) pads.push(t[t.length - 1]);

	for (let i = 0; i < 2; i++) {
		const y0 = box.y + box.h * (i === 0 ? 0.1 : 0.9);
		const lines = 4;
		for (let l = 0; l < lines; l++) {
			const o = l * pitch * 0.22;
			const y = y0 + (i === 0 ? o : -o);
			const j = pitch * 0.7 + l * pitch * 0.1;
			const jy = i === 0 ? j : -j;
			traces.push([
				[box.x + 4, y],
				[box.x + box.w * 0.34, y],
				[box.x + box.w * 0.34 + Math.abs(jy), y + jy],
				[box.x + box.w - 4, y + jy],
			]);
		}
	}

	const traceBudget = Math.round(n * 0.46);
	const totalLen = traces.reduce((s, t) => s + lengthOf(t), 0);
	for (const t of traces) {
		sampleLine(b, t, Math.max(2, Math.round((traceBudget * lengthOf(t)) / totalLen)), 0.6, 1, 0.75);
	}

	const padR = pitch * 0.16;
	for (const p of pads) {
		sampleLine(b, circle(p[0], p[1], padR, 1, 1, 12), Math.round(n * 0.0085), 0, 0.15, 1, true);
		b.push(p[0], p[1], 1, 1);
	}
	const outline: Pt[] = [[left, top], [right, top], [right, bottom], [left, bottom]];
	sampleLine(b, outline, Math.round(n * 0.07), 0.4, 0.1, 0.95, true);
	const inner: Pt[] = [[left + 10, top + 10], [right - 10, top + 10], [right - 10, bottom - 10], [left + 10, bottom - 10]];
	sampleLine(b, inner, Math.round(n * 0.04), 0.3, 0.1, 0.6, true);
	for (const p of pinTone) b.push(p[0], p[1], 0.1, 1);
	b.push(left + 16, top + 16, 1, 1);

	b.ambient(layout);
	return b.finish(layout);
};

const memory = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { box, compact } = layout;
	const layers = 3;
	const perLayer = Math.round((n * 0.78) / layers);
	const layerH = box.h / (layers + 0.5);
	const skew = 0.36;
	const lw = box.w * (1 - skew);
	const bodyH = layerH * 0.72;
	const cols = Math.max(8, Math.round(Math.sqrt((perLayer * lw) / bodyH)));
	const rows = Math.max(4, Math.ceil(perLayer / cols));
	const sx = lw / cols;
	const sy = bodyH / rows;
	const hits: Pt[] = [];
	const col0 = Math.floor(cols * (0.3 + rng() * 0.4));
	for (let l = 0; l < layers; l++) {
		const oy = box.y + l * layerH * 1.12 + layerH * 0.1;
		const hr = Math.floor(rows * (0.2 + rng() * 0.6));
		const hc = Math.max(1, Math.min(cols - 2, col0 + Math.round((rng() - 0.5) * 8)));
		const depth = 1 - l * 0.18;
		let placed = 0;
		for (let r = 0; r < rows && placed < perLayer; r++) {
			for (let c = 0; c < cols && placed < perLayer; c++) {
				const hit = c === hc && r === hr;
				const bit = !hit && rng() < (compact ? 0.16 : 0.2);
				const x = box.x + c * sx + (rows - r) * sx * skew * (cols / rows) * 0.34;
				const y = oy + r * sy;
				b.push(x, y, hit ? 1 : bit ? 0.6 : 0, hit ? 1 : bit ? 0.95 * depth : 0.42 * depth + 0.1);
				placed++;
				if (hit) hits.push([x, y]);
			}
		}
	}
	for (let i = 1; i < hits.length; i++) {
		sampleLine(b, [hits[i - 1], hits[i]], Math.round(n * 0.04), 0.8, 1, 0.9);
	}

	b.ambient(layout);
	return b.finish(layout);
};

const ecg = (u: number) => {
	const g = (c: number, w: number, a: number) => a * Math.exp(-Math.pow((u - c) / w, 2));
	return g(0.16, 0.05, 0.18) + g(0.31, 0.012, -0.16) + g(0.345, 0.012, 1) + g(0.38, 0.014, -0.3) + g(0.62, 0.07, 0.28);
};

const pulse = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { box, compact } = layout;
	const wave = (cy: number, amp: number, fn: (u: number, x: number) => number, count: number, tone: number, weight: number, spread: number) => {
		const pts: Pt[] = [];
		const N = 420;
		for (let i = 0; i <= N; i++) {
			const u = i / N;
			pts.push([box.x + u * box.w, cy - amp * fn(u, i)]);
		}
		sampleLine(b, pts, count, spread, tone, weight);
	};
	const periods = compact ? 2.2 : 3.2;
	wave(box.y + box.h * 0.2, box.h * 0.11, (u) => ecg((u * periods) % 1), Math.round(n * 0.22), 1, 1, 0.7);
	wave(box.y + box.h * 0.42, box.h * 0.07, (u) => Math.sin(u * 22) * (0.25 + u * 0.75) + Math.sin(u * 51) * 0.18, Math.round(n * 0.17), 0.65, 0.85, 0.9);
	wave(box.y + box.h * 0.6, box.h * 0.05, (u, i) => Math.sin(u * 14 + 1) * 0.4 + Math.sin(i * 1.7) * 0.06 + (u > 0.55 && u < 0.75 ? Math.sin(u * 180) * 0.9 : 0), Math.round(n * 0.13), 0.4, 0.7, 0.9);

	const rowY = box.y + box.h * 0.85;
	const rr = Math.min(box.h * 0.1, box.w * 0.09);
	const pods: Pt[] = [[box.x + box.w * 0.12, rowY], [box.x + box.w * 0.34, rowY]];
	for (const [px, py] of pods) {
		for (let r = 1; r <= 3; r++) {
			sampleLine(b, circle(px, py, (rr * r) / 3, 1, 1, 40), Math.round(n * 0.011 * r), 0.3, r === 3 ? 0 : 0.2, 0.95 - r * 0.1, true);
		}
		b.push(px, py, 1, 1);
	}
	for (let k = 1; k <= 3; k++) {
		const mx = (pods[0][0] + pods[1][0]) / 2;
		const arc: Pt[] = [];
		for (let i = 0; i <= 24; i++) {
			const a = Math.PI * (1.18 + (i / 24) * 0.64);
			arc.push([mx + Math.cos(a) * rr * (1.1 + k * 0.75) * 1.2, rowY + rr * 1.1 + Math.sin(a) * rr * (1.1 + k * 0.75)]);
		}
		sampleLine(b, arc, Math.round(n * 0.014), 0.3, 0.9, 0.9 - k * 0.15);
	}

	const ringX = box.x + box.w * 0.76;
	const R = rr * 1.9;
	for (let i = 0; i < 5; i++) {
		const sh = i * R * 0.07;
		sampleLine(b, circle(ringX + sh, rowY - sh * 0.4, R, 1, 0.42, 72), Math.round(n * 0.022), 0.5, i === 0 ? 1 : 0.25, 1 - i * 0.12, true);
	}
	sampleLine(b, circle(ringX + R * 0.14, rowY - R * 0.05, R * 0.78, 1, 0.3, 56), Math.round(n * 0.018), 0.5, 0.1, 0.7, true);

	b.ambient(layout);
	return b.finish(layout);
};

const constellation = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { width, height, compact } = layout;
	const starCount = Math.min(compact ? 70 : 150, Math.round(n * 0.08));
	const minDist = Math.sqrt((width * height) / starCount) * 0.62;
	const stars: Pt[] = [];
	let tries = 0;
	while (stars.length < starCount && tries++ < starCount * 60) {
		const p: Pt = [width * (0.03 + rng() * 0.94), height * (0.04 + rng() * 0.92)];
		if (stars.every((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) >= minDist)) stars.push(p);
	}
	const idx: number[] = [];
	stars.forEach((s, i) => idx.push(b.push(s[0], s[1], i % 5 === 0 ? 1 : 0.25, 1)));
	const seen = new Set<string>();
	stars.forEach((s, i) => {
		const near = stars
			.map((o, j) => ({ j, d: Math.hypot(o[0] - s[0], o[1] - s[1]) }))
			.filter((o) => o.j !== i && o.d < minDist * 2.1)
			.sort((p, q) => p.d - q.d)
			.slice(0, 2);
		for (const o of near) {
			const key = i < o.j ? `${i}-${o.j}` : `${o.j}-${i}`;
			if (seen.has(key)) continue;
			seen.add(key);
			b.links.push(idx[i], idx[o.j]);
		}
	});
	const halo = Math.round(n * 0.34);
	for (let k = 0; k < halo; k++) {
		const s = stars[Math.floor(rng() * stars.length)];
		const r = Math.abs(gauss(rng)) * minDist * 0.22;
		const a = rng() * Math.PI * 2;
		b.push(s[0] + Math.cos(a) * r, s[1] + Math.sin(a) * r, rng() < 0.15 ? 1 : 0, 0.3 + rng() * 0.45);
	}
	b.ambient(layout);
	return b.finish(layout);
};

const lift = (layout: Layout, rng: () => number, n: number) => {
	const b = new Builder(n, rng);
	const { box, compact } = layout;
	const bars = compact ? 9 : 15;
	const left = box.x + box.w * (compact ? 0.04 : 0.46);
	const span = box.w * (compact ? 0.92 : 0.52);
	const base = box.y + box.h * 0.95;
	for (let i = 0; i < bars; i++) {
		const t = i / (bars - 1);
		const hgt = box.h * (0.1 + 0.34 * t * t + rng() * 0.07);
		const x = left + (i / (bars - 1)) * span;
		sampleLine(b, [[x, base], [x, base - hgt]], Math.round(n * 0.014 * (0.6 + hgt / box.h * 2)), 1.1, 0.2 + t * 0.8, 0.45 + t * 0.5);
		b.push(x, base - hgt, 1, 1);
	}
	const ringX = box.x + box.w * (compact ? 0.78 : 0.78);
	const ringY = box.y + box.h * (compact ? 0.3 : 0.24);
	const R = Math.min(box.w, box.h) * (compact ? 0.17 : 0.13);
	for (let r = 0; r < 3; r++) {
		const rad = R * (1 - r * 0.27);
		const sweep = Math.PI * 2 * (0.88 - r * 0.2);
		const arc: Pt[] = [];
		for (let i = 0; i <= 60; i++) {
			const a = -Math.PI / 2 + (i / 60) * sweep;
			arc.push([ringX + Math.cos(a) * rad, ringY + Math.sin(a) * rad]);
		}
		sampleLine(b, arc, Math.round(n * 0.034), 0.8, 0.35 + r * 0.3, 1 - r * 0.15);
		sampleLine(b, circle(ringX, ringY, rad, 1, 1, 60), Math.round(n * 0.012), 0.5, 0, 0.25, true);
	}
	b.ambient(layout);
	return b.finish(layout);
};

const BUILDERS: Record<FormationName, (layout: Layout, rng: () => number, n: number) => Formation> = {
	scatter,
	river,
	trees,
	circuit,
	memory,
	pulse,
	lift,
	constellation,
	contact: constellation,
};

export const FORMATION_NAMES = Object.keys(BUILDERS) as FormationName[];

export const buildFormation = (name: FormationName, layout: Layout, n: number, seed = 1): Formation => {
	const key = name === "contact" ? "constellation" : name;
	const salt = FORMATION_NAMES.indexOf(key) * 7919 + 17;
	return BUILDERS[name]({ ...layout, box: layout.boxes[name] }, mulberry32(seed * 104729 + salt), n);
};

export const makeLayout = (width: number, height: number): Layout => {
	const compact = window.innerWidth < 900;
	const B = (x: number, y: number, w: number, h: number): Box => ({ x: width * x, y: height * y, w: width * w, h: height * h });
	const top = B(0.05, 0.1, 0.9, 0.36);
	const shell = Math.min(width, 1440);
	const text = (width - shell) / 2 + Math.min(40, Math.max(20, width * 0.04));
	const reading = Math.min(672, Math.max(416, width * 0.4));
	const margin = width * 0.025;
	const art = width - text - reading - 40 - margin;
	const right = (y: number, h: number): Box => ({ x: width - margin - art, y: height * y, w: art, h: height * h });
	const left = (y: number, h: number): Box => ({ x: margin, y: height * y, w: art, h: height * h });
	const boxes: Record<FormationName, Box> = compact
		? { scatter: top, river: B(0, 0.08, 1, 0.42), trees: top, circuit: top, memory: B(0.04, 0.07, 0.92, 0.4), pulse: top, lift: top, constellation: top, contact: top }
		: {
			scatter: right(0.08, 0.88),
			river: right(0.09, 0.88),
			trees: left(0.06, 0.92),
			circuit: right(0.05, 0.92),
			memory: right(0.05, 0.92),
			pulse: right(0.07, 0.88),
			lift: left(0.06, 0.92),
			constellation: { x: 0, y: 0, w: width, h: height },
			contact: right(0, 1),
		};
	return { width, height, box: boxes.scatter, boxes, compact };
};
