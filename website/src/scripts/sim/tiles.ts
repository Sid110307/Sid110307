import { RigidWorld } from "./rigid.ts";
import { chipSprite } from "./sprites.ts";
import { clamp, type Actor, type RGB } from "./types.ts";

const hex = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;

export const createTiles = (labels: string[]): Actor => {
	const scene = "scatter";
	const world = new RigidWorld();
	let idle = 0;
	let released = false;

	const layout: Actor["layout"] = (env) => {
		const { layout: l, palette, scale } = env;
		const box = l.boxes[scene];
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const fontPx = clamp(l.compact ? l.width * 0.036 : l.width * 0.0125, 13, 32);
		const fills = [palette.calm, palette.water, palette.circuit, palette.memory, palette.tree, palette.surface];
		world.clear();
		const count = l.compact ? Math.min(10, labels.length) : labels.length;
		for (let i = 0; i < count; i++) {
			const f = fills[i % fills.length];
			const dark = i % fills.length !== fills.length - 1;
			const sprite = chipSprite(labels[i], fontPx, dark ? hex(f) : hex([34, 44, 78]), dark ? hex(palette.bg) : hex(palette.ink), dpr);
			world.add(sprite, i % fills.length);
		}
		world.gravity = 1900 * scale;
		enter(env);
	};

	const enter: Actor["enter"] = (env) => {
		const box = env.layout.boxes[scene];
		world.setBounds(0, document.documentElement.clientWidth, document.documentElement.clientHeight);
		const gap = Math.max(8, (world.bodies[0]?.sprite.h ?? 30) * 0.3);
		const maxW = box.w * 0.88;
		const rows: { items: typeof world.bodies; w: number; h: number }[] = [];
		let cur = { items: [] as typeof world.bodies, w: 0, h: 0 };
		for (const b of world.bodies) {
			const w = b.sprite.w;
			if (cur.items.length && cur.w + gap + w > maxW) {
				rows.push(cur);
				cur = { items: [], w: 0, h: 0 };
			}
			cur.w += (cur.items.length ? gap : 0) + w;
			cur.h = Math.max(cur.h, b.sprite.h);
			cur.items.push(b);
		}
		if (cur.items.length) rows.push(cur);
		const total = rows.reduce((t, row) => t + row.h, 0) + gap * Math.max(0, rows.length - 1);
		let y = box.y + (box.h - total) / 2;
		for (const row of rows) {
			let x = box.x + (box.w - row.w) / 2;
			for (const b of row.items) {
				b.x = x + b.sprite.w / 2;
				b.y = y + row.h / 2;
				b.a = 0;
				b.vx = b.vy = b.w = 0;
				x += b.sprite.w + gap;
			}
			y += row.h + gap;
		}
		released = false;
		idle = 0;
	};

	const release = () => {
		if (released) return;
		released = true;
		for (const b of world.bodies) {
			b.vx = (Math.random() - 0.5) * 90;
			b.w = (Math.random() - 0.5) * 2.4;
		}
		world.wake();
		idle = 0;
	};

	const step: Actor["step"] = (h, env) => {
		const p = env.pointer;
		const sv = Math.abs(env.scrollVel);
		if (!released) {
			if (p.active || p.down || sv > 500) release();
			else return;
		}
		idle += h;
		const { clientWidth, clientHeight } = document.documentElement;
		if (clientWidth !== world.x1 || clientHeight !== world.y1) {
			world.setBounds(0, clientWidth, clientHeight);
			world.wake();
		}
		if (sv > 500) {
			const k = (sv - 500) * 0.55 * h;
			for (const b of world.bodies) {
				b.vy -= k * (0.6 + Math.random());
				b.vx += (Math.random() - 0.5) * sv * 0.25 * h;
			}
			world.wake();
			idle = 0;
		}
		if (p.active && !world.grabbed && !p.down) {
			const rad = p.radius * 1.1;
			for (const b of world.bodies) {
				const dx = b.x - p.x, dy = b.y - p.y;
				const d = Math.hypot(dx, dy);
				if (d < rad && d > 0.5) {
					const f = (1 - d / rad) * 1300 * env.scale * h;
					b.vx += (dx / d) * f;
					b.vy += (dy / d) * f;
					b.w += (dx / d) * f * 0.004;
				}
			}
			world.wake();
			idle = 0;
		}
		if (idle > 16) {
			idle = 0;
			for (const b of world.bodies) {
				b.vy -= 700 * env.scale * (0.6 + Math.random() * 0.8);
				b.vx += (Math.random() - 0.5) * 360;
				b.w += (Math.random() - 0.5) * 8;
			}
			world.wake();
		}
		world.step(h, 3);
	};

	return {
		scene,
		layout,
		enter,
		step,
		draw: (ctx, alpha) => world.draw(ctx, alpha),
		settle: (env) => enter(env),
		hover: (x, y) => world.pick(x, y) !== null,
		grab: (x, y) => {
			if (!world.pick(x, y)) return false;
			release();
			idle = 0;
			return world.grab(x, y);
		},
		move: (x, y) => world.move(x, y),
		drop: () => world.drop(),
		burst: (x, y, env) => {
			release();
			world.kick(x, y, 280 * env.scale, 1100 * env.scale);
			idle = 0;
		},
	};
};

