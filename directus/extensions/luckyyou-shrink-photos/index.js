// Shrinks uploaded photos to at most 2,400px on the long side, right after upload.
//
// Phone photos are often 4,000px+ and several MB, far bigger than the site ever shows. This
// keeps the originals in the file library a sensible size (less space on the server, faster
// site builds) without anyone having to resize photos first. It also turns the photo upright
// using the phone's rotation tag and drops the rest of the photo's hidden details (EXIF),
// which can include where the photo was taken.
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';

// sharp ships with Directus; load Directus's own copy rather than installing another
const sharp = createRequire(realpathSync('/directus/node_modules/@directus/api/package.json'))('sharp');

const MAX = 2400;
const FORMATS = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };

export default ({ action }, { database, env, logger }) => {
  const root = env.STORAGE_LOCAL_ROOT || './uploads';
  const uploads = isAbsolute(root) ? root : join('/directus', root);

  action('files.upload', async ({ key }) => {
    try {
      const file = await database('directus_files').select('filename_disk', 'type', 'storage', 'width', 'height').where({ id: key }).first();
      const format = file && FORMATS[file.type];
      if (!format || file.storage !== 'local') return;
      if (file.width && file.height && Math.max(file.width, file.height) <= MAX) return;

      const path = join(uploads, file.filename_disk);
      const input = await readFile(path);
      const { data, info } = await sharp(input)
        .rotate()
        .resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true })
        .toFormat(format, format === 'png' ? { compressionLevel: 9 } : { quality: 85 })
        .toBuffer({ resolveWithObject: true });
      if (data.length >= input.length && Math.max(info.width, info.height) >= Math.max(file.width ?? 0, file.height ?? 0)) return;

      await writeFile(path, data);
      await database('directus_files')
        .where({ id: key })
        .update({ width: info.width, height: info.height, filesize: (await stat(path)).size });
      logger.info(`Shrank ${file.filename_disk}: ${file.width}x${file.height} -> ${info.width}x${info.height}`);
    } catch (err) {
      logger.warn(`Couldn't shrink uploaded file ${key}: ${err.message}`);
    }
  });
};
