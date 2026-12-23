import { FONT } from "./types.ts";

export interface Sprite {
	canvas: HTMLCanvasElement;
	w: number;
	h: number;
}

export const chipSprite = (text: string, fontPx: number, fill: string, ink: string, dpr: number): Sprite => {
	const measure = document.createElement("canvas").getContext("2d")!;
	const font = `600 ${fontPx}px ${FONT}`;
	measure.font = font;
	const tw = measure.measureText(text).width;
	const h = Math.round(fontPx * 2.3);
	const w = Math.ceil(tw + fontPx * 1.7);
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(w * dpr);
	canvas.height = Math.ceil(h * dpr);
	const ctx = canvas.getContext("2d")!;
	ctx.scale(dpr, dpr);
	ctx.fillStyle = fill;
	ctx.beginPath();
	ctx.roundRect(0, 0, w, h, h / 2);
	ctx.fill();
	ctx.font = font;
	ctx.fillStyle = ink;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText(text, w / 2, h / 2 + fontPx * 0.04);
	return { canvas, w, h };
};
