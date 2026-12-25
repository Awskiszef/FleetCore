import { buildContentDisposition } from './content-disposition';

describe('buildContentDisposition', () => {
  it('koduje nazwę pliku zgodnie z RFC 5987 i usuwa znaki łamiące nagłówek', () => {
    const header = buildContentDisposition(
      'raport "klienta".pdf\r\nX-Injected: 1',
    );
    expect(header).toContain('filename="raport _klienta_.pdfX-Injected: 1"');
    expect(header).toContain("filename*=UTF-8''");
    expect(header).not.toContain('\r');
    expect(header).not.toContain('\n');
  });
});
