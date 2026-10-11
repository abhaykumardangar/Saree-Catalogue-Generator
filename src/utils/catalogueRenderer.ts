/**
 * Catalogue rendering and layout calculation engine.
 * Renders high-resolution composite catalogue cards onto HTML5 Canvas
 * with strict preservation of original saree photographs (no stretching, cropping, or distortion).
 */

export const CATALOGUE_MAX_DIMENSION = 2000;
export const CATALOGUE_CANVAS_WIDTH = 1600;
export const CATALOGUE_CANVAS_HEIGHT = 1800;

export interface MatchedColourPhoto {
  colour: string;
  imageUrl: string;
  imageBlob?: Blob;
  preloadedImage?: HTMLImageElement | null;
  designName?: string | null;
}

export interface CellBoundingBox {
  index: number;
  colour: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CatalogueLayoutGeometry {
  canvasWidth: number;
  canvasHeight: number;
  headerHeight: number;
  boxes: CellBoundingBox[];
  layoutType: '1-colour' | '2-colour' | '3-colour' | '4-colour' | 'multi-colour';
  description: string;
}

/**
 * Computes deterministic bounding boxes for catalogue layout according to matched colour count.
 */
export function computeCatalogueLayout(
  colourCount: number,
  colours: { colour: string }[],
  canvasWidth = CATALOGUE_CANVAS_WIDTH,
  canvasHeight = CATALOGUE_CANVAS_HEIGHT
): CatalogueLayoutGeometry {
  const headerHeight = 150;
  const marginX = 24;
  const marginTop = headerHeight + 16;
  const marginBottom = 24;
  const gap = 20;

  const contentWidth = canvasWidth - 2 * marginX;
  const contentHeight = canvasHeight - marginTop - marginBottom;

  const boxes: CellBoundingBox[] = [];

  if (colourCount <= 1) {
    // 1 Colour: One large image
    boxes.push({
      index: 0,
      colour: colours[0]?.colour || '',
      x: marginX,
      y: marginTop,
      width: contentWidth,
      height: contentHeight,
    });
    return {
      canvasWidth,
      canvasHeight,
      headerHeight,
      boxes,
      layoutType: '1-colour',
      description: '1 Colour (Large Full Image)',
    };
  }

  if (colourCount === 2) {
    // 2 Colours: Two images side by side
    const colWidth = Math.floor((contentWidth - gap) / 2);
    boxes.push({
      index: 0,
      colour: colours[0]?.colour || '',
      x: marginX,
      y: marginTop,
      width: colWidth,
      height: contentHeight,
    });
    boxes.push({
      index: 1,
      colour: colours[1]?.colour || '',
      x: marginX + colWidth + gap,
      y: marginTop,
      width: colWidth,
      height: contentHeight,
    });
    return {
      canvasWidth,
      canvasHeight,
      headerHeight,
      boxes,
      layoutType: '2-colour',
      description: '2 Colours (Side by Side)',
    };
  }

  if (colourCount === 3) {
    // 3 Colours: One large image on the left and two smaller images on the right
    const leftWidth = Math.round(contentWidth * 0.52);
    const rightWidth = contentWidth - leftWidth - gap;
    const stackedHeight = Math.floor((contentHeight - gap) / 2);

    boxes.push({
      index: 0,
      colour: colours[0]?.colour || '',
      x: marginX,
      y: marginTop,
      width: leftWidth,
      height: contentHeight,
    });
    boxes.push({
      index: 1,
      colour: colours[1]?.colour || '',
      x: marginX + leftWidth + gap,
      y: marginTop,
      width: rightWidth,
      height: stackedHeight,
    });
    boxes.push({
      index: 2,
      colour: colours[2]?.colour || '',
      x: marginX + leftWidth + gap,
      y: marginTop + stackedHeight + gap,
      width: rightWidth,
      height: stackedHeight,
    });
    return {
      canvasWidth,
      canvasHeight,
      headerHeight,
      boxes,
      layoutType: '3-colour',
      description: '3 Colours (1 Large Left + 2 Stacked Right)',
    };
  }

  if (colourCount === 4) {
    // 4 Colours: One large image on the left and three smaller images stacked on the right
    const leftWidth = Math.round(contentWidth * 0.52);
    const rightWidth = contentWidth - leftWidth - gap;
    const stackedHeight = Math.floor((contentHeight - 2 * gap) / 3);

    boxes.push({
      index: 0,
      colour: colours[0]?.colour || '',
      x: marginX,
      y: marginTop,
      width: leftWidth,
      height: contentHeight,
    });
    for (let i = 1; i < 4; i++) {
      boxes.push({
        index: i,
        colour: colours[i]?.colour || '',
        x: marginX + leftWidth + gap,
        y: marginTop + (i - 1) * (stackedHeight + gap),
        width: rightWidth,
        height: stackedHeight,
      });
    }
    return {
      canvasWidth,
      canvasHeight,
      headerHeight,
      boxes,
      layoutType: '4-colour',
      description: '4 Colours (1 Large Left + 3 Stacked Right)',
    };
  }

  // More than 4 colours: Balanced multi-cell grid so NO colour is ever dropped!
  const numCols = colourCount <= 6 ? 2 : 3;
  const numRows = Math.ceil(colourCount / numCols);
  const cellWidth = Math.floor((contentWidth - (numCols - 1) * gap) / numCols);
  const cellHeight = Math.floor((contentHeight - (numRows - 1) * gap) / numRows);

  for (let i = 0; i < colourCount; i++) {
    const col = i % numCols;
    const row = Math.floor(i / numCols);
    boxes.push({
      index: i,
      colour: colours[i]?.colour || '',
      x: marginX + col * (cellWidth + gap),
      y: marginTop + row * (cellHeight + gap),
      width: cellWidth,
      height: cellHeight,
    });
  }

  return {
    canvasWidth,
    canvasHeight,
    headerHeight,
    boxes,
    layoutType: 'multi-colour',
    description: `${colourCount} Colours (${numCols}x${numRows} Full Grid)`,
  };
}

/**
 * Calculates fit dimensions preserving aspect ratio (contain)
 */
export function calculateContainDimensions(
  naturalWidth: number,
  naturalHeight: number,
  boxWidth: number,
  boxHeight: number
) {
  if (naturalWidth <= 0 || naturalHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) {
    return { x: 0, y: 0, width: boxWidth, height: boxHeight };
  }
  const imgAspect = naturalWidth / naturalHeight;
  const boxAspect = boxWidth / boxHeight;

  let drawW = boxWidth;
  let drawH = boxHeight;
  let drawX = 0;
  let drawY = 0;

  if (imgAspect > boxAspect) {
    drawW = boxWidth;
    drawH = boxWidth / imgAspect;
    drawY = (boxHeight - drawH) / 2;
  } else {
    drawH = boxHeight;
    drawW = boxHeight * imgAspect;
    drawX = (boxWidth - drawW) / 2;
  }

  return {
    x: Math.round(drawX),
    y: Math.round(drawY),
    width: Math.round(drawW),
    height: Math.round(drawH),
  };
}

/**
 * Loads an image from a URL or Blob into an HTMLImageElement safely
 */
export async function loadHtmlImage(srcOrBlob: string | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let objectUrl: string | null = null;
    if (srcOrBlob instanceof Blob) {
      objectUrl = URL.createObjectURL(srcOrBlob);
      img.src = objectUrl;
    } else {
      img.src = srcOrBlob;
    }

    img.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = (e) => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error(`Failed to load saree photo: ${e}`));
    };
  });
}

