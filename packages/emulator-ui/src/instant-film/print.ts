import { develop, layout, papers, type Paper } from './paper';

function winter(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.save();
  ctx.translate(0, height * 0.78);
  ctx.scale(height / 100, height / 100);
  const span = (width * 100) / height;
  ctx.fillStyle = '#ebe7df';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(span * 0.32, 15, span * 0.6, -13, span, 2);
  ctx.lineTo(span, 22);
  ctx.lineTo(0, 22);
  ctx.fill();
  for (const [x, size] of [
    [span * 0.9 - 15, 0.72],
    [span * 0.9 + 14, 0.81],
    [span * 0.9, 1],
  ]) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.scale(size, size);
    ctx.fillStyle = '#674534';
    ctx.fillRect(-2, -12, 4, 13);
    ctx.fillStyle = '#335a43';
    ctx.fill(new Path2D('M0 -43 L-10 -24 H-6 L-14 -14 H-9 L-17 -5 H17 L9 -14 H14 L6 -24 H10 Z'));
    ctx.fillStyle = '#be483a';
    for (const [dx, dy] of [
      [0, -43],
      [-5, -22],
      [6, -13],
      [-7, -8],
    ])
      ctx.fillRect(dx - 2, dy - 2, 4, 4);
    ctx.restore();
  }
  ctx.translate(span * 0.1, 0);
  ctx.fillStyle = ctx.strokeStyle = '#835135';
  ctx.fill(
    new Path2D(
      'M-17 -19 L-23 -25 L-21 -18 Q-18 -7 0 -12 L8 -25 L17 -25 L18 -29 L10 -31 L5 -36 L4 -28 L-2 -20 Z',
    ),
  );
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.stroke(
    new Path2D(
      'M-16 -15 L-19 0 M-13 -15 L-9 -2 M-2 -15 L-3 0 M1 -15 L6 -3 M9 -31 L6 -40 L0 -45 M6 -40 L7 -47 M10 -31 L15 -39 L15 -46 M15 -39 L21 -42',
    ),
  );
  ctx.strokeStyle = '#b43e33';
  ctx.lineWidth = 3;
  ctx.stroke(new Path2D('M2 -25 L8 -22'));
  ctx.restore();
}

function imprint(ctx: CanvasRenderingContext2D, paper: Paper, width: number, height: number) {
  if (paper.color === 'winter') winter(ctx, width, height);
  if (paper.caption === 'none') return;
  const lightInk = paper.color === 'black' || paper.color === 'slate';
  const ink = lightInk ? '#faf9f3' : '#202322';
  const date = paper.caption === 'date' && !!paper.date;
  const brand =
    paper.format === 'polaroid' ? 'Polaroid' : paper.format === 'panorama' ? '65 : 24' : 'instax';
  const size = Math.min(height, width * 0.26);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(width / 2, height / 2);
  ctx.fillStyle = paper.color === 'winter' ? '#a04232' : ink;
  ctx.font = '900 ' + size * 0.29 + 'px Arial, sans-serif';
  ctx.fillText(brand, 0, size * (date ? -0.19 : brand === 'instax' ? -0.09 : 0));
  ctx.fillStyle = paper.color === 'winter' ? '#284d3f' : ink;
  if (brand === 'instax') {
    ctx.font = 'bold ' + size * 0.13 + 'px Arial, sans-serif';
    ctx.fillText('FUJIFILM', 0, size * (date ? 0.08 : 0.17));
  }
  if (date) {
    ctx.font = size * 0.105 + 'px monospace';
    ctx.fillText(paper.date.replaceAll('-', ' . '), 0, size * (brand === 'instax' ? 0.29 : 0.18));
  }
}

export function printPhoto(
  canvas: HTMLCanvasElement,
  source: HTMLCanvasElement | ImageBitmap | HTMLVideoElement,
  paper: Paper,
  limit = 6144,
) {
  const w = 'videoWidth' in source ? source.videoWidth : source.width;
  const h = 'videoHeight' in source ? source.videoHeight : source.height;
  const sheet = layout(paper.format, w, h, limit);
  const [x, y, width, height] = sheet.window;
  if (!width || !height) throw Error('Image is too small.');
  if (canvas.width !== sheet.width) canvas.width = sheet.width;
  if (canvas.height !== sheet.height) canvas.height = sheet.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error('Cannot draw this photo.');
  ctx.fillStyle = papers[paper.color];
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, ...sheet.crop, ...sheet.window);
  if (paper.silver) {
    // Limit temporary RGBA storage even for a full camera JPEG.
    let seed: number | undefined;
    for (let row = 0; row < height; row += 256) {
      const stripe = ctx.getImageData(x, y + row, width, Math.min(256, height - row));
      seed = develop(stripe.data, seed);
      ctx.putImageData(stripe, x, y + row);
    }
  }
  ctx.save();
  ctx.translate(0, y + height);
  imprint(ctx, paper, canvas.width, canvas.height - y - height);
  ctx.restore();
}

export function encodeJpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob?.type === 'image/jpeg' ? resolve(blob) : reject(Error('Cannot encode JPEG.')),
      'image/jpeg',
      0.95,
    ),
  );
}
