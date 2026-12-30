import React, { useMemo, useState } from "react";
import { Check, Copy, KeyRound, Sparkles, Upload, Wand2, X } from "lucide-react";
import { buildWorkshopPrompts, DEFAULT_CUT_VARIANTS } from "./prompt-workshop";

interface PromptWorkshopModalProps {
  open: boolean;
  onClose: () => void;
  onOpenUpload: () => void;
  onOpenByok: () => void;
}

export function PromptWorkshopModal({
  open,
  onClose,
  onOpenUpload,
  onOpenByok,
}: PromptWorkshopModalProps) {
  const [lang, setLang] = useState<"zh" | "en">("zh");
  const [targetStyleNote, setTargetStyleNote] = useState("修剪短 4 厘米，打薄发尾并保留轻薄空气刘海");
  const [keepOriginalColor, setKeepOriginalColor] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const steps = useMemo(
    () => buildWorkshopPrompts({ targetStyleNote, keepOriginalColor }),
    [targetStyleNote, keepOriginalColor],
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    }
  };

  if (!open) return null;

  return (
    <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label="三种使用路线与 AI 换发型提示词工坊">
      <div className="hs-modal hs-workshop-modal">
        <div className="hs-modal-head">
          <h2>
            <Wand2 size={18} style={{ verticalAlign: "-3px", marginRight: 6 }} />
            三种备图方式 · AI 换发型提示词工坊
          </h2>
          <button type="button" className="hs-icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="hs-route-grid">
          <div className="hs-route-card">
            <span className="hs-route-tag">路线 1 · 零门槛</span>
            <strong>纯本地即传即试</strong>
            <p>只传 1 张正面自拍就能试发色，浏览器本地免费跑 MediaPipe AI 抠发丝，画笔可精修，照片绝不上传。</p>
            <button
              type="button"
              className="hs-chip-btn"
              onClick={() => {
                onClose();
                onOpenUpload();
              }}
            >
              <Upload size={13} />直接上传照片
            </button>
          </div>

          <div className="hs-route-card is-highlight">
            <span className="hs-route-tag">路线 2 · 作者同款</span>
            <strong>AI 网页版备图 + 本地调色</strong>
            <p>
              用下方预设提示词，在 Gemini 或 ChatGPT 网页版里先统一白 T 基准照、再生成多档修剪长度与 45° 斜侧照，拖回 TonyCard 自动抠图同屏试色。
            </p>
            <span className="hs-route-foot">零 API 费用 · 复刻作者“一半 AI 生图 + 一半本地试色”真实工作流</span>
          </div>

          <div className="hs-route-card">
            <span className="hs-route-tag">路线 3 · 极客可选</span>
            <strong>自带 API Key 一键生图</strong>
            <p>如果你有自己的 Gemini / OpenAI 兼容 API Key，可在工具内直接一键生成多档剪发图。作者不提供也不代付任何 API。</p>
            <button
              type="button"
              className="hs-chip-btn"
              onClick={() => {
                onClose();
                onOpenByok();
              }}
            >
              <KeyRound size={13} />配置自带 API Key
            </button>
          </div>
        </div>

        <div className="hs-workshop-controls">
          <div className="hs-field" style={{ flex: 1, minWidth: 260 }}>
            <span>你想让 AI 帮你试剪的目标发型（会自动填入第 2 步提示词）</span>
            <input
              type="text"
              value={targetStyleNote}
              onChange={(e) => setTargetStyleNote(e.target.value)}
              placeholder="例如：修剪成齐下巴一刀切短发，带轻薄法式刘海"
            />
          </div>
          <div className="hs-seg" role="group" aria-label="提示词语言">
            <button type="button" aria-pressed={lang === "zh"} onClick={() => setLang("zh")}>中文提示词</button>
            <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>English Prompt</button>
          </div>
        </div>

        <div className="hs-preset-cut-pills">
          <span>快捷填入：</span>
          {DEFAULT_CUT_VARIANTS.slice(1).map((v) => (
            <button
              key={v.id}
              type="button"
              className="hs-chip-btn"
              onClick={() => setTargetStyleNote(v.instructionZh)}
            >
              <Sparkles size={12} />
              {v.label}
            </button>
          ))}
          <label className="hs-check-inline">
            <input
              type="checkbox"
              checked={keepOriginalColor}
              onChange={(e) => setKeepOriginalColor(e.target.checked)}
            />
            <span>要求 AI 保留原深发色（推荐，回本地再调色更准）</span>
          </label>
        </div>

        <div className="hs-prompt-list">
          {steps.map((s) => {
            const text = lang === "zh" ? s.promptZh : s.promptEn;
            const copied = copiedId === s.id;
            return (
              <section key={s.id} className="hs-prompt-card">
                <div className="hs-prompt-head">
                  <div>
                    <strong>{s.title}</strong>
                    <p>{s.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    className={`hs-btn${copied ? " hs-btn-primary" : ""}`}
                    onClick={() => void handleCopy(s.id, text)}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? "已复制" : "复制提示词"}
                  </button>
                </div>
                <pre className="hs-prompt-code">{text}</pre>
                <small className="hs-prompt-tip">适用平台：{s.bestFor}</small>
              </section>
            );
          })}
        </div>

        <div className="hs-modal-foot">
          <small>
            生成好的图片保存到电脑/手机后，点工作台「上传照片」导入即可自动抠发区，并可用「导出造型包」保存多档合集。
          </small>
          <button
            type="button"
            className="hs-btn hs-btn-primary"
            onClick={() => {
              onClose();
              onOpenUpload();
            }}
          >
            <Upload size={14} />我已备好图，去上传试色
          </button>
        </div>
      </div>
    </div>
  );
}
