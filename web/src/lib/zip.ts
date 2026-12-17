import { crc32 } from "node:zlib";

// Streaming ZIP writer. No dependencies, nothing buffered: torrent contents are
// multi-gigabyte.
//
// - STORE (no compression): video and archives are already compressed, so
//   deflate would only burn CPU. Because sizes are known up front, the exact
//   length of the whole archive is known too, and the browser can show real
//   progress.
// - CRC-32 is not known until a file has been read, so every entry uses a data
//   descriptor (flag bit 3). Readers take sizes and CRC from the central directory.
// - Zip64 is used only where needed: files of 4 GiB or more, offsets past 4 GiB,
//   or 65535+ entries.

export type ZipSource = {
  /** Path inside the archive, using "/" separators. */
  name: string;
  /** Exact size in bytes. The stream aborts if the file turns out different. */
  size: number;
  open(): Promise<ReadableStream<Uint8Array>>;
};

const U16 = 0xffff;
const U32 = 0xffffffff;
const FLAGS = 0x0808; // bit 3: data descriptor, bit 11: UTF-8 names
const enc = new TextEncoder();

type Plan = { src: ZipSource; nameBytes: Uint8Array; offset: number; big: boolean; offBig: boolean; hdr: number; desc: number };

function centralExtraLen(p: Plan): number {
  return p.big || p.offBig ? 4 + 8 * ((p.big ? 2 : 0) + (p.offBig ? 1 : 0)) : 0;
}
const centralLen = (p: Plan) => 46 + p.nameBytes.length + centralExtraLen(p);

function plan(sources: ZipSource[]) {
  let off = 0;
  const plans: Plan[] = [];
  for (const src of sources) {
    const nameBytes = enc.encode(src.name);
    const big = src.size >= U32;
    const hdr = 30 + nameBytes.length + (big ? 20 : 0);
    const desc = big ? 24 : 16;
    plans.push({ src, nameBytes, offset: off, big, offBig: off >= U32, hdr, desc });
    off += hdr + src.size + desc;
  }
  const cdStart = off;
  let cdSize = 0;
  for (const p of plans) cdSize += centralLen(p);
  const z64End = plans.length >= U16 || cdStart >= U32 || cdSize >= U32;
  const endLen = z64End ? 56 + 20 + 22 : 22;
  return { plans, cdStart, cdSize, z64End, total: cdStart + cdSize + endLen };
}

/** Exact byte length of the archive that zipStream() will produce. */
export function zipLength(sources: ZipSource[]): number {
  return plan(sources).total;
}

