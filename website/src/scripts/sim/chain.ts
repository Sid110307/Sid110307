import { Verlet } from "./verlet.ts";
import { chipSprite, type Sprite } from "./sprites.ts";
import { clamp, rgba, type Actor, type RGB } from "./types.ts";

const hex = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

export const createChain = (labels: string[]): Actor => {
	const sys = new Verlet(96);
	let chips: { node: number; sprite: Sprite }[] = [];
	let tops: number[] = [];
	let scale = 1;
	let time = 0;
	let layoutXs: number[] = [];
	let spacing = 40;
	let perChain = 5;
	let sprites: Sprite[] = [];

	const build = (swing: boolean) => {
		sys.reset();
		chips = [];
		tops = [];
		layoutXs.forEach((bx, c) => {
			tops.push(sys.n);
			let prev = -1;
			for (let i = 0; i <= perChain; i++) {
				const off = swing ? Math.sin(i * 0.5 + c) * 10 * scale * (i / perChain) : 0;
				const idx = sys.node(bx + off, -14 + i * spacing, i === 0, i === 0 ? 1 : 1.6);
				if (prev >= 0) sys.link(prev, idx, spacing);
				if (i > 0) chips.push({ node: idx, sprite: sprites[(c * 2 + i - 1) % sprites.length] });
				prev = idx;
			}
		});
	};

	const layout: Actor["layout"] = (env) => {
		const box = env.layout.boxes.contact;
		const { palette } = env;
		scale = env.scale;
		const compact = env.layout.compact;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const fontPx = clamp(compact ? env.layout.width * 0.036 : env.layout.width * 0.013, 13, compact ? 18 : 30);
		const fills = [palette.calm, palette.water, palette.circuit, palette.memory, palette.tree, palette.lift];
		sprites = labels.map((t, i) => chipSprite(t, fontPx, hex(fills[i % fills.length]), hex(palette.bg), dpr));
		const chains = compact ? 3 : 3;
		perChain = compact ? 4 : 6;
		spacing = fontPx * 2.9;
		layoutXs = Array.from({ length: chains }, (_, i) => box.x + box.w * (0.14 + (0.72 * i) / (chains - 1)));
		build(false);
	};

	const step: Actor["step"] = (h, env) => {
		time += h;
		const p = env.pointer;
		if (p.active) sys.push(p.x, p.y, p.vx, p.vy, 110 * scale, 1000 * scale, 0.8, h);
		const sv = env.scrollVel;
		if (Math.abs(sv) > 60) {
			for (let c = 0; c < tops.length; c++) {
				const dir = c % 2 ? 1 : -1;
				for (let i = 1; i <= perChain; i++) sys.px[tops[c] + i] -= dir * sv * 0.0016 * h * 60 * (i / perChain);
			}
		}
		sys.step(h, Math.sin(time * 0.6) * 50, 1800 * scale, 0.9965, 6);
		if (sys.grabbed >= 0 && !p.down) sys.grabbed = -1;
	};

	const draw: Actor["draw"] = (ctx, alpha, env) => {
		ctx.lineCap = "round";
		ctx.strokeStyle = rgba(env.palette.ink, 0.55 * alpha);
		ctx.lineWidth = 2 * scale;
		for (const t of tops) {
			ctx.beginPath();
			ctx.moveTo(sys.x[t], sys.y[t]);
			for (let i = 1; i <= perChain; i++) ctx.lineTo(sys.x[t + i], sys.y[t + i]);
			ctx.stroke();
		}
		ctx.globalAlpha = alpha;
		for (const c of chips) {
			const prev = c.node - 1;
			const ang = clamp(Math.atan2(sys.x[c.node] - sys.x[prev], sys.y[c.node] - sys.y[prev]) * -0.9, -0.6, 0.6);
			ctx.save();
			ctx.translate(sys.x[c.node], sys.y[c.node]);
			ctx.rotate(ang);
			ctx.drawImage(c.sprite.canvas, -c.sprite.w / 2, -c.sprite.h / 2, c.sprite.w, c.sprite.h);
			ctx.restore();
		}
		ctx.globalAlpha = 1;
	};

	const nearestChip = (x: number, y: number) => {
		let best = -1;
		let bd = (50 * scale) ** 2;
		for (const c of chips) {
			const d = (sys.x[c.node] - x) ** 2 + (sys.y[c.node] - y) ** 2;
			if (d < bd) {
				bd = d;
				best = c.node;
			}
		}
		return best;
	};

	return {
		scene: "contact",
		layout,
		enter: () => build(true),
		step,
		draw,
		settle: (env) => {
			build(false);
			for (let i = 0; i < 300; i++) step(1 / 120, { ...env, scrollVel: 0, pointer: { ...env.pointer, active: false } });
		},
		hover: (x, y) => nearestChip(x, y) >= 0,
		grab: (x, y) => {
			const i = nearestChip(x, y);
			if (i < 0) return false;
			sys.grabbed = i;
			sys.gx = x;
			sys.gy = y;
			return true;
		},
		move: (x, y) => {
			sys.gx = x;
			sys.gy = y;
		},
		drop: () => {
			sys.grabbed = -1;
		},
		burst: (x, y) => sys.push(x, y, 0, 0, 260 * scale, 2400 * scale, 0, 1 / 120),
	};
};
