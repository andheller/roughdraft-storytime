import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve('static');
const OUTPUT = path.join(ROOT, 'media', 'images');
const MANIFEST = path.join(OUTPUT, 'manifest.json');
const WIDTHS = [160, 320, 768, 1536];
const SETTINGS = 'webp-q85-effort6-v1';

async function imageFiles(directory) {
	const entries = await fs.readdir(directory, { withFileTypes: true });
	const files = await Promise.all(
		entries.map(async (entry) => {
			const filename = path.join(directory, entry.name);
			if (entry.isDirectory()) return imageFiles(filename);
			return entry.isFile() && /\.(png|jpe?g|webp)$/i.test(filename) ? [filename] : [];
		})
	);
	return files.flat().sort();
}

export function mediaBaseUrl(value = process.env.MEDIA_BASE_URL || '') {
	if (!value) return '';
	const url = new URL(value);
	if (
		url.protocol !== 'https:' ||
		url.username ||
		url.password ||
		url.search ||
		url.hash ||
		url.pathname !== '/'
	) {
		throw new Error(
			'MEDIA_BASE_URL must be an HTTPS origin without credentials, path, query or fragment.'
		);
	}
	return url.origin;
}

export function imageProps(manifest, source, { thumbnail = false, baseUrl = '' } = {}) {
	const image = manifest[source];
	if (!image) return null;
	const variants = thumbnail ? image.variants.filter((v) => v.width <= 320) : image.variants;
	const selected = thumbnail ? variants[0] : variants.at(-1);
	return {
		src: baseUrl + selected.url,
		srcset: variants.map((v) => `${baseUrl}${v.url} ${v.width}w`).join(', '),
		sizes: thumbnail
			? '(max-width: 480px) 120px, (max-width: 768px) 136px, 160px'
			: '(max-width: 800px) 100vw, 800px',
		width: selected.width,
		height: selected.height
	};
}

export async function optimizeImages() {
	await fs.mkdir(OUTPUT, { recursive: true });
	const manifest = {};
	const roots = ['covers', 'story-art', 'characters'];
	let sourceBytes = 0;
	let fullSizeBytes = 0;
	for (const root of roots) {
		for (const filename of await imageFiles(path.join(ROOT, root))) {
			const input = await fs.readFile(filename);
			const metadata = await sharp(input).metadata();
			if (metadata.pages > 1) continue;
			const hash = createHash('sha256').update(input).update(SETTINGS).digest('hex').slice(0, 24);
			const source = '/' + path.relative(ROOT, filename).split(path.sep).join('/');
			const rotated = metadata.orientation >= 5 && metadata.orientation <= 8;
			const width = rotated ? metadata.height : metadata.width;
			const widths = [...new Set(WIDTHS.map((w) => Math.min(w, width)))];
			const variants = [];
			for (const targetWidth of widths) {
				const basename = `${hash}-${targetWidth}.webp`;
				const output = path.join(OUTPUT, basename);
				try {
					await fs.access(output);
				} catch {
					await sharp(input)
						.rotate()
						.resize({ width: targetWidth, withoutEnlargement: true })
						.webp({ quality: 85, effort: 6 })
						.toFile(output);
				}
				const result = await sharp(output).metadata();
				variants.push({
					url: `/media/images/${basename}`,
					width: result.width,
					height: result.height,
					bytes: (await fs.stat(output)).size
				});
			}
			manifest[source] = { sourceBytes: input.length, variants };
			sourceBytes += input.length;
			fullSizeBytes += variants.at(-1).bytes;
		}
	}
	await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
	console.log(
		`Images: ${Object.keys(manifest).length} sources; ${(sourceBytes / 1048576).toFixed(1)} MiB originals → ${(fullSizeBytes / 1048576).toFixed(1)} MiB largest web variants.`
	);
	return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	await optimizeImages();
}
