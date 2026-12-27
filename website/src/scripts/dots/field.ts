import { buildFormation, makeLayout, type Formation, type FormationName, type Layout } from "./formations.ts";
import { blendTargets, createSim, impulse, settle, step, type Sim } from "./physics.ts";
import { clamp, mixRGB, rgba, type Actor, type Env, type Palette, type Pointer, type RGB } from "../sim/types.ts";
import { createTiles } from "../sim/tiles.ts";
import { createTree } from "../sim/tree.ts";
import { createWires } from "../sim/wires.ts";
import { createLift } from "../sim/lift.ts";
import { createChain } from "../sim/chain.ts";

export interface SceneDef {
	name: FormationName;
	color: string;
	dim: number;
}

export interface FieldOptions {
	chips: string[];
	chain: string[];
}

const TONE_BUCKETS = 5;
const WEIGHT_BUCKETS = 3;
const WEIGHT_ALPHA = [0.34, 0.66, 1];
const H = 1 / 120;

export interface Field {
	frame: (dt: number, time: number, sceneT: number, scrollVel: number) => void;
	renderStatic: (sceneT: number) => void;
	resize: () => boolean;
	refreshColors: () => void;
	rebuildActors: () => void;
	setPointer: (x: number, y: number, active: boolean) => void;
	pointerDown: (x: number, y: number, mouse: boolean) => boolean;
	pointerUp: (x: number, y: number) => void;
	pointerCancel: () => void;
	hover: (x: number, y: number) => boolean;
}

