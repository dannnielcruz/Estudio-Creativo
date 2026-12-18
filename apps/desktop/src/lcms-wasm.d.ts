declare module "lcms-wasm" {
  export const TYPE_RGB_8: number;
  export const TYPE_CMYK_8: number;
  export const INTENT_RELATIVE_COLORIMETRIC: number;
  export const cmsFLAGS_BLACKPOINTCOMPENSATION: number;
  export const cmsInfoDescription: number;
  export interface Lcms {
    cmsOpenProfileFromMem(bytes: Uint8Array, length: number): number;
    cmsCloseProfile(p: number): void;
    cmsCreate_sRGBProfile(): number;
    cmsGetColorSpaceASCII(p: number): string | null;
    cmsGetProfileInfoASCII(p: number, info: number, lang: string, country: string): string;
    cmsCreateTransform(i: number, inFmt: number, o: number, outFmt: number, intent: number, flags: number): number;
    cmsDeleteTransform(t: number): void;
    cmsDoTransform(t: number, input: Uint8Array, pixels: number): Uint8Array;
  }
  export function instantiate(opts?: { locateFile?: (name: string) => string }): Promise<Lcms>;
}
