export interface DevicePreset {
  id: string; name: string; kind: "phone" | "tablet" | "desktop" | "other"; w: number; h: number;
  /** Modelo anterior: ya no se ofrece para pantallas nuevas, pero las que lo usan conservan su nombre y tamaño. */
  legacy?: boolean;
}

// Tamaños lógicos en vertical (pt en iOS/iPadOS, dp en Android). Revisados en diciembre de 2026:
// iPhone y iPad según Apple; Pixel y Galaxy según referencias de terceros de su viewport.
export const DEVICES: DevicePreset[] = [
  { id: "iphone-18-pro", name: "iPhone 18 Pro", kind: "phone", w: 402, h: 874 },
  { id: "iphone-18-pro-max", name: "iPhone 18 Pro Max", kind: "phone", w: 440, h: 956 },
  { id: "iphone-air", name: "iPhone Air", kind: "phone", w: 420, h: 912 },
  { id: "iphone-17e", name: "iPhone 17e", kind: "phone", w: 390, h: 844 },
  { id: "iphone-duo", name: "iPhone Duo (abierto)", kind: "phone", w: 626, h: 890 },
  { id: "pixel-10", name: "Pixel 10", kind: "phone", w: 412, h: 924 },
  { id: "galaxy-s26", name: "Galaxy S26", kind: "phone", w: 360, h: 780 },
  { id: "galaxy-s26-ultra", name: "Galaxy S26 Ultra", kind: "phone", w: 412, h: 891 },
  { id: "android-compact", name: "Android compacto", kind: "phone", w: 360, h: 800 },
  { id: "iphone-15", name: "iPhone 15", kind: "phone", w: 393, h: 852, legacy: true },
  { id: "iphone-se", name: "iPhone SE", kind: "phone", w: 375, h: 667, legacy: true },
  { id: "iphone-15-max", name: "iPhone 15 Pro Max", kind: "phone", w: 430, h: 932, legacy: true },
  { id: "pixel-8", name: "Pixel 8", kind: "phone", w: 412, h: 915, legacy: true },
  { id: "ipad", name: "iPad", kind: "tablet", w: 820, h: 1180 },
  { id: "ipad-mini", name: "iPad mini", kind: "tablet", w: 744, h: 1133 },
  { id: "ipad-pro-11", name: "iPad Pro 11\"", kind: "tablet", w: 834, h: 1210 },
  { id: "ipad-pro-13", name: "iPad Pro 13\"", kind: "tablet", w: 1032, h: 1376 },
  { id: "ipad-pro", name: "iPad Pro 12.9\"", kind: "tablet", w: 1024, h: 1366, legacy: true },
  { id: "android-tablet", name: "Tablet Android", kind: "tablet", w: 800, h: 1280 },
  { id: "desktop", name: "Escritorio", kind: "desktop", w: 1440, h: 900 },
  { id: "laptop", name: "Laptop", kind: "desktop", w: 1280, h: 800 },
  { id: "desktop-hd", name: "Full HD", kind: "desktop", w: 1920, h: 1080 },
  { id: "watch", name: "Smartwatch", kind: "other", w: 198, h: 242 },
];
export const deviceById = (id: string | undefined) => DEVICES.find((d) => d.id === id);
export const DEVICE_KIND_LABEL: Record<DevicePreset["kind"], string> = { phone: "Teléfono", tablet: "Tablet", desktop: "Escritorio", other: "Otros" };

/** Detecta qué dispositivo coincide con un tamaño (en cualquier orientación). */
export function deviceForSize(w: number, h: number): DevicePreset | undefined {
  return DEVICES.find((d) => (d.w === w && d.h === h) || (d.w === h && d.h === w));
}
