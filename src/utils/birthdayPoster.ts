export const BIRTHDAY_POSTER_WIDTH = 1080;
export const BIRTHDAY_POSTER_HEIGHT = 1350;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  color: string,
  alpha = 1
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const angle = (i * Math.PI) / 4;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
      if (lines.length >= maxLines) break;
    } else {
      currentLine = testLine;
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }
  return lines;
}

export async function generateBirthdayPoster(
  userName: string,
  customAiMessage: string
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = BIRTHDAY_POSTER_WIDTH;
  canvas.height = BIRTHDAY_POSTER_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable");
  }

  const W = BIRTHDAY_POSTER_WIDTH;
  const H = BIRTHDAY_POSTER_HEIGHT;
  const displayName = (userName || "Sobat Cuan").trim();
  const wishMessage = (
    customAiMessage ||
    "Semoga di usia baru ini kamu selalu diberi kesehatan, kebahagiaan, rezeki yang melimpah, serta semakin dekat mewujudkan seluruh impian finansialmu bersama MOODUIT!"
  ).trim();

  // 1. Deep Navy Gradient Background
  const bgGradient = ctx.createLinearGradient(0, 0, W, H);
  bgGradient.addColorStop(0, "#0A192F");
  bgGradient.addColorStop(0.5, "#112F58");
  bgGradient.addColorStop(1, "#0D2342");
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, W, H);

  // Subtle Radial Spotlight
  const glow = ctx.createRadialGradient(W / 2, 430, 40, W / 2, 430, 560);
  glow.addColorStop(0, "rgba(185, 171, 140, 0.20)");
  glow.addColorStop(0.6, "rgba(185, 171, 140, 0.05)");
  glow.addColorStop(1, "rgba(17, 47, 88, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 2. Geometric Confetti & Accent Stars (clean vector shapes, no font-dependent emojis)
  const confettiDots = [
    { x: 145, y: 175, r: 7, c: "#B9AB8C", a: 0.7 },
    { x: 925, y: 190, r: 9, c: "#D8C9A7", a: 0.65 },
    { x: 210, y: 315, r: 5, c: "#ffffff", a: 0.35 },
    { x: 875, y: 340, r: 6, c: "#B9AB8C", a: 0.55 },
    { x: 130, y: 780, r: 6, c: "#D8C9A7", a: 0.5 },
    { x: 950, y: 810, r: 8, c: "#B9AB8C", a: 0.6 },
    { x: 175, y: 1155, r: 8, c: "#D8C9A7", a: 0.55 },
    { x: 905, y: 1140, r: 6, c: "#ffffff", a: 0.35 },
  ];
  for (const dot of confettiDots) {
    ctx.save();
    ctx.globalAlpha = dot.a;
    ctx.fillStyle = dot.c;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawFourPointStar(ctx, 185, 240, 22, 7, "#D8C9A7", 0.85);
  drawFourPointStar(ctx, 895, 255, 24, 8, "#D8C9A7", 0.85);
  drawFourPointStar(ctx, 165, 1080, 18, 6, "#B9AB8C", 0.75);
  drawFourPointStar(ctx, 915, 1065, 20, 7, "#B9AB8C", 0.75);
  drawFourPointStar(ctx, 540, 325, 18, 6, "#D8C9A7", 0.9);

  // 3. Outer & Inner Beige/Gold Accent Frames
  ctx.strokeStyle = "#B9AB8C";
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 36);
  ctx.stroke();

  ctx.strokeStyle = "rgba(185, 171, 140, 0.38)";
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 64, 64, W - 128, H - 128, 26);
  ctx.stroke();

  // 4. MOODUIT Logo Wordmark Pill at Top
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  drawRoundedRect(ctx, W / 2 - 170, 118, 340, 68, 34);
  ctx.fill();
  ctx.strokeStyle = "rgba(185, 171, 140, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = "900 34px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  ctx.textBaseline = "middle";
  const mooWidth = ctx.measureText("MOO").width;
  const duitWidth = ctx.measureText("DUIT").width;
  const logoStartX = W / 2 - (mooWidth + duitWidth) / 2;

  ctx.textAlign = "left";
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText("MOO", logoStartX, 153);
  ctx.fillStyle = "#B9AB8C";
  ctx.fillText("DUIT", logoStartX + mooWidth, 153);

  // Subtitle below logo
  ctx.textAlign = "center";
  ctx.font = "700 18px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  ctx.fillStyle = "#D8C9A7";
  ctx.fillText("SMART FINANCIAL ADVISOR  •  BIRTHDAY EDITION", W / 2, 224);

  // 5. Minimal Vector Birthday Cake / Gift Emblem in Gold & Cream
  const emblemY = 395;
  ctx.fillStyle = "rgba(185, 171, 140, 0.14)";
  ctx.beginPath();
  ctx.arc(W / 2, emblemY, 82, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#B9AB8C";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Cake layers inside emblem
  ctx.fillStyle = "#F8FAFC";
  drawRoundedRect(ctx, W / 2 - 42, emblemY + 2, 84, 34, 8);
  ctx.fill();
  ctx.fillStyle = "#D8C9A7";
  drawRoundedRect(ctx, W / 2 - 32, emblemY - 22, 64, 24, 7);
  ctx.fill();
  // Candle
  ctx.fillStyle = "#FFFFFF";
  drawRoundedRect(ctx, W / 2 - 4, emblemY - 42, 8, 20, 3);
  ctx.fill();
  // Flame
  ctx.fillStyle = "#F59E0B";
  ctx.beginPath();
  ctx.ellipse(W / 2, emblemY - 52, 7, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // 6. Main Greeting Headline: "Selamat Ulang Tahun," + "[Nama User]!"
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#D8C9A7";
  ctx.font = "700 42px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  ctx.fillText("Selamat Ulang Tahun,", W / 2, 558);

  const nameHeadline = `${displayName}!`;
  let nameFontSize = 68;
  do {
    ctx.font = `900 ${nameFontSize}px 'Plus Jakarta Sans', 'Segoe UI', sans-serif`;
    if (ctx.measureText(nameHeadline).width <= W - 180) break;
    nameFontSize -= 3;
  } while (nameFontSize > 36);

  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(nameHeadline, W / 2, 636);

  // Decorative Gold Line Divider
  const divGrad = ctx.createLinearGradient(W / 2 - 180, 0, W / 2 + 180, 0);
  divGrad.addColorStop(0, "rgba(185, 171, 140, 0)");
  divGrad.addColorStop(0.5, "#B9AB8C");
  divGrad.addColorStop(1, "rgba(185, 171, 140, 0)");
  ctx.strokeStyle = divGrad;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 180, 678);
  ctx.lineTo(W / 2 + 180, 678);
  ctx.stroke();

  // 7. Personalized AI Financial Wish Card
  const cardX = 104;
  const cardY = 724;
  const cardW = W - 208;
  const cardH = 380;

  ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(185, 171, 140, 0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#B9AB8C";
  ctx.font = "800 20px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  ctx.fillText("DOA & HARAPAN FINANSIAL UNTUKMU", W / 2, cardY + 56);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "600 32px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  const messageLines = wrapTextLines(ctx, `"${wishMessage}"`, cardW - 96, 6);
  const lineHeight = 48;
  const totalTextHeight = messageLines.length * lineHeight;
  const textStartY = cardY + 86 + Math.max(24, (cardH - 110 - totalTextHeight) / 2) + 24;

  messageLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, textStartY + idx * lineHeight);
  });

  // 8. Footer Branding
  const currentYear = new Date().getFullYear();
  ctx.fillStyle = "rgba(216, 201, 167, 0.9)";
  ctx.font = "700 22px 'Plus Jakarta Sans', 'Segoe UI', sans-serif";
  ctx.fillText("Terus Bertumbuh & Bijak Kelola Keuangan", W / 2, 1185);

  ctx.fillStyle = "#B9AB8C";
  ctx.font = "800 20px 'JetBrains Mono', monospace";
  ctx.fillText(`MOODUIT  •  ${currentYear}`, W / 2, 1234);

  return canvas.toDataURL("image/png");
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(",");
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : "image/png";
  const binary = atob(parts[1] || "");
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
}

export function downloadBirthdayPoster(dataUrl: string, userName: string): void {
  const safeName = (userName || "mooduit-user")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `mooduit-poster-ultah-${safeName || "user"}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
