import type { ImageMetadata } from "astro";
import type { ProjectArea } from "../data/projects";

export type CardKind = "poster" | "banner" | "badge" | "type";
export type CardFx = "ripple" | "string" | "bits" | "drops";

const FIELDS = ["navy", "violet", "ink", "amber", "sky", "leaf", "acid", "mist"];

const NAMED: Record<string, string> = {
	"IISc Water": "sky",
	MediKin: "violet",
	Mesh: "ink",
	TreeMap: "leaf",
	"schema-cms": "amber",
	UROFLO: "navy",
	HustleX: "acid",
	LyghtPod: "mist",
	Tono: "violet",
};

export const kindOf = (image?: ImageMetadata): CardKind => {
	if (!image) return "type";
	const ratio = image.width / image.height;
	return ratio < 0.8 ? "poster" : ratio > 1.5 ? "banner" : "badge";
};

export const fieldFor = (name: string, index: number) => NAMED[name] ?? FIELDS[(index * 4 + name.length) % FIELDS.length];

export const fxFor = (area?: ProjectArea): CardFx => {
	switch (area) {
		case "geospatial": return "ripple";
		case "embedded": return "string";
		case "systems": return "bits";
		default: return "drops";
	}
};
