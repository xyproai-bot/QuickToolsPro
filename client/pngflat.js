// Cleans up the PNG that After Effects saves for Snap.
// AE writes colours already mixed with the comp background, also where the
// frame is (semi-)transparent. That gives soft edges a fringe of the
// background colour once the PNG is used elsewhere.
//   keepAlpha true:  take the background back out (straight alpha, clean edges).
//   keepAlpha false: drop the alpha (opaque RGB / grey, same as AE's viewer).
// Same bit depth as the original. Files that already have straight alpha are
// left alone (alpha kept) or mixed over the background (alpha dropped).
// alphaBox / alphaBoxFile: the box around the visible pixels (Crop Comp).
(function (root) {
  let crcTable = null;
  function crc32(buf) {
    if (!crcTable) {
      crcTable = new Int32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c;
      }
    }
    let c = -1;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  }

  function chunk(type, data) {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.slice(4, 8 + data.length)), 8 + data.length);
    return out;
  }

  const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // Reads the chunks. Throws "incomplete" while the file is still being written.
  function readChunks(b) {
    if (b.length < 8 || !b.slice(0, 8).equals(SIG)) throw new Error('incomplete');
    let pos = 8, ihdr = null, done = false;
    const idat = [], keep = [];
    while (pos + 12 <= b.length) {
      const len = b.readUInt32BE(pos), type = b.toString('ascii', pos + 4, pos + 8);
      if (pos + 12 + len > b.length) break;
      const data = b.slice(pos + 8, pos + 8 + len);
      if (type === 'IHDR') ihdr = data;
      else if (type === 'IDAT') idat.push(data);
      else if (type === 'IEND') { done = true; break; }
      else if (type !== 'tRNS') keep.push({ type, data });
      pos += 12 + len;
    }
    if (!ihdr || !done) throw new Error('incomplete');
    return { ihdr, idat, keep };
  }

  // Unpacks 8/16-bit, non-interlaced pixels: { w, h, depth, ctype, ch, bps, bpp, stride, px }
  function decodePixels(ihdr, idat, zlib) {
    const w = ihdr.readUInt32BE(0), h = ihdr.readUInt32BE(4);
    const depth = ihdr[8], ctype = ihdr[9], interlace = ihdr[12];
    const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[ctype];
    if (!ch || interlace !== 0 || (depth !== 8 && depth !== 16)) throw new Error('unsupported PNG');
    const bps = depth / 8, bpp = ch * bps, stride = w * bpp;
    const raw = zlib.inflateSync(Buffer.concat(idat));
    if (raw.length < h * (stride + 1)) throw new Error('incomplete');

    // undo the PNG row filters
    const px = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, up = dst - stride;
      for (let x = 0; x < stride; x++) {
        const v = raw[src + x];
        const a = x >= bpp ? px[dst + x - bpp] : 0;
        const u = y > 0 ? px[up + x] : 0;
        const c = (x >= bpp && y > 0) ? px[up + x - bpp] : 0;
        let p;
        if (f === 0) p = 0;
        else if (f === 1) p = a;
        else if (f === 2) p = u;
        else if (f === 3) p = (a + u) >> 1;
        else {
          const pa = Math.abs(u - c), pb = Math.abs(a - c), pc = Math.abs(a + u - 2 * c);
          p = (pa <= pb && pa <= pc) ? a : (pb <= pc ? u : c);
        }
        px[dst + x] = (v + p) & 255;
      }
    }
    return { w, h, depth, ctype, ch, bps, bpp, stride, px };
  }

  // Box around every pixel with alpha > 0: { w, h, box: [x0, y0, x1, y1] }
  // (x1, y1 exclusive), box null if nothing shows. No alpha channel = all of it.
  function alphaBox(b, zlib) {
    const c = readChunks(b);
    const d = decodePixels(c.ihdr, c.idat, zlib);
    const { w, h, px, bpp, bps, stride } = d;
    if (d.ctype !== 6 && d.ctype !== 4) return { w, h, box: [0, 0, w, h] };
    const ao = (d.ch - 1) * bps;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      const row = y * stride;
      let first = -1, last = -1;
      for (let x = 0; x < w; x++) {
        const o = row + x * bpp + ao;
        if (px[o] || (bps === 2 && px[o + 1])) { first = x; break; }
      }
      if (first < 0) continue;
      for (let x = w - 1; x >= first; x--) {
        const o = row + x * bpp + ao;
        if (px[o] || (bps === 2 && px[o + 1])) { last = x; break; }
      }
      if (first < x0) x0 = first;
      if (last > x1) x1 = last;
      if (y < y0) y0 = y;
      y1 = y;
    }
    return { w, h, box: x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1] };
  }

  // Returns { buf } with the new file, { same: true } if nothing needs to
  // change, or throws "incomplete" if the file is still being written.
  function fixBuffer(b, bg, zlib, keepAlpha) {
    const { ihdr, idat, keep } = readChunks(b);
    const ctype0 = ihdr[9];
    if (ctype0 !== 6 && ctype0 !== 4) return { same: true };
    const { w, h, depth, ctype, ch, bps, bpp, stride, px } = decodePixels(ihdr, idat, zlib);

    const max = depth === 16 ? 65535 : 255;
    const oc = ch - 1;
    const bgv = ctype === 6
      ? [0, 1, 2].map((i) => Math.round(Math.max(0, Math.min(1, bg[i])) * max))
      : [Math.round(Math.max(0, Math.min(1, (bg[0] + bg[1] + bg[2]) / 3)) * max)];
    const rd = depth === 16 ? (o) => px.readUInt16BE(o) : (o) => px[o];

    // Are the colours mixed with the background? Fully transparent pixels then
    // hold the background colour, and every colour stays within the range the
    // mix allows.
    const tol = depth === 16 ? 514 : 2;
    let zeros = 0, zeroBg = 0, outside = 0, partial = 0;
    for (let i = 0; i < w * h; i++) {
      const s = i * bpp, a = rd(s + oc * bps);
      if (a === max) continue;
      if (a === 0) {
        zeros++;
        let same = true;
        for (let k = 0; k < oc; k++) if (Math.abs(rd(s + k * bps) - bgv[k]) > tol) same = false;
        if (same) zeroBg++;
      } else {
        partial++;
        for (let k = 0; k < oc; k++) {
          const lo = bgv[k] * (max - a) / max, v = rd(s + k * bps);
          if (v < lo - tol || v > lo + a + tol) { outside++; break; }
        }
      }
    }
    const mixed = (zeros === 0 || zeroBg >= zeros * 0.99) && outside <= partial * 0.001;

    let out, nh = Buffer.from(ihdr);
    if (keepAlpha) {
      if (!mixed || (zeros === 0 && partial === 0)) return { same: true };
      // straight colour = (mixed - background * (1 - alpha)) / alpha
      out = Buffer.alloc(h * (stride + 1));
      const wr = depth === 16 ? (v, o) => out.writeUInt16BE(v, o) : (v, o) => { out[o] = v; };
      for (let y = 0; y < h; y++) {
        const row = y * stride, orow = y * (stride + 1) + 1;
        for (let x = 0; x < w; x++) {
          const s = row + x * bpp, o = orow + x * bpp, a = rd(s + oc * bps);
          for (let k = 0; k < oc; k++) {
            let c = rd(s + k * bps);
            if (a === 0) c = 0;
            else if (a < max) c = Math.max(0, Math.min(max, Math.round((c * max - bgv[k] * (max - a)) / a)));
            wr(c, o + k * bps);
          }
          wr(a, o + oc * bps);
        }
      }
    } else {
      const ostride = w * oc * bps;
      out = Buffer.alloc(h * (ostride + 1));
      const wr = depth === 16 ? (v, o) => out.writeUInt16BE(v, o) : (v, o) => { out[o] = v; };
      for (let y = 0; y < h; y++) {
        const row = y * stride, orow = y * (ostride + 1) + 1;
        for (let x = 0; x < w; x++) {
          const s = row + x * bpp, alpha = rd(s + oc * bps), inv = max - alpha;
          for (let k = 0; k < oc; k++) {
            const c = rd(s + k * bps);
            wr(mixed ? c : Math.round((c * alpha + bgv[k] * inv) / max), orow + (x * oc + k) * bps);
          }
        }
      }
      nh[9] = ctype === 6 ? 2 : 0;
    }

    const parts = [SIG, chunk('IHDR', nh)];
    keep.forEach((k) => parts.push(chunk(k.type, k.data)));
    parts.push(chunk('IDAT', zlib.deflateSync(out, { level: 6 })), chunk('IEND', Buffer.alloc(0)));
    return { buf: Buffer.concat(parts) };
  }

  // Fixes the file in place. Tries again while After Effects is still writing it.
  function fixFile(path, bg, keepAlpha, fs, zlib, cb, tries) {
    tries = tries || 0;
    let r;
    try {
      r = fixBuffer(fs.readFileSync(path), bg, zlib, keepAlpha);
    } catch (e) {
      const msg = String(e && e.message || e);
      if ((msg === 'incomplete' || /ENOENT|EBUSY|EPERM/.test(msg)) && tries < 60) {
        setTimeout(() => fixFile(path, bg, keepAlpha, fs, zlib, cb, tries + 1), 150);
        return;
      }
      cb(msg);
      return;
    }
    if (r.same) { cb(null); return; }
    try {
      const tmp = path + '.tmp';
      fs.writeFileSync(tmp, r.buf);
      fs.renameSync(tmp, path);
      cb(null);
    } catch (e) { cb(String(e && e.message || e)); }
  }

  // alphaBox for a file, trying again while After Effects is still writing it
  // (renders are queued, so a file may take a while to appear).
  function alphaBoxFile(path, fs, zlib, cb, tries) {
    tries = tries || 0;
    let r;
    try {
      r = alphaBox(fs.readFileSync(path), zlib);
    } catch (e) {
      const msg = String(e && e.message || e);
      if ((msg === 'incomplete' || /ENOENT|EBUSY|EPERM|unexpected end|invalid/i.test(msg)) && tries < 600) {
        setTimeout(() => alphaBoxFile(path, fs, zlib, cb, tries + 1), 200);
        return;
      }
      cb(msg);
      return;
    }
    cb(null, r);
  }

  const api = { fixBuffer, fixFile, crc32, alphaBox, alphaBoxFile };
  if (typeof window !== 'undefined') window.qtpPngFlat = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
