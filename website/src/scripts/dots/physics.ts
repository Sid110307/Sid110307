import { mulberry32, type Formation } from "./formations.ts";

export interface Sim {
	n: number;
	px: Float32Array;
	py: Float32Array;
	vx: Float32Array;
	vy: Float32Array;
	stiff: Float32Array;
	damp: Float32Array;
	phase: Float32Array;
	delay: Float32Array;
	bulge: Float32Array;
	depth: Float32Array;
	tx: Float32Array;
	ty: Float32Array;
	tone: Float32Array;
	weight: Float32Array;
}

export type { Pointer } from "../sim/types.ts";
import type { Pointer } from "../sim/types.ts";

export const createSim = (n: number, width: number, height: number, seed = 7): Sim => {
	const rng = mulberry32(seed);
	const sim: Sim = {
		n,
		px: new Float32Array(n),
		py: new Float32Array(n),
		vx: new Float32Array(n),
		vy: new Float32Array(n),
		stiff: new Float32Array(n),
		damp: new Float32Array(n),
		phase: new Float32Array(n),
		delay: new Float32Array(n),
		bulge: new Float32Array(n),
		depth: new Float32Array(n),
		tx: new Float32Array(n),
		ty: new Float32Array(n),
		tone: new Float32Array(n),
		weight: new Float32Array(n),
	};
	for (let i = 0; i < n; i++) {
		sim.px[i] = rng() * width;
		sim.py[i] = rng() * height;
		sim.stiff[i] = 34 + rng() * 46;
		const zeta = 0.52 + rng() * 0.3;
		sim.damp[i] = 2 * zeta * Math.sqrt(sim.stiff[i]);
		sim.phase[i] = rng() * Math.PI * 2;
		sim.delay[i] = rng();
		sim.bulge[i] = (rng() - 0.5) * 0.7;
		sim.depth[i] = (rng() - 0.5) * 2;
	}
	return sim;
};

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const spun = (f: Formation, i: number, time: number, out: number[]) => {
	const sp = f.spin;
	if (!sp || f.weight[i] <= 0.31) {
		out[0] = f.x[i];
		out[1] = f.y[i];
		return;
	}
	const dx = f.x[i] - sp.cx;
	const dy = f.y[i] - sp.cy;
	const r = Math.sqrt(dx * dx + dy * dy);
	const ang = time * sp.rate * (0.25 + 1.5 * Math.exp((-r / sp.radius) * 1.6));
	const c = Math.cos(ang), s = Math.sin(ang);
	out[0] = sp.cx + dx * c - dy * s;
	out[1] = sp.cy + dx * s + dy * c;
};

const pa = [0, 0];
const pb = [0, 0];

export const blendTargets = (sim: Sim, a: Formation, b: Formation, m: number, time: number, sway = 1) => {
	const { n, tx, ty, tone, weight, delay, bulge, phase } = sim;
	const stagger = 0.62;
	const still = m <= 0.0005 || a === b;
	for (let i = 0; i < n; i++) {
		let x: number, y: number, tn: number, w: number;
		spun(a, i, time, pa);
		if (still) {
			x = pa[0];
			y = pa[1];
			tn = a.tone[i];
			w = a.weight[i];
		} else {
			const e = smooth(clamp01(m * (1 + stagger) - delay[i] * stagger));
			spun(b, i, time, pb);
			const dx = pb[0] - pa[0];
			const dy = pb[1] - pa[1];
			const curve = Math.sin(Math.PI * e) * bulge[i];
			x = pa[0] + dx * e - dy * curve;
			y = pa[1] + dy * e + dx * curve;
			tn = a.tone[i] + (b.tone[i] - a.tone[i]) * e;
			w = a.weight[i] + (b.weight[i] - a.weight[i]) * e;
		}
		const loose = w < 0.31 ? 11 : 1.3;
		tx[i] = x + Math.sin(time * 0.55 + phase[i]) * loose * sway;
		ty[i] = y + Math.cos(time * 0.43 + phase[i] * 1.3) * loose * sway;
		tone[i] = tn;
		weight[i] = w;
	}
};

export const step = (sim: Sim, h: number, pointer: Pointer, scrollVel: number, time: number, count = sim.n) => {
	const { px, py, vx, vy, stiff, damp, tx, ty, depth, phase } = sim;
	const radius = pointer.radius;
	const r2 = radius * radius;
	const kick = Math.max(-4200, Math.min(4200, scrollVel));
	const pull = pointer.pull;
	const wr = 300;
	const wr2 = wr * wr;
	for (let s = 0; s < 1; s++) {
		for (let i = 0; i < count; i++) {
			let ax = stiff[i] * (tx[i] - px[i]) - damp[i] * vx[i];
			let ay = stiff[i] * (ty[i] - py[i]) - damp[i] * vy[i];

			ay += -kick * depth[i] * 1.1;
			ax += Math.sin(phase[i] + py[i] * 0.012 + time * 1.7) * Math.abs(kick) * 0.16;

			if (pull > 0.01) {
				const wx = pointer.x - px[i];
				const wy = pointer.y - py[i];
				const w2 = wx * wx + wy * wy;
				if (w2 < wr2 && w2 > 16) {
					const d = Math.sqrt(w2);
					const f = (1 - d / wr) * pull * 3400;
					ax += (wx / d) * f - (wy / d) * f * 0.55;
					ay += (wy / d) * f + (wx / d) * f * 0.55;
				}
			}
			if (pointer.active) {
				const dx = px[i] - pointer.x;
				const dy = py[i] - pointer.y;
				const d2 = dx * dx + dy * dy;
				if (d2 < r2 && d2 > 0.01) {
					const d = Math.sqrt(d2);
					const f = (1 - d / radius) * (1 - d / radius) * pointer.strength;
					ax += (dx / d) * f + (-dy / d) * f * 0.3;
					ay += (dy / d) * f + (dx / d) * f * 0.3;
				}
			}
			vx[i] += ax * h;
			vy[i] += ay * h;
			px[i] += vx[i] * h;
			py[i] += vy[i] * h;
		}
	}
};

export const impulse = (sim: Sim, x: number, y: number, strength: number, radius: number) => {
	for (let i = 0; i < sim.n; i++) {
		const dx = sim.px[i] - x;
		const dy = sim.py[i] - y;
		const d = Math.hypot(dx, dy);
		if (d < radius && d > 0.01) {
			const f = (1 - d / radius) * strength;
			sim.vx[i] += (dx / d) * f;
			sim.vy[i] += (dy / d) * f;
		}
	}
};

export const settle = (sim: Sim) => {
	for (let i = 0; i < sim.n; i++) {
		sim.px[i] = sim.tx[i];
		sim.py[i] = sim.ty[i];
		sim.vx[i] = 0;
		sim.vy[i] = 0;
	}
};
