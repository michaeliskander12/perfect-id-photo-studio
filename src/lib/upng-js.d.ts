declare module "upng-js" {
  interface DecodedPng {
    width: number;
    height: number;
  }
  const UPNG: {
    decode(buffer: ArrayBuffer): DecodedPng;
    toRGBA8(png: DecodedPng): ArrayBuffer[];
  };
  export default UPNG;
}
