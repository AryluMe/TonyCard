export type HairMethod =
  | "full"
  | "streaks"
  | "ear"
  | "inner"
  | "tips"
  | "bangs"
  | "split"
  | "halo";

export interface HairDyeState {
  method: HairMethod;
  hue: number;
  depth: number;
  saturation: number;
  intensity: number;
  position: number;
  range: number;
  fade: number;
  roots: number;
  lift: number;
  seed: number;
}

export interface HairGeo {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  cx?: number;
  part?: number;
  ear?: number;
  temple?: number;
  bang?: number;
  side?: boolean;
  style?: number;
}

export interface HairViewRuntime {
  base: HTMLCanvasElement;
  mask: HTMLCanvasElement;
  geo: HairGeo;
  nativeSize?: [number, number];
}

export interface HairStyleRuntime {
  id: string;
  label: string;
  /** Optional demo model group label (e.g. "极简白T" | "网感甜妹"). */
  modelGroup?: string;
  /** Front view is required; 45-degree side view is optional (supports single-photo mode). */
  views: [HairViewRuntime, HairViewRuntime | null];
  persisted: boolean;
  source: "local" | "pack" | "demo" | "byok";
  /** True when the portrait is an AI-generated virtual model sample. */
  isVirtualDemo?: boolean;
  createdAt: number;
}

export interface HairSavedPlan {
  id: string;
  styleId: string;
  styleLabel: string;
  state: HairDyeState;
  createdAt: number;
}

export interface HairPackStyleEntry {
  id: string;
  label: string;
  /** 1 image (front only) or 2 images (front + 45-degree side). */
  images: [string] | [string, string];
  masks: [string] | [string, string];
  geos: [HairGeo] | [HairGeo, HairGeo];
  sizes?: [[number, number]] | [[number, number], [number, number]];
}

export interface HairPackBundle {
  format: "tonycard-hair-pack/v1";
  exportedAt: string;
  defaultStyleIndex?: number;
  styles: HairPackStyleEntry[];
}

export type HairSegmentationEngine = "mediapipe" | "heuristic";

export interface HairSegmentResult {
  mask: HTMLCanvasElement;
  geo: HairGeo;
  engine: HairSegmentationEngine;
  note: string;
}

export type ByokProvider = "gemini" | "openai";

export interface ByokConfig {
  enabled: boolean;
  provider: ByokProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface HairCutVariantSpec {
  id: string;
  label: string;
  instructionZh: string;
  instructionEn: string;
}

export interface HairPreprocessorAdapter {
  id: string;
  label: string;
  segmentHair?: (image: Blob) => Promise<{ maskPng: Blob; geo?: Partial<HairGeo> }>;
  generateCutVariants?: (
    front: Blob,
    side: Blob | null,
    options: { whiteTshirt?: boolean; cuts?: string[] },
  ) => Promise<HairPackStyleEntry[]>;
}
