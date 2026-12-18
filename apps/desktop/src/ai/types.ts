/**
 * Imágenes con IA: interfaz independiente del proveedor.
 *
 * Un proveedor es un adaptador puro: convierte una operación (crear, rellenar, quitar fondo,
 * variaciones) en una petición HTTP y la respuesta en imágenes PNG. No sabe de llaves ni de red:
 * recibe una función `send` que añade la autenticación (llavero del sistema en escritorio, ver ADR 0006).
 * Todo trabaja con `Uint8Array`, así los adaptadores se prueban sin navegador.
 */

export interface HttpFile { name: string; filename: string; mime: string; data: Uint8Array }
export interface HttpRequest {
  /** Solo la ruta (`/v1/images/generations`); el host lo fija cada transporte por proveedor. */
  path: string;
  json?: unknown;
  /** Campos de formulario (multipart). */
  fields?: Record<string, string>;
  files?: HttpFile[];
  accept?: string;
}
export interface HttpResponse { status: number; contentType: string; body: Uint8Array }
export type Send = (r: HttpRequest) => Promise<HttpResponse>;

export interface ImageBytes { mime: string; data: Uint8Array }
export interface Size { width: number; height: number }

export type AiOp = "generate" | "fill" | "removeBackground" | "variations";

export interface GenerateInput { prompt: string; size: Size; n: number; quality?: Quality }
/** Rellenar/expandir: `mask` tiene alfa 0 donde hay que pintar (convención de OpenAI); `maskWhite` es la misma máscara en blanco/negro (Stability: blanco = pintar). */
export interface FillInput { prompt: string; image: Uint8Array; mask: Uint8Array; maskWhite: Uint8Array; size: Size; n: number; quality?: Quality }
export interface BackgroundInput { image: Uint8Array; size: Size }
export interface VariationsInput { prompt: string; image: Uint8Array; size: Size; n: number; quality?: Quality }

export type Quality = "auto" | "low" | "medium" | "high";

export interface Capabilities { generate: boolean; fill: boolean; removeBackground: boolean; variations: boolean }

export interface AiProvider {
  id: "openai" | "stability";
  label: string;
  /** Una línea: para qué sirve y cuánto cuesta aproximadamente. */
  blurb: string;
  /** Dónde se crea la llave y los pasos, para la pantalla de conexión. */
  keyUrl: string;
  keySteps: string[];
  keyPlaceholder: string;
  defaultModel: string;
  /** El proveedor admite elegir modelo (campo editable en Ajustes). */
  modelEditable: boolean;
  capabilities: Capabilities;
  /** Tamaño exacto que se envía (y espera) para una región de `w×h`. */
  workSize(w: number, h: number, op: AiOp): Size;
  generate(i: GenerateInput, send: Send, model: string): Promise<ImageBytes[]>;
  fill(i: FillInput, send: Send, model: string): Promise<ImageBytes[]>;
  removeBackground(i: BackgroundInput, send: Send, model: string): Promise<ImageBytes[]>;
  variations(i: VariationsInput, send: Send, model: string): Promise<ImageBytes[]>;
}

/** Error con mensaje para la persona (en español) y causa técnica aparte. */
export class AiError extends Error {
  constructor(message: string, readonly kind: "auth" | "billing" | "rate" | "policy" | "model" | "input" | "server" | "network" | "format" | "cancel", readonly detail?: string) {
    super(message);
  }
}
