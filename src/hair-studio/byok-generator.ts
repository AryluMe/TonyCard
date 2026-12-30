/* Route 3: Optional Bring-Your-Own-Key (BYOK) image generation adapter.
 * Disabled by default. Author provides NO API keys and NO proxy servers.
 * API keys stay strictly inside the user's browser localStorage and are never logged. */
import type { ByokConfig, ByokProvider, HairCutVariantSpec } from "./types";

const STORAGE_KEY = "tonycard-byok-config-v1";

export const DEFAULT_BYOK_CONFIG: ByokConfig = {
  enabled: false,
  provider: "gemini",
  apiKey: "",
  baseUrl: "https://generativelanguage.googleapis.com",
  model: "gemini-2.5-flash-image",
};

export function defaultBaseUrlForProvider(provider: ByokProvider): string {
  return provider === "gemini"
    ? "https://generativelanguage.googleapis.com"
    : "https://api.openai.com/v1";
}

export function defaultModelForProvider(provider: ByokProvider): string {
  return provider === "gemini" ? "gemini-2.5-flash-image" : "gpt-image-1";
}

export function loadByokConfig(): ByokConfig {
  try {
    if (typeof localStorage === "undefined") return { ...DEFAULT_BYOK_CONFIG };
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BYOK_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ByokConfig>;
    const provider: ByokProvider = parsed.provider === "openai" ? "openai" : "gemini";
    return {
      enabled: Boolean(parsed.enabled),
      provider,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      baseUrl:
        typeof parsed.baseUrl === "string" && parsed.baseUrl.trim()
          ? parsed.baseUrl.trim().replace(/\/+$/, "")
          : defaultBaseUrlForProvider(provider),
      model:
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model.trim()
          : defaultModelForProvider(provider),
    };
  } catch {
    return { ...DEFAULT_BYOK_CONFIG };
  }
}

export function saveByokConfig(cfg: ByokConfig): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      enabled: Boolean(cfg.enabled),
      provider: cfg.provider,
      apiKey: cfg.apiKey.trim(),
      baseUrl: cfg.baseUrl.trim().replace(/\/+$/, "") || defaultBaseUrlForProvider(cfg.provider),
      model: cfg.model.trim() || defaultModelForProvider(cfg.provider),
    }),
  );
}

export function clearByokConfig(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(STORAGE_KEY);
}

export function validateByokConfig(cfg: ByokConfig): string | null {
  if (!cfg.enabled) return "自带 API Key 生图当前处于关闭状态，请先开启开关。";
  if (!cfg.apiKey.trim()) return "请先填写你自己的 API Key（作者不提供或代付任何 Key）。";
  if (!/^https?:\/\//i.test(cfg.baseUrl.trim())) return "接口地址必须以 http:// 或 https:// 开头。";
  if (!cfg.model.trim()) return "请填写生图模型名称。";
  return null;
}

export function buildByokCutPrompt(variant: HairCutVariantSpec, angle: "front" | "side"): string {
  const angleLine =
    angle === "front"
      ? "Facing straight forward (front view), 3:4 portrait framing with ~12% headroom."
      : "45-degree three-quarter side angle showing the ear and side hair silhouette clearly, 3:4 portrait framing matching the front shot.";
  return [
    "Create a photorealistic studio portrait edit strictly preserving the person's facial identity and skin texture.",
    angleLine,
    `Haircut instruction: ${variant.instructionEn}`,
    "Wear a plain crisp white crewneck cotton T-shirt against a clean uniform light warm-grey studio background (#EAE8E3) with even diffused studio lighting.",
    "Preserve natural dark hair strand texture and subtle highlights without flat shadows, text, or watermarks.",
  ].join(" ");
}

export interface GeminiRequestSpec {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

export function buildGeminiImageRequest(
  cfg: ByokConfig,
  imageBase64: string,
  mimeType: string,
  prompt: string,
): GeminiRequestSpec {
  const base = cfg.baseUrl.trim().replace(/\/+$/, "");
  const model = encodeURIComponent(cfg.model.trim());
  return {
    url: `${base}/v1beta/models/${model}:generateContent`,
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": cfg.apiKey.trim(),
    },
    body: {
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["IMAGE"],
      },
    },
  };
}

