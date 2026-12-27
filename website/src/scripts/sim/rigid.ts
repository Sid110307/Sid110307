import type { Sprite } from "./sprites.ts";

export interface Body {
	x: number;
	y: number;
	a: number;
	vx: number;
	vy: number;
	w: number;
	im: number;
	ii: number;
	hw: number;
	hh: number;
	r: number;
	local: number[];
	sprite: Sprite;
	group: number;
	rest: number;
	alpha: number;
	target: number;
}

const SLEEP_AFTER = 0.7;

export class RigidWorld {
	bodies: Body[] = [];
	x0 = 0;
	x1 = 100;
	y0 = 0;
	y1 = 100;
	gravity = 1800;
	restitution = 0.32;
	friction = 0.55;
	grabbed: Body | null = null;
	private ax = 0;
	private ay = 0;
	private tx = 0;
	private ty = 0;
	private cx = new Float32Array(0);
	private cy = new Float32Array(0);
	private cr = new Float32Array(0);
	private co = new Int32Array(0);
	private next = new Int32Array(0);
	private head = new Int32Array(2048).fill(-1);
	private cell = 40;
	private asleep = new Float32Array(0);

	clear() {
		this.bodies = [];
		this.grabbed = null;
	}

	setBounds(x0: number, x1: number, y1: number) {
		this.x0 = x0;
		this.x1 = x1;
		this.y1 = y1;
	}

	add(sprite: Sprite, group = 0): Body {
		const { w, h } = sprite;
		const r = h * 0.48;
		const n = Math.max(1, Math.ceil((w - h) / (r * 1.3)) + 1);
		const local: number[] = [];
		const span = w / 2 - r;
		for (let i = 0; i < n; i++) local.push(n === 1 ? 0 : -span + (2 * span * i) / (n - 1), 0);
		const m = w * h * 0.001;
		const body: Body = {
			x: 0, y: 0, a: 0, vx: 0, vy: 0, w: 0,
			im: 1 / m, ii: 1 / (m * (w * w + h * h) / 12 * 1.1),
			hw: w / 2, hh: h / 2, r, local, sprite, group, rest: 0, alpha: 1, target: 1,
		};
		this.bodies.push(body);
		this.asleep = new Float32Array(this.bodies.length);
		this.cell = Math.max(this.cell, r * 2.2);
		return body;
	}

	wake() {
		this.asleep.fill(0);
	}

	pick(px: number, py: number): Body | null {
		let best: Body | null = null;
		let bestD = 1e9;
		for (const b of this.bodies) {
			if (b.alpha < 0.3) continue;
			const c = Math.cos(b.a), s = Math.sin(b.a);
			for (let k = 0; k < b.local.length; k += 2) {
				const wx = b.x + c * b.local[k] - s * b.local[k + 1];
				const wy = b.y + s * b.local[k] + c * b.local[k + 1];
				const d = Math.hypot(px - wx, py - wy);
				if (d < b.r + 8 && d < bestD) {
					bestD = d;
					best = b;
				}
			}
		}
		return best;
	}

	grab(px: number, py: number): boolean {
		const b = this.pick(px, py);
		if (!b) return false;
		const dx = px - b.x, dy = py - b.y;
		const c = Math.cos(-b.a), s = Math.sin(-b.a);
		this.ax = dx * c - dy * s;
		this.ay = dx * s + dy * c;
		this.tx = px;
		this.ty = py;
		this.grabbed = b;
		this.wake();
		return true;
	}

	move(px: number, py: number) {
		this.tx = px;
		this.ty = py;
	}

	drop() {
		this.grabbed = null;
	}

	step(h: number, subs = 2) {
		const dt = h / subs;
		for (let s = 0; s < subs; s++) this.substep(dt);
	}

