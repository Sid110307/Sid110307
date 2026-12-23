import { clamp, mixRGB, rgba, type Actor } from "./types.ts";

interface Leaf {
	host: number;
	ox: number;
	oy: number;
	size: number;
	rot: number;
	state: 0 | 1 | 2;
	x: number;
	y: number;
	vx: number;
	vy: number;
	spin: number;
	phase: number;
	timer: number;
	sprout: number;
	tint: number;
}

const rng = (seed: number) => {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};

export const createTree = (): Actor => {
	let n = 0;
	let par: number[] = [];
	let gpar: number[] = [];
	let cr: number[] = [];
	let sr: number[] = [];
	let len: number[] = [];
	let level: number[] = [];
	let maxLevel = 1;
	let x = new Float32Array(0);
	let y = new Float32Array(0);
	let px = new Float32Array(0);
	let py = new Float32Array(0);
	let stiff: number[] = [];
	let leaves: Leaf[] = [];
	let g = 0;
	let gv = 0;
	let groundY = 0;
	let baseX = 0;
	let baseY = 0;
	let scale = 1;
	let time = 0;
	let compact = false;

	const layout: Actor["layout"] = (env) => {
		const box = env.layout.boxes.trees;
		compact = env.layout.compact;
		scale = env.scale;
		baseX = box.x + box.w * 0.5;
		baseY = box.y + box.h * (compact ? 0.84 : 0.86);
		groundY = baseY + 6;
		const r = rng(41);
		par = [-1, 0];
		gpar = [-1, -1];
		cr = [1, 1];
		sr = [0, 0];
		len = [0, 0];
		level = [-1, -1];
		const depth = compact ? 6 : 7;
		const trunk = box.h * (compact ? 0.2 : 0.17);
		const add = (p: number, gp: number, rel: number, l: number, lv: number) => {
			par.push(p);
			gpar.push(gp);
			cr.push(Math.cos(rel));
			sr.push(Math.sin(rel));
			len.push(l);
			level.push(lv);
			return par.length - 1;
		};
		const grow = (p: number, gp: number, rel: number, l: number, lv: number) => {
			const i = add(p, gp, rel, l, lv);
			if (lv >= depth - 1) return;
			const spread = 0.3 + r() * 0.3;
			grow(i, p, -spread, l * (0.7 + r() * 0.08), lv + 1);
			grow(i, p, spread * (0.8 + r() * 0.4), l * (0.7 + r() * 0.08), lv + 1);
			if (lv > 1 && lv < depth - 2 && r() < 0.4) grow(i, p, (r() - 0.5) * 0.3, l * 0.55, lv + 2);
		};
		grow(1, 0, 0, trunk, 0);
		n = par.length;
		maxLevel = Math.max(...level);
		x = new Float32Array(n);
		y = new Float32Array(n);
		px = new Float32Array(n);
		py = new Float32Array(n);
		stiff = level.map((lv) => (lv < 0 ? 1 : 0.1 + 0.5 * Math.pow(1 - lv / (maxLevel + 1), 1.4)));
		x[0] = baseX;
		y[0] = baseY + trunk * 0.4;
		x[1] = baseX;
		y[1] = baseY;
		for (let i = 2; i < n; i++) {
			const dx = x[par[i]] - x[gpar[i]], dy = y[par[i]] - y[gpar[i]];
			const d = Math.hypot(dx, dy) || 1;
			const ux = dx / d, uy = dy / d;
			x[i] = x[par[i]] + (ux * cr[i] - uy * sr[i]) * len[i];
			y[i] = y[par[i]] + (ux * sr[i] + uy * cr[i]) * len[i];
		}
		px.set(x);
		py.set(y);

		const total = compact ? 56 : 120;
		leaves = [];
		const hosts: number[] = [];
		for (let i = 2; i < n; i++) if (level[i] >= maxLevel - 1) hosts.push(i);
		for (let k = 0; k < total; k++) {
			const host = hosts[Math.floor(r() * hosts.length)];
			const a = r() * Math.PI * 2;
			const rad = r() * (compact ? 12 : 17) * scale;
			leaves.push({
				host, ox: Math.cos(a) * rad, oy: Math.sin(a) * rad * 0.8,
				size: (compact ? 5.5 : 7.5) * scale * (0.7 + r() * 0.7), rot: r() * Math.PI,
				state: 0, x: 0, y: 0, vx: 0, vy: 0, spin: 0, phase: r() * 6.28, timer: 0, sprout: 1, tint: Math.floor(r() * 3),
			});
		}
	};

	const growth = (i: number) => clamp(g * 1.5 - level[i] * 0.13, 0, 1.12);
	const leafGrowth = () => clamp((g - 0.5) * 2, 0, 1.1);

	const enter: Actor["enter"] = () => {
		g = 0.03;
		gv = 0;
		for (let i = 2; i < n; i++) {
			x[i] = px[i] = x[1];
			y[i] = py[i] = y[1];
		}
		for (const l of leaves) {
			l.state = 0;
			l.sprout = 1;
		}
	};

	const step: Actor["step"] = (h, env) => {
		time += h;
		const hh = h * h;
		gv += ((1 - g) * 26 - gv * 5.2) * h;
		g += gv * h;
		const gust = Math.sin(time * 0.8) + 0.6 * Math.sin(time * 2.1 + 1.3) + 0.3 * Math.sin(time * 5.3);
		const wind = (900 + Math.abs(env.scrollVel) * 2.1) * gust * scale + env.scrollVel * 0.9 * scale;
		const p = env.pointer;
		const pr = (compact ? 70 : 110) * scale;
		for (let i = 2; i < n; i++) {
			const gl = growth(i);
			if (gl <= 0.001) {
				x[i] = px[i] = x[par[i]];
				y[i] = py[i] = y[par[i]];
				continue;
			}
			const lf = 0.25 + level[i] / (maxLevel + 1);
			const vx = (x[i] - px[i]) * 0.985;
			const vy = (y[i] - py[i]) * 0.985;
			px[i] = x[i];
			py[i] = y[i];
			x[i] += vx + wind * lf * lf * hh * 6;
			y[i] += vy + 90 * hh;
			if (p.active) {
				const dx = x[i] - p.x, dy = y[i] - p.y;
				const d2 = dx * dx + dy * dy;
				if (d2 < pr * pr && d2 > 1) {
					const d = Math.sqrt(d2);
					const f = (1 - d / pr) * 520 * scale * hh;
					x[i] += (dx / d) * f + p.vx * hh * 0.5 * (1 - d / pr);
					y[i] += (dy / d) * f;
				}
			}
		}
		for (let it = 0; it < 2; it++) {
			for (let i = 2; i < n; i++) {
				const pi = par[i];
				const L = len[i] * growth(i);
				if (L <= 0.01) continue;
				const dx = x[pi] - x[gpar[i]], dy = y[pi] - y[gpar[i]];
				const d = Math.hypot(dx, dy) || 1;
				const ux = dx / d, uy = dy / d;
				const tx = x[pi] + (ux * cr[i] - uy * sr[i]) * L;
				const ty = y[pi] + (ux * sr[i] + uy * cr[i]) * L;
				const k = stiff[i];
				x[i] += (tx - x[i]) * k;
				y[i] += (ty - y[i]) * k;
				const ex = x[i] - x[pi], ey = y[i] - y[pi];
				const ed = Math.hypot(ex, ey) || 1;
				x[i] = x[pi] + (ex / ed) * L;
				y[i] = y[pi] + (ey / ed) * L;
			}
		}

		const lg = leafGrowth();
		const fall = env.scale;
		for (const l of leaves) {
			if (l.state === 0) {
				if (l.sprout < 1) l.sprout = Math.min(1, l.sprout + h * 0.5);
				const hx = x[l.host], hy = y[l.host];
				const spd = Math.hypot(x[l.host] - px[l.host], y[l.host] - py[l.host]);
				l.x = hx + l.ox * lg;
				l.y = hy + l.oy * lg;
				if (lg > 0.95 && l.sprout >= 1) {
					const prob = 0.000025 + Math.max(0, spd - 0.3) * 0.0009 + Math.abs(env.scrollVel) * 2.5e-8;
					if (Math.random() < prob) {
						l.state = 1;
						l.vx = (x[l.host] - px[l.host]) * 60;
						l.vy = 0;
						l.spin = (Math.random() - 0.5) * 3;
					}
				}
			} else if (l.state === 1) {
				l.vy += (200 * fall - l.vy * 1.9) * h;
				l.vx += (Math.sin(time * 3.1 + l.phase) * 170 * fall + wind * 0.02 - l.vx * 1.6) * h;
				l.x += l.vx * h;
				l.y += l.vy * h;
				l.rot += (l.spin + Math.sin(time * 4 + l.phase) * 2) * h;
				if (l.y >= groundY + (l.phase % 1) * 14 * fall) {
					l.state = 2;
					l.timer = 3.5 + Math.random() * 2;
				}
			} else {
				l.timer -= h;
				if (l.timer <= 0) {
					l.state = 0;
					l.sprout = 0;
				}
			}
		}
	};

	const draw: Actor["draw"] = (ctx, alpha, env) => {
		const wood = mixRGB(env.palette.tree, env.palette.ink, 0.45);
		const buckets = [[], [], [], []] as number[][];
		for (let i = 2; i < n; i++) {
			if (growth(i) < 0.02) continue;
			buckets[Math.min(3, Math.floor((level[i] / (maxLevel + 1)) * 4))].push(i);
		}
		ctx.lineCap = "round";
		ctx.strokeStyle = rgba(wood, 0.92 * alpha);
		for (let b = 0; b < 4; b++) {
			ctx.lineWidth = Math.max(1, (compact ? 7 : 10) * scale * Math.pow(0.55, b));
			ctx.beginPath();
			for (const i of buckets[b]) {
				ctx.moveTo(x[par[i]], y[par[i]]);
				ctx.lineTo(x[i], y[i]);
			}
			ctx.stroke();
		}
		const lg = leafGrowth();
		const cols = [env.palette.tree, mixRGB(env.palette.tree, env.palette.calm, 0.5), mixRGB(env.palette.tree, env.palette.ink, 0.35)];
		for (let t = 0; t < 3; t++) {
			ctx.fillStyle = rgba(cols[t], 0.94 * alpha);
			ctx.beginPath();
			for (const l of leaves) {
				if (l.tint !== t || (l.state === 0 && lg < 0.05)) continue;
				const sc = l.state === 0 ? lg * l.sprout : 1;
				const rx = l.size * sc * 1.5, ry = l.size * sc * 0.8;
				ctx.moveTo(l.x + rx * Math.cos(l.rot), l.y + rx * Math.sin(l.rot));
				ctx.ellipse(l.x, l.y, rx, ry, l.rot, 0, Math.PI * 2);
			}
			ctx.fill();
		}
		const landed = leaves.filter((l) => l.state === 2);
		if (landed.length) {
			ctx.fillStyle = rgba(cols[0], 0.6 * alpha);
			ctx.beginPath();
			for (const l of landed) {
				const rx = l.size * 1.5, ry = l.size * 0.8;
				ctx.moveTo(l.x + rx * Math.cos(l.rot), l.y + rx * Math.sin(l.rot));
				ctx.ellipse(l.x, l.y, rx, ry * 0.6, l.rot * 0.2, 0, Math.PI * 2);
			}
			ctx.fill();
		}
	};

	return {
		scene: "trees",
		layout,
		enter,
		step,
		draw,
		settle: (env) => {
			enter(env);
			g = 1;
			gv = 0;
			for (let i = 2; i < n; i++) {
				const dx = x[par[i]] - x[gpar[i]], dy = y[par[i]] - y[gpar[i]];
				const d = Math.hypot(dx, dy) || 1;
				const ux = dx / d, uy = dy / d;
				x[i] = px[i] = x[par[i]] + (ux * cr[i] - uy * sr[i]) * len[i];
				y[i] = py[i] = y[par[i]] + (ux * sr[i] + uy * cr[i]) * len[i];
			}
			const saved = env.scrollVel;
			env.scrollVel = 0;
			for (let i = 0; i < 80; i++) step(1 / 120, env);
			env.scrollVel = saved;
			for (const l of leaves) if (l.state !== 0) l.state = 0;
		},
		burst: (bx, by) => {
			for (let i = 2; i < n; i++) {
				const dx = x[i] - bx, dy = y[i] - by;
				const d = Math.hypot(dx, dy);
				if (d < 260 * scale && d > 1) {
					const f = (1 - d / (260 * scale)) * 7;
					px[i] -= (dx / d) * f;
					py[i] -= (dy / d) * f;
				}
			}
			for (const l of leaves) {
				if (l.state === 0 && Math.hypot(l.x - bx, l.y - by) < 200 * scale && Math.random() < 0.5) {
					l.state = 1;
					l.vx = (l.x - bx) * 0.6;
					l.vy = -60;
					l.spin = (Math.random() - 0.5) * 6;
				}
			}
		},
	};
};

