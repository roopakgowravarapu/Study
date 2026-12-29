import JSZip from 'jszip';
import { jsPDF } from 'jspdf';

const DEFAULT_EMU_W = 12192000; // 16:9 width in EMUs (960pt * 12700)
const DEFAULT_EMU_H = 6858000;  // 16:9 height in EMUs (540pt * 12700)
const EMU_PER_PT = 12700;

const DEFAULT_THEME_COLORS = {
  dk1: '#000000',
  lt1: '#ffffff',
  dk2: '#1f2937',
  lt2: '#f3f4f6',
  accent1: '#2563eb',
  accent2: '#ea580c',
  accent3: '#64748b',
  accent4: '#eab308',
  accent5: '#0ea5e9',
  accent6: '#16a34a',
  hlink: '#2563eb',
  folHlink: '#7c3aed',
  tx1: '#000000',
  bg1: '#ffffff',
  tx2: '#1f2937',
  bg2: '#f3f4f6',
};

function parseXml(xmlText) {
  return new DOMParser().parseFromString(xmlText, 'application/xml');
}

function resolveZipPath(baseFile, target) {
  if (!target) return null;
  if (target.startsWith('/')) return target.slice(1);
  const baseParts = baseFile.split('/');
  baseParts.pop(); // remove filename
  // if baseFile is in _rels/, step out of _rels
  if (baseParts[baseParts.length - 1] === '_rels') {
    baseParts.pop();
  }
  const relParts = target.split('/');
  for (const part of relParts) {
    if (part === '..') baseParts.pop();
    else if (part && part !== '.') baseParts.push(part);
  }
  return baseParts.join('/');
}

async function readRels(zip, partPath) {
  const parts = partPath.split('/');
  const fileName = parts.pop();
  const relsPath = [...parts, '_rels', `${fileName}.rels`].join('/');
  const relsFile = zip.file(relsPath);
  const map = {};
  if (!relsFile) return map;

  const doc = parseXml(await relsFile.async('string'));
  const rels = Array.from(doc.getElementsByTagName('Relationship'));
  for (const r of rels) {
    const id = r.getAttribute('Id');
    const target = r.getAttribute('Target');
    const type = r.getAttribute('Type') || '';
    const targetMode = r.getAttribute('TargetMode') || '';
    if (id && target && targetMode !== 'External') {
      map[id] = {
        path: resolveZipPath(partPath, target),
        type,
      };
    }
  }
  return map;
}

function parseThemeColors(themeDoc) {
  const colors = { ...DEFAULT_THEME_COLORS };
  if (!themeDoc) return colors;
  const scheme = themeDoc.getElementsByTagName('a:clrScheme')[0];
  if (!scheme) return colors;

  for (const child of Array.from(scheme.children)) {
    const key = child.localName;
    const srgb = child.getElementsByTagName('a:srgbClr')[0];
    const sys = child.getElementsByTagName('a:sysClr')[0];
    const val = srgb?.getAttribute('val') || sys?.getAttribute('lastClr');
    if (key && val && /^[0-9a-fA-F]{6}$/.test(val)) {
      colors[key] = `#${val}`;
    }
  }
  colors.tx1 = colors.dk1;
  colors.bg1 = colors.lt1;
  colors.tx2 = colors.dk2;
  colors.bg2 = colors.lt2;
  return colors;
}

