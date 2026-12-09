/** The supplied OMI artwork, at its original pixel resolution. */
export const INVITATION_WIDTH = 1080;
export const INVITATION_HEIGHT = 1350;
export const INVITATION_TEMPLATE = "/brand/invite.png";
export const LOGO_BOX = { x: 220, y: 54, width: 640, height: 220 } as const;

export function invitationFilename(company: string): string {
  const first = company.trim().split(/\s+/)[0] || "COMPANY";
  const safe = first.normalize("NFKC").toUpperCase().replace(/[^\p{L}\p{N}_-]/gu, "_").slice(0, 80);
  return `OMI2027_${safe || "COMPANY"}_Invitation.png`;
}

export function containLogo(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error("Invalid logo dimensions.");
  const scale = Math.min(LOGO_BOX.width / width, LOGO_BOX.height / height);
  const w = Math.min(LOGO_BOX.width, width * scale);
  const h = Math.min(LOGO_BOX.height, height * scale);
  return { x: LOGO_BOX.x + (LOGO_BOX.width - w) / 2, y: LOGO_BOX.y + (LOGO_BOX.height - h) / 2, width: w, height: h };
}

function font(size: number) { return `700 ${size}px Montserrat, sans-serif`; }

function drawFitted(ctx: CanvasRenderingContext2D, text: string, x: number, width: number, color: string, maxSize = 40, y = 315) {
  let size = maxSize;
  ctx.font = font(size);
  while (ctx.measureText(text).width > width && size > 1) ctx.font = font(--size);
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y, width);
}

export function drawInvitation(ctx: CanvasRenderingContext2D, template: HTMLImageElement, logo: HTMLImageElement | null, hall: string, stall: string) {
  ctx.clearRect(0, 0, INVITATION_WIDTH, INVITATION_HEIGHT);
  ctx.drawImage(template, 0, 0, INVITATION_WIDTH, INVITATION_HEIGHT);
  if (logo) {
    const box = containLogo(logo.naturalWidth, logo.naturalHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(logo, box.x, box.y, box.width, box.height);
  }
  // Remove only the stray black editing caret after STALL NO. using adjacent original pixels.
  ctx.drawImage(template, 718, 293, 5, 46, 711, 293, 5, 46);
  // Keep original printed labels for short values. For longer values, reflow the label
  // and number together inside the original solid-colour band, never outside it.
  ctx.font = font(40);
  if (ctx.measureText(hall).width <= 52) {
    drawFitted(ctx, hall, 374, 52, "#ffffff", 40, 317);
  } else {
    ctx.fillStyle = "#221f1f";
    ctx.fillRect(247, 294, 179, 43);
    drawFitted(ctx, `HALL ${hall}`, 250, 176, "#ffffff", 40, 317);
  }
  ctx.font = font(40);
  if (ctx.measureText(stall).width <= 119) {
    drawFitted(ctx, stall, 720, 119, "#000000");
  } else {
    ctx.fillStyle = "#fba819";
    ctx.fillRect(476, 294, 365, 43);
    drawFitted(ctx, `STALL NO. ${stall}`, 480, 359, "#000000");
  }
}