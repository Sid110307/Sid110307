export interface SkillGroup {
	title: string;
	items: { name: string; }[];
}

export interface ExperienceEntry {
	title: string;
	organization: string;
	short: string;
	date: string;
	bullets: string[];
}

export const SKILLS: SkillGroup[] = [
	{
		title: "Programming Languages",
		items: [
			{ name: "Python" },
			{ name: "C" },
			{ name: "C++" },
			{ name: "C#" },
			{ name: "Java" },
			{ name: "Kotlin" },
			{ name: "JavaScript" },
			{ name: "TypeScript" },
			{ name: "Bash" },
			{ name: "x86 Assembly" },
		],
	},
	{
		title: "Frontend & UI Development",
		items: [
			{ name: "HTML/CSS" },
			{ name: "React" },
			{ name: "React Native" },
			{ name: "Node.js" },
			{ name: "Expo" },
			{ name: "Android SDK" },
			{ name: "EJS" },
			{ name: "Tailwind CSS" },
			{ name: "Bootstrap" },
			{ name: "shadcn/ui" },
			{ name: "ImGui" },
			{ name: "SDL2" },
		],
	},
	{
		title: "Backend Frameworks & Databases",
		items: [
			{ name: "Express" },
			{ name: "Flask (basic)" },
			{ name: "Apollo GraphQL" },
			{ name: "Prisma" },
			{ name: "Supabase" },
			{ name: "Firebase (basic)" },
			{ name: "PostgreSQL" },
			{ name: "MySQL" },
			{ name: "SQLite" },
		],
	},
	{
		title: "DevOps & CI/CD",
		items: [
			{ name: "GitHub Actions" },
			{ name: "Google Cloud Platform" },
			{ name: "EAS (Expo)" },
			{ name: "Docker (basic)" },
			{ name: "systemd" },
			{ name: "cron (basic)" },
		],
	},
	{
		title: "Tools",
		items: [
			{ name: "Git" },
			{ name: "GitHub" },
			{ name: "VS Code" },
			{ name: "JetBrains IDEs" },
			{ name: "Vim" },
			{ name: "Visual Studio" },
			{ name: "CMake" },
			{ name: "Make" },
			{ name: "Postman" },
			{ name: "Figma" },
			{ name: "FreeCAD" },
			{ name: "KiCad" },
			{ name: "Blender" },
			{ name: "GraphViz" },
		],
	},
	{
		title: "Graphics & Game Development",
		items: [
			{ name: "OpenGL" },
			{ name: "Framebuffer" },
			{ name: "Raycasting" },
			{ name: "Unity (basic)" },
			{ name: "Ursina Engine (basic)" },
		],
	},
	{
		title: "AI/ML and Data Science",
		items: [
			{ name: "NumPy" },
			{ name: "Pandas" },
			{ name: "Matplotlib" },
			{ name: "OpenCV" },
			{ name: "TensorFlow Lite (basic)" },
			{ name: "OpenAI API" },
		],
	},
	{
		title: "OS Development & Low-level Systems",
		items: [
			{ name: "UEFI" },
			{ name: "Bootloaders" },
			{ name: "Memory management" },
			{ name: "Syscalls" },
			{ name: "Threading" },
			{ name: "GPIO" },
		],
	},
	{
		title: "Platforms & Embedded Systems",
		items: [
			{ name: "Linux (Debian-based)" },
			{ name: "Windows (Win32 API, GDI+)" },
			{ name: "Android" },
			{ name: "Raspberry Pi" },
			{ name: "Arduino" },
			{ name: "ESP32/ESP8266" },
			{ name: "MSP430" },
		],
	},
	{
		title: "APIs & Protocols",
		items: [
			{ name: "REST" },
			{ name: "GraphQL" },
			{ name: "WebSockets" },
			{ name: "TCP/UDP" },
			{ name: "BLE" },
			{ name: "UART" },
		],
	},
	{
		title: "Language Internals & Tooling Concepts",
		items: [
			{ name: "Language design" },
			{ name: "Interpreters" },
			{ name: "Tokenization" },
			{ name: "Bytecode emulation" },
			{ name: "Compiler design" },
		],
	},
];

