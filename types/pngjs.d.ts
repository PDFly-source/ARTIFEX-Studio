/**
 * Minimal typing for pngjs, which is only used by the Node test suites to
 * build a fixture photograph and to decode a downloaded QR share card.
 */
declare module 'pngjs' {
  export interface PngOptions {
    width?: number;
    height?: number;
  }

  export class PNG {
    width: number;
    height: number;
    data: Buffer;
    constructor(options?: PngOptions);
    static sync: {
      read(buffer: Buffer, options?: PngOptions): PNG;
      write(png: PNG, options?: PngOptions): Buffer;
    };
  }
}
