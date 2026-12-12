import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import { readFile, writeFile } from 'node:fs/promises';
const mark = await readFile('src/renderer/assets/mark.svg', 'utf8');
const tile =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect x="20" y="20" width="984" height="984" rx="234" fill="#fffaf1"/><g transform="translate(104,104) scale(17)">' +
  mark.slice(mark.indexOf('>') + 1, mark.indexOf('</svg>')) +
  '</g></svg>';
const png = await sharp(Buffer.from(tile)).png().toBuffer();
await writeFile('build/icons/meg-icon.png', png);
const sizes = await Promise.all([16, 32, 48, 64, 128, 256].map((size) => sharp(png).resize(size).png().toBuffer()));
await writeFile('build/icons/meg-icon.ico', await pngToIco(sizes));
