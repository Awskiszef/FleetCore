export function buildContentDisposition(
  originalFileName: string,
  disposition: 'inline' | 'attachment' = 'inline',
): string {
  const sanitized =
    originalFileName.replace(/[\r\n]/g, '').trim() || 'download';
  const asciiFallback =
    sanitized.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') ||
    'download';
  const encoded = encodeURIComponent(sanitized).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