function dosStamp(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: (Math.max(d.getFullYear(), 1980) - 1980) << 9 | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

class Out {
  buf: Uint8Array;
  v: DataView;
  pos = 0;
  constructor(size: number) {
    this.buf = new Uint8Array(size);
    this.v = new DataView(this.buf.buffer);
  }
  u16(n: number) { this.v.setUint16(this.pos, n, true); this.pos += 2; }
  u32(n: number) { this.v.setUint32(this.pos, n >>> 0, true); this.pos += 4; }
  u64(n: number) { this.v.setBigUint64(this.pos, BigInt(n), true); this.pos += 8; }
  bytes(b: Uint8Array) { this.buf.set(b, this.pos); this.pos += b.length; }
}

function localHeader(p: Plan, stamp: { time: number; date: number }): Uint8Array {
  const o = new Out(p.hdr);
  o.u32(0x04034b50);
  o.u16(p.big ? 45 : 20);
  o.u16(FLAGS);
  o.u16(0); // STORE
  o.u16(stamp.time);
  o.u16(stamp.date);
  o.u32(0); // crc: in the descriptor
  o.u32(p.big ? U32 : 0);
  o.u32(p.big ? U32 : 0);
  o.u16(p.nameBytes.length);
  o.u16(p.big ? 20 : 0);
  o.bytes(p.nameBytes);
  if (p.big) {
    o.u16(0x0001);
    o.u16(16);
    o.u64(p.src.size);
    o.u64(p.src.size);
  }
  return o.buf;
}

function descriptor(p: Plan, crc: number): Uint8Array {
  const o = new Out(p.desc);
  o.u32(0x08074b50);
  o.u32(crc);
  if (p.big) {
    o.u64(p.src.size);
    o.u64(p.src.size);
  } else {
    o.u32(p.src.size);
    o.u32(p.src.size);
  }
  return o.buf;
}

function directory(pl: ReturnType<typeof plan>, crcs: number[], stamp: { time: number; date: number }): Uint8Array {
  const { plans, cdStart, cdSize, z64End } = pl;
  const o = new Out(cdSize + (z64End ? 56 + 20 + 22 : 22));
  plans.forEach((p, i) => {
    const extra = centralExtraLen(p);
    o.u32(0x02014b50);
    o.u16(45); // made by
    o.u16(p.big || p.offBig ? 45 : 20);
    o.u16(FLAGS);
    o.u16(0);
    o.u16(stamp.time);
    o.u16(stamp.date);
    o.u32(crcs[i]!);
    o.u32(p.big ? U32 : p.src.size);
    o.u32(p.big ? U32 : p.src.size);
    o.u16(p.nameBytes.length);
    o.u16(extra);
    o.u16(0); // comment
    o.u16(0); // disk
    o.u16(0); // internal attrs
    o.u32(0); // external attrs
    o.u32(p.offBig ? U32 : p.offset);
    o.bytes(p.nameBytes);
    if (extra) {
      o.u16(0x0001);
      o.u16(extra - 4);
      if (p.big) {
        o.u64(p.src.size);
        o.u64(p.src.size);
      }
      if (p.offBig) o.u64(p.offset);
    }
  });
  if (z64End) {
    o.u32(0x06064b50);
    o.u64(44);
    o.u16(45);
    o.u16(45);
    o.u32(0);
    o.u32(0);
    o.u64(plans.length);
    o.u64(plans.length);
    o.u64(cdSize);
    o.u64(cdStart);
    o.u32(0x07064b50);
    o.u32(0);
    o.u64(cdStart + cdSize);
    o.u32(1);
  }
  o.u32(0x06054b50);
  o.u16(0);
  o.u16(0);
  o.u16(Math.min(plans.length, U16));
  o.u16(Math.min(plans.length, U16));
  o.u32(Math.min(cdSize, U32));
  o.u32(Math.min(cdStart, U32));
  o.u16(0);
  return o.buf;
}

/**
 * Stream the archive. Reads one source at a time and honours backpressure.
 * `onEnd` runs exactly once when the stream finishes, fails or is cancelled.
 */
export function zipStream(sources: ZipSource[], opts: { date?: Date; onEnd?: () => void } = {}): ReadableStream<Uint8Array> {
  const pl = plan(sources);
  const stamp = dosStamp(opts.date ?? new Date());
  const crcs: number[] = [];
  let i = 0;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let crc = 0;
  let seen = 0;
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    opts.onEnd?.();
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!reader) {
          if (i >= pl.plans.length) {
            controller.enqueue(directory(pl, crcs, stamp));
            controller.close();
            end();
            return;
          }
          const p = pl.plans[i]!;
          controller.enqueue(localHeader(p, stamp));
          reader = (await p.src.open()).getReader();
          crc = 0;
          seen = 0;
          return;
        }
        const p = pl.plans[i]!;
        const { done, value } = await reader.read();
        if (done) {
          if (seen !== p.src.size) throw new Error(`size changed while zipping: ${p.src.name}`);
          crcs.push(crc);
          controller.enqueue(descriptor(p, crc));
          reader = null;
          i++;
          return;
        }
        seen += value.byteLength;
        if (seen > p.src.size) throw new Error(`size changed while zipping: ${p.src.name}`);
        crc = crc32(value, crc);
        controller.enqueue(value);
      } catch (err) {
        await reader?.cancel().catch(() => {});
        end();
        controller.error(err);
      }
    },
    async cancel(reason) {
      await reader?.cancel(reason).catch(() => {});
      end();
    },
  });
}
