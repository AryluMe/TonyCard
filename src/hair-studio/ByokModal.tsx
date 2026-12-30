import React, { useEffect, useState } from "react";
import { AlertTriangle, KeyRound, Loader2, ShieldCheck, Sparkles, Trash2, Upload, X } from "lucide-react";
import type { ByokConfig, ByokProvider, HairStyleRuntime, HairViewRuntime } from "./types";
import {
  buildByokCutPrompt,
  clearByokConfig,
  DEFAULT_BYOK_CONFIG,
  defaultBaseUrlForProvider,
  defaultModelForProvider,
  generateVariantImageByok,
  loadByokConfig,
  saveByokConfig,
  validateByokConfig,
} from "./byok-generator";
import { DEFAULT_CUT_VARIANTS } from "./prompt-workshop";
import { blobToCanvas } from "./storage";
import { segmentHairLocal } from "./hair-segmenter";

interface ByokModalProps {
  open: boolean;
  onClose: () => void;
  onStylesGenerated: (styles: HairStyleRuntime[]) => Promise<void>;
}

export function ByokModal({ open, onClose, onStylesGenerated }: ByokModalProps) {
  const [config, setConfig] = useState<ByokConfig>({ ...DEFAULT_BYOK_CONFIG });
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [selectedCutIds, setSelectedCutIds] = useState<string[]>(["base-white-tee", "fluffy-bob", "japanese-mullet"]);
  const [includeSide, setIncludeSide] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfig(loadByokConfig());
    setError(null);
    setProgress(null);
    setSavedNotice(null);
  }, [open]);

  const handleProviderChange = (provider: ByokProvider) => {
    setConfig((prev) => ({
      ...prev,
      provider,
      baseUrl: defaultBaseUrlForProvider(provider),
      model: defaultModelForProvider(provider),
    }));
  };

  const handleSaveConfig = () => {
    saveByokConfig(config);
    setSavedNotice("配置已仅保存在当前浏览器的 localStorage");
    window.setTimeout(() => setSavedNotice(null), 2400);
  };

  const handleClearConfig = () => {
    clearByokConfig();
    setConfig({ ...DEFAULT_BYOK_CONFIG });
    setSavedNotice("已清空本机保存的 API Key 与配置");
    window.setTimeout(() => setSavedNotice(null), 2400);
  };

  const toggleCut = (id: string) => {
    setSelectedCutIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleGenerate = async () => {
    setError(null);
    const cfgErr = validateByokConfig(config);
    if (cfgErr) {
      setError(cfgErr);
      return;
    }
    if (!sourceFile) {
      setError("请先选择一张清晰的本人正面人像照片作为参考底图。");
      return;
    }
    const chosen = DEFAULT_CUT_VARIANTS.filter((c) => selectedCutIds.includes(c.id));
    if (chosen.length === 0) {
      setError("请至少勾选 1 个要生成的发型档位。");
      return;
    }

    saveByokConfig(config);
    setRunning(true);
    try {
      const results: HairStyleRuntime[] = [];
      const baseTime = Date.now();

      for (let i = 0; i < chosen.length; i++) {
        const variant = chosen[i];
        setProgress(`正在生成「${variant.label}」正面照（${i + 1}/${chosen.length}）…`);
        const frontBlob = await generateVariantImageByok(
          config,
          sourceFile,
          buildByokCutPrompt(variant, "front"),
        );
        const { canvas: frontBase, nativeSize: frontNative } = await blobToCanvas(frontBlob, 1080);
        setProgress(`正在本机 AI 自动抠取「${variant.label}」正面发区…`);
        const frontSeg = await segmentHairLocal(frontBase, false);
        const frontView: HairViewRuntime = {
          base: frontBase,
          mask: frontSeg.mask,
          geo: frontSeg.geo,
          nativeSize: frontNative,
        };

        let sideView: HairViewRuntime | null = null;
        if (includeSide) {
          setProgress(`正在生成「${variant.label}」45° 斜侧照（${i + 1}/${chosen.length}）…`);
          const sideBlob = await generateVariantImageByok(
            config,
            frontBlob,
            buildByokCutPrompt(variant, "side"),
          );
          const { canvas: sideBase, nativeSize: sideNative } = await blobToCanvas(sideBlob, 1080);
          setProgress(`正在本机 AI 自动抠取「${variant.label}」斜侧发区…`);
          const sideSeg = await segmentHairLocal(sideBase, true);
          sideView = {
            base: sideBase,
            mask: sideSeg.mask,
            geo: sideSeg.geo,
            nativeSize: sideNative,
          };
        }

        results.push({
          id: `byok-${variant.id}-${baseTime}-${i}`,
          label: variant.label,
          views: [frontView, sideView],
          persisted: true,
          source: "byok",
          createdAt: baseTime + i,
        });
      }

      setProgress("正在写入本机浏览器并载入工作台…");
      await onStylesGenerated(results);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "生图调用失败，请检查 Key、模型名与浏览器跨域设置。");
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  if (!open) return null;

  return (
    <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label="路线 3：自带 API Key 一键生图">
      <div className="hs-modal hs-byok-modal">
        <div className="hs-modal-head">
          <h2>
            <KeyRound size={18} style={{ verticalAlign: "-3px", marginRight: 6 }} />
            路线 3｜自带 API Key 一键生图（可选扩展）
          </h2>
          <button type="button" className="hs-icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="hs-disclaimer-box">
          <ShieldCheck size={16} />
          <div>
            <strong>零代付 · 默认关闭 · 直连你指定的接口</strong>
            <p>
              作者不提供、不代理、也不代付任何 AI 生图 API。开启并填入你自己的 Key 后，请求仅从你的浏览器直发给你指定的 API 地址；Key 仅存本机浏览器，可随时一键清空。
            </p>
          </div>
        </div>

        <label className="hs-toggle-row">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig((c) => ({ ...c, enabled: e.target.checked }))}
          />
          <span>我已知晓费用由我自己承担，启用自带 API Key 生图</span>
        </label>

        <div className="hs-byok-grid">
          <div className="hs-field">
            <span>接口类型</span>
            <div className="hs-seg" role="group" aria-label="API 提供商">
              <button
                type="button"
                aria-pressed={config.provider === "gemini"}
                onClick={() => handleProviderChange("gemini")}
              >
                Google Gemini
              </button>
              <button
                type="button"
                aria-pressed={config.provider === "openai"}
                onClick={() => handleProviderChange("openai")}
              >
                OpenAI 兼容接口
              </button>
            </div>
          </div>

          <label className="hs-field">
            <span>模型名称</span>
            <input
              type="text"
              value={config.model}
              onChange={(e) => setConfig((c) => ({ ...c, model: e.target.value }))}
              placeholder={defaultModelForProvider(config.provider)}
            />
          </label>

          <label className="hs-field" style={{ gridColumn: "1 / -1" }}>
            <span>接口地址（Base URL，支持自定义反代）</span>
            <input
              type="url"
              value={config.baseUrl}
              onChange={(e) => setConfig((c) => ({ ...c, baseUrl: e.target.value }))}
              placeholder={defaultBaseUrlForProvider(config.provider)}
            />
          </label>

          <label className="hs-field" style={{ gridColumn: "1 / -1" }}>
            <span>你的 API Key（密码隐藏，仅存当前浏览器）</span>
            <input
              type="password"
              autoComplete="off"
              value={config.apiKey}
              onChange={(e) => setConfig((c) => ({ ...c, apiKey: e.target.value }))}
              placeholder={config.provider === "gemini" ? "AIza..." : "sk-..."}
            />
          </label>
        </div>

        <div className="hs-byok-config-actions">
          <button type="button" className="hs-chip-btn" onClick={handleSaveConfig}>
            仅保存配置到本地
          </button>
          <button type="button" className="hs-chip-btn hs-btn-danger" onClick={handleClearConfig}>
            <Trash2 size={13} />清空本地 Key
          </button>
          {savedNotice && <small className="hs-saved-note">{savedNotice}</small>}
        </div>

        <hr className="hs-divider" />

        <div className="hs-byok-run">
          <div className="hs-field">
            <span>1. 选择 1 张本人正面照作为生图底图</span>
            <label className={`hs-upload-pill${sourceFile ? " is-ready" : ""}`} style={{ width: "fit-content" }}>
              <Upload size={14} />
              <span>{sourceFile ? `已选：${sourceFile.name}` : "选择正面参考照"}</span>
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => setSourceFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <div className="hs-field">
            <span>2. 勾选要生成的白 T 递进发型档位</span>
            <div className="hs-cut-check-row">
              {DEFAULT_CUT_VARIANTS.map((v) => (
                <label key={v.id} className="hs-check-chip">
                  <input
                    type="checkbox"
                    checked={selectedCutIds.includes(v.id)}
                    onChange={() => toggleCut(v.id)}
                  />
                  <span>{v.label}</span>
                </label>
              ))}
            </div>
            <label className="hs-check-inline" style={{ marginTop: 6 }}>
              <input
                type="checkbox"
                checked={includeSide}
                onChange={(e) => setIncludeSide(e.target.checked)}
              />
              <span>同时为每个档位补生成 45° 斜侧照（请求次数 × 2）</span>
            </label>
          </div>
        </div>

        {progress && (
          <div className="hs-status-banner">
            <Loader2 size={14} className="hs-spin" />
            <span>{progress}</span>
          </div>
        )}
        {error && (
          <div className="hs-error-note" style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <div className="hs-modal-foot">
          <small>注意：部分浏览器直连第三方 API 需目标接口允许 CORS；若遇跨域限制建议使用路线 2（免费网页版提示词工坊）。</small>
          <div className="hs-modal-foot-btns">
            <button type="button" className="hs-btn" onClick={onClose} disabled={running}>取消</button>
            <button
              type="button"
              className="hs-btn hs-btn-primary"
              disabled={running || !config.enabled}
              onClick={() => void handleGenerate()}
            >
              {running ? <Loader2 size={14} className="hs-spin" /> : <Sparkles size={14} />}
              {running ? "生成中…" : "一键生成并导入"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
