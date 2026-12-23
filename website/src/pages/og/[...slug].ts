import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import satori from "satori";
import sharp from "sharp";
import { AUTHOR } from "../../data/site";

type Card = { title: string; sub: string; foot: string };

const PAGES: Record<string, Card> = {
	site: { title: AUTHOR.name, sub: "Software and hardware across the stack: embedded electronics, operating systems, scientific instruments and full-stack products.", foot: "Software Developer · Indian Institute of Science" },
	projects: { title: "Projects", sub: "Things I have built across embedded systems, operating systems, mobile, web and geospatial platforms.", foot: AUTHOR.name },
	experience: { title: "Experience", sub: "Research, product and engineering roles from IISc to startups.", foot: AUTHOR.name },
	publications: { title: "Publications", sub: "Papers and patent work.", foot: AUTHOR.name },
	posts: { title: "Blog", sub: "Technical articles and notes.", foot: AUTHOR.name },
};

const fontDir = join(process.cwd(), "node_modules", "@fontsource", "outfit", "files");
const fonts = Promise.all([
	readFile(join(fontDir, "outfit-latin-400-normal.woff")),
	readFile(join(fontDir, "outfit-latin-700-normal.woff")),
]);

const el = (type: string, style: Record<string, unknown>, children?: unknown) => ({ type, props: { style, children } });

const render = async ({ title, sub, foot }: Card) => {
	const [regular, bold] = await fonts;
	const size = title.length > 52 ? 58 : title.length > 30 ? 68 : 84;
	const tree = el("div", { width: 1200, height: 630, display: "flex", background: "#0b0b0b", color: "#f2f2f2", fontFamily: "Outfit" }, [
		el("div", { width: 18, height: 630, background: "#c4f135" }),
		el("div", { display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, padding: "68px 80px 64px 72px" }, [
			el("div", { display: "flex", fontSize: 30, color: "#c4f135", fontWeight: 700 }, "sid110307"),
			el("div", { display: "flex", flexDirection: "column" }, [
				el("div", { display: "flex", fontSize: size, fontWeight: 700, lineHeight: 1.08, letterSpacing: -1.5 }, title),
				el("div", { display: "flex", fontSize: 31, lineHeight: 1.35, color: "#a1a1a1", marginTop: 26, maxWidth: 940 }, sub),
			]),
			el("div", { display: "flex", fontSize: 26, color: "#7c7c7c" }, foot),
		]),
	]);
	const svg = await satori(tree as never, {
		width: 1200,
		height: 630,
		fonts: [
			{ name: "Outfit", data: regular, weight: 400, style: "normal" },
			{ name: "Outfit", data: bold, weight: 700, style: "normal" },
		],
	});
	return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
};

export const getStaticPaths = (async () => {
	const posts = await getCollection("posts", ({ data }) => !data.draft);
	const dated = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
	const cards: Record<string, Card> = { ...PAGES };
	for (const post of posts) {
		cards[`posts/${post.id}`] = {
			title: post.data.title,
			sub: post.data.description,
			foot: `${AUTHOR.name} · ${dated.format(post.data.publishDate)}`,
		};
	}
	return Object.entries(cards).map(([slug, card]) => ({ params: { slug: `${slug}.png` }, props: { card } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
	const body = await render(props.card as Card);
	return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/png" } });
};
