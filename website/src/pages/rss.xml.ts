import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { withBase } from "../utils";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "../data/site";

export const GET = async () => {
	const posts = (await getCollection("posts", ({ data }) => !data.draft))
		.sort((a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf());
	return rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: `${SITE_URL}${withBase("/")}`,
		items: posts.map((post) => ({
			title: post.data.title,
			description: post.data.description,
			link: withBase(`/posts/${post.id}/`),
			categories: [...(post.data.category ? [post.data.category] : []), ...post.data.tags],
			pubDate: post.data.publishDate,
		})),
	});
};
