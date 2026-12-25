const pdfMakeMock = {
  setFonts: () => undefined,
  createPdf: () => ({
    getBuffer: () => Promise.resolve(Buffer.from('%PDF-1.4\n%e2e-mock')),
  }),
};

export default pdfMakeMock;