/**
 * Renders a full composite catalogue card onto an HTMLCanvasElement
 */
export async function renderCatalogueCardToCanvas(
  canvas: HTMLCanvasElement,
  serial: string,
  designName: string | null | undefined,
  matchedColours: MatchedColourPhoto[]
): Promise<void> {
  const width = CATALOGUE_CANVAS_WIDTH;
  const height = CATALOGUE_CANVAS_HEIGHT;

  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas 2D rendering context');

  // 1. Fill neutral card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // 2. Render Header Area: `D.No:- <serial>`
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, 150);

  // Top Title: D.No:- <serial>
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 64px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`D.No:- ${serial}`, width / 2, 72);

  // Optional Design Subtitle
  if (designName && designName.trim()) {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Inter", sans-serif';
    ctx.fillText(designName.trim().toUpperCase(), width / 2, 122);
  }

  // Header separator line
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, 150);
  ctx.lineTo(width - 24, 150);
  ctx.stroke();

  // 3. Compute layout boxes for matched colours
  const layout = computeCatalogueLayout(matchedColours.length, matchedColours, width, height);

  // 4. Decode at most 4 source images at a time (controlled memory footprint)
  const loadedImages: { item: MatchedColourPhoto; img: HTMLImageElement | null }[] = [];
  const DECODE_CHUNK = 4;
  for (let i = 0; i < matchedColours.length; i += DECODE_CHUNK) {
    const chunk = matchedColours.slice(i, i + DECODE_CHUNK);
    const chunkLoaded = await Promise.all(
      chunk.map(async (item) => {
        try {
          if (item.preloadedImage && item.preloadedImage.complete && item.preloadedImage.naturalWidth > 0) {
            return { item, img: item.preloadedImage };
          }
          const img = await loadHtmlImage(item.imageBlob || item.imageUrl);
          return { item, img };
        } catch (err) {
          console.warn(`Failed to preload image for colour ${item.colour}:`, err);
          return { item, img: null };
        }
      })
    );
    loadedImages.push(...chunkLoaded);
  }

  // 5. Draw each image cell with containment and colour label
  for (let i = 0; i < layout.boxes.length; i++) {
    const box = layout.boxes[i];
    const loaded = loadedImages[i];

    // Cell card container (neutral background + subtle border)
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(box.x, box.y, box.width, box.height);

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(box.x, box.y, box.width, box.height);

    if (loaded && loaded.img) {
      const img = loaded.img;
      const fit = calculateContainDimensions(
        img.naturalWidth,
        img.naturalHeight,
        box.width - 16,
        box.height - 48 // leave room for colour label at bottom
      );

      // Draw photo strictly contained (no cropping, stretching or distortion)
      ctx.drawImage(
        img,
        box.x + 8 + fit.x,
        box.y + 8 + fit.y,
        fit.width,
        fit.height
      );
    }

    // Draw preserved original colour pill at the bottom of the cell
    const colourText = (box.colour || '').trim();
    if (colourText) {
      const pillY = box.y + box.height - 38;
      const pillH = 30;

      ctx.font = 'bold 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const textMetrics = ctx.measureText(colourText);
      const pillW = Math.min(box.width - 20, Math.max(90, textMetrics.width + 28));
      const pillX = box.x + (box.width - pillW) / 2;

      // Dark badge pill
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 8);
      ctx.fill();

      // Text inside pill
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(colourText, box.x + box.width / 2, pillY + pillH / 2);
    }
  }

  // Explicitly release decoded temporary images not kept in shared preloader cache
  for (const { img } of loadedImages) {
    if (img && !matchedColours.some((m) => m.preloadedImage === img)) {
      try {
        img.src = '';
      } catch {}
    }
  }
}

