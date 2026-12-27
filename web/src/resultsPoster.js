import { displayName, pct } from "./ranking.js";

function wrapLines(ctx, text, maxWidth) {
  const value = String(text || "").trim();
  if (!value) return [];
  const words = value.split(/\s+/);
  const lines = [];
  let current = "";

  function pushChunk(chunk) {
    if (!chunk) return;
    if (ctx.measureText(chunk).width <= maxWidth) {
      if (!current) current = chunk;
      else if (ctx.measureText(`${current} ${chunk}`).width <= maxWidth) current = `${current} ${chunk}`;
      else {
        lines.push(current);
        current = chunk;
      }
      return;
    }
    if (current) {
      lines.push(current);
      current = "";
    }
    let piece = "";
    for (const ch of chunk) {
      const next = piece + ch;
      if (piece && ctx.measureText(next).width > maxWidth) {
        lines.push(piece);
        piece = ch;
      } else {
        piece = next;
      }
    }
    current = piece;
  }

  words.forEach(pushChunk);
  if (current) lines.push(current);
  return lines;
}

function fitLine(ctx, text, maxWidth) {
  const value = String(text || "");
  if (ctx.measureText(value).width <= maxWidth) return value;
  let cut = value;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function heatColor(rate) {
  if (rate == null) return "#f6f0e1";
  if (rate >= 0.75) return "#96d4bf";
  if (rate >= 0.5) return "#eccd85";
  if (rate >= 0.25) return "#f3bc72";
  return "#f0b0a9";
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawHeatmap(ctx, chart, width, y) {
  const people = chart?.people || [];
  if (people.length < 2) return 0;
  const label = 110;
  const cell = Math.min(88, Math.floor((width - 160 - label) / people.length));
  const tableW = label + people.length * cell;
  const x = (width - tableW) / 2;
  const lookup = new Map((chart.cells || []).map((item) => [`${item.from}\0${item.to}`, item]));
  ctx.font = "700 18px sans-serif";
  ctx.fillStyle = "#5c5439";
  people.forEach((person, i) => {
    ctx.textAlign = "center";
    ctx.fillText(fitLine(ctx, displayName(person), cell - 8), x + label + i * cell + cell / 2, y + 22);
  });
  people.forEach((row, r) => {
    ctx.textAlign = "right";
    ctx.fillStyle = "#2b271b";
    ctx.font = "700 18px sans-serif";
    ctx.fillText(fitLine(ctx, displayName(row), label - 12), x + label - 10, y + 48 + r * cell);
    people.forEach((col, c) => {
      const item = lookup.get(`${row.id}\0${col.id}`);
      const self = row.id === col.id;
      ctx.fillStyle = self ? "#f6f0e1" : heatColor(item?.rate);
      roundRect(ctx, x + label + c * cell + 4, y + 28 + r * cell, cell - 8, cell - 8, 12);
      ctx.fill();
      ctx.fillStyle = "#2b271b";
      ctx.font = "800 18px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        self ? "—" : item?.rate == null ? "·" : `${pct(item.rate)}%`,
        x + label + c * cell + cell / 2,
        y + 28 + r * cell + cell / 2 + 4
      );
    });
  });
  return 36 + people.length * cell;
}

function canvasColor(value, fallback) {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  if (raw.startsWith("#") || raw.startsWith("rgb")) return raw;
  if (typeof document === "undefined") return fallback;
  const probe = document.createElement("span");
  probe.style.color = raw;
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return resolved || fallback;
}

export async function posterBlob({
  title,
  subtitle,
  ranked,
  highlightCards,
  storyCards,
  chart,
  pairLines,
  tones,
  rtl,
}) {
  const width = 1080;
  const pad = 64;
  const inner = width - pad * 2;
  const measure = document.createElement("canvas").getContext("2d");
  const styles = getComputedStyle(document.documentElement);
  const bg = styles.getPropertyValue("--color-bg").trim() || "#ece3d0";
  const surface = styles.getPropertyValue("--color-surface").trim() || "#fbf7ec";
  const text = styles.getPropertyValue("--color-text").trim() || "#2b271b";
  const accent = styles.getPropertyValue("--color-accent-text").trim() || "#6e5520";
  const faint = styles.getPropertyValue("--color-text-muted").trim() || "#5c5439";

  try {
    await document.fonts.load('700 64px "Melloida"');
  } catch {
    /* Keep the poster even if the display face is unavailable. */
  }
  const mark = await loadImage("/home-mark.webp");

  measure.font = "800 28px sans-serif";
  const highlightBlocks = (highlightCards || []).map((card) => {
    measure.font = "700 20px sans-serif";
    const kickerLines = wrapLines(measure, card.kicker, inner - 56);
    measure.font = "800 30px sans-serif";
    const titleLines = wrapLines(measure, card.title, inner - 56);
    measure.font = "600 22px sans-serif";
    const bodyLines = wrapLines(measure, card.body, inner - 56);
    const height = 28 + kickerLines.length * 26 + titleLines.length * 36 + (bodyLines.length ? 8 + bodyLines.length * 28 : 0) + 24;
    return { card, kickerLines, titleLines, bodyLines, height };
  });

  const storyBlocks = (storyCards || []).slice(0, 3).map((card) => {
    measure.font = "700 20px sans-serif";
    const kickerLines = wrapLines(measure, card.kicker, inner - 56);
    measure.font = "800 28px sans-serif";
    const titleLines = wrapLines(measure, card.title, inner - 56);
    const height = 28 + kickerLines.length * 26 + titleLines.length * 34 + 20;
    return { card, kickerLines, titleLines, height };
  });

  const people = chart?.people?.length || 0;
  const chartH = people >= 2 ? 56 + people * 88 : 0;
  const pairH = (pairLines || []).length ? 36 + pairLines.length * 32 : 0;
  const headerH = 280;
  const rowH = 78;
  const highlightsH = highlightBlocks.reduce((sum, block) => sum + block.height + 14, 0);
  const storiesH = storyBlocks.reduce((sum, block) => sum + block.height + 12, 0);
  const height = headerH + highlightsH + (chartH ? chartH + 36 : 0) + (pairH ? pairH + 16 : 0) + ranked.length * rowH + storiesH + 80;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#f3bc72";
  ctx.fillRect(0, 0, width, 18);
  ctx.fillStyle = "#53bfcc";
  ctx.fillRect(0, 18, width, 10);
  ctx.fillStyle = "#ee82a1";
  ctx.fillRect(0, 28, width, 8);

  if (mark) {
    const markW = 168;
    const markH = 96;
    ctx.drawImage(mark, pad, 52, markW, markH);
  }

  const align = rtl ? "right" : "left";
  const brandX = rtl ? width - pad : pad + (mark ? 184 : 0);
  ctx.textAlign = align;
  ctx.fillStyle = text;
  ctx.font = '700 64px "Melloida", sans-serif';
  ctx.fillText("Piko", brandX, 118);

  ctx.fillStyle = accent;
  ctx.font = "700 30px sans-serif";
  ctx.fillText(title, pad, 188);

  ctx.fillStyle = faint;
  ctx.font = "600 24px sans-serif";
  ctx.fillText(subtitle, pad, 228);

  let y = headerH;
  highlightBlocks.forEach((block, i) => {
    const fills = ["#f8d0d8", "#dcefe6", "#efe6f0", "#f9e5d8", "#e2e8b8"];
    ctx.fillStyle = fills[i % fills.length];
    roundRect(ctx, pad - 16, y, width - (pad - 16) * 2, block.height, 24);
    ctx.fill();
    let ty = y + 34;
    ctx.fillStyle = accent;
    ctx.font = "700 20px sans-serif";
    block.kickerLines.forEach((line) => {
      ctx.textAlign = "center";
      ctx.fillText(line, width / 2, ty);
      ty += 26;
    });
    ctx.fillStyle = text;
    ctx.font = "800 30px sans-serif";
    block.titleLines.forEach((line) => {
      ctx.textAlign = "center";
      ctx.fillText(line, width / 2, ty);
      ty += 36;
    });
    if (block.bodyLines.length) {
      ty += 4;
      ctx.fillStyle = faint;
      ctx.font = "600 22px sans-serif";
      block.bodyLines.forEach((line) => {
        ctx.textAlign = "center";
        ctx.fillText(line, width / 2, ty);
        ty += 28;
      });
    }
    y += block.height + 14;
  });

  if (chartH) {
    y += 8;
    ctx.fillStyle = surface;
    roundRect(ctx, pad - 16, y, width - (pad - 16) * 2, chartH, 24);
    ctx.fill();
    drawHeatmap(ctx, chart, width, y + 16);
    y += chartH + 20;
  }

  if (pairH) {
    ctx.fillStyle = surface;
    roundRect(ctx, pad - 16, y, width - (pad - 16) * 2, pairH, 24);
    ctx.fill();
    let py = y + 36;
    ctx.fillStyle = text;
    ctx.font = "700 24px sans-serif";
    ctx.textAlign = "center";
    (pairLines || []).forEach((line) => {
      ctx.fillText(fitLine(ctx, line, inner - 24), width / 2, py);
      py += 32;
    });
    y += pairH + 16;
  }

  ranked.forEach((p, i) => {
    ctx.fillStyle = surface;
    roundRect(ctx, pad - 16, y, width - (pad - 16) * 2, 64, 20);
    ctx.fill();
    ctx.fillStyle = canvasColor(tones?.[p.id], "#eccd85");
    roundRect(ctx, pad - 4, y + 8, 48, 48, 16);
    ctx.fill();
    ctx.fillStyle = text;
    ctx.font = "800 26px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), pad + 20, y + 40);
    ctx.textAlign = align;
    ctx.font = "700 28px sans-serif";
    const score = String(p.score ?? 0);
    const name = fitLine(ctx, displayName(p), inner - 140);
    ctx.fillText(name, rtl ? width - pad - 64 : pad + 64, y + 40);
    ctx.font = "800 28px sans-serif";
    ctx.textAlign = rtl ? "left" : "right";
    ctx.fillText(score, rtl ? pad : width - pad, y + 40);
    y += rowH;
  });

  storyBlocks.forEach((block) => {
    y += 12;
    ctx.fillStyle = surface;
    roundRect(ctx, pad - 16, y, width - (pad - 16) * 2, block.height, 24);
    ctx.fill();
    let ty = y + 34;
    ctx.fillStyle = accent;
    ctx.font = "700 20px sans-serif";
    block.kickerLines.forEach((line) => {
      ctx.textAlign = "center";
      ctx.fillText(line, width / 2, ty);
      ty += 26;
    });
    ctx.fillStyle = text;
    ctx.font = "800 28px sans-serif";
    block.titleLines.forEach((line) => {
      ctx.textAlign = "center";
      ctx.fillText(line, width / 2, ty);
      ty += 34;
    });
    y += block.height;
  });

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
