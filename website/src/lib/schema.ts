import { AUTHOR, SITE_DESCRIPTION, SITE_TITLE, SOCIAL_LINKS } from "../data/site";
import { getCanonicalUrl } from "../utils";

export const PERSON_ID = `${getCanonicalUrl("/")}#person`;
export const WEBSITE_ID = `${getCanonicalUrl("/")}#website`;

export const personSchema = () => ({
	"@type": "Person",
	"@id": PERSON_ID,
	name: AUTHOR.name,
	alternateName: AUTHOR.username,
	url: getCanonicalUrl("/"),
	image: AUTHOR.avatar,
	jobTitle: "Software Developer",
	description: SITE_DESCRIPTION,
	worksFor: { "@type": "CollegeOrUniversity", name: "Indian Institute of Science", url: "https://iisc.ac.in" },
	sameAs: SOCIAL_LINKS.map((social) => social.url),
	knowsAbout: ["Embedded systems", "Operating systems", "Full-stack development", "Geospatial platforms", "Scientific instruments", "Mobile development"],
});

export const websiteSchema = () => ({
	"@type": "WebSite",
	"@id": WEBSITE_ID,
	name: SITE_TITLE,
	url: getCanonicalUrl("/"),
	description: SITE_DESCRIPTION,
	inLanguage: "en",
	publisher: { "@id": PERSON_ID },
});

export const breadcrumbSchema = (crumbs: Array<{ name: string; url: string }>) => ({
	"@type": "BreadcrumbList",
	itemListElement: crumbs.map((crumb, index) => ({
		"@type": "ListItem",
		position: index + 1,
		name: crumb.name,
		item: crumb.url,
	})),
});

export const graph = (...nodes: object[]) => JSON.stringify({ "@context": "https://schema.org", "@graph": nodes });
