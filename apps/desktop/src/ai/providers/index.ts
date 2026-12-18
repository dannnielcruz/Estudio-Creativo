import type { AiProvider } from "../types";
import { openai } from "./openai";
import { stability } from "./stability";

export const PROVIDERS: AiProvider[] = [openai, stability];
export const DEFAULT_PROVIDER = openai.id;
export const getProvider = (id: string): AiProvider => PROVIDERS.find((p) => p.id === id) ?? openai;
