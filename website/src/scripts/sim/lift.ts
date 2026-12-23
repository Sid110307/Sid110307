import { Verlet } from "./verlet.ts";
import { clamp, mixRGB, rgba, type Actor } from "./types.ts";

const NODES = 14;

export const createLift = (): Actor => {
	const sys = new Verlet(NODES);
	let N = 9;
	let pin = 3;
	let scale = 1;
	let stackX = 0, pw = 100, ph = 30, gap = 3, floorY = 0, topY0 = 0, py = 0, rp = 12, bx = 0, Lh0 = 100, uMax = 100;
	let u = 0, uv = 0;
	let oj = new Float32Array(9);
	let ov = new Float32Array(9);
	let pulling = false;
	let handleGrab = false;
	let demo = 0;
	let time = 0;
	let tx = 0, ty = 0;

	const build = () => {
		sys.reset();
		const seg = (Lh0 + u) / (NODES - 1);
		for (let i = 0; i < NODES; i++) {
			sys.node(bx + rp + (i / NODES) * 20 * scale, py + i * seg, i === 0, i === NODES - 1 ? 5 : 1);
			if (i > 0) sys.link(i - 1, i, seg);
		}
	};

	const layout: Actor["layout"] = (env) => {
		const box = env.layout.boxes.lift;
		scale = env.scale;
		const compact = env.layout.compact;
		N = compact ? 7 : 9;
		pw = box.w * (compact ? 0.36 : 0.3);
		ph = box.h * (compact ? 0.07 : 0.055);
		gap = 3 * scale;
		stackX = box.x + box.w * (compact ? 0.3 : 0.32);
		floorY = box.y + box.h * 0.96;
		topY0 = floorY - N * (ph + gap);
		py = box.y + box.h * 0.06;
		rp = 13 * scale;
		bx = stackX + pw * 0.5 + box.w * (compact ? 0.2 : 0.17);
		Lh0 = box.h * (compact ? 0.52 : 0.46);
		uMax = topY0 - py - 22 * scale;
		pin = Math.min(pin, N - 1);
		oj = new Float32Array(N);
		ov = new Float32Array(N);
		u = uv = 0;
		build();
	};

	const impact = (v: number) => {
		for (let k = 0; k < N; k++) ov[k] += (Math.random() - 0.5) * v * 0.06 + v * 0.02 * (k / N);
	};

	const step: Actor["step"] = (h, env) => {
		time += h;
		const p = env.pointer;
		const g = 2300 * scale;
		const M = pin + 1;
		const Mt = M + 0.8;
		let virtual = false;
		let uT = 0;
		if (handleGrab) {
			pulling = true;
			uT = clamp(ty - (py + rp + Lh0), 0, uMax);
			sys.gx = tx;
			sys.gy = clamp(ty, py + rp, py + rp + Lh0 + u + 6);
		} else {
			pulling = false;
			demo += h;
			if (demo > 1.4 && demo < 2.4) {
				const t = (demo - 1.4) / 1.0;
				uT = (t * t * (3 - 2 * t)) * uMax * 0.38;
				virtual = true;
			}
		}
		const acc = (pulling || virtual) ? (900 * (uT - u) - 95 * uv) / Mt - (g * M) / Mt : -(g * M) / Mt - 0.3 * uv;
		uv += acc * h;
		u += uv * h;
		if (u < 0) {
			if (uv < -140 * scale) impact(-uv);
			uv = uv < -140 * scale ? -uv * 0.22 : 0;
			u = 0;
		} else if (u > uMax) {
			u = uMax;
			uv = -uv * 0.25;
		}
		for (let k = 0; k < N; k++) {
			ov[k] += (-1100 * oj[k] - 22 * ov[k]) * h;
			oj[k] += ov[k] * h;
		}
		const sv = env.scrollVel;
		if (Math.abs(sv) > 200) for (let k = 0; k < N; k++) ov[k] += (Math.random() - 0.5) * Math.abs(sv) * 0.01;
		if (p.active && !handleGrab) sys.push(p.x, p.y, p.vx, p.vy, 80 * scale, 520 * scale, 0.7, h);
		const seg = (Lh0 + u) / (NODES - 1);
		for (let i = 0; i < sys.lr.length; i++) sys.lr[i] = seg;
		sys.grabbed = handleGrab ? NODES - 1 : -1;
		sys.step(h, Math.sin(time * 0.8) * 40 + sv * 0.35, 1800 * scale, 0.995, 6);
	};

	const draw: Actor["draw"] = (ctx, alpha, env) => {
		const pal = env.palette;
		const lifted = pal.lift;
		const rest = mixRGB(pal.surface, pal.ink, 0.16);
		ctx.lineCap = "round";
		ctx.fillStyle = rgba(rest, alpha);
		ctx.fillRect(stackX - pw * 0.7, floorY + 2, pw * 1.4, 5 * scale);
		ctx.strokeStyle = rgba(pal.ink, 0.28 * alpha);
		ctx.lineWidth = 3 * scale;
		for (const s of [-1, 1]) {
			ctx.beginPath();
			ctx.moveTo(stackX + s * pw * 0.58, floorY);
			ctx.lineTo(stackX + s * pw * 0.58, py - 6 * scale);
			ctx.stroke();
		}
		const topNow = topY0 - u;
		ctx.strokeStyle = rgba(pal.ink, 0.8 * alpha);
		ctx.lineWidth = 2.6 * scale;
		ctx.beginPath();
		ctx.moveTo(stackX, topNow - 2);
		ctx.lineTo(stackX, py);
		ctx.arc(stackX + rp, py, rp, Math.PI, Math.PI * 1.5);
		ctx.lineTo(bx, py - rp);
		ctx.arc(bx, py, rp, -Math.PI / 2, 0);
		ctx.lineTo(sys.x[0], sys.y[0]);
		for (let i = 1; i < NODES; i++) ctx.lineTo(sys.x[i], sys.y[i]);
		ctx.stroke();
		for (const cx of [stackX + rp, bx]) {
			ctx.fillStyle = rgba(pal.ink, 0.9 * alpha);
			ctx.beginPath();
			ctx.arc(cx, py, rp * 0.55, 0, Math.PI * 2);
			ctx.fill();
		}
		for (let i = 0; i < N; i++) {
			const y = topY0 + i * (ph + gap) - (i <= pin ? u : 0) + oj[i];
			ctx.fillStyle = rgba(i <= pin ? lifted : rest, alpha);
			ctx.beginPath();
			ctx.roundRect(stackX - pw / 2, y, pw, ph, 4 * scale);
			ctx.fill();
			ctx.fillStyle = rgba(pal.bg, 0.45 * alpha);
			ctx.fillRect(stackX - 5 * scale, y + ph * 0.38, 10 * scale, ph * 0.24);
		}
		const pinY = topY0 + pin * (ph + gap) - u + oj[pin] + ph / 2;
		ctx.fillStyle = rgba(pal.calm, alpha);
		ctx.beginPath();
		ctx.roundRect(stackX, pinY - 2.5 * scale, pw / 2 + 12 * scale, 5 * scale, 2.5 * scale);
		ctx.fill();
		const a = NODES - 2, b = NODES - 1;
		const ang = Math.atan2(sys.y[b] - sys.y[a], sys.x[b] - sys.x[a]);
		ctx.save();
		ctx.translate(sys.x[b], sys.y[b]);
		ctx.rotate(ang + Math.PI / 2);
		ctx.fillStyle = rgba(lifted, alpha);
		ctx.beginPath();
		ctx.roundRect(-30 * scale, -2 * scale, 60 * scale, 12 * scale, 6 * scale);
		ctx.fill();
		ctx.fillStyle = rgba(pal.bg, 0.5 * alpha);
		ctx.fillRect(-18 * scale, 1 * scale, 36 * scale, 3 * scale);
		ctx.restore();
	};

	const onHandle = (x: number, y: number) => Math.hypot(x - sys.x[NODES - 1], y - sys.y[NODES - 1]) < 44 * scale;
	const plateAt = (x: number, y: number) => {
		if (Math.abs(x - stackX) > pw / 2) return -1;
		for (let i = 0; i < N; i++) {
			const yy = topY0 + i * (ph + gap) - (i <= pin ? u : 0);
			if (y >= yy && y <= yy + ph + gap) return i;
		}
		return -1;
	};

	return {
		scene: "lift",
		layout,
		enter: () => {
			u = uv = 0;
			demo = 0;
			build();
		},
		step,
		draw,
		settle: (env) => {
			u = uv = 0;
			build();
			for (let i = 0; i < 240; i++) step(1 / 120, { ...env, scrollVel: 0, pointer: { ...env.pointer, active: false } });
		},
		hover: (x, y) => onHandle(x, y) || plateAt(x, y) >= 0,
		grab: (x, y) => {
			if (onHandle(x, y)) {
				handleGrab = true;
				tx = x;
				ty = y;
				demo = 99;
				return true;
			}
			const i = plateAt(x, y);
			if (i >= 0) {
				pin = i;
				impact(400 * scale);
				return true;
			}
			return false;
		},
		move: (x, y) => {
			tx = x;
			ty = y;
		},
		drop: () => {
			handleGrab = false;
		},
		burst: () => impact(600 * scale),
	};
};
