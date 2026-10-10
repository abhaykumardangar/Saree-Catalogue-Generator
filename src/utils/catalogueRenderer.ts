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

  // 4. Preload all images in parallel
  const loadedImages = await Promise.all(
    matchedColours.map(async (item) => {
      try {
        const img = await loadHtmlImage(item.imageBlob || item.imageUrl);
        return { item, img };
      } catch (err) {
        console.warn(`Failed to preload image for colour ${item.colour}:`, err);
        return { item, img: null };
      }
    })
  );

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
}

/**
 * Generates an exported JPEG Blob with max dimension <= 2000px
 */
export async function generateCatalogueJpegBlob(
  serial: string,
  designName: string | null | undefined,
  matchedColours: MatchedColourPhoto[],
  quality = 0.92
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await renderCatalogueCardToCanvas(canvas, serial, designName, matchedColours);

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
      return new Promise((resolve, reject) => {
        scaledCanvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Canvas toBlob failed'))),
          'image/jpeg',
          quality
        );
      });
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas toBlob failed'))),
      'image/jpeg',
      quality
    );
  });
}