	private substep(dt: number) {
		const bodies = this.bodies;
		const n = bodies.length;
		const g = this.gravity;
		for (let i = 0; i < n; i++) {
			const b = bodies[i];
			if (this.asleep[i] >= SLEEP_AFTER && b !== this.grabbed) continue;
			b.vy += g * dt;
			const damp = 1 - 0.18 * dt;
			b.vx *= damp;
			b.vy *= damp;
			b.w *= 1 - 0.9 * dt;
			if (b === this.grabbed) {
				const c = Math.cos(b.a), s = Math.sin(b.a);
				const rx = c * this.ax - s * this.ay;
				const ry = s * this.ax + c * this.ay;
				const wx = b.x + rx, wy = b.y + ry;
				const avx = b.vx - b.w * ry, avy = b.vy + b.w * rx;
				let fx = 360 * (this.tx - wx) - 36 * avx;
				let fy = 360 * (this.ty - wy) - 36 * avy;
				const fm = Math.hypot(fx, fy);
				if (fm > 16000) {
					fx *= 16000 / fm;
					fy *= 16000 / fm;
				}
				b.vx += fx * dt;
				b.vy += fy * dt;
				b.w += (rx * fy - ry * fx) * (b.ii / b.im) * dt;
			}
			b.x += b.vx * dt;
			b.y += b.vy * dt;
			b.a += b.w * dt;
		}
		this.collide();
		for (let i = 0; i < n; i++) {
			const b = bodies[i];
			if (this.asleep[i] >= SLEEP_AFTER) continue;
			const sp = b.vx * b.vx + b.vy * b.vy + b.w * b.w * b.hh * b.hh;
			if (sp < 90 && b !== this.grabbed) this.asleep[i] += dt;
			else this.asleep[i] = 0;
			if (this.asleep[i] >= SLEEP_AFTER) {
				b.vx = b.vy = b.w = 0;
			}
		}
	}

	private collide() {
		const bodies = this.bodies;
		let total = 0;
		for (const b of bodies) total += b.local.length / 2;
		if (this.cx.length < total) {
			this.cx = new Float32Array(total);
			this.cy = new Float32Array(total);
			this.cr = new Float32Array(total);
			this.co = new Int32Array(total);
			this.next = new Int32Array(total);
		}
		this.head.fill(-1);
		const cell = this.cell;
		const mask = this.head.length - 1;
		let k = 0;
		for (let i = 0; i < bodies.length; i++) {
			const b = bodies[i];
			const c = Math.cos(b.a), s = Math.sin(b.a);
			for (let j = 0; j < b.local.length; j += 2) {
				const wx = b.x + c * b.local[j] - s * b.local[j + 1];
				const wy = b.y + s * b.local[j] + c * b.local[j + 1];
				this.cx[k] = wx;
				this.cy[k] = wy;
				this.cr[k] = b.r;
				this.co[k] = i;
				const hx = Math.floor(wx / cell), hy = Math.floor(wy / cell);
				const key = ((hx * 73856093) ^ (hy * 19349663)) & mask;
				this.next[k] = this.head[key];
				this.head[key] = k;
				k++;
			}
		}
		for (let c = 0; c < k; c++) {
			const oi = this.co[c];
			const hx = Math.floor(this.cx[c] / cell), hy = Math.floor(this.cy[c] / cell);
			for (let ox = -1; ox <= 1; ox++) {
				for (let oy = -1; oy <= 1; oy++) {
					const key = (((hx + ox) * 73856093) ^ ((hy + oy) * 19349663)) & mask;
					for (let d = this.head[key]; d !== -1; d = this.next[d]) {
						if (d <= c) continue;
						const oj = this.co[d];
						if (oj === oi) continue;
						const dx = this.cx[d] - this.cx[c];
						const dy = this.cy[d] - this.cy[c];
						const rr = this.cr[c] + this.cr[d];
						const d2 = dx * dx + dy * dy;
						if (d2 >= rr * rr || d2 < 1e-6) continue;
						const dist = Math.sqrt(d2);
						const nx = dx / dist, ny = dy / dist;
						const pen = rr - dist;
						this.resolve(oi, oj, this.cx[c] + nx * (this.cr[c] - pen * 0.5), this.cy[c] + ny * (this.cr[c] - pen * 0.5), nx, ny, pen);
					}
				}
			}
			const r = this.cr[c];
			const x = this.cx[c], y = this.cy[c];
			if (x - r < this.x0) this.resolve(oi, -1, this.x0, y, -1, 0, this.x0 - (x - r));
			if (x + r > this.x1) this.resolve(oi, -1, this.x1, y, 1, 0, x + r - this.x1);
			if (y - r < this.y0) this.resolve(oi, -1, x, this.y0, 0, -1, this.y0 - (y - r));
			if (y + r > this.y1) this.resolve(oi, -1, x, this.y1, 0, 1, y + r - this.y1);
		}
	}