/**
 * Injects a standard EXIF APP1 segment containing DateTime and DateTimeOriginal.
 * This ensures photo viewers, metadata readers, and operating systems recognize the exact creation timestamp.
 */
export function injectExifTimestamp(jpegBytes: Uint8Array, date: Date = new Date()): Uint8Array {
  // Only inject if it's a valid JPEG starting with SOI (0xFF, 0xD8)
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }

  // If an APP1 segment is already present right after SOI, don't duplicate
  if (jpegBytes[2] === 0xff && jpegBytes[3] === 0xe1) {
    return jpegBytes;
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const YYYY = date.getFullYear();
  const MM = pad(date.getMonth() + 1);
  const DD = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  const dateStr = `${YYYY}:${MM}:${DD} ${hh}:${mm}:${ss}\0`;
  const softwareStr = 'Saree Catalogue Generator\0';

  const tiffSize = 126;
  const tiffBuf = new Uint8Array(tiffSize);
  const view = new DataView(tiffBuf.buffer);

  // TIFF Header (Little Endian 'II')
  tiffBuf[0] = 0x49;
  tiffBuf[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true); // Offset to IFD0

  // IFD0 at offset 8
  let p = 8;
  view.setUint16(p, 3, true); p += 2; // 3 tags

  // Tag 1: 0x0131 Software
  view.setUint16(p, 0x0131, true); p += 2;
  view.setUint16(p, 2, true); p += 2; // ASCII
  view.setUint32(p, softwareStr.length, true); p += 4;
  view.setUint32(p, 80, true); p += 4;

  // Tag 2: 0x0132 DateTime
  view.setUint16(p, 0x0132, true); p += 2;
  view.setUint16(p, 2, true); p += 2; // ASCII
  view.setUint32(p, dateStr.length, true); p += 4;
  view.setUint32(p, 106, true); p += 4;

  // Tag 3: 0x8769 ExifOffset
  view.setUint16(p, 0x8769, true); p += 2;
  view.setUint16(p, 4, true); p += 2; // LONG
  view.setUint32(p, 1, true); p += 4;
  view.setUint32(p, 50, true); p += 4; // SubIFD at 50

  view.setUint32(p, 0, true); p += 4;

  // Exif SubIFD at 50
  p = 50;
  view.setUint16(p, 2, true); p += 2; // 2 tags

  // SubTag 1: 0x9003 DateTimeOriginal
  view.setUint16(p, 0x9003, true); p += 2;
  view.setUint16(p, 2, true); p += 2; // ASCII
  view.setUint32(p, dateStr.length, true); p += 4;
  view.setUint32(p, 106, true); p += 4;

  // SubTag 2: 0x9004 DateTimeDigitized
  view.setUint16(p, 0x9004, true); p += 2;
  view.setUint16(p, 2, true); p += 2; // ASCII
  view.setUint32(p, dateStr.length, true); p += 4;
  view.setUint32(p, 106, true); p += 4;

  view.setUint32(p, 0, true); p += 4;

  // String values
  const enc = new TextEncoder();
  tiffBuf.set(enc.encode(softwareStr), 80);
  tiffBuf.set(enc.encode(dateStr), 106);

  // APP1 segment: 0xFF 0xE1 + 2-byte Length + "Exif\0\0" + TIFF
  const app1PayloadSize = 2 + 6 + tiffSize;
  const app1 = new Uint8Array(2 + 2 + 6 + tiffSize);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  const app1View = new DataView(app1.buffer);
  app1View.setUint16(2, app1PayloadSize, false); // Big endian
  app1.set(enc.encode('Exif\0\0'), 4);
  app1.set(tiffBuf, 10);

  // Splice after SOI (offset 2)
  const combined = new Uint8Array(2 + app1.length + (jpegBytes.length - 2));
  combined.set(jpegBytes.subarray(0, 2), 0);
  combined.set(app1, 2);
  combined.set(jpegBytes.subarray(2), 2 + app1.length);
  return combined;
}

