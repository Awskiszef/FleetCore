import pdfMake from 'pdfmake';
import type { Content, TFontDictionary } from 'pdfmake/interfaces';
import * as path from 'path';
import { getFleetCoreLightLogoDataUrl } from '../brand-assets';

let fontsConfigured = false;

export function ensurePdfFonts(): void {
  if (fontsConfigured) return;

  const pdfMakeDir = path.dirname(require.resolve('pdfmake/package.json'));
  const robotoDir = path.join(pdfMakeDir, 'fonts', 'Roboto');

  const fonts: TFontDictionary = {
    Roboto: {
      normal: path.join(robotoDir, 'Roboto-Regular.ttf'),
      bold: path.join(robotoDir, 'Roboto-Medium.ttf'),
      italics: path.join(robotoDir, 'Roboto-Italic.ttf'),
      bolditalics: path.join(robotoDir, 'Roboto-MediumItalic.ttf'),
    },
  };

  pdfMake.setFonts(fonts);
  fontsConfigured = true;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatPlCurrency(value: number): string {
  const formatted = new Intl.NumberFormat('pl-PL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(Number.isFinite(value) ? value : 0)
    .replace(/\u202f/g, '\u00a0');
  return `${formatted}\u00a0PLN`;
}

export function formatPlDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Warsaw',
  });
}

export function formatPlDateTime(date: Date | string): string {
  return new Date(date).toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Warsaw',
  });
}

export function buildPdfBrandHeader(options: {
  titleStack: Content[];
  companyLines: Content[];
}): Content {
  const logoDataUrl = getFleetCoreLightLogoDataUrl();
  const companyColumn =
    options.companyLines.length > 0
      ? [
          {
            width: logoDataUrl ? ('*' as const) : 190,
            alignment: 'right' as const,
            stack: options.companyLines,
          },
        ]
      : [];

  if (!logoDataUrl) {
    return {
      columns: [
        {
          width: '*',
          stack: options.titleStack,
        },
        ...companyColumn,
      ],
      margin: [0, 0, 0, 14],
    };
  }

  return {
    stack: [
      {
        columns: [
          {
            image: logoDataUrl,
            width: 150,
          },
          ...(companyColumn.length > 0
            ? companyColumn
            : [{ width: '*', text: '' }]),
        ],
        margin: [0, 0, 0, 10],
      },
      {
        stack: options.titleStack,
      },
    ],
    margin: [0, 0, 0, 14],
  };
}