function applyColorTransforms(hex, clrEl) {
  if (!hex || !clrEl) return hex;
  let r = parseInt(hex.slice(1, 3), 16);
  let g = parseInt(hex.slice(3, 5), 16);
  let b = parseInt(hex.slice(5, 7), 16);

  const lumMod = clrEl.getElementsByTagName('a:lumMod')[0]?.getAttribute('val');
  const lumOff = clrEl.getElementsByTagName('a:lumOff')[0]?.getAttribute('val');
  const tint = clrEl.getElementsByTagName('a:tint')[0]?.getAttribute('val');
  const shade = clrEl.getElementsByTagName('a:shade')[0]?.getAttribute('val');
  const alphaEl = clrEl.getElementsByTagName('a:alpha')[0]?.getAttribute('val');

  if (lumMod) {
    const f = Number(lumMod) / 100000;
    r = Math.round(r * f);
    g = Math.round(g * f);
    b = Math.round(b * f);
  }
  if (lumOff) {
    const off = (Number(lumOff) / 100000) * 255;
    r = Math.min(255, Math.max(0, Math.round(r + off)));
    g = Math.min(255, Math.max(0, Math.round(g + off)));
    b = Math.min(255, Math.max(0, Math.round(b + off)));
  }
  if (tint) {
    const t = Number(tint) / 100000;
    r = Math.round(r + (255 - r) * (1 - t));
    g = Math.round(g + (255 - g) * (1 - t));
    b = Math.round(b + (255 - b) * (1 - t));
  }
  if (shade) {
    const s = Number(shade) / 100000;
    r = Math.round(r * s);
    g = Math.round(g * s);
    b = Math.round(b * s);
  }

  const alpha = alphaEl ? Math.min(1, Math.max(0, Number(alphaEl) / 100000)) : 1;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function resolveColorNode(parentEl, themeColors) {
  if (!parentEl) return null;
  const srgb = parentEl.getElementsByTagName('a:srgbClr')[0];
  if (srgb) {
    const val = srgb.getAttribute('val');
    if (val) return applyColorTransforms(`#${val}`, srgb);
  }
  const scheme = parentEl.getElementsByTagName('a:schemeClr')[0];
  if (scheme) {
    const key = scheme.getAttribute('val');
    const base = themeColors[key] || themeColors.dk1;
    return applyColorTransforms(base, scheme);
  }
  const sys = parentEl.getElementsByTagName('a:sysClr')[0];
  if (sys) {
    const val = sys.getAttribute('lastClr');
    if (val) return applyColorTransforms(`#${val}`, sys);
  }
  return null;
}

function getDirectChild(el, localName) {
  if (!el) return null;
  for (const child of Array.from(el.children)) {
    if (child.localName === localName || child.tagName === localName) return child;
  }
  return null;
}

function parseXfrm(xfrmEl, scaleX, scaleY) {
  if (!xfrmEl) return null;
  const off = getDirectChild(xfrmEl, 'off');
  const ext = getDirectChild(xfrmEl, 'ext');
  if (!off || !ext) return null;

  const x = Number(off.getAttribute('x') || 0) * scaleX;
  const y = Number(off.getAttribute('y') || 0) * scaleY;
  const w = Number(ext.getAttribute('cx') || 0) * scaleX;
  const h = Number(ext.getAttribute('cy') || 0) * scaleY;
  const rotRaw = Number(xfrmEl.getAttribute('rot') || 0);
  const rotRad = (rotRaw / 60000) * (Math.PI / 180);

  return { x, y, w, h, rotRad };
}

function getMimeFromPath(path) {
  const lower = (path || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

async function loadZipImage(zip, mediaPath, imageCache) {
  if (!mediaPath) return null;
  if (imageCache.has(mediaPath)) return imageCache.get(mediaPath);

  const file = zip.file(mediaPath);
  if (!file) return null;
  const lower = mediaPath.toLowerCase();
  // Skip EMF/WMF binary metafiles that browsers cannot decode directly
  if (lower.endsWith('.emf') || lower.endsWith('.wmf')) {
    imageCache.set(mediaPath, null);
    return null;
  }

  const bytes = await file.async('uint8array');
  const blob = new Blob([bytes], { type: getMimeFromPath(mediaPath) });
  const url = URL.createObjectURL(blob);

  const img = await new Promise((resolve) => {
    const el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(url);
      resolve(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    el.src = url;
  });

  imageCache.set(mediaPath, img);
  return img;
}

function drawFillOnRect(ctx, fillParent, x, y, w, h, themeColors) {
  if (!fillParent) return false;
  const noFill = getDirectChild(fillParent, 'noFill');
  if (noFill) return false;

  const solid = getDirectChild(fillParent, 'solidFill');
  if (solid) {
    const col = resolveColorNode(solid, themeColors);
    if (col) {
      ctx.fillStyle = col;
      return true;
    }
  }

  const grad = getDirectChild(fillParent, 'gradFill');
  if (grad) {
    const gsList = grad.getElementsByTagName('a:gs');
    if (gsList.length > 0) {
      const angRaw = grad.getElementsByTagName('a:lin')[0]?.getAttribute('ang');
      const angRad = angRaw ? (Number(angRaw) / 60000) * (Math.PI / 180) : Math.PI / 2;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const r = Math.hypot(w, h) / 2;
      const gx = ctx.createLinearGradient(
        cx - Math.cos(angRad) * r,
        cy - Math.sin(angRad) * r,
        cx + Math.cos(angRad) * r,
        cy + Math.sin(angRad) * r
      );
      for (const gs of Array.from(gsList)) {
        const pos = Math.min(1, Math.max(0, Number(gs.getAttribute('pos') || 0) / 100000));
        const col = resolveColorNode(gs, themeColors) || '#ffffff';
        gx.addColorStop(pos, col);
      }
      ctx.fillStyle = gx;
      return true;
    }
  }
  return false;
}

function drawShapePath(ctx, geom, x, y, w, h) {
  ctx.beginPath();
  if (geom === 'ellipse') {
    ctx.ellipse(x + w / 2, y + h / 2, Math.max(1, w / 2), Math.max(1, h / 2), 0, 0, Math.PI * 2);
  } else if (geom === 'roundRect') {
    const r = Math.min(w, h, 24) * 0.35;
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawTextBody(ctx, txBody, x, y, w, h, themeColors, pxScale) {
  if (!txBody) return;
  const bodyPr = getDirectChild(txBody, 'bodyPr');
  const lIns = (Number(bodyPr?.getAttribute('lIns') ?? 91440) / EMU_PER_PT) * pxScale;
  const rIns = (Number(bodyPr?.getAttribute('rIns') ?? 91440) / EMU_PER_PT) * pxScale;
  const tIns = (Number(bodyPr?.getAttribute('tIns') ?? 45720) / EMU_PER_PT) * pxScale;
  const anchor = bodyPr?.getAttribute('anchor') || 't';

  const boxX = x + lIns;
  const boxW = Math.max(20, w - lIns - rIns);
  const paragraphs = Array.from(txBody.children).filter((c) => c.localName === 'p');
  if (paragraphs.length === 0) return;

  const renderedLines = [];
  let totalTextHeight = 0;

  for (const p of paragraphs) {
    const pPr = getDirectChild(p, 'pPr');
    const algn = pPr?.getAttribute('algn') || 'l';
    const hasBullet = Boolean(getDirectChild(pPr, 'buChar') || getDirectChild(pPr, 'buAutoNum'));
    const buChar = getDirectChild(pPr, 'buChar')?.getAttribute('char') || '•';

    const runs = Array.from(p.children).filter((c) => c.localName === 'r' || c.localName === 'fld');
    let fullText = runs.map((r) => r.getElementsByTagName('a:t')[0]?.textContent || '').join('');
    if (!fullText.trim()) {
      renderedLines.push({ text: '', font: '', color: '#000', fontSize: 14 * pxScale, algn, lineH: 18 * pxScale });
      totalTextHeight += 12 * pxScale;
      continue;
    }

    if (hasBullet) {
      fullText = `${buChar}  ${fullText}`;
    }

    const firstRPr = getDirectChild(runs[0], 'rPr') || getDirectChild(pPr, 'defRPr');
    const szPt = Number(firstRPr?.getAttribute('sz') || 1800) / 100;
    const fontSize = Math.max(8, szPt) * pxScale;
    const isBold = firstRPr?.getAttribute('b') === '1';
    const isItalic = firstRPr?.getAttribute('i') === '1';
    const color = resolveColorNode(firstRPr, themeColors) || themeColors.dk1 || '#14161a';
    const font = `${isItalic ? 'italic ' : ''}${isBold ? '700 ' : '400 '}${fontSize}px Inter, system-ui, sans-serif`;

    ctx.font = font;
    const words = fullText.split(/\s+/);
    let currentLine = '';
    const lineH = fontSize * 1.28;

    for (const word of words) {
      const test = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(test).width > boxW && currentLine) {
        renderedLines.push({ text: currentLine, font, color, fontSize, algn, lineH });
        totalTextHeight += lineH;
        currentLine = word;
      } else {
        currentLine = test;
      }
    }
    if (currentLine) {
      renderedLines.push({ text: currentLine, font, color, fontSize, algn, lineH });
      totalTextHeight += lineH;
    }
    totalTextHeight += fontSize * 0.25;
  }

  let curY = y + tIns;
  if (anchor === 'ctr') {
    curY = y + Math.max(tIns, (h - totalTextHeight) / 2);
  } else if (anchor === 'b') {
    curY = y + Math.max(tIns, h - totalTextHeight - tIns);
  }

  for (const line of renderedLines) {
    if (!line.text) {
      curY += line.lineH * 0.65;
      continue;
    }
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.textBaseline = 'top';
    let drawX = boxX;
    if (line.algn === 'ctr') {
      ctx.textAlign = 'center';
      drawX = boxX + boxW / 2;
    } else if (line.algn === 'r') {
      ctx.textAlign = 'right';
      drawX = boxX + boxW;
    } else {
      ctx.textAlign = 'left';
    }
    ctx.fillText(line.text, drawX, curY);
    curY += line.lineH;
  }
}

async function renderNodeList({
  ctx,
  nodes,
  rels,
  zip,
  themeColors,
  imageCache,
  scaleX,
  scaleY,
  pxScale,
  warnings,
  isMasterOrLayout = false,
}) {
  for (const node of nodes) {
    const tag = node.localName;

    if (tag === 'sp') {
      // Skip empty placeholder boxes on master/layout slides
      const nvSpPr = getDirectChild(node, 'nvSpPr');
      const nvPr = getDirectChild(nvSpPr, 'nvPr');
      const isPlaceholder = Boolean(getDirectChild(nvPr, 'ph'));
      if (isMasterOrLayout && isPlaceholder) continue;

      const spPr = getDirectChild(node, 'spPr');
      const xfrm = parseXfrm(getDirectChild(spPr, 'xfrm'), scaleX, scaleY);
      if (!xfrm) continue;

      const prstGeom = getDirectChild(spPr, 'prstGeom')?.getAttribute('prst') || 'rect';
      const ln = getDirectChild(spPr, 'ln');

      ctx.save();
      if (xfrm.rotRad) {
        const cx = xfrm.x + xfrm.w / 2;
        const cy = xfrm.y + xfrm.h / 2;
        ctx.translate(cx, cy);
        ctx.rotate(xfrm.rotRad);
        ctx.translate(-cx, -cy);
      }

      drawShapePath(ctx, prstGeom, xfrm.x, xfrm.y, xfrm.w, xfrm.h);
      if (drawFillOnRect(ctx, spPr, xfrm.x, xfrm.y, xfrm.w, xfrm.h, themeColors)) {
        ctx.fill();
      }
      if (ln && !getDirectChild(ln, 'noFill')) {
        const strokeColor = resolveColorNode(ln, themeColors);
        if (strokeColor) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = Math.max(1, (Number(ln.getAttribute('w') || 12700) / EMU_PER_PT) * pxScale);
          ctx.stroke();
        }
      }

      const txBody = getDirectChild(node, 'txBody');
      if (txBody) {
        drawTextBody(ctx, txBody, xfrm.x, xfrm.y, xfrm.w, xfrm.h, themeColors, pxScale);
      }
      ctx.restore();
    } else if (tag === 'pic') {
      const spPr = getDirectChild(node, 'spPr');
      const xfrm = parseXfrm(getDirectChild(spPr, 'xfrm'), scaleX, scaleY);
      const blipFill = getDirectChild(node, 'blipFill');
      const blip = blipFill?.getElementsByTagName('a:blip')[0];
      const embedId = blip?.getAttribute('r:embed');
      const mediaPath = embedId ? rels[embedId]?.path : null;

      if (xfrm && mediaPath) {
        const img = await loadZipImage(zip, mediaPath, imageCache);
        if (img) {
          const srcRect = getDirectChild(blipFill, 'srcRect');
          const l = Number(srcRect?.getAttribute('l') || 0) / 100000;
          const t = Number(srcRect?.getAttribute('t') || 0) / 100000;
          const r = Number(srcRect?.getAttribute('r') || 0) / 100000;
          const b = Number(srcRect?.getAttribute('b') || 0) / 100000;

          const sx = img.naturalWidth * l;
          const sy = img.naturalHeight * t;
          const sw = Math.max(1, img.naturalWidth * (1 - l - r));
          const sh = Math.max(1, img.naturalHeight * (1 - t - b));

          ctx.save();
          if (xfrm.rotRad) {
            const cx = xfrm.x + xfrm.w / 2;
            const cy = xfrm.y + xfrm.h / 2;
            ctx.translate(cx, cy);
            ctx.rotate(xfrm.rotRad);
            ctx.translate(-cx, -cy);
          }
          ctx.drawImage(img, sx, sy, sw, sh, xfrm.x, xfrm.y, xfrm.w, xfrm.h);
          ctx.restore();
        } else {
          warnings.add('Some vector/EMF/WMF media items could not be decoded natively in-browser.');
        }
      }
    } else if (tag === 'grpSp') {
      const grpSpPr = getDirectChild(node, 'grpSpPr');
      const xfrmEl = getDirectChild(grpSpPr, 'xfrm');
      const grpXfrm = parseXfrm(xfrmEl, scaleX, scaleY);
      const chOff = getDirectChild(xfrmEl, 'chOff');
      const chExt = getDirectChild(xfrmEl, 'chExt');

      ctx.save();
      if (grpXfrm && chOff && chExt) {
        const chX = Number(chOff.getAttribute('x') || 0) * scaleX;
        const chY = Number(chOff.getAttribute('y') || 0) * scaleY;
        const chW = Number(chExt.getAttribute('cx') || 1) * scaleX;
        const chH = Number(chExt.getAttribute('cy') || 1) * scaleY;
        if (grpXfrm.rotRad) {
          const cx = grpXfrm.x + grpXfrm.w / 2;
          const cy = grpXfrm.y + grpXfrm.h / 2;
          ctx.translate(cx, cy);
          ctx.rotate(grpXfrm.rotRad);
          ctx.translate(-cx, -cy);
        }
        ctx.translate(grpXfrm.x, grpXfrm.y);
        ctx.scale(grpXfrm.w / Math.max(1, chW), grpXfrm.h / Math.max(1, chH));
        ctx.translate(-chX, -chY);
      }

      const children = Array.from(node.children).filter((c) =>
        ['sp', 'pic', 'grpSp', 'graphicFrame'].includes(c.localName)
      );
      await renderNodeList({
        ctx,
        nodes: children,
        rels,
        zip,
        themeColors,
        imageCache,
        scaleX,
        scaleY,
        pxScale,
        warnings,
        isMasterOrLayout,
      });
      ctx.restore();
    } else if (tag === 'graphicFrame') {
      const xfrm = parseXfrm(getDirectChild(node, 'xfrm'), scaleX, scaleY);
      const tbl = node.getElementsByTagName('a:tbl')[0];
      if (tbl && xfrm) {
        const rows = Array.from(tbl.getElementsByTagName('a:tr'));
        const gridCols = Array.from(tbl.getElementsByTagName('a:gridCol'));
        const totalColW = gridCols.reduce((acc, c) => acc + Number(c.getAttribute('w') || 1), 0) || 1;
        let curY = xfrm.y;
        const totalRowH = rows.reduce((acc, r) => acc + Number(r.getAttribute('h') || 1), 0) || 1;

        for (const row of rows) {
          const rowH = (Number(row.getAttribute('h') || 1) / totalRowH) * xfrm.h;
          const cells = Array.from(row.children).filter((c) => c.localName === 'tc');
          let curX = xfrm.x;
          cells.forEach((cell, cIdx) => {
            const colW = (Number(gridCols[cIdx]?.getAttribute('w') || 1) / totalColW) * xfrm.w;
            const tcPr = getDirectChild(cell, 'tcPr');
            ctx.save();
            ctx.beginPath();
            ctx.rect(curX, curY, colW, rowH);
            if (drawFillOnRect(ctx, tcPr, curX, curY, colW, rowH, themeColors)) {
              ctx.fill();
            }
            ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
            ctx.lineWidth = 1;
            ctx.stroke();
            const txBody = getDirectChild(cell, 'txBody');
            if (txBody) {
              drawTextBody(ctx, txBody, curX, curY, colW, rowH, themeColors, pxScale);
            }
            ctx.restore();
            curX += colW;
          });
          curY += rowH;
        }
      } else if (xfrm) {
        warnings.add('Native PowerPoint charts/SmartArt were represented with static placeholders.');
        ctx.save();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.06)';
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.fillRect(xfrm.x, xfrm.y, xfrm.w, xfrm.h);
        ctx.strokeRect(xfrm.x, xfrm.y, xfrm.w, xfrm.h);
        ctx.fillStyle = '#475569';
        ctx.font = `600 ${13 * pxScale}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Chart / Diagram Graphic', xfrm.x + xfrm.w / 2, xfrm.y + xfrm.h / 2);
        ctx.restore();
      }
    }
  }
}

async function renderSlideBackground({ ctx, doc, rels, zip, themeColors, imageCache, canvasW, canvasH }) {
  const cSld = getDirectChild(doc.documentElement, 'cSld');
  const bg = getDirectChild(cSld, 'bg');
  if (!bg) return false;
  const bgPr = getDirectChild(bg, 'bgPr');
  if (bgPr) {
    const blipFill = getDirectChild(bgPr, 'blipFill');
    const blip = blipFill?.getElementsByTagName('a:blip')[0];
    const embedId = blip?.getAttribute('r:embed');
    if (embedId && rels[embedId]?.path) {
      const img = await loadZipImage(zip, rels[embedId].path, imageCache);
      if (img) {
        ctx.drawImage(img, 0, 0, canvasW, canvasH);
        return true;
      }
    }
    if (drawFillOnRect(ctx, bgPr, 0, 0, canvasW, canvasH, themeColors)) {
      ctx.fillRect(0, 0, canvasW, canvasH);
      return true;
    }
  }
  const bgRef = getDirectChild(bg, 'bgRef');
  if (bgRef) {
    const col = resolveColorNode(bgRef, themeColors);
    if (col) {
      ctx.fillStyle = col;
      ctx.fillRect(0, 0, canvasW, canvasH);
      return true;
    }
  }
  return false;
}

// In-memory cache for valid converted PDFs (keyed by version + resource/file identity)
const PDF_CACHE_VERSION = 'v2';
const convertedPdfCache = new Map();

export function detectPresentationFormat(buffer, fileName = '') {
  const bytes = new Uint8Array(buffer);
  // OLE2 Compound Document signature: D0 CF 11 E0 A1 B1 1A E1 (.ppt)
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  ) {
    return 'ppt';
  }
  // ZIP / OpenXML signature: PK\x03\x04 (.pptx)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
  ) {
    return 'pptx';
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ppt')) return 'ppt';
  if (lower.endsWith('.pptx')) return 'pptx';
  return 'unknown';
}

export async function convertPptUrlToPdf(signedUrl, originalFileName = 'presentation.pptx', cacheId = '') {
  const baseName = originalFileName.replace(/\.(pptx?|ppt)$/i, '') || 'presentation';
  const cacheKey = cacheId ? `${PDF_CACHE_VERSION}:${cacheId}` : '';

  if (cacheKey && convertedPdfCache.has(cacheKey)) {
    const cached = convertedPdfCache.get(cacheKey);
    if (cached?.blob && cached.blob.size > 0) {
      return {
        ...cached,
        blobUrl: URL.createObjectURL(cached.blob),
      };
    }
    convertedPdfCache.delete(cacheKey);
  }

  const response = await fetch(signedUrl);
  if (!response.ok) {
    throw new Error('Could not fetch presentation file for PDF conversion.');
  }
  const buffer = await response.arrayBuffer();
  const format = detectPresentationFormat(buffer, originalFileName);

  if (format === 'unknown') {
    throw new Error('Unsupported or corrupted presentation file signature.');
  }

  // Optional self-hosted LibreOffice Impress Headless backend (supports both .ppt and .pptx)
  const converterEndpoint = import.meta.env.VITE_PPT_CONVERTER_URL?.trim();
  if (converterEndpoint) {
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([buffer], {
        type:
          format === 'ppt'
            ? 'application/vnd.ms-powerpoint'
            : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      }),
      originalFileName
    );
    const convRes = await fetch(converterEndpoint, {
      method: 'POST',
      body: formData,
    });
    if (!convRes.ok) {
      throw new Error('Document conversion service failed to render this presentation.');
    }
    const pdfBlob = await convRes.blob();
    if (!pdfBlob || pdfBlob.size === 0 || pdfBlob.type !== 'application/pdf') {
      throw new Error('Conversion service did not return a valid PDF document.');
    }
    const result = {
      blob: pdfBlob,
      blobUrl: URL.createObjectURL(pdfBlob),
      fileName: `${baseName}.pdf`,
      slideCount: null,
      warnings: [],
    };
    if (cacheKey) convertedPdfCache.set(cacheKey, { blob: pdfBlob, fileName: result.fileName, slideCount: null, warnings: [] });
    return result;
  }

  // Legacy binary .ppt (OLE2) must NEVER be parsed with JSZip or raw-string extraction
  if (format === 'ppt') {
    throw new Error(
      'Legacy binary .ppt files require the LibreOffice Impress conversion backend for accurate PDF rendering. Use "View Original PowerPoint" or "Download Original" below.'
    );
  }

  const warnings = new Set();

  // Full .pptx visual slide compositor
  const zip = await JSZip.loadAsync(buffer);
  const presXml = await zip.file('ppt/presentation.xml')?.async('string');
  const presDoc = presXml ? parseXml(presXml) : null;
  const sldSz = presDoc?.getElementsByTagName('p:sldSz')[0];
  const emuW = Number(sldSz?.getAttribute('cx') || DEFAULT_EMU_W);
  const emuH = Number(sldSz?.getAttribute('cy') || DEFAULT_EMU_H);

  const ptW = Math.round(emuW / EMU_PER_PT);
  const ptH = Math.round(emuH / EMU_PER_PT);
  const pxScale = 2; // 2x crisp DPI rendering
  const canvasW = Math.round(ptW * pxScale);
  const canvasH = Math.round(ptH * pxScale);
  const scaleX = canvasW / emuW;
  const scaleY = canvasH / emuH;

  const themeXml = await zip.file('ppt/theme/theme1.xml')?.async('string');
  const themeColors = parseThemeColors(themeXml ? parseXml(themeXml) : null);

  // Determine slide order from presentation.xml if available, else numeric filename sort
  let slidePaths = [];
  const presRels = await readRels(zip, 'ppt/presentation.xml');
  const sldIdList = presDoc ? Array.from(presDoc.getElementsByTagName('p:sldId')) : [];
  for (const sldId of sldIdList) {
    const rId = sldId.getAttribute('r:id');
    if (rId && presRels[rId]?.path) {
      slidePaths.push(presRels[rId].path);
    }
  }
  if (slidePaths.length === 0) {
    slidePaths = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        return na - nb;
      });
  }

  if (slidePaths.length === 0) {
    throw new Error('No slides found inside this presentation.');
  }

  const pdfDoc = new jsPDF({
    orientation: ptW >= ptH ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [ptW, ptH],
  });

  const imageCache = new Map();
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideXml = await zip.file(slidePath)?.async('string');
    if (!slideXml) continue;

    const slideDoc = parseXml(slideXml);
    const slideRels = await readRels(zip, slidePath);

    // Resolve Slide Layout and Slide Master
    const layoutRel = Object.values(slideRels).find((r) => r.type.includes('slideLayout'));
    const layoutDoc = layoutRel?.path
      ? parseXml(await zip.file(layoutRel.path).async('string'))
      : null;
    const layoutRels = layoutRel?.path ? await readRels(zip, layoutRel.path) : {};

    const masterRel = Object.values(layoutRels).find((r) => r.type.includes('slideMaster'));
    const masterDoc = masterRel?.path
      ? parseXml(await zip.file(masterRel.path).async('string'))
      : null;
    const masterRels = masterRel?.path ? await readRels(zip, masterRel.path) : {};

    // White base fill
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Background inheritance: Master -> Layout -> Slide
    if (masterDoc) {
      await renderSlideBackground({ ctx, doc: masterDoc, rels: masterRels, zip, themeColors, imageCache, canvasW, canvasH });
    }
    if (layoutDoc) {
      await renderSlideBackground({ ctx, doc: layoutDoc, rels: layoutRels, zip, themeColors, imageCache, canvasW, canvasH });
    }
    await renderSlideBackground({ ctx, doc: slideDoc, rels: slideRels, zip, themeColors, imageCache, canvasW, canvasH });

    // Layer 1: Slide Master shapes/logos
    if (masterDoc) {
      const mTree = getDirectChild(getDirectChild(masterDoc.documentElement, 'cSld'), 'spTree');
      if (mTree) {
        await renderNodeList({
          ctx,
          nodes: Array.from(mTree.children),
          rels: masterRels,
          zip,
          themeColors,
          imageCache,
          scaleX,
          scaleY,
          pxScale,
          warnings,
          isMasterOrLayout: true,
        });
      }
    }

    // Layer 2: Slide Layout shapes/logos
    if (layoutDoc) {
      const lTree = getDirectChild(getDirectChild(layoutDoc.documentElement, 'cSld'), 'spTree');
      if (lTree) {
        await renderNodeList({
          ctx,
          nodes: Array.from(lTree.children),
          rels: layoutRels,
          zip,
          themeColors,
          imageCache,
          scaleX,
          scaleY,
          pxScale,
          warnings,
          isMasterOrLayout: true,
        });
      }
    }

    // Layer 3: Slide shapes, images, tables, groups
    const sTree = getDirectChild(getDirectChild(slideDoc.documentElement, 'cSld'), 'spTree');
    if (sTree) {
      await renderNodeList({
        ctx,
        nodes: Array.from(sTree.children),
        rels: slideRels,
        zip,
        themeColors,
        imageCache,
        scaleX,
        scaleY,
        pxScale,
        warnings,
        isMasterOrLayout: false,
      });
    }

    if (i > 0) pdfDoc.addPage([ptW, ptH], ptW >= ptH ? 'landscape' : 'portrait');
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    pdfDoc.addImage(imgData, 'JPEG', 0, 0, ptW, ptH, undefined, 'FAST');
  }

  const blob = pdfDoc.output('blob');
  if (!blob || blob.size === 0) {
    throw new Error('Generated PDF was empty.');
  }

  const finalResult = {
    blob,
    blobUrl: URL.createObjectURL(blob),
    fileName: `${baseName}.pdf`,
    slideCount: slidePaths.length,
    warnings: Array.from(warnings),
  };
  if (cacheKey) {
    convertedPdfCache.set(cacheKey, {
      blob,
      fileName: finalResult.fileName,
      slideCount: finalResult.slideCount,
      warnings: finalResult.warnings,
    });
  }
  return finalResult;
}
