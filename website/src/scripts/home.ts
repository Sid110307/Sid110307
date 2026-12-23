import { createField, type SceneDef } from "./dots/field.ts";
import type { FormationName } from "./dots/formations.ts";

const root = document.documentElement;
const story = document.querySelector<HTMLElement>("[data-story]");
const canvas = document.querySelector<HTMLCanvasElement>("canvas[data-field]");

const parse = (value: string | undefined, fallback: string[]) => {
	try {
		const list = JSON.parse(value ?? "[]");
		return Array.isArray(list) && list.length ? (list as string[]) : fallback;
	} catch {
		return fallback;
	}
};

if (story && canvas) {
	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const sceneEls = Array.from(story.querySelectorAll<HTMLElement>("[data-scene]"));
	const scenes: SceneDef[] = sceneEls.map((el) => ({
		name: el.dataset.scene as FormationName,
		color: el.dataset.color ?? "calm",
		dim: Number(el.dataset.dim ?? 1),
	}));
	const chapters = Array.from(story.querySelectorAll<HTMLElement>("[data-chapter]")).map((el) => ({
		el,
		copy: el.querySelector<HTMLElement>("[data-copy]")!,
		items: Array.from(el.querySelectorAll<HTMLElement>("[data-copy-item]")),
		sign: el.classList.contains("chapter--right") ? -1 : 1,
		center: 0,
		off: false,
	}));

	const field = createField(canvas, scenes, {
		chips: parse(canvas.dataset.chips, ["Python", "C++", "TypeScript"]),
		chain: parse(canvas.dataset.chain, ["GitHub", "LinkedIn", "Email"]),
	});
	const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
	const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

	let boundaries: number[] = [];
	let vh = window.innerHeight;
	const measure = () => {
		vh = window.innerHeight;
		const y = window.scrollY;
		boundaries = sceneEls.slice(1).map((el) => el.getBoundingClientRect().top + y);
		for (const c of chapters) {
			const r = c.el.getBoundingClientRect();
			c.center = r.top + y + r.height / 2;
		}
	};

	const sceneT = (yc: number) => {
		const hw = vh * 0.34;
		let t = 0;
		for (const b of boundaries) t += smoothstep((yc - (b - hw)) / (2 * hw));
		return t;
	};

	const updateCopy = (yc: number, instant: boolean) => {
		for (const c of chapters) {
			const d = Math.abs(yc - c.center) / vh;
			const hold = c.el.hasAttribute("data-hold-end") && yc > c.center;
			const a = instant || hold ? 1 : 1 - smoothstep((d - 0.34) / 0.34);
			const dir = yc > c.center ? -1 : 1;
			const off = a < 0.35;
			if (off !== c.off) {
				c.off = off;
				c.copy.classList.toggle("is-off", off);
			}
			if (a <= 0.001 && c.copy.dataset.hidden === "true") continue;
			c.copy.dataset.hidden = a <= 0.001 ? "true" : "false";
			const rest = reduced ? 0 : 11;
			c.copy.style.transform = a >= 0.999 && !rest ? "" : `rotateY(${(c.sign * (rest + (1 - a) * 16)).toFixed(2)}deg) rotateX(${(rest ? 2.5 : 0).toFixed(1)}deg)`;
			c.items.forEach((item, i) => {
				const ai = smoothstep(clamp(a * 1.8 - i * 0.1, 0, 1));
				item.style.opacity = ai.toFixed(3);
				const k = 1 - ai;
				item.style.transform = ai >= 0.999 ? "" : `translate3d(0, ${(k * 38 * dir).toFixed(1)}px, ${(-k * 140).toFixed(0)}px) rotateX(${(k * 26 * dir).toFixed(2)}deg)`;
			});
		}
	};

	let lastKey = "";
	const renderStatic = () => {
		const yc = window.scrollY + vh * 0.5;
		const t = Math.round(sceneT(yc));
		if (String(t) === lastKey) return;
		lastKey = String(t);
		field.renderStatic(t);
	};
	const remeasure = () => {
		measure();
		if (field.resize()) lastKey = "";
		if (reduced) renderStatic();
	};

	root.classList.add("home-js");
	measure();
	window.addEventListener("resize", () => requestAnimationFrame(remeasure));
	window.addEventListener("load", remeasure);
	if ("ResizeObserver" in window) new ResizeObserver(() => remeasure()).observe(story);
	void document.fonts?.load('600 16px "Outfit"').then(() => {
		field.rebuildActors();
		lastKey = "";
		if (reduced) renderStatic();
	});

	if (reduced) {
		updateCopy(0, true);
		renderStatic();
		let ticking = false;
		window.addEventListener(
			"scroll",
			() => {
				if (ticking) return;
				ticking = true;
				requestAnimationFrame(() => {
					ticking = false;
					renderStatic();
				});
			},
			{ passive: true },
		);
	} else {
		let smoothY = window.scrollY;
		let velocity = 0;
		let last = performance.now();
		let raf = 0;
		let running = false;
		let inView = true;
		let camX = 0;
		let camY = 0;
		let camKey = "";

		const frame = (now: number) => {
			raf = requestAnimationFrame(frame);
			const dt = clamp((now - last) / 1000, 0.001, 1 / 20);
			last = now;
			const target = window.scrollY;
			const prev = smoothY;
			smoothY += (target - smoothY) * (1 - Math.exp(-dt * 7.5));
			if (Math.abs(target - smoothY) < 0.05) smoothY = target;
			velocity += ((smoothY - prev) / dt - velocity) * (1 - Math.exp(-dt * 10));
			const yc = smoothY + vh * 0.5;
			const st = sceneT(yc);
			updateCopy(yc, false);
			field.frame(dt, now / 1000, st, velocity);

			const ease = 1 - Math.exp(-dt * 3);
			camX += (clamp(velocity / vh, -1, 1) * 2.4 - camX) * ease;
			camY += (Math.sin(st * 1.9) * 2.2 - camY) * ease;
			const key = `${camX.toFixed(2)}:${camY.toFixed(2)}`;
			if (key !== camKey) {
				camKey = key;
				canvas.style.transform = `rotateX(${camX.toFixed(2)}deg) rotateY(${camY.toFixed(2)}deg)`;
			}
		};
		const start = () => {
			if (running || document.hidden || !inView) return;
			running = true;
			last = performance.now();
			raf = requestAnimationFrame(frame);
		};
		const stop = () => {
			running = false;
			cancelAnimationFrame(raf);
		};
		document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
		if ("IntersectionObserver" in window) {
			new IntersectionObserver((entries) => {
				inView = entries[0].isIntersecting;
				inView ? start() : stop();
			}, { rootMargin: "200px 0px" }).observe(story);
		}

		const skip = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("a, button, summary, input, label, select, textarea");
		let grabbing = false;
		window.addEventListener(
			"pointermove",
			(e) => {
				const mouse = e.pointerType !== "touch";
				field.setPointer(e.clientX, e.clientY, mouse);
				if (!mouse || grabbing) return;
				root.classList.toggle("is-grab", !skip(e.target) && field.hover(e.clientX, e.clientY));
			},
			{ passive: true },
		);
		document.addEventListener("pointerleave", () => {
			field.setPointer(-9999, -9999, false);
			root.classList.remove("is-grab");
		});
		window.addEventListener("pointerdown", (e) => {
			if (e.button > 0 || skip(e.target)) return;
			const mouse = e.pointerType !== "touch";
			if (field.pointerDown(e.clientX, e.clientY, mouse)) {
				grabbing = true;
				root.classList.remove("is-grab");
				root.classList.add("is-grabbing");
				e.preventDefault();
			}
		});
		const release = (e: PointerEvent) => {
			field.pointerUp(e.clientX, e.clientY);
			grabbing = false;
			root.classList.remove("is-grabbing");
			if (e.pointerType === "touch") field.setPointer(-9999, -9999, false);
		};
		window.addEventListener("pointerup", release);
		window.addEventListener("pointercancel", () => {
			field.pointerCancel();
			grabbing = false;
			root.classList.remove("is-grabbing", "is-grab");
		});

		updateCopy(smoothY + vh * 0.5, false);
		start();
	}
}
