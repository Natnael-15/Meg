// The two landscape masters are opaque RGB(A) PNGs. Preserve their original
// compressed pixels, palette and transparency. Verify the decoded result too.
import { readFile, writeFile } from 'node:fs/promises';
import { deepStrictEqual } from 'node:assert';
import sharp from 'sharp';

for (const file of ['daybreak.png', 'nightfall.png']) {
  const path = new URL('../src/renderer/assets/' + file, import.meta.url);
  const data = await readFile(path);
  if (data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw Error('Invalid PNG');
  const chunks = [data.subarray(0, 8)];
  let offset = 8;
  while (offset < data.length) {
    const length = data.readUInt32BE(offset);
    const end = offset + length + 12;
    if (end > data.length) throw Error('Incomplete PNG');
    const type = data.toString('ascii', offset + 4, offset + 8);
    if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(type)) chunks.push(data.subarray(offset, end));
    offset = end;
    if (type === 'IEND') break;
  }
  const clean = Buffer.concat(chunks);
  const pixels = (b) => sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  deepStrictEqual(await pixels(data), await pixels(clean));
  if (!clean.equals(data)) {
    if (process.argv.includes('--check')) throw Error('Extra metadata in ' + file);
    await writeFile(path, clean);
  }
  console.log(file, '—', data.length - clean.length, 'bytes removed, identical RGBA');
}
