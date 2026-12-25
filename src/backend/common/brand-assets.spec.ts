import * as fs from 'fs';
import * as path from 'path';
import {
  getFleetCoreLightLogoDataUrl,
  resetBrandAssetCache,
  resolveFleetCoreLightLogoPath,
  wrapBrandedEmailHtml,
} from './brand-assets';

describe('brand-assets', () => {
  const originalLogoPath = process.env.FLEETCORE_LOGO_PATH;

  afterEach(() => {
    resetBrandAssetCache();
    if (originalLogoPath === undefined) {
      delete process.env.FLEETCORE_LOGO_PATH;
    } else {
      process.env.FLEETCORE_LOGO_PATH = originalLogoPath;
    }
  });

  it('ładuje logo FleetCore z public/images jako data URL PNG', () => {
    delete process.env.FLEETCORE_LOGO_PATH;
    resetBrandAssetCache();

    const logoPath = resolveFleetCoreLightLogoPath();
    expect(logoPath).toBeTruthy();
    expect(logoPath).toContain(
      path.join('public', 'images', 'fleetcore-logo-light.png'),
    );
    expect(fs.existsSync(logoPath as string)).toBe(true);

    const dataUrl = getFleetCoreLightLogoDataUrl();
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(getFleetCoreLightLogoDataUrl()).toBe(dataUrl);
  });

  it('zwraca null gdy plik logo jest niedostępny', () => {
    process.env.FLEETCORE_LOGO_PATH = path.join(
      process.cwd(),
      'public',
      'images',
      'missing-fleetcore-logo.png',
    );
    resetBrandAssetCache();

    expect(resolveFleetCoreLightLogoPath()).toBeNull();
    expect(getFleetCoreLightLogoDataUrl()).toBeNull();
  });

  it('opakowuje treść e-mail w jasny szablon z logo albo tekstowym fallbackiem', () => {
    delete process.env.FLEETCORE_LOGO_PATH;
    resetBrandAssetCache();

    const withLogo = wrapBrandedEmailHtml('<p>Status naprawy</p>');
    expect(withLogo).toContain('background:#ffffff');
    expect(withLogo).toContain('<p>Status naprawy</p>');
    expect(withLogo).toContain('data:image/png;base64,');

    process.env.FLEETCORE_LOGO_PATH = path.join(
      process.cwd(),
      'missing-logo.png',
    );
    resetBrandAssetCache();

    const fallback = wrapBrandedEmailHtml('<p>Status naprawy</p>');
    expect(fallback).toContain('FleetCore');
    expect(fallback).not.toContain('data:image/png;base64,');
  });
});
