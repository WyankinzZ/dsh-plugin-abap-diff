import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const extDir = path.join(root, 'vscode-extension');
const distDir = path.join(root, 'dist');

// Build standard IEEE 802.3 CRC-32 lookup table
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
 * Pure-Node RFC-1951 ZIP writer with strictly POSIX forward-slash entry names.
 * Ensures full compatibility with VS Code / Qoder / Cursor / Trae VSIX installers on all OSes.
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

    // Local file header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    // Central directory header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 flag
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

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const rootPkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const extPkg = JSON.parse(await fs.readFile(path.join(extDir, 'package.json'), 'utf8'));
const version = extPkg.version || rootPkg.version || '0.5.0';

const contentTypesXml = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".json" ContentType="application/json"/>
  <Default Extension=".js" ContentType="application/javascript"/>
  <Default Extension=".png" ContentType="image/png"/>
  <Default Extension=".svg" ContentType="image/svg+xml"/>
  <Default Extension=".md" ContentType="text/markdown"/>
  <Default Extension=".txt" ContentType="text/plain"/>
  <Default Extension=".vsixmanifest" ContentType="text/xml"/>
</Types>
`;

const vsixManifestXml = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="${escapeXml(extPkg.name)}" Version="${escapeXml(version)}" Publisher="${escapeXml(extPkg.publisher)}"/>
    <DisplayName>${escapeXml(extPkg.displayName)}</DisplayName>
    <Description xml:space="preserve">${escapeXml(extPkg.description)}</Description>
    <Tags>${escapeXml((extPkg.keywords || []).join(','))}</Tags>
    <Categories>${escapeXml((extPkg.categories || ['Other']).join(','))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="${escapeXml(extPkg.engines.vscode)}"/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value=""/>
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="https://github.com/WyankinzZ/dsh-plugin-abap-diff"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value="https://github.com/WyankinzZ/dsh-plugin-abap-diff"/>
      <Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="https://github.com/WyankinzZ/dsh-plugin-abap-diff"/>
    </Properties>
    <License>extension/LICENSE</License>
    <Icon>extension/assets/icon.png</Icon>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>
  </Installation>
  <Dependencies/>
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true"/>
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/assets/icon.png" Addressable="true"/>
  </Assets>
</PackageManifest>
`;

const fileMappings = [
  { zipPath: 'extension/package.json', diskPath: path.join(extDir, 'package.json') },
  { zipPath: 'extension/dist/extension.js', diskPath: path.join(extDir, 'src', 'extension.js') },
  { zipPath: 'extension/runtime/standalone-cli.js', diskPath: path.join(root, 'lib', 'standalone-cli.js') },
  { zipPath: 'extension/runtime/standalone-client.js', diskPath: path.join(root, 'lib', 'standalone-client.js') },
  { zipPath: 'extension/assets/icon.png', diskPath: path.join(root, 'assets', 'icon.png') },
  { zipPath: 'extension/assets/icon.svg', diskPath: path.join(root, 'assets', 'icon.svg') },
  { zipPath: 'extension/assets/activitybar-icon.svg', diskPath: path.join(extDir, 'assets', 'activitybar-icon.svg') },
  { zipPath: 'extension/README.md', diskPath: path.join(root, 'README.md') },
  { zipPath: 'extension/LICENSE', diskPath: path.join(root, 'LICENSE') },
];

const entries = [
  { name: '[Content_Types].xml', data: Buffer.from(contentTypesXml, 'utf8') },
  { name: 'extension.vsixmanifest', data: Buffer.from(vsixManifestXml, 'utf8') },
];

for (const m of fileMappings) {
  const data = await fs.readFile(m.diskPath);
  entries.push({ name: m.zipPath, data });
}

await fs.mkdir(distDir, { recursive: true });
const outPath = path.join(distDir, `sap-lens-${version}.vsix`);
const zipBuf = buildZipBuffer(entries);
await fs.writeFile(outPath, zipBuf);

console.log(
  `[build:vsix] Built ${path.relative(root, outPath)} (${(zipBuf.length / 1024).toFixed(1)} KB, ${entries.length} entries)`,
);
