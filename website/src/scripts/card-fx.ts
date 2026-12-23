import { WaveField } from "./sim/wave.ts";

interface Fx {
	step: (h: number) => void;
	draw: (ctx: CanvasRenderingContext2D, rgb: string) => void;
	poke: (x: number, y: number, vx: number, vy: number) => void;
	resize: (w: number, h: number) => void;
}

interface Live {
	fx: Fx;
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	dpr: number;
	rgb: string;
}

const cards = Array.from(document.querySelectorAll<HTMLElement>(".pcard[data-fx]"));
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (cards.length && !reduced) {
	const H = 1 / 60;

	const ripple = (): Fx => {
		const cell = 15;
		let wave = new WaveField(4, 4);
		let t = 1;
		return {
			resize(w, h) {
				wave = new WaveField(Math.max(4, Math.floor(w / cell)), Math.max(4, Math.floor(h / cell)));
			},
			step(dt) {
				wave.step();
				t -= dt;
				if (t < 0) {
					t = 1.6 + Math.random() * 2;
					wave.drop(2 + Math.random() * (wave.cols - 4), 2 + Math.random() * (wave.rows - 4), 1.2, 0.8);
				}
			},
			poke(x, y, vx, vy) {
				const s = Math.hypot(vx, vy);
				if (s > 60) wave.drop(x / cell, y / cell, 1.1, Math.min(0.5, s / 2400));
			},
			draw(ctx, rgb) {
				ctx.beginPath();
				for (let j = 0; j < wave.rows; j++) {
					for (let i = 0; i < wave.cols; i++) {
						const r = 0.9 + Math.abs(wave.h[j * wave.cols + i]) * 4.2;
						const cx = i * cell + cell / 2;
						const cy = j * cell + cell / 2;
						ctx.moveTo(cx + r, cy);
						ctx.arc(cx, cy, r, 0, 6.2832);
					}
				}
				ctx.fillStyle = `rgba(${rgb},0.34)`;
				ctx.fill();
			},
		};
	};

	const strings = (): Fx => {
		const N = 90;
		const rows = 3;
		let w = 0;
		let h = 0;
		const y = Array.from({ length: rows }, () => new Float32Array(N));
		const v = Array.from({ length: rows }, () => new Float32Array(N));
		let t = 0.5;
		return {
			resize(nw, nh) {
				w = nw;
				h = nh;
			},
			step(dt) {
				for (let r = 0; r < rows; r++) {
					for (let k = 1; k < N - 1; k++) v[r][k] += (y[r][k - 1] + y[r][k + 1] - 2 * y[r][k]) * 0.5;
					for (let k = 1; k < N - 1; k++) {
						v[r][k] *= 0.992;
						y[r][k] += v[r][k];
					}
				}
				t -= dt;
				if (t < 0) {
					t = 1.4 + Math.random() * 2.5;
					v[Math.floor(Math.random() * rows)][5 + Math.floor(Math.random() * (N - 10))] += 7;
				}
			},
			poke(x, py, _vx, vy) {
				for (let r = 0; r < rows; r++) {
					if (Math.abs(py - h * (0.55 + r * 0.14)) < 14 && Math.abs(vy) > 40) {
						const k = Math.max(2, Math.min(N - 3, Math.round((x / w) * (N - 1))));
						v[r][k] += Math.max(-9, Math.min(9, vy * 0.02));
					}
				}
			},
			draw(ctx, rgb) {
				ctx.lineWidth = 2;
				ctx.strokeStyle = `rgba(${rgb},0.42)`;
				for (let r = 0; r < rows; r++) {
					const sy = h * (0.55 + r * 0.14);
					ctx.beginPath();
					for (let k = 0; k < N; k++) {
						const px = (k / (N - 1)) * w;
						if (k === 0) ctx.moveTo(px, sy + y[r][k]);
						else ctx.lineTo(px, sy + y[r][k]);
					}
					ctx.stroke();
				}
			},
		};
	};

	const bits = (): Fx => {
		const cell = 17;
		let cols = 3;
		let rows = 3;
		let e = new Float32Array(9);
		let tmp = new Float32Array(9);
		let t = 0.2;
		return {
			resize(w, h) {
				cols = Math.max(3, Math.floor(w / cell));
				rows = Math.max(3, Math.floor(h / cell));
				e = new Float32Array(cols * rows);
				tmp = new Float32Array(cols * rows);
			},
			step(dt) {
				for (let j = 1; j < rows - 1; j++) {
					for (let i = 1; i < cols - 1; i++) {
						const k = j * cols + i;
						const avg = (e[k - 1] + e[k + 1] + e[k - cols] + e[k + cols]) * 0.25;
						tmp[k] = Math.max(0, e[k] * 0.93 + (avg - e[k]) * 0.2 + (avg > 0.35 ? 0.03 : 0));
					}
				}
				const s = e;
				e = tmp;
				tmp = s;
				t -= dt;
				if (t < 0) {
					t = 0.15 + Math.random() * 0.5;
					e[Math.floor(Math.random() * cols * rows)] = 0.9;
				}
			},
			poke(x, y) {
				const ci = Math.floor(x / cell);
				const cj = Math.floor(y / cell);
				for (let j = cj - 1; j <= cj + 1; j++) {
					for (let i = ci - 1; i <= ci + 1; i++) {
						if (i > 0 && j > 0 && i < cols - 1 && j < rows - 1) e[j * cols + i] = 1;
					}
				}
			},
			draw(ctx, rgb) {
				for (let b = 0; b < 3; b++) {
					ctx.beginPath();
					for (let j = 0; j < rows; j++) {
						for (let i = 0; i < cols; i++) {
							const v = e[j * cols + i];
							if ((v > 0.66 ? 2 : v > 0.3 ? 1 : 0) !== b) continue;
							const s = 2 + v * (cell - 5);
							ctx.rect(i * cell + (cell - s) / 2, j * cell + (cell - s) / 2, s, s);
						}
					}
					ctx.fillStyle = `rgba(${rgb},${[0.12, 0.28, 0.5][b]})`;
					ctx.fill();
				}
			},
		};
	};

	const drops = (): Fx => {
		const n = 13;
		const px = new Float32Array(n);
		const py = new Float32Array(n);
		const vx = new Float32Array(n);
		const vy = new Float32Array(n);
		const r = new Float32Array(n);
		let w = 1;
		let h = 1;
		return {
			resize(nw, nh) {
				w = nw;
				h = nh;
				for (let i = 0; i < n; i++) {
					r[i] = 5 + ((i * 7) % 9);
					px[i] = Math.random() * w;
					py[i] = Math.random() * h * 0.6;
				}
			},
			step() {
				for (let i = 0; i < n; i++) {
					vy[i] += 900 * H;
					vx[i] *= 0.996;
					px[i] += vx[i] * H;
					py[i] += vy[i] * H;
					if (py[i] > h - r[i]) {
						py[i] = h - r[i];
						vy[i] *= -0.72;
						if (Math.abs(vy[i]) < 30) vy[i] = 0;
					}
					if (px[i] < r[i]) {
						px[i] = r[i];
						vx[i] *= -0.7;
					}
					if (px[i] > w - r[i]) {
						px[i] = w - r[i];
						vx[i] *= -0.7;
					}
					for (let j = i + 1; j < n; j++) {
						const dx = px[j] - px[i];
						const dy = py[j] - py[i];
						const d = Math.hypot(dx, dy);
						const m = r[i] + r[j];
						if (d < m && d > 0.01) {
							const nx = dx / d;
							const ny = dy / d;
							const push = (m - d) * 0.5;
							px[i] -= nx * push;
							py[i] -= ny * push;
							px[j] += nx * push;
							py[j] += ny * push;
							const rel = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny;
							if (rel < 0) {
								vx[i] += nx * rel;
								vy[i] += ny * rel;
								vx[j] -= nx * rel;
								vy[j] -= ny * rel;
							}
						}
					}
				}
			},
			poke(x, y, mvx, mvy) {
				for (let i = 0; i < n; i++) {
					const dx = px[i] - x;
					const dy = py[i] - y;
					const d = Math.hypot(dx, dy);
					if (d < 70 && d > 0.5) {
						const f = (1 - d / 70) * 21;
						vx[i] += (dx / d) * f + mvx * 0.02;
						vy[i] += (dy / d) * f + mvy * 0.02 - 14;
					}
				}
			},
			draw(ctx, rgb) {
				for (let b = 0; b < 2; b++) {
					ctx.beginPath();
					for (let i = b; i < n; i += 2) {
						ctx.moveTo(px[i] + r[i], py[i]);
						ctx.arc(px[i], py[i], r[i], 0, 6.2832);
					}
					ctx.fillStyle = `rgba(${rgb},${b ? 0.32 : 0.18})`;
					ctx.fill();
				}
			},
		};
	};

	const makers: Record<string, () => Fx> = { ripple, string: strings, bits, drops };
	const live = new Set<Live>();
	let raf = 0;
	let last = 0;
	let acc = 0;

	const frame = (now: number) => {
		raf = requestAnimationFrame(frame);
		acc += Math.min(0.1, (now - last) / 1000);
		last = now;
		let steps = 0;
		while (acc >= H && steps < 3) {
			for (const item of live) item.fx.step(H);
			acc -= H;
			steps++;
		}
		for (const item of live) {
			item.ctx.setTransform(item.dpr, 0, 0, item.dpr, 0, 0);
			item.ctx.clearRect(0, 0, item.w, item.h);
			item.fx.draw(item.ctx, item.rgb);
		}
	};
	const sync = () => {
		const run = live.size > 0 && !document.hidden;
		if (run && !raf) {
			last = performance.now();
			raf = requestAnimationFrame(frame);
		} else if (!run && raf) {
			cancelAnimationFrame(raf);
			raf = 0;
		}
	};
	document.addEventListener("visibilitychange", sync);

	for (const card of cards) {
		const canvas = card.querySelector<HTMLCanvasElement>(".pcard__fx");
		const make = makers[card.dataset.fx ?? ""];
		if (!canvas || !make) continue;
		const fx = make();
		const item: Live = { fx, ctx: canvas.getContext("2d")!, w: 0, h: 0, dpr: 1, rgb: "255,255,255" };
		const measure = () => {
			item.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
			item.w = card.clientWidth;
			item.h = card.clientHeight;
			canvas.width = Math.round(item.w * item.dpr);
			canvas.height = Math.round(item.h * item.dpr);
			const m = getComputedStyle(card).color.match(/\d+/g);
			item.rgb = m ? m.slice(0, 3).join(",") : "255,255,255";
			fx.resize(item.w, item.h);
		};
		measure();
		new ResizeObserver(measure).observe(card);
		let lx = 0;
		let ly = 0;
		let lt = 0;
		card.addEventListener("pointermove", (e) => {
			if (e.pointerType === "touch") return;
			const rect = card.getBoundingClientRect();
			const x = e.clientX - rect.left;
			const y = e.clientY - rect.top;
			const now = performance.now();
			const dt = Math.max(8, now - lt) / 1000;
			fx.poke(x, y, (x - lx) / dt, (y - ly) / dt);
			lx = x;
			ly = y;
			lt = now;
		});
		new IntersectionObserver(
			(entries) => {
				if (entries[0].isIntersecting) live.add(item);
				else live.delete(item);
				sync();
			},
			{ rootMargin: "80px" },
		).observe(card);
	}
}