/**
 * Generates an exported JPEG Blob with max dimension <= 2000px and valid EXIF date metadata.
 */
export async function generateCatalogueJpegBlob(
  serial: string,
  designName: string | null | undefined,
  matchedColours: MatchedColourPhoto[],
  quality = 0.92
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await renderCatalogueCardToCanvas(canvas, serial, designName, matchedColours);

  let targetCanvas = canvas;

  // Ensure export dimensions never exceed 2000px
  if (canvas.width > CATALOGUE_MAX_DIMENSION || canvas.height > CATALOGUE_MAX_DIMENSION) {
    const scale = Math.min(
      CATALOGUE_MAX_DIMENSION / canvas.width,
      CATALOGUE_MAX_DIMENSION / canvas.height
    );
    const scaledCanvas = document.createElement('canvas');
    scaledCanvas.width = Math.round(canvas.width * scale);
    scaledCanvas.height = Math.round(canvas.height * scale);
    const scaledCtx = scaledCanvas.getContext('2d');
    if (scaledCtx) {
      scaledCtx.drawImage(canvas, 0, 0, scaledCanvas.width, scaledCanvas.height);
      targetCanvas = scaledCanvas;
    }
  }

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    targetCanvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas toBlob failed'))),
      'image/jpeg',
      quality
    );
  });

  // Explicitly release backing canvas bitmap surfaces from GPU / browser memory
  canvas.width = 0;
  canvas.height = 0;
  if (targetCanvas !== canvas) {
    targetCanvas.width = 0;
    targetCanvas.height = 0;
  }

  const arrayBuffer = await rawBlob.arrayBuffer();
  const taggedBytes = injectExifTimestamp(new Uint8Array(arrayBuffer), new Date());
  return new Blob([taggedBytes as unknown as BlobPart], { type: 'image/jpeg' });
}