export function extractImageFromGeminiResponse(payload: unknown): { mimeType: string; base64: string } {
  const obj = payload as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
          inline_data?: { mime_type?: string; data?: string };
        }>;
      };
    }>;
  };
  const parts = obj?.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const inline = part.inlineData ?? part.inline_data;
    const data = inline?.data;
    if (typeof data === "string" && data.length > 0) {
      const mimeType =
        (part.inlineData?.mimeType || part.inline_data?.mime_type || "image/png").trim();
      return { mimeType, base64: data };
    }
  }
  throw new Error("Gemini 接口未返回图片数据，请检查模型是否支持图像输出。");
}

export function extractImageFromOpenAIResponse(payload: unknown): { mimeType: string; base64?: string; url?: string } {
  const obj = payload as {
    data?: Array<{ b64_json?: string; url?: string }>;
  };
  const item = obj?.data?.[0];
  if (item?.b64_json) {
    return { mimeType: "image/png", base64: item.b64_json };
  }
  if (item?.url && /^https?:\/\//i.test(item.url)) {
    return { mimeType: "image/png", url: item.url };
  }
  throw new Error("OpenAI 兼容接口未返回图片数据（缺少 data[0].b64_json 或 url）。");
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

async function blobToBase64(blob: Blob): Promise<{ base64: string; mimeType: string }> {
  const mimeType = blob.type || "image/jpeg";
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return { base64: btoa(binary), mimeType };
}

export function redactErrorMessage(raw: string, apiKey: string): string {
  const key = apiKey.trim();
  if (!key) return raw;
  return raw.split(key).join("[REDACTED]");
}

/**
 * Call user's configured image edit endpoint directly from browser.
 * Only executes when user explicitly invokes BYOK generation with valid config.
 */
export async function generateVariantImageByok(
  cfg: ByokConfig,
  sourceImage: Blob,
  prompt: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Blob> {
  const err = validateByokConfig(cfg);
  if (err) throw new Error(err);

  if (cfg.provider === "gemini") {
    const { base64, mimeType } = await blobToBase64(sourceImage);
    const req = buildGeminiImageRequest(cfg, base64, mimeType, prompt);
    const res = await fetchImpl(req.url, {
      method: "POST",
      headers: req.headers,
      body: JSON.stringify(req.body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(
        redactErrorMessage(`Gemini 请求失败（HTTP ${res.status}）${text ? `: ${text.slice(0, 180)}` : ""}`, cfg.apiKey),
      );
    }
    const json = await res.json();
    const out = extractImageFromGeminiResponse(json);
    return base64ToBlob(out.base64, out.mimeType);
  }

  // OpenAI-compatible /images/edits endpoint
  const base = cfg.baseUrl.trim().replace(/\/+$/, "");
  const form = new FormData();
  form.append("model", cfg.model.trim());
  form.append("prompt", prompt);
  form.append("image", sourceImage, "source.png");
  form.append("response_format", "b64_json");

  const res = await fetchImpl(`${base}/images/edits`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
    },
    body: form,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      redactErrorMessage(
        `OpenAI 兼容接口失败（HTTP ${res.status}）${text ? `: ${text.slice(0, 180)}` : ""}`,
        cfg.apiKey,
      ),
    );
  }
  const json = await res.json();
  const out = extractImageFromOpenAIResponse(json);
  if (out.base64) return base64ToBlob(out.base64, out.mimeType);
  const fetched = await fetchImpl(out.url!);
  if (!fetched.ok) throw new Error(`下载生成图片失败（HTTP ${fetched.status}）`);
  return fetched.blob();
}
