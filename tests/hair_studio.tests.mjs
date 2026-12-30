import assert from "node:assert/strict";
import { build } from "esbuild";
import test from "node:test";

async function loadHairStudioBundle() {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        export * from "./src/hair-studio/presets";
        export { buildPaletteLut } from "./src/hair-studio/dye-engine";
        export { validateHairPack, sanitizeDyeState, HAIR_PACK_FORMAT } from "./src/hair-studio/storage";
        export { buildWorkshopPrompts, DEFAULT_CUT_VARIANTS } from "./src/hair-studio/prompt-workshop";
        export {
          DEFAULT_BYOK_CONFIG,
          validateByokConfig,
          buildGeminiImageRequest,
          extractImageFromGeminiResponse,
          extractImageFromOpenAIResponse,
          redactErrorMessage,
          generateVariantImageByok,
        } from "./src/hair-studio/byok-generator";
      `,
      resolveDir: process.cwd(),
    },
    platform: "node",
    bundle: true,
    write: false,
    format: "esm",
  });
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
}

test("silver/white preset palette and OKLab hex round-trip are valid", async () => {
  const mod = await loadHairStudioBundle();
  assert.equal(mod.HAIR_COLOR_PRESETS.length, 21);
  const silverGroup = mod.HAIR_COLOR_PRESETS.filter((p) => p.group === "silver");
  assert.equal(silverGroup.length, 7);
  assert.ok(silverGroup.some((p) => p.name === "纯白雪银" && p.light));
  assert.ok(silverGroup.some((p) => p.name === "月光银"));

  for (const preset of mod.HAIR_COLOR_PRESETS) {
    assert.match(preset.hex, /^#[0-9a-f]{6}$/);
    const desc = mod.describeDyeState(preset.patch);
    assert.equal(desc.colorName, preset.name);
    const rt = mod.hexToDyeTone(preset.hex, preset.patch.hue);
    assert.ok(Number.isFinite(rt.depth) && rt.depth >= 0 && rt.depth <= 1);
  }
});

test("silver/white palette LUT lifts dark shadow floor smoothly without inversions", async () => {
  const mod = await loadHairStudioBundle();
  const c = { median: 44, hi: 165, palette: new Float32Array(768) };
  mod.buildPaletteLut(c, 215, 0.96, 0.015, 0.55, 0);
  assert.ok(c.palette[1] > 40, `expected lifted shadow > 40, got ${c.palette[1]}`);
  assert.ok(c.palette[255 * 3 + 1] > 220, `expected bright silver > 220, got ${c.palette[255 * 3 + 1]}`);
  for (let j = 1; j < 256; j++) {
    assert.ok(c.palette[j * 3 + 1] >= c.palette[(j - 1) * 3 + 1] - 1.5);
  }
});

test("hair pack validator accepts single-view & dual-view tonycard bundles and rejects malformed input", async () => {
  const mod = await loadHairStudioBundle();
  const dual = mod.validateHairPack({
    format: mod.HAIR_PACK_FORMAT,
    exportedAt: "2026-12-31T00:00:00Z",
    defaultStyleIndex: 0,
    styles: [
      {
        id: "s1",
        label: "原长·白T",
        images: ["data:image/jpeg;base64,AA==", "data:image/jpeg;base64,AA=="],
        masks: ["data:image/png;base64,AA==", "data:image/png;base64,AA=="],
        geos: [{ side: false }, { side: true }],
      },
    ],
  });
  assert.equal(dual.styles.length, 1);
  assert.equal(dual.styles[0].images.length, 2);

  // Single-photo mode support
  const single = mod.validateHairPack({
    format: mod.HAIR_PACK_FORMAT,
    styles: [
      {
        id: "s2",
        label: "单图自拍",
        images: ["data:image/jpeg;base64,AA=="],
        masks: ["data:image/png;base64,AA=="],
        geos: [{ side: false }],
      },
    ],
  });
  assert.equal(single.styles[0].images.length, 1);

  assert.throws(() => mod.validateHairPack({ format: "wrong", styles: [] }));
  assert.throws(() =>
    mod.validateHairPack({
      format: mod.HAIR_PACK_FORMAT,
      styles: [
        {
          label: "bad",
          images: ["https://evil.example/a.png"],
          masks: ["data:image/png;base64,AA=="],
        },
      ],
    }),
  );

  const sanitized = mod.sanitizeDyeState({ method: "tips", hue: 999, depth: -1, fade: 0.4, roots: 0.25 });
  assert.equal(sanitized.hue, 360);
  assert.equal(sanitized.depth, 0);
  assert.equal(sanitized.fade, 0.4);
  assert.equal(mod.sanitizeDyeState({ method: "invalid" }), null);
});

test("Route 2 prompt workshop builds 3 progressive steps and 8 rich hairstyle variants", async () => {
  const mod = await loadHairStudioBundle();
  assert.ok(mod.DEFAULT_CUT_VARIANTS.length >= 8);
  assert.ok(mod.DEFAULT_CUT_VARIANTS.some((v) => v.id === "japanese-mullet"));
  assert.ok(mod.DEFAULT_CUT_VARIANTS.some((v) => v.id === "hime-cut"));
  const steps = mod.buildWorkshopPrompts({
    targetStyleNote: "齐下巴层次短发",
    keepOriginalColor: true,
  });
  assert.equal(steps.length, 3);
  assert.ok(steps[1].promptZh.includes("齐下巴层次短发"));
  assert.ok(steps[0].promptEn.includes("white crewneck cotton T-shirt"));
  assert.ok(steps[2].promptZh.includes("45°"));
});

test("Route 3 BYOK defaults to disabled, validates inputs, redacts keys, and parses mock responses", async () => {
  const mod = await loadHairStudioBundle();
  assert.equal(mod.DEFAULT_BYOK_CONFIG.enabled, false);
  assert.ok(mod.validateByokConfig(mod.DEFAULT_BYOK_CONFIG));

  const validGemini = {
    enabled: true,
    provider: "gemini",
    apiKey: "test-secret-key-999",
    baseUrl: "https://generativelanguage.googleapis.com",
    model: "gemini-2.5-flash-image",
  };
  assert.equal(mod.validateByokConfig(validGemini), null);

  const req = mod.buildGeminiImageRequest(validGemini, "AAAA", "image/jpeg", "Make white T-shirt");
  assert.equal(req.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent");
  assert.equal(req.headers["x-goog-api-key"], "test-secret-key-999");

  // Error message must never leak API key
  const redacted = mod.redactErrorMessage("Failed with key test-secret-key-999 in URL", "test-secret-key-999");
  assert.ok(!redacted.includes("test-secret-key-999"));
  assert.ok(redacted.includes("[REDACTED]"));

  // Mock Gemini response extraction
  const parsedGemini = mod.extractImageFromGeminiResponse({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } }] } }],
  });
  assert.equal(parsedGemini.mimeType, "image/png");
  assert.equal(parsedGemini.base64, "iVBORw0KGgo=");

  // Mock OpenAI response extraction
  const parsedOpenAI = mod.extractImageFromOpenAIResponse({
    data: [{ b64_json: "iVBORw0KGgo=" }],
  });
  assert.equal(parsedOpenAI.base64, "iVBORw0KGgo=");

  // End-to-end mock fetch test with zero external network calls
  let calledUrl = "";
  const mockFetch = async (url) => {
    calledUrl = String(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: "iVBORw0KGgo=" } }] } }],
      }),
    };
  };
  const outBlob = await mod.generateVariantImageByok(
    validGemini,
    new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
    "Test prompt",
    mockFetch,
  );
  assert.ok(calledUrl.includes("gemini-2.5-flash-image:generateContent"));
  assert.equal(outBlob.type, "image/png");
  assert.ok(outBlob.size > 0);
});
