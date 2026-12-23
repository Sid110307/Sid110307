import type { Formation, FormationName, Layout } from "../dots/formations.ts";

export type RGB = [number, number, number];

export interface Palette {
	ink: RGB;
	bg: RGB;
	surface: RGB;
	calm: RGB;
	water: RGB;
	tree: RGB;
	circuit: RGB;
	memory: RGB;
	pulse: RGB;
	lift: RGB;
}

export interface Pointer {
	x: number;
	y: number;
	vx: number;
	vy: number;
	active: boolean;
	down: boolean;
	radius: number;
	strength: number;
	pull: number;
}

export interface Env {
	layout: Layout;
	pointer: Pointer;
	palette: Palette;
	scrollVel: number;
	time: number;
	scale: number;
	impulse: (x: number, y: number, strength: number, radius: number) => void;
}

export interface Actor {
	scene: FormationName;
	layout: (env: Env, formation: Formation) => void;
	enter: (env: Env) => void;
	step: (h: number, env: Env) => void;
	draw: (ctx: CanvasRenderingContext2D, alpha: number, env: Env) => void;
	drive?: (f: Formation, env: Env) => void;
	settle?: (env: Env) => void;
	hover?: (x: number, y: number) => boolean;
	grab?: (x: number, y: number, env: Env) => boolean;
	move?: (x: number, y: number) => void;
	drop?: () => void;
	burst?: (x: number, y: number, env: Env) => void;
}

export const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
export const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const FONT = '"Outfit", sans-serif';