export const createField = (canvas: HTMLCanvasElement, scenes: SceneDef[], options: FieldOptions): Field => {
	const ctx = canvas.getContext("2d", { alpha: true })!;
	const names = [...new Set(scenes.map((s) => s.name))];
	const formations = new Map<FormationName, Formation>();
	const pointer: Pointer = { x: -9999, y: -9999, vx: 0, vy: 0, active: false, down: false, radius: 120, strength: 2600, pull: 0 };
	const palette: Palette = {
		ink: [207, 207, 204], bg: [11, 11, 11], surface: [23, 23, 23], calm: [196, 241, 53], water: [241, 241, 238],
		tree: [207, 207, 204], circuit: [196, 241, 53], memory: [168, 168, 165], pulse: [196, 241, 53], lift: [196, 241, 53],
	};
	const actors: Actor[] = [
		createTiles(options.chips), createTree(), createWires(), createLift(), createChain(options.chain),
	];
	const weights = new Float32Array(actors.length);
	const wasActive = new Array<boolean>(actors.length).fill(false);

	let layout: Layout = makeLayout(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
	let sim: Sim | null = null;
	let dpr = Math.min(window.devicePixelRatio || 1, 2);
	let dprCap = 2;
	let active = 0;
	let slowFrames = 0;
	let acc = 0;
	let lastRound = -1;
	let bucket = new Uint8Array(0);
	let dragging: Actor | null = null;
	let holdStart = 0;
	let lastMove = 0;
	let now = 0;

	const env: Env = {
		layout,
		pointer,
		palette,
		scrollVel: 0,
		time: 0,
		scale: 1,
		impulse: (x, y, s, r) => sim && impulse(sim, x, y, s, r),
	};

	const probe = document.createElement("canvas").getContext("2d")!;
	const parse = (value: string, fallback: RGB): RGB => {
		probe.fillStyle = "#000";
		probe.fillStyle = value.trim() || "#000";
		const hex = probe.fillStyle;
		if (typeof hex === "string" && hex.startsWith("#") && hex.length === 7) {
			return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
		}
		return fallback;
	};

	const refreshColors = () => {
		const style = getComputedStyle(document.documentElement);
		const read = (name: string, key: keyof Palette) => (palette[key] = parse(style.getPropertyValue(name), palette[key]));
		read("--dot-ink", "ink");
		read("--bg", "bg");
		read("--surface-2", "surface");
		read("--dot-calm", "calm");
		read("--dot-water", "water");
		read("--dot-tree", "tree");
		read("--dot-circuit", "circuit");
		read("--dot-memory", "memory");
		read("--dot-pulse", "pulse");
		read("--dot-lift", "lift");
	};

	const accentOf = (color: string): RGB => palette[(color in palette ? color : "calm") as keyof Palette];

	const pickCount = (compact: boolean) => {
		let n = compact ? 1100 : 3800;
		const cores = navigator.hardwareConcurrency || 8;
		const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8;
		if (cores <= 4) n *= 0.75;
		if (memory <= 4) n *= 0.8;
		return Math.max(600, Math.round(n));
	};

	const layoutActors = () => {
		for (const a of actors) a.layout(env, formations.get(a.scene)!);
	};

	const rebuild = () => {
		const n = pickCount(layout.compact);
		for (const name of names) formations.set(name, buildFormation(name, layout, n, 3));
		if (!formations.has("contact")) formations.set("contact", buildFormation("contact", layout, n, 3));
		if (!formations.has("constellation")) formations.set("constellation", buildFormation("constellation", layout, n, 3));
		if (!sim || sim.n !== n) {
			sim = createSim(n, layout.width, layout.height);
			bucket = new Uint8Array(n);
			active = n;
		}
		env.layout = layout;
		env.scale = layout.compact ? clamp(layout.width / 430, 0.7, 1.05) : clamp(layout.width / 1440, 0.8, 1.9);
		pointer.radius = (layout.compact ? 80 : 120) * env.scale;
		layoutActors();
		weights.fill(0);
		wasActive.fill(false);
	};

	const resize = () => {
		const w = canvas.clientWidth || innerWidth;
		const h = canvas.clientHeight || innerHeight;
		const compactChanged = (window.innerWidth < 900) !== layout.compact;
		const heightJump = Math.abs(h - layout.height) / layout.height > 0.18;
		const widthChanged = Math.abs(w - layout.width) > 1;
		dpr = Math.min(window.devicePixelRatio || 1, dprCap);
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		if (!sim || compactChanged || heightJump || widthChanged) {
			layout = makeLayout(w, h);
			rebuild();
			return true;
		}
		return false;
	};

	const sceneFor = (t: number) => {
		const last = scenes.length - 1;
		const i = clamp(Math.floor(t), 0, last);
		const m = i >= last ? 0 : clamp(t - i, 0, 1);
		return { a: scenes[i], b: scenes[Math.min(i + 1, last)], m };
	};

	const weightOf = (scene: FormationName, a: SceneDef, b: SceneDef, m: number) => (a.name === scene ? 1 - m : 0) + (b.name === scene ? m : 0);

	const draw = (a: SceneDef, b: SceneDef, m: number, energy: number, staticMode = false) => {
		if (!sim) return;
		const w = layout.width;
		const h = layout.height;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, w, h);

		const dim = a.dim + (b.dim - a.dim) * m;
		const accent = mixRGB(accentOf(a.color), accentOf(b.color), m);
		const { px, py, tone, weight } = sim;
		const base = (layout.compact ? 0.9 : 1) * env.scale * (1 + energy * 0.4) * 1.05;

		const constWeight = weightOf("constellation", a, b, m) + weightOf("contact", a, b, m);
		if (constWeight > 0.02) {
			const f = formations.get("constellation");
			if (f && f.links.length) {
				ctx.strokeStyle = rgba(palette.ink, 0.16 * Math.min(1, constWeight) * dim);
				ctx.lineWidth = 0.8;
				ctx.beginPath();
				for (let i = 0; i < f.links.length; i += 2) {
					const p = f.links[i], q = f.links[i + 1];
					if (p >= active || q >= active) continue;
					ctx.moveTo(px[p], py[p]);
					ctx.lineTo(px[q], py[q]);
				}
				ctx.stroke();
			}
		}

		for (let i = 0; i < active; i++) {
			const tb = Math.min(TONE_BUCKETS - 1, Math.round(clamp(tone[i], 0, 1) * (TONE_BUCKETS - 1)));
			const wb = weight[i] < 0.4 ? 0 : weight[i] < 0.75 ? 1 : 2;
			bucket[i] = tb * WEIGHT_BUCKETS + wb;
		}
		for (let k = 0; k < TONE_BUCKETS * WEIGHT_BUCKETS; k++) {
			const tb = (k / WEIGHT_BUCKETS) | 0;
			const wb = k % WEIGHT_BUCKETS;
			ctx.fillStyle = rgba(mixRGB(palette.ink, accent, tb / (TONE_BUCKETS - 1)), WEIGHT_ALPHA[wb] * dim * 0.95);
			ctx.beginPath();
			for (let i = 0; i < active; i++) {
				if (bucket[i] !== k) continue;
				const r = base * (0.8 + weight[i] * 1.5);
				ctx.moveTo(px[i] + r, py[i]);
				ctx.arc(px[i], py[i], r, 0, 6.2832);
			}
			ctx.fill();
		}

		for (let k = 0; k < actors.length; k++) {
			const wt = staticMode ? weights[k] : weights[k];
			if (wt > 0.01) actors[k].draw(ctx, clamp(wt, 0, 1), env);
		}
	};

	const frame: Field["frame"] = (dt, time, sceneT, scrollVel) => {
		if (!sim) return;
		now = time;
		env.time = time;
		env.scrollVel = scrollVel;
		const { a, b, m } = sceneFor(sceneT);
		const round = clamp(Math.round(sceneT), 0, scenes.length - 1);
		if (lastRound >= 0 && round !== lastRound) {
			const box = layout.boxes[scenes[round].name];
			sim && impulse(sim, box.x + box.w * 0.5, box.y + box.h * 0.5, 520 * env.scale, Math.max(layout.width, layout.height) * 0.6);
		}
		lastRound = round;

		for (let k = 0; k < actors.length; k++) {
			weights[k] = weightOf(actors[k].scene, a, b, m);
			const on = weights[k] > 0.02;
			if (on && !wasActive[k]) actors[k].enter(env);
			wasActive[k] = on;
		}

		const decay = Math.exp(-dt * 10);
		if (time - lastMove > 0.05) {
			pointer.vx *= decay;
			pointer.vy *= decay;
		}

		acc = Math.min(acc + dt, 0.1);
		let ticks = 0;
		while (acc >= H && ticks < 5) {
			for (let k = 0; k < actors.length; k++) if (wasActive[k]) actors[k].step(H, env);
			acc -= H;
			ticks++;
		}
		for (let k = 0; k < actors.length; k++) if (wasActive[k]) actors[k].drive?.(formations.get(actors[k].scene)!, env);
		blendTargets(sim, formations.get(a.name)!, formations.get(b.name)!, m, time);
		for (let t = 0; t < ticks; t++) step(sim, H, pointer, scrollVel, time, active);
		draw(a, b, m, clamp(Math.abs(scrollVel) / 2600, 0, 1));

		const ms = dt * 1000;
		if (ms > 26) slowFrames++;
		else slowFrames = Math.max(0, slowFrames - 2);
		if (slowFrames > 70 && active > 500) {
			slowFrames = 0;
			active = Math.max(500, Math.round(active * 0.8));
			if (dprCap > 1.25) {
				dprCap = 1.25;
				resize();
			}
		}
	};

	const renderStatic: Field["renderStatic"] = (sceneT) => {
		if (!sim) return;
		const idx = clamp(Math.round(sceneT), 0, scenes.length - 1);
		const a = scenes[idx];
		env.scrollVel = 0;
		pointer.active = false;
		for (let k = 0; k < actors.length; k++) {
			weights[k] = actors[k].scene === a.name ? 1 : 0;
			if (weights[k] > 0) {
				actors[k].settle?.(env);
				actors[k].drive?.(formations.get(actors[k].scene)!, env);
			}
		}
		blendTargets(sim, formations.get(a.name)!, formations.get(a.name)!, 0, 0, 0);
		settle(sim);
		draw(a, a, 0, 0, true);
	};

	const actorAt = (x: number, y: number, test: "hover" | "grab") => {
		for (let k = 0; k < actors.length; k++) {
			if (weights[k] < 0.35) continue;
			const hit = test === "hover" ? actors[k].hover?.(x, y) : actors[k].grab?.(x, y, env);
			if (hit) return actors[k];
		}
		return null;
	};

	const burst = (x: number, y: number, power: number) => {
		if (sim) impulse(sim, x, y, (layout.compact ? 300 : 460) * env.scale * power, 260 * env.scale);
		for (let k = 0; k < actors.length; k++) if (weights[k] > 0.35) actors[k].burst?.(x, y, env);
	};

	refreshColors();
	resize();

	return {
		frame,
		renderStatic,
		resize,
		refreshColors,
		rebuildActors: () => {
			if (sim) layoutActors();
		},
		setPointer(x, y, isActive) {
			const t = performance.now() / 1000;
			const dt = Math.max(0.004, t - lastMove);
			if (pointer.active && isActive && dt < 0.2) {
				const nvx = (x - pointer.x) / dt;
				const nvy = (y - pointer.y) / dt;
				pointer.vx += (nvx - pointer.vx) * 0.45;
				pointer.vy += (nvy - pointer.vy) * 0.45;
			}
			lastMove = t;
			pointer.x = x;
			pointer.y = y;
			pointer.active = isActive;
			if (dragging) dragging.move?.(x, y);
		},
		pointerDown(x, y, mouse) {
			pointer.down = true;
			if (mouse) {
				const a = actorAt(x, y, "grab");
				if (a) {
					dragging = a;
					return true;
				}
			}
			pointer.pull = 1;
			holdStart = now;
			return false;
		},
		pointerUp(x, y) {
			pointer.down = false;
			if (dragging) {
				dragging.drop?.();
				dragging = null;
				return;
			}
			if (pointer.pull > 0) {
				const held = clamp(now - holdStart, 0, 1.4);
				pointer.pull = 0;
				burst(x, y, 0.7 + held * 0.9);
			}
		},
		pointerCancel() {
			pointer.down = false;
			pointer.pull = 0;
			dragging?.drop?.();
			dragging = null;
		},
		hover(x, y) {
			return !!actorAt(x, y, "hover");
		},
	};
};
