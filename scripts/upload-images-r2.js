import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
	options: { bucket: { type: 'string' }, upload: { type: 'boolean', default: false } }
});
if (!values.bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(values.bucket)) {
	throw new Error(
		'Usage: pnpm images:r2 --bucket BUCKET [--upload]. Without --upload, only a local plan is produced.'
	);
}
const root = path.resolve('static');
const manifest = JSON.parse(
	await fs.readFile(path.join(root, 'media/images/manifest.json'), 'utf8')
);
const urls = [
	...new Set(
		Object.values(manifest).flatMap((image) => image.variants.map((variant) => variant.url))
	)
];
const files = [];
for (const url of urls) {
	const filename = path.resolve(root, '.' + url);
	if (
		!filename.startsWith(root + path.sep) ||
		!/^\/media\/images\/[a-f0-9]+-\d+\.webp$/.test(url)
	) {
		throw new Error(`Unexpected image key: ${url}`);
	}
	files.push({ key: url.slice(1), filename, bytes: (await fs.stat(filename)).size });
}
console.log(
	`${values.upload ? 'Uploading' : 'Dry run:'} ${files.length} WebP objects (${(files.reduce((total, file) => total + file.bytes, 0) / 1048576).toFixed(1)} MiB) to ${values.bucket}. Originals are excluded.`
);
if (values.upload) {
	for (const file of files) {
		const result = spawnSync(
			process.execPath,
			[
				path.resolve('node_modules/wrangler/bin/wrangler.js'),
				'r2',
				'object',
				'put',
				`${values.bucket}/${file.key}`,
				'--file',
				file.filename,
				'--content-type',
				'image/webp',
				'--cache-control',
				'public, max-age=31536000, immutable',
				'--remote'
			],
			{ stdio: 'inherit' }
		);
		if (result.error) throw result.error;
		if (result.status !== 0) process.exit(result.status || 1);
	}
}