export const EXPERIENCE: ExperienceEntry[] = [
	{
		title: "Software Developer",
		organization: "Interdisciplinary Centre for Water Research (ICWaR), Indian Institute of Science, Bengaluru",
		short: "ICWaR (IISc)",
		date: "Apr 2026 - Present",
		bullets: [
			"Lead developer of IISc Water (iiscwater.org), a suite of four citizen-science apps (Cauvery Janavahini, Ankura, TreeMap, Earther) built with KSCST and the Government of Karnataka.",
			"Shipped Android and web clients with a record, review, and publish workflow that releases verified observations as open data (CC BY 4.0).",
			"Building IISc PV Field, a citizen-science app and website on the same platform for recording solar panel readings and field jobs with location, working offline.",
			"Cauvery Janavahini collects river observations on water quality, sanitation (WASH), hydrology, biodiversity, outfalls, and river stories along the Cauvery.",
			"Platform serves a public map of 8,373 km of river network, 10,142 water bodies, and reference records for 6,812 plant species.",
		],
	},
	{
		title: "Chief Technology Officer",
		organization: "Innpact Ventures Pvt. Ltd.",
		short: "Innpact Ventures (MediKin)",
		date: "Apr 2025 - Present",
		bullets: [
			"Built MediKin, a home-nursing and hospital-companion service: a 13-language app with offline-first checklists, health records, and daily-sealed audit trails.",
			"Led development of UROFLO, a portable urine-flow measurement system for real-time flow measurement, automated analysis, patient data logging, and remote monitoring.",
			"Built LyghtPod, an IP67 two-pod joint-motion wearable that tracks angle, reps, and smoothness, and Tono, a ring that turns multilingual consultations into structured clinical notes.",
			"Developed low-power, non-invasive infant monitoring systems for apnea, movement, and bed-fall detection.",
			"Designed flexible sensor-integrated knee wearable for gait analysis, physiotherapy, and rehabilitation monitoring.",
		],
	},
	{
		title: "Research Intern",
		organization: "Interdisciplinary Centre for Energy Research (ICER), Indian Institute of Science, Bengaluru",
		short: "ICER (IISc)",
		date: "Apr 2023 - Oct 2025",
		bullets: [
			"Designed CAD models for microfluidic sensors used to detect specific substances and PCB layouts for sensor electronics.",
			"Developed a real-time photovoltaic (PV) dashboard with data logging, live analytics, and interactive graphs.",
			"Implemented full-stack architecture using React, Next.js, MySQL, and visualization libraries like Apache ECharts for monitoring data.",
			"Developed a pipeline to improve latency for fetching of large datasets (1M+ data points under 500ms).",
		],
	},
	{
		title: "Chief Technology Officer",
		organization: "HustleX (XElite Studios Pvt. Ltd.)",
		short: "HustleX",
		date: "Mar 2022 - Present",
		bullets: [
			"Led backend and frontend development across multiple products with full-stack integration.",
			"Designed mobile apps using React Native with Node.js and PostgreSQL backend, using Supabase for authentication and database management.",
			"Implemented CI/CD pipelines using GitHub Actions and Google Cloud Platform infrastructure.",
			"Built real-time pub-sub systems using WebSockets and REST APIs.",
			"Designed the PCB and firmware for Kin, a magnetic clip-on sensor pod for barbells and weight stacks, with a 6-axis IMU and Bluetooth Low Energy.",
			"Building the full tech stack for GRIT, a digital resistance system that replaces the weight stack on cable machines: electronics, firmware, display software and cloud backend. In development.",
			"Grew user base to ~20% monthly active users (MAU) with ~300 users.",
		],
	},
];
