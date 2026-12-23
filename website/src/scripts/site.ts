const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;

const initReveal = () => {
	document.querySelectorAll<HTMLElement>("[data-reveal-group]").forEach((group) => {
		Array.from(group.children).forEach((child, i) => {
			child.setAttribute("data-reveal", "");
			(child as HTMLElement).style.setProperty("--i", String(i));
		});
	});
	const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
	if (reduced || !("IntersectionObserver" in window)) {
		targets.forEach((el) => el.classList.add("is-in"));
		return;
	}
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				entry.target.classList.add("is-in");
				observer.unobserve(entry.target);
			}
		},
		{ threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
	);
	targets.forEach((el) => observer.observe(el));
};

const initHeader = () => {
	const header = document.querySelector<HTMLElement>(".site-header");
	const toggle = document.querySelector<HTMLButtonElement>("[data-menu-toggle]");
	if (!header) return;

	const setMenu = (open: boolean) => {
		root.classList.toggle("menu-open", open);
		toggle?.setAttribute("aria-expanded", String(open));
		toggle?.setAttribute("aria-label", open ? "Close menu" : "Open menu");
	};
	toggle?.addEventListener("click", () => setMenu(!root.classList.contains("menu-open")));
	header.querySelectorAll(".site-nav a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
	window.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && root.classList.contains("menu-open")) {
			setMenu(false);
			toggle?.focus();
		}
	});
	window.matchMedia("(min-width: 52rem)").addEventListener("change", (e) => e.matches && setMenu(false));

	let lastY = window.scrollY;
	let ticking = false;
	const update = () => {
		ticking = false;
		const y = window.scrollY;
		header.classList.toggle("is-scrolled", y > 12);
		const goingDown = y > lastY + 6;
		const goingUp = y < lastY - 6;
		if (goingDown && y > 320 && !root.classList.contains("menu-open") && !header.matches(":focus-within")) {
			header.classList.add("is-hidden");
		} else if (goingUp || y < 120) {
			header.classList.remove("is-hidden");
		}
		if (goingDown || goingUp) lastY = y;
	};
	window.addEventListener(
		"scroll",
		() => {
			if (ticking) return;
			ticking = true;
			requestAnimationFrame(update);
		},
		{ passive: true },
	);
	header.addEventListener("focusin", () => header.classList.remove("is-hidden"));
	update();
};

const initCounters = () => {
	const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-count]"));
	if (!nodes.length || reduced || !("IntersectionObserver" in window)) return;
	const fmt = new Intl.NumberFormat("en-US");
	nodes.forEach((node) => (node.textContent = "0"));
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				const node = entry.target as HTMLElement;
				observer.unobserve(node);
				const end = Number(node.dataset.count);
				const start = performance.now();
				const dur = 1400;
				const tick = (now: number) => {
					const t = Math.min(1, (now - start) / dur);
					node.textContent = fmt.format(Math.round(end * (1 - Math.pow(1 - t, 4))));
					if (t < 1) requestAnimationFrame(tick);
				};
				requestAnimationFrame(tick);
			}
		},
		{ threshold: 0.6 },
	);
	nodes.forEach((n) => observer.observe(n));
};

const initCopy = () => {
	document.querySelectorAll<HTMLButtonElement>("button[data-copy]").forEach((button) => {
		const status = document.querySelector<HTMLElement>(`[data-copy-status="${button.dataset.copyTarget}"]`);
		button.addEventListener("click", async () => {
			try {
				await navigator.clipboard.writeText(button.dataset.copy ?? "");
				if (status) status.textContent = "Email address copied";
				button.classList.add("is-done");
				window.setTimeout(() => {
					button.classList.remove("is-done");
					if (status) status.textContent = "";
				}, 2200);
			} catch {
				if (status) status.textContent = "Copy failed";
			}
		});
	});
};

initReveal();
initHeader();
initCounters();
initCopy();
import "./card-fx.ts";
