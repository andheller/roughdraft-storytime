import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import sharp from 'sharp';
import { imageProps, mediaBaseUrl } from './optimize-images.js';

test('media origins require HTTPS and cannot contain credentials or URL suffixes', () => {
	assert.equal(mediaBaseUrl(''), '');
	assert.equal(mediaBaseUrl('https://media.example.com/'), 'https://media.example.com');
	for (const value of [
		'http://example.com',
		'https://user:password@example.com',
		'https://example.com/path',
		'https://example.com/?token=x',
		'https://example.com/#x'
	]) {
		assert.throws(() => mediaBaseUrl(value));
	}
});

test('generated variants preserve originals, transparency and dimensions, and reuse the cache', async () => {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'roughdraft-image-test-'));
	try {
		for (const folder of ['covers', 'characters', 'story-art']) {
			await fs.mkdir(path.join(directory, 'static', folder), { recursive: true });
		}
		const source = path.join(directory, 'static/covers/test.png');
		await sharp({
			create: {
				width: 500,
				height: 750,
				channels: 4,
				background: { r: 80, g: 120, b: 170, alpha: 0.5 }
			}
		})
			.png()
			.toFile(source);
		const original = await fs.readFile(source);
		const run = () =>
			promisify(execFile)(process.execPath, [path.resolve('scripts/optimize-images.js')], {
				cwd: directory
			});
		await run();
		const manifestPath = path.join(directory, 'static/media/images/manifest.json');
		const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
		const variants = manifest['/covers/test.png'].variants;
		assert.deepEqual(
			variants.map((v) => v.width),
			[160, 320, 500]
		);
		const output = path.join(directory, 'static', variants.at(-1).url);
		const metadata = await sharp(output).metadata();
		assert.equal(metadata.format, 'webp');
		assert.equal(metadata.height, 750);
		assert.equal(metadata.hasAlpha, true);
		assert.deepEqual(await fs.readFile(source), original);
		const before = (await fs.stat(output)).mtimeMs;
		await run();
		assert.equal((await fs.stat(output)).mtimeMs, before);
		assert.deepEqual(JSON.parse(await fs.readFile(manifestPath, 'utf8')), manifest);
		const props = imageProps(manifest, '/covers/test.png', {
			thumbnail: true,
			baseUrl: 'https://media.example.com'
		});
		assert.equal(props.width, 160);
		assert.equal(props.height, 240);
		assert.ok(props.src.startsWith('https://media.example.com/media/images/'));
		assert.ok(props.srcset.endsWith('320w'));
		assert.equal(imageProps(manifest, '/missing.png'), null);
		await sharp({ create: { width: 500, height: 750, channels: 4, background: 'red' } })
			.png()
			.toFile(source);
		await run();
		const updated = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
		assert.notEqual(updated['/covers/test.png'].variants[0].url, variants[0].url);
	} finally {
		await fs.rm(directory, { recursive: true, force: true });
	}
});
