import * as fs from 'fs';
import * as path from 'path';

const LIGHT_LOGO_FILENAME = 'fleetcore-logo-light.png';

let cachedLightLogoDataUrl: string | null | undefined;

export function resetBrandAssetCache(): void {
  cachedLightLogoDataUrl = undefined;
}

function lightLogoCandidates(): string[] {
  const fromEnv = process.env.FLEETCORE_LOGO_PATH?.trim();
  if (fromEnv) {
    return [fromEnv];
  }

  return [
    path.join(process.cwd(), 'public', 'images', LIGHT_LOGO_FILENAME),
    path.join(
      __dirname,
      '..',
      '..',
      '..',
      'public',
      'images',
      LIGHT_LOGO_FILENAME,
    ),
    path.join(
      __dirname,
      '..',
      '..',
      '..',
      '..',
      'public',
      'images',
      LIGHT_LOGO_FILENAME,
    ),
  ];
}

export function resolveFleetCoreLightLogoPath(): string | null {
  for (const candidate of lightLogoCandidates()) {
    try {
      if (
        candidate &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        return candidate;
      }
    } catch {
      // Ignore unreadable candidate paths and try the next location.
    }
  }
  return null;
}

export function getFleetCoreLightLogoDataUrl(): string | null {
  if (cachedLightLogoDataUrl !== undefined) {
    return cachedLightLogoDataUrl;
  }

  const logoPath = resolveFleetCoreLightLogoPath();
  if (!logoPath) {
    cachedLightLogoDataUrl = null;
    return null;
  }

  try {
    const buffer = fs.readFileSync(logoPath);
    cachedLightLogoDataUrl = `data:image/png;base64,${buffer.toString('base64')}`;
    return cachedLightLogoDataUrl;
  } catch {
    cachedLightLogoDataUrl = null;
    return null;
  }
}

export function wrapBrandedEmailHtml(htmlContent: string): string {
  const logoDataUrl = getFleetCoreLightLogoDataUrl();
  const header = logoDataUrl
    ? `<img src="${logoDataUrl}" alt="FleetCore" width="160" style="display:block;width:160px;height:auto;border:0;" />`
    : `<div style="font-size:20px;font-weight:700;color:#0f172a;">FleetCore</div>`;

  return `<div style="background:#ffffff;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">${header}<div style="margin-top:20px;line-height:1.5;">${htmlContent}</div></div>`;
}
