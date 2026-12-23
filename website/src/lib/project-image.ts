import type { ImageMetadata } from "astro";

const images = import.meta.glob<{ default: ImageMetadata }>("../assets/images/projects/*.{webp,png,jpg}", { eager: true });

export const getProjectImage = (file?: string): ImageMetadata | undefined =>
	file ? images[`../assets/images/projects/${file}`]?.default : undefined;
