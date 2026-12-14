"use strict";
/* ================================================================
 *  zip.js – minimaler ZIP-Writer (Store/ohne Kompression) + CRC32
 *
 *  Läuft komplett im Browser, ohne externe Bibliothek. Bilder sind
 *  bereits komprimiert, daher genügt die Store-Methode. Ergebnis ist
 *  ein Blob, der wie jede Datei heruntergeladen werden kann.
 * ================================================================ */
const _CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = _CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Baut ein ZIP aus [{name, data:Uint8Array}] und gibt ein Blob zurück.
 * Dateinamen werden als UTF-8 geschrieben (Flag-Bit 11 gesetzt).
 */
function buildZip(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;

  const u16 = n => new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF]);
  const u32 = n => new Uint8Array([n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF]);
  const push = (arr, b) => { arr.push(b); return b.length; };

  // feste DOS-Zeit (wir brauchen keine echte Zeit)
  const dosTime = u16(0), dosDate = u16(0x21); // 1980-01-01

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data;
    const crc = crc32(data);
    const local = [];
    push(local, u32(0x04034b50));        // local file header signature
    push(local, u16(20));                // version needed
    push(local, u16(0x0800));            // flags: UTF-8 names
    push(local, u16(0));                 // method: store
    push(local, dosTime); push(local, dosDate);
    push(local, u32(crc));
    push(local, u32(data.length));       // compressed size
    push(local, u32(data.length));       // uncompressed size
    push(local, u16(nameBytes.length));  // name length
    push(local, u16(0));                 // extra length
    push(local, nameBytes);
    push(local, data);
    const localBytes = concat(local);
    chunks.push(localBytes);

    const cen = [];
    push(cen, u32(0x02014b50));          // central dir signature
    push(cen, u16(20));                  // version made by
    push(cen, u16(20));                  // version needed
    push(cen, u16(0x0800));              // flags
    push(cen, u16(0));                   // method
    push(cen, dosTime); push(cen, dosDate);
    push(cen, u32(crc));
    push(cen, u32(data.length));
    push(cen, u32(data.length));
    push(cen, u16(nameBytes.length));
    push(cen, u16(0));                   // extra len
    push(cen, u16(0));                   // comment len
    push(cen, u16(0));                   // disk number
    push(cen, u16(0));                   // internal attrs
    push(cen, u32(0));                   // external attrs
    push(cen, u32(offset));              // local header offset
    push(cen, nameBytes);
    central.push(concat(cen));

    offset += localBytes.length;
  }

  const centralBytes = concat(central.flatMap(c => [c]));
  const end = [];
  push(end, u32(0x06054b50));            // end of central dir
  push(end, u16(0)); push(end, u16(0));  // disk numbers
  push(end, u16(files.length)); push(end, u16(files.length));
  push(end, u32(centralBytes.length));
  push(end, u32(offset));                // central dir offset
  push(end, u16(0));                     // comment length

  return new Blob([...chunks, centralBytes, concat(end)], { type: "application/zip" });
}

function concat(arrs) {
  let len = 0; for (const a of arrs) len += a.length;
  const out = new Uint8Array(len); let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}

/** Sorgt für eindeutige, dateisystemsichere Namen innerhalb eines ZIP. */
function uniqueName(name, used) {
  let clean = (name || "datei").replace(/[\\/:*?"<>|]+/g, "_").replace(/^\.+/, "");
  if (!clean) clean = "datei";
  let candidate = clean, i = 2;
  const dot = clean.lastIndexOf(".");
  const base = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : "";
  while (used.has(candidate.toLowerCase())) { candidate = `${base} (${i++})${ext}`; }
  used.add(candidate.toLowerCase());
  return candidate;
}
