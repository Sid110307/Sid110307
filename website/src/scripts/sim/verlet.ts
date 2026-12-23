export class Verlet {
	n = 0;
	x: Float32Array;
	y: Float32Array;
	px: Float32Array;
	py: Float32Array;
	inv: Float32Array;
	la: number[] = [];
	lb: number[] = [];
	lr: number[] = [];
	lk: number[] = [];
	grabbed = -1;
	gx = 0;
	gy = 0;

	constructor(capacity: number) {
		this.x = new Float32Array(capacity);
		this.y = new Float32Array(capacity);
		this.px = new Float32Array(capacity);
		this.py = new Float32Array(capacity);
		this.inv = new Float32Array(capacity);
	}

	node(x: number, y: number, pinned = false, mass = 1) {
		const i = this.n++;
		this.x[i] = this.px[i] = x;
		this.y[i] = this.py[i] = y;
		this.inv[i] = pinned ? 0 : 1 / mass;
		return i;
	}

	link(a: number, b: number, rest?: number, k = 1) {
		this.la.push(a);
		this.lb.push(b);
		this.lr.push(rest ?? Math.hypot(this.x[a] - this.x[b], this.y[a] - this.y[b]));
		this.lk.push(k);
	}

	reset() {
		this.n = 0;
		this.la.length = this.lb.length = this.lr.length = this.lk.length = 0;
		this.grabbed = -1;
	}

	pinTo(i: number, x: number, y: number) {
		this.x[i] = this.px[i] = x;
		this.y[i] = this.py[i] = y;
	}

	step(h: number, gx: number, gy: number, damping: number, iterations: number) {
		const { x, y, px, py, inv, n } = this;
		const hh = h * h;
		for (let i = 0; i < n; i++) {
			if (inv[i] === 0) continue;
			const vx = (x[i] - px[i]) * damping;
			const vy = (y[i] - py[i]) * damping;
			px[i] = x[i];
			py[i] = y[i];
			x[i] += vx + gx * hh;
			y[i] += vy + gy * hh;
		}
		if (this.grabbed >= 0) {
			const g = this.grabbed;
			x[g] += (this.gx - x[g]) * 0.35;
			y[g] += (this.gy - y[g]) * 0.35;
		}
		const m = this.la.length;
		for (let it = 0; it < iterations; it++) {
			for (let c = 0; c < m; c++) {
				const a = this.la[c], b = this.lb[c];
				const dx = x[b] - x[a], dy = y[b] - y[a];
				const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
				const wa = inv[a], wb = inv[b];
				const ws = wa + wb;
				if (ws === 0) continue;
				const diff = ((d - this.lr[c]) / d) * this.lk[c] / ws;
				x[a] += dx * diff * wa;
				y[a] += dy * diff * wa;
				x[b] -= dx * diff * wb;
				y[b] -= dy * diff * wb;
			}
		}
	}

	nearest(px: number, py: number, radius: number, from = 0, to = this.n) {
		let best = -1;
		let bestD = radius * radius;
		for (let i = from; i < to; i++) {
			const d = (this.x[i] - px) ** 2 + (this.y[i] - py) ** 2;
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		}
		return best;
	}

	push(cx: number, cy: number, vx: number, vy: number, radius: number, repel: number, drag: number, h: number) {
		const r2 = radius * radius;
		for (let i = 0; i < this.n; i++) {
			if (this.inv[i] === 0) continue;
			const dx = this.x[i] - cx, dy = this.y[i] - cy;
			const d2 = dx * dx + dy * dy;
			if (d2 >= r2 || d2 < 0.01) continue;
			const d = Math.sqrt(d2);
			const f = 1 - d / radius;
			this.px[i] -= ((dx / d) * repel * f + vx * drag * f) * h;
			this.py[i] -= ((dy / d) * repel * f + vy * drag * f) * h;
		}
	}
}
