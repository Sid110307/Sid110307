export class WaveField {
	cols: number;
	rows: number;
	h: Float32Array;
	p: Float32Array;
	q: Float32Array;
	speed = 0.24;
	damping = 0.9945;

	constructor(cols: number, rows: number) {
		this.cols = cols;
		this.rows = rows;
		this.h = new Float32Array(cols * rows);
		this.p = new Float32Array(cols * rows);
		this.q = new Float32Array(cols * rows);
	}

	step() {
		const { cols, rows, h, p, q, speed, damping } = this;
		for (let j = 1; j < rows - 1; j++) {
			for (let i = 1; i < cols - 1; i++) {
				const k = j * cols + i;
				const lap = h[k - 1] + h[k + 1] + h[k - cols] + h[k + cols] - 4 * h[k];
				q[k] = (2 * h[k] - p[k] + speed * lap) * damping;
			}
		}
		for (let i = 0; i < cols; i++) {
			q[i] = q[cols + i] * 0.6;
			q[(rows - 1) * cols + i] = q[(rows - 2) * cols + i] * 0.6;
		}
		for (let j = 0; j < rows; j++) {
			q[j * cols] = q[j * cols + 1] * 0.6;
			q[j * cols + cols - 1] = q[j * cols + cols - 2] * 0.6;
		}
		this.p = h;
		this.h = q;
		this.q = p;
	}

	drop(cx: number, cy: number, radius: number, amp: number) {
		const { cols, rows, h } = this;
		const r = Math.ceil(radius * 2);
		for (let j = Math.max(1, Math.floor(cy) - r); j <= Math.min(rows - 2, Math.ceil(cy) + r); j++) {
			for (let i = Math.max(1, Math.floor(cx) - r); i <= Math.min(cols - 2, Math.ceil(cx) + r); i++) {
				const d2 = ((i - cx) ** 2 + (j - cy) ** 2) / (radius * radius);
				const k = j * cols + i;
				h[k] = Math.max(-2, Math.min(2, h[k] + amp * Math.exp(-d2)));
			}
		}
	}

	sample(cx: number, cy: number) {
		const i = Math.max(1, Math.min(this.cols - 2, Math.round(cx)));
		const j = Math.max(1, Math.min(this.rows - 2, Math.round(cy)));
		const k = j * this.cols + i;
		return {
			h: this.h[k],
			gx: (this.h[k + 1] - this.h[k - 1]) * 0.5,
			gy: (this.h[k + this.cols] - this.h[k - this.cols]) * 0.5,
		};
	}

	clear() {
		this.h.fill(0);
		this.p.fill(0);
		this.q.fill(0);
	}
}
