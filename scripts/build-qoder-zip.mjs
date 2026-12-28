import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const qoderDir = path.join(root, 'qoder-plugin');
const distDir = path.join(root, 'dist');

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date = new Date()) {
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2)) & 0x1f);
  const dosDate =
    (((Math.max(1980, date.getFullYear()) - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

/**
 * Pure-Node RFC-1951 ZIP writer with strictly POSIX forward-slash paths at archive root
 * (no extra outer wrapper folder — strictly compliant with Qoder Plugin import & marketplace spec).
 * @param {Array<{ name: string; data: Buffer }>} entries
 */
function buildZipBuffer(entries) {
  const { dosTime, dosDate } = toDosTimeDate();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const entryName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(entryName, 'utf8');
    const raw = entry.data;
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const useDeflate = compressed.length < raw.length;
    const payload = useDeflate ? compressed : raw;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(raw);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

const manifest = JSON.parse(await fs.readFile(path.join(qoderDir, '.qoder-plugin', 'plugin.json'), 'utf8'));
const version = manifest.version || '0.5.0';

const fileMappings = [
  { zipPath: '.qoder-plugin/plugin.json', diskPath: path.join(qoderDir, '.qoder-plugin', 'plugin.json') },
  { zipPath: '.mcp.json', diskPath: path.join(qoderDir, '.mcp.json') },
  { zipPath: 'skills/sap-lens/SKILL.md', diskPath: path.join(qoderDir, 'skills', 'sap-lens', 'SKILL.md') },
  { zipPath: 'commands/open.md', diskPath: path.join(qoderDir, 'commands', 'open.md') },
  { zipPath: 'commands/missing-doc.md', diskPath: path.join(qoderDir, 'commands', 'missing-doc.md') },
  { zipPath: 'commands/bapi-inspect.md', diskPath: path.join(qoderDir, 'commands', 'bapi-inspect.md') },
  { zipPath: 'commands/error-detective.md', diskPath: path.join(qoderDir, 'commands', 'error-detective.md') },
  { zipPath: 'bin/standalone-cli.js', diskPath: path.join(root, 'lib', 'standalone-cli.js') },
  { zipPath: 'bin/standalone-client.js', diskPath: path.join(root, 'lib', 'standalone-client.js') },
  { zipPath: 'assets/icon.png', diskPath: path.join(root, 'assets', 'icon.png') },
  { zipPath: 'assets/icon.svg', diskPath: path.join(root, 'assets', 'icon.svg') },
  { zipPath: 'README.md', diskPath: path.join(root, 'README.md') },
  { zipPath: 'LICENSE', diskPath: path.join(root, 'LICENSE') },
];

const entries = [];
for (const m of fileMappings) {
  const data = await fs.readFile(m.diskPath);
  entries.push({ name: m.zipPath, data });
}

await fs.mkdir(distDir, { recursive: true });
const outPath = path.join(distDir, `sap-lens-qoder-plugin-${version}.zip`);
const zipBuf = buildZipBuffer(entries);
await fs.writeFile(outPath, zipBuf);

console.log(
  `[build:qoder] Built ${path.relative(root, outPath)} (${(zipBuf.length / 1024).toFixed(1)} KB, ${entries.length} entries)`,
);
