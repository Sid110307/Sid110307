const root = document.querySelector<HTMLElement>("[data-exp]");

if (root) {
	const html = document.documentElement;
	const pin = root.querySelector<HTMLElement>(".exp__pin")!;
	const items = Array.from(root.querySelectorAll<HTMLElement>("[data-exp-item]"));
	const bars = Array.from(root.querySelectorAll<HTMLElement>("[data-exp-bar]"));
	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
	const wide = window.matchMedia("(min-width: 56rem) and (min-height: 560px)");
	let pinned = false;
	let current = -1;
	let ticking = false;
	let observer: IntersectionObserver | null = null;

	const setActive = (index: number) => {
		if (index === current) return;
		current = index;
		items.forEach((item, i) => {
			item.classList.toggle("is-active", i === index);
			item.classList.toggle("is-before", i < index);
			item.classList.toggle("is-after", i > index);
		});
		bars.forEach((bar, i) => bar.classList.toggle("is-active", i === index));
	};

	const update = () => {
		ticking = false;
		if (!pinned) return;
		const rect = root.getBoundingClientRect();
		const stickyTop = parseFloat(getComputedStyle(pin).top) || 0;
		const span = Math.max(1, rect.height - pin.getBoundingClientRect().height);
		const progress = Math.min(0.9999, Math.max(0, (stickyTop - rect.top) / span));
		setActive(Math.floor(progress * items.length));
	};

	const onScroll = () => {
		if (ticking) return;
		ticking = true;
		requestAnimationFrame(update);
	};

	const setup = () => {
		const shouldPin = !reduced.matches && wide.matches;
		if (shouldPin === pinned && (pinned || observer || reduced.matches)) return;
		pinned = shouldPin;
		html.classList.toggle("js-exp", pinned);
		observer?.disconnect();
		observer = null;
		current = -1;
		items.forEach((item) => item.classList.remove("is-active", "is-before", "is-after"));
		bars.forEach((bar) => bar.classList.remove("is-active"));
		if (pinned) {
			items.forEach((item) => item.removeAttribute("data-reveal"));
			update();
		} else if (!reduced.matches && "IntersectionObserver" in window) {
			observer = new IntersectionObserver(
				(entries) => {
					for (const entry of entries) {
						if (!entry.isIntersecting) continue;
						entry.target.classList.add("is-in");
						observer?.unobserve(entry.target);
					}
				},
				{ threshold: 0.12 },
			);
			items.forEach((item) => {
				item.setAttribute("data-reveal", "");
				observer?.observe(item);
			});
		}
	};

	window.addEventListener("scroll", onScroll, { passive: true });
	window.addEventListener("resize", onScroll);
	wide.addEventListener("change", setup);
	reduced.addEventListener("change", setup);
	setup();
}
