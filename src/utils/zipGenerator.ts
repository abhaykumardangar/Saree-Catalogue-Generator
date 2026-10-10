/**
 * Lightweight, zero-dependency ZIP archive generator adhering to standard PKZip specifications.
 * Works natively in both modern browser and Node.js environments.
 */

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c;
}

export function computeCrc32(data: Uint8Array): number {
  let crc = -1;
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

export interface ZipFileInput {
  name: string;
  data: Uint8Array | Blob | ArrayBuffer;
}

/**
 * Creates a valid .zip Blob containing the supplied files.
 */
export async function createZipBlob(files: ZipFileInput[]): Promise<Blob> {
  const parts: Uint8Array[] = [];
  const cdEntries: Uint8Array[] = [];
  let offset = 0;

  const textEncoder = new TextEncoder();

  for (const file of files) {
    let fileBytes: Uint8Array;
    if (file.data instanceof Blob) {
      const buffer = await file.data.arrayBuffer();
      fileBytes = new Uint8Array(buffer);
    } else if (file.data instanceof ArrayBuffer) {
      fileBytes = new Uint8Array(file.data);
    } else {
      fileBytes = file.data;
    }

    const nameBytes = textEncoder.encode(file.name);
    const crc = computeCrc32(fileBytes);
    const size = fileBytes.length;

    // 1. Local file header (30 bytes)
    const localHdr = new Uint8Array(30);
    const localView = new DataView(localHdr.buffer);
    localView.setUint32(0, 0x04034b50, true); // Local header signature
    localView.setUint16(4, 20, true);         // Version needed (2.0)
    localView.setUint16(6, 0, true);          // General purpose bit flag
    localView.setUint16(8, 0, true);          // Compression method (0 = STORE)
    localView.setUint16(10, 0, true);         // File mod time
    localView.setUint16(12, 0, true);         // File mod date
    localView.setUint32(14, crc, true);        // CRC-32
    localView.setUint32(18, size, true);       // Compressed size
    localView.setUint32(22, size, true);       // Uncompressed size
    localView.setUint16(26, nameBytes.length, true); // File name length
    localView.setUint16(28, 0, true);          // Extra field length

    parts.push(localHdr, nameBytes, fileBytes);

    // 2. Central directory record (46 bytes)
    const cdHdr = new Uint8Array(46);
    const cdView = new DataView(cdHdr.buffer);
    cdView.setUint32(0, 0x02014b50, true);     // Central directory header signature
    cdView.setUint16(4, 20, true);             // Version made by
    cdView.setUint16(6, 20, true);             // Version needed
    cdView.setUint16(8, 0, true);              // Bit flag
    cdView.setUint16(10, 0, true);             // Method (STORE)
    cdView.setUint16(12, 0, true);             // Mod time
    cdView.setUint16(14, 0, true);             // Mod date
    cdView.setUint32(16, crc, true);           // CRC-32
    cdView.setUint32(20, size, true);          // Compressed size
    cdView.setUint32(24, size, true);          // Uncompressed size
    cdView.setUint16(28, nameBytes.length, true); // File name length
    cdView.setUint16(30, 0, true);             // Extra field length
    cdView.setUint16(32, 0, true);             // File comment length
    cdView.setUint16(34, 0, true);             // Disk number start
    cdView.setUint16(36, 0, true);             // Internal file attributes
    cdView.setUint32(38, 0, true);             // External file attributes
    cdView.setUint32(42, offset, true);        // Relative offset of local header

    cdEntries.push(cdHdr, nameBytes);

    offset += localHdr.length + nameBytes.length + fileBytes.length;
  }

  const cdOffset = offset;
  let cdSize = 0;
  for (const entry of cdEntries) {
    cdSize += entry.length;
  }

  // 3. End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);     // EOCD signature
  eocdView.setUint16(4, 0, true);              // Number of this disk
  eocdView.setUint16(6, 0, true);              // Disk where central directory starts
  eocdView.setUint16(8, files.length, true);   // Total entries on this disk
  eocdView.setUint16(10, files.length, true);  // Total entries
  eocdView.setUint32(12, cdSize, true);        // Size of central directory
  eocdView.setUint32(16, cdOffset, true);      // Offset of central directory
  eocdView.setUint16(20, 0, true);             // Comment length

  // Combine all Uint8Array chunks into one Blob
  return new Blob([...parts, ...cdEntries, eocd] as unknown as BlobPart[], {
    type: 'application/zip',
  });
}