	private resolve(i: number, j: number, px: number, py: number, nx: number, ny: number, pen: number) {
		const A = this.bodies[i];
		const B = j >= 0 ? this.bodies[j] : null;
		const sa = this.asleep[i] >= SLEEP_AFTER && A !== this.grabbed;
		const sb = B ? this.asleep[j] >= SLEEP_AFTER && B !== this.grabbed : true;
		if (sa && sb) return;
		const ima = sa ? 0 : A.im, iia = sa ? 0 : A.ii;
		const imb = !B || sb ? 0 : B.im, iib = !B || sb ? 0 : B.ii;
		const rax = px - A.x, ray = py - A.y;
		const rbx = B ? px - B.x : 0, rby = B ? py - B.y : 0;
		const slop = 0.4;
		const corr = Math.max(pen - slop, 0) * 0.45 / (ima + imb || 1);
		if (!sa) {
			A.x -= nx * corr * ima;
			A.y -= ny * corr * ima;
		}
		if (B && !sb) {
			B.x += nx * corr * imb;
			B.y += ny * corr * imb;
		}
		const avx = A.vx - A.w * ray, avy = A.vy + A.w * rax;
		const bvx = B ? B.vx - B.w * rby : 0, bvy = B ? B.vy + B.w * rbx : 0;
		let rvx = bvx - avx, rvy = bvy - avy;
		const vn = rvx * nx + rvy * ny;
		if (vn >= 0) return;
		const ran = rax * ny - ray * nx;
		const rbn = rbx * ny - rby * nx;
		const kn = ima + imb + ran * ran * iia + rbn * rbn * iib;
		if (kn <= 0) return;
		const e = vn < -220 ? this.restitution : 0;
		const jn = -(1 + e) * vn / kn;
		if (sa && jn > 40) this.wakeBody(i);
		if (sb && B && jn > 40) this.wakeBody(j);
		if (!sa) {
			A.vx -= nx * jn * ima;
			A.vy -= ny * jn * ima;
			A.w -= (rax * ny * jn - ray * nx * jn) * iia;
		}
		if (B && !sb) {
			B.vx += nx * jn * imb;
			B.vy += ny * jn * imb;
			B.w += (rbx * ny * jn - rby * nx * jn) * iib;
		}
		const avx2 = A.vx - A.w * ray, avy2 = A.vy + A.w * rax;
		const bvx2 = B ? B.vx - B.w * rby : 0, bvy2 = B ? B.vy + B.w * rbx : 0;
		rvx = bvx2 - avx2;
		rvy = bvy2 - avy2;
		const tx = -ny, ty = nx;
		const vt = rvx * tx + rvy * ty;
		const rat = rax * ty - ray * tx;
		const rbt = rbx * ty - rby * tx;
		const kt = ima + imb + rat * rat * iia + rbt * rbt * iib;
		if (kt <= 0) return;
		let jt = -vt / kt;
		const maxF = this.friction * jn;
		jt = jt > maxF ? maxF : jt < -maxF ? -maxF : jt;
		if (!sa) {
			A.vx -= tx * jt * ima;
			A.vy -= ty * jt * ima;
			A.w -= (rax * ty * jt - ray * tx * jt) * iia;
		}
		if (B && !sb) {
			B.vx += tx * jt * imb;
			B.vy += ty * jt * imb;
			B.w += (rbx * ty * jt - rby * tx * jt) * iib;
		}
	}

	private wakeBody(i: number) {
		this.asleep[i] = 0;
	}

	kick(x: number, y: number, radius: number, strength: number) {
		for (let i = 0; i < this.bodies.length; i++) {
			const b = this.bodies[i];
			const dx = b.x - x, dy = b.y - y;
			const d = Math.hypot(dx, dy);
			if (d < radius && d > 0.01) {
				const f = (1 - d / radius) * strength;
				b.vx += (dx / d) * f;
				b.vy += (dy / d) * f - f * 0.25;
				b.w += (dx / d) * f * 0.012;
				this.asleep[i] = 0;
			}
		}
	}

	draw(ctx: CanvasRenderingContext2D, alpha: number) {
		for (const b of this.bodies) {
			const a = alpha * b.alpha;
			if (a < 0.01) continue;
			ctx.globalAlpha = a;
			ctx.save();
			ctx.translate(b.x, b.y);
			ctx.rotate(b.a);
			ctx.drawImage(b.sprite.canvas, -b.hw, -b.hh, b.sprite.w, b.sprite.h);
			ctx.restore();
		}
		ctx.globalAlpha = 1;
	}
}
