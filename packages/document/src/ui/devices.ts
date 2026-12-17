export interface DevicePreset { id: string; name: string; kind: "phone" | "tablet" | "desktop" | "other"; w: number; h: number }

export const DEVICES: DevicePreset[] = [
  { id: "iphone-15", name: "iPhone 15", kind: "phone", w: 393, h: 852 },
  { id: "iphone-se", name: "iPhone SE", kind: "phone", w: 375, h: 667 },
  { id: "iphone-15-max", name: "iPhone 15 Pro Max", kind: "phone", w: 430, h: 932 },
  { id: "android-compact", name: "Android compacto", kind: "phone", w: 360, h: 800 },
  { id: "pixel-8", name: "Pixel 8", kind: "phone", w: 412, h: 915 },
  { id: "ipad", name: "iPad", kind: "tablet", w: 820, h: 1180 },
  { id: "ipad-pro", name: "iPad Pro 12.9\"", kind: "tablet", w: 1024, h: 1366 },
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
