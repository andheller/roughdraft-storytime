# Web images and R2

Builds and development startup automatically generate WebP images from `static/covers`, `static/story-art`, and `static/characters`. Run `pnpm images:optimize` to generate them separately. Generation uses Sharp with quality 85, preserves transparency, strips metadata, applies EXIF rotation, and creates widths of 160, 320, 768 and 1536 pixels without enlarging small sources. Content hashes allow unchanged files to be reused. The reader, bookshelf and character gallery select responsive variants; authored manuscripts and original artwork remain unchanged.

Generated files live in ignored `static/media/images/`; the generated manifest records dimensions and byte counts. Generated JavaScript is rebuilt by the content pipeline. New or changed originals receive new URLs. Old cached images are retained to avoid breaking previously deployed pages; do not delete remote objects that older releases still need. Fresh CI checkouts generate only current assets.

This reduces browser downloads. It does **not** shrink Git history or the total deployment archive: originals remain in `static/` and are copied to `build/`. Moving masters out of the repository is a separate migration requiring verified backups and updates to export and generation tools. Use original artwork for print preparation, not web thumbnails.

## Optional R2 delivery

Local delivery works without any credentials. R2 makes sense for large audio files and an expanding media library. Compression remains useful with either storage choice.

For optimized images, create or select an R2 bucket with a public custom hostname (for example `https://media.example.com`). The bucket must serve `media/images/...` keys directly. Keep private print masters in a separate private bucket. Configure Cloudflare authentication securely through environment settings or the deployment runner; never put tokens in source files.

1. Run `pnpm images:optimize`.
2. Inspect the local upload plan: `pnpm images:r2 --bucket YOUR-BUCKET`.
3. Upload before deploying pages: `pnpm images:r2 --bucket YOUR-BUCKET --upload`. This uses Wrangler's remote R2 API and uploads only generated WebP objects with immutable cache headers. It never creates a bucket or deletes objects.
4. Verify representative objects through the public hostname, including `Content-Type: image/webp` and browser loading. Public availability must be checked separately from upload success.
5. Build with `MEDIA_BASE_URL=https://media.example.com pnpm build`. Use an HTTPS origin without a path, credentials, query, or fragment. The setting is embedded at build time and affects generated image variants only. It does not move audio or change original-source URLs.
6. Deploy the site after the objects are available. Subsequent deployments must upload their generated images before publishing pages with the hostname enabled. There is no automatic fallback if remote files are missing.

Leave `MEDIA_BASE_URL` unset to serve images locally, or rebuild without it to roll back. Existing CI remains local until an R2 upload step and this build variable are deliberately configured.

Run `pnpm images:test` for cache reuse, source preservation, dimensions, alpha transparency, source-change invalidation, and URL configuration checks.
