import { Verlet } from "./verlet.ts";
import { rgba, type Actor, type RGB } from "./types.ts";

export const createWires = (): Actor => {
	const sys = new Verlet(160);
	let ropes: { from: number; to: number; color: RGB; width: number }[] = [];
	let scale = 1;
	let time = 0;
	let tops: number[] = [];
	let xs: number[] = [];
	let lens: number[] = [];

	const build = (restart: boolean) => {
		sys.reset();
		ropes = [];
		tops = [];
		const N = 20;
		xs.forEach((bx, r) => {
			const from = sys.n;
			const seg = lens[r] / (N - 1);
			for (let i = 0; i < N; i++) {
				const sway = restart ? (i / N) * (r % 2 ? 26 : -26) * scale : 0;
				sys.node(bx + sway, -16 + i * seg, i === 0, i === N - 1 ? 4 : 1);
				if (i > 0) sys.link(sys.n - 2, sys.n - 1, seg);
			}
			ropes.push({ from, to: sys.n - 1, color: [255, 255, 255], width: 4.6 * scale });
			tops.push(from);
		});
	};

	const layout: Actor["layout"] = (env) => {
		const box = env.layout.boxes.circuit;
		scale = env.scale;
		const compact = env.layout.compact;
		const fr = compact ? [0.14, 0.4, 0.62, 0.86] : [0.08, 0.2, 0.82, 0.93];
		xs = fr.map((f) => box.x + box.w * f);
		const lh = box.h * (compact ? 0.62 : 0.42);
		lens = fr.map((_, i) => lh * (0.82 + ((i * 37) % 5) * 0.07));
		build(false);
		const pal = env.palette;
		const cols = [pal.circuit, pal.calm, pal.memory, pal.water];
		ropes.forEach((r, i) => (r.color = cols[i % cols.length]));
	};

	const enter: Actor["enter"] = (env) => {
		const cols = ropes.map((r) => r.color);
		build(true);
		ropes.forEach((r, i) => (r.color = cols[i]));
		void env;
	};

	const step: Actor["step"] = (h, env) => {
		time += h;
		const p = env.pointer;
		if (p.active) sys.push(p.x, p.y, p.vx, p.vy, 95 * scale, 900 * scale, 0.9, h);
		const sw = env.scrollVel;
		if (Math.abs(sw) > 60) {
			for (let r = 0; r < ropes.length; r++) {
				const dir = r % 2 ? 1 : -1;
				for (let i = ropes[r].from + 1; i <= ropes[r].to; i++) sys.px[i] -= dir * sw * 0.0018 * h * 60 * ((i - ropes[r].from) / 20);
			}
		}
		sys.step(h, Math.sin(time * 0.7) * 60, 1700 * scale, 0.9965, 7);
		if (sys.grabbed >= 0 && !p.down) sys.grabbed = -1;
	};

	const draw: Actor["draw"] = (ctx, alpha, env) => {
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		for (const r of ropes) {
			ctx.strokeStyle = rgba(r.color, 0.95 * alpha);
			ctx.lineWidth = r.width;
			ctx.beginPath();
			ctx.moveTo(sys.x[r.from], sys.y[r.from]);
			for (let i = r.from + 1; i <= r.to; i++) ctx.lineTo(sys.x[i], sys.y[i]);
			ctx.stroke();
			const a = r.to - 1, b = r.to;
			const ang = Math.atan2(sys.y[b] - sys.y[a], sys.x[b] - sys.x[a]) - Math.PI / 2;
			ctx.save();
			ctx.translate(sys.x[b], sys.y[b]);
			ctx.rotate(ang);
			const w = 15 * scale, hgt = 36 * scale;
			ctx.fillStyle = rgba(env.palette.surface, alpha);
			ctx.beginPath();
			ctx.roundRect(-w / 2, -hgt * 0.2, w, hgt, 3 * scale);
			ctx.fill();
			ctx.fillStyle = rgba(r.color, alpha);
			ctx.fillRect(-w / 2, hgt * 0.2, w, 4 * scale);
			ctx.fillStyle = rgba(env.palette.ink, 0.85 * alpha);
			ctx.fillRect(-w * 0.28, hgt * 0.8, w * 0.16, hgt * 0.34);
			ctx.fillRect(w * 0.12, hgt * 0.8, w * 0.16, hgt * 0.34);
			ctx.restore();
		}
	};

	return {
		scene: "circuit",
		layout,
		enter,
		step,
		draw,
		settle: (env) => {
			enter(env);
			for (let i = 0; i < 360; i++) step(1 / 120, { ...env, scrollVel: 0, pointer: { ...env.pointer, active: false } });
		},
		hover: (x, y) => sys.nearest(x, y, 34 * scale) >= 0,
		grab: (x, y) => {
			const i = sys.nearest(x, y, 38 * scale);
			if (i < 0 || sys.inv[i] === 0) return false;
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
		burst: (x, y) => sys.push(x, y, 0, 0, 240 * scale, 2600 * scale, 0, 1 / 120),
	};
};

