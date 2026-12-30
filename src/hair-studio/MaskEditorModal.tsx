import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Eraser,
  Eye,
  EyeOff,
  Loader2,
  Paintbrush,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { HairStyleRuntime, HairViewRuntime } from "./types";
import { segmentHairLocal } from "./hair-segmenter";
import { blobToCanvas } from "./storage";

interface MaskEditorModalProps {
  open: boolean;
  editingStyle: HairStyleRuntime | null;
  onClose: () => void;
  onConfirm: (result: {
    id: string;
    label: string;
    views: [HairViewRuntime, HairViewRuntime | null];
    isEdit: boolean;
  }) => void;
}

function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  c.getContext("2d", { willReadFrequently: true })!.drawImage(src, 0, 0);
  return c;
}

export function MaskEditorModal({ open, editingStyle, onClose, onConfirm }: MaskEditorModalProps) {
  const [label, setLabel] = useState("");
  const [angle, setAngle] = useState<0 | 1>(0);
  const [tool, setTool] = useState<"paint" | "erase">("paint");
  const [brushSize, setBrushSize] = useState(28);
  const [showOverlay, setShowOverlay] = useState(true);
  const [zoomed, setZoomed] = useState(false);
  const [segmenting, setSegmenting] = useState(false);
  const [segmentNote, setSegmentNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [views, setViews] = useState<[HairViewRuntime | null, HairViewRuntime | null]>([null, null]);
  const [undoDepth, setUndoDepth] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const undoRef = useRef<[ImageData[], ImageData[]]>([[], []]);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSegmentNote(null);
    setSegmenting(false);
    setAngle(0);
    setTool("paint");
    setShowOverlay(true);
    setZoomed(false);
    undoRef.current = [[], []];
    setUndoDepth(0);
    if (editingStyle) {
      setLabel(editingStyle.label);
      const front = editingStyle.views[0];
      const side = editingStyle.views[1];
      setViews([
        {
          base: cloneCanvas(front.base),
          mask: cloneCanvas(front.mask),
          geo: { ...front.geo },
          nativeSize: front.nativeSize,
        },
        side
          ? {
              base: cloneCanvas(side.base),
              mask: cloneCanvas(side.mask),
              geo: { ...side.geo },
              nativeSize: side.nativeSize,
            }
          : null,
      ]);
    } else {
      setLabel("");
      setViews([null, null]);
    }
  }, [open, editingStyle]);

  const currentView = views[angle];

  const renderCanvas = useCallback(() => {
    const el = canvasRef.current;
    if (!el || !currentView) return;
    const { base, mask } = currentView;
    if (el.width !== base.width || el.height !== base.height) {
      el.width = base.width;
      el.height = base.height;
    }
    const ctx = el.getContext("2d")!;
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.drawImage(base, 0, 0);
    if (showOverlay) {
      const ov = document.createElement("canvas");
      ov.width = mask.width;
      ov.height = mask.height;
      const octx = ov.getContext("2d")!;
      octx.drawImage(mask, 0, 0);
      octx.globalCompositeOperation = "source-in";
      octx.fillStyle = "rgba(44, 198, 178, 0.52)";
      octx.fillRect(0, 0, ov.width, ov.height);
      ctx.drawImage(ov, 0, 0);
    }
  }, [currentView, showOverlay]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  const runSegmentationOnSlot = async (
    slot: 0 | 1,
    base: HTMLCanvasElement,
    nativeSize: [number, number] | undefined,
  ) => {
    setSegmenting(true);
    setSegmentNote("正在本机浏览器运行免费 AI 发丝分割（MediaPipe WASM）…");
    try {
      const seg = await segmentHairLocal(base, slot === 1);
      setViews((prev) => {
        const next: [HairViewRuntime | null, HairViewRuntime | null] = [prev[0], prev[1]];
        next[slot] = { base, mask: seg.mask, geo: seg.geo, nativeSize };
        return next;
      });
      undoRef.current[slot] = [];
      if (slot === angle) setUndoDepth(0);
      setSegmentNote(seg.note);
    } finally {
      setSegmenting(false);
    }
  };

  const handleFile = async (slot: 0 | 1, file: File | null) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("请选择 PNG / JPEG / WebP 图片文件");
      return;
    }
    try {
      const { canvas: base, nativeSize } = await blobToCanvas(file, 1080);
      setAngle(slot);
      if (!label.trim()) {
        const clean = file.name.replace(/\.[^.]+$/, "").slice(0, 14);
        if (clean) setLabel(clean);
      }
      await runSegmentationOnSlot(slot, base, nativeSize);
    } catch {
      setError("图片读取失败，请换一张清晰的人像照片");
    }
  };

  const handleResegmentCurrent = async () => {
    if (!currentView || segmenting) return;
    pushUndo(angle, currentView.mask);
    await runSegmentationOnSlot(angle, currentView.base, currentView.nativeSize);
  };

  const handleRemoveSide = () => {
    setViews((prev) => [prev[0], null]);
    undoRef.current[1] = [];
    setAngle(0);
    setUndoDepth(undoRef.current[0].length);
  };

  const pushUndo = (slot: 0 | 1, mask: HTMLCanvasElement) => {
    const snap = mask.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, mask.width, mask.height);
    const stack = undoRef.current[slot];
    stack.push(snap);
    if (stack.length > 24) stack.shift();
    setUndoDepth(stack.length);
  };

  const handleUndo = () => {
    if (!currentView) return;
    const stack = undoRef.current[angle];
    const snap = stack.pop();
    if (!snap) return;
    currentView.mask.getContext("2d")!.putImageData(snap, 0, 0);
    setUndoDepth(stack.length);
    renderCanvas();
  };

  const handleClearMask = () => {
    if (!currentView) return;
    pushUndo(angle, currentView.mask);
    currentView.mask.getContext("2d")!.clearRect(0, 0, currentView.mask.width, currentView.mask.height);
    renderCanvas();
  };

  const strokeLine = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    if (!currentView) return;
    const mctx = currentView.mask.getContext("2d")!;
    const r = Math.max(4, (brushSize * currentView.mask.width) / 600);
    mctx.save();
    mctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
    mctx.lineCap = "round";
    mctx.lineJoin = "round";
    mctx.lineWidth = r * 2;
    mctx.strokeStyle = "rgba(0,0,0,1)";
    mctx.fillStyle = "rgba(0,0,0,1)";
    mctx.beginPath();
    mctx.moveTo(from.x, from.y);
    mctx.lineTo(to.x, to.y);
    mctx.stroke();
    mctx.beginPath();
    mctx.arc(to.x, to.y, r, 0, Math.PI * 2);
    mctx.fill();
    mctx.restore();
    renderCanvas();
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const el = canvasRef.current!;
    const rect = el.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * el.width,
      y: ((e.clientY - rect.top) / rect.height) * el.height,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!currentView || segmenting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pushUndo(angle, currentView.mask);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPtRef.current = pt;
    strokeLine(pt, pt);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const pt = getCanvasPoint(e);
    strokeLine(lastPtRef.current, pt);
    lastPtRef.current = pt;
  };

  const onPointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  // Single-photo mode: only front photo is required; side view is optional!
  const ready = Boolean(views[0]) && !segmenting;

  if (!open) return null;

  return (
    <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label={editingStyle ? "调整发区" : "上传照片添加发型"}>
      <div className="hs-modal hs-mask-modal">
        <div className="hs-modal-head">
          <h2>{editingStyle ? `调整发区 · ${editingStyle.label}` : "路线 1｜上传照片 · 本地 AI 抠发丝"}</h2>
          <button type="button" className="hs-icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="hs-mask-top">
          <label className="hs-field">
            <span>造型名称</span>
            <input
              type="text"
              value={label}
              maxLength={16}
              placeholder="例如：原长白T / 露耳短发"
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <div className="hs-upload-pair">
            <label className={`hs-upload-pill${views[0] ? " is-ready" : ""}`}>
              <Upload size={14} />
              <span>{views[0] ? "更换正面照" : "选正面照（必选）"}</span>
              <input type="file" accept="image/*" hidden onChange={(e) => void handleFile(0, e.target.files?.[0] ?? null)} />
            </label>
            <label className={`hs-upload-pill${views[1] ? " is-ready" : ""}`}>
              <Upload size={14} />
              <span>{views[1] ? "更换斜侧照" : "选斜侧照（可选）"}</span>
              <input type="file" accept="image/*" hidden onChange={(e) => void handleFile(1, e.target.files?.[0] ?? null)} />
            </label>
            {views[1] && (
              <button type="button" className="hs-chip-btn hs-btn-danger" onClick={handleRemoveSide} title="移除斜侧照，改为单图模式">
                移除斜侧
              </button>
            )}
          </div>
        </div>

        {error && <p className="hs-error-note">{error}</p>}
        {segmentNote && (
          <div className="hs-status-banner">
            {segmenting ? <Loader2 size={14} className="hs-spin" /> : <Sparkles size={14} />}
            <span>{segmentNote}</span>
          </div>
        )}

        <div className="hs-mask-toolbar">
          <div className="hs-seg">
            <button type="button" aria-pressed={angle === 0} onClick={() => { setAngle(0); setUndoDepth(undoRef.current[0].length); }}>
              正面 {views[0] ? "✓" : ""}
            </button>
            <button type="button" aria-pressed={angle === 1} onClick={() => { setAngle(1); setUndoDepth(undoRef.current[1].length); }}>
              斜侧 {views[1] ? "✓" : "（可选）"}
            </button>
          </div>
          <div className="hs-seg">
            <button type="button" aria-pressed={tool === "paint"} onClick={() => setTool("paint")}>
              <Paintbrush size={14} />补涂发区
            </button>
            <button type="button" aria-pressed={tool === "erase"} onClick={() => setTool("erase")}>
              <Eraser size={14} />擦除误选
            </button>
          </div>
          <label className="hs-brush-slider">
            <span>笔刷</span>
            <input type="range" min={8} max={64} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} />
          </label>
          <div className="hs-toolbar-actions">
            <button
              type="button"
              className="hs-chip-btn"
              disabled={!currentView || segmenting}
              onClick={() => void handleResegmentCurrent()}
              title="重新执行本地 AI 发丝分割"
            >
              <Sparkles size={14} />
              <span>AI 重抠</span>
            </button>
            <button type="button" className="hs-chip-btn" onClick={() => setShowOverlay((v) => !v)} title="切换青色发区叠层">
              {showOverlay ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>{showOverlay ? "发区" : "原图"}</span>
            </button>
            <button type="button" className="hs-chip-btn" onClick={() => setZoomed((v) => !v)} title="缩放画布">
              {zoomed ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
              <span>{zoomed ? "1x" : "2x"}</span>
            </button>
            <button type="button" className="hs-chip-btn" disabled={undoDepth === 0} onClick={handleUndo}>
              <RotateCcw size={14} />撤销
            </button>
            <button type="button" className="hs-chip-btn" disabled={!currentView} onClick={handleClearMask}>
              <Trash2 size={14} />清空
            </button>
          </div>
        </div>

        <div className={`hs-mask-canvas-wrap${zoomed ? " is-zoomed" : ""}`}>
          {currentView ? (
            <canvas
              ref={canvasRef}
              className="hs-mask-canvas"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            />
          ) : (
            <div className="hs-mask-empty">
              <p>
                {angle === 0
                  ? "选择 1 张清晰的正面人像照即可直接试色（支持单图模式）。上传后将自动在浏览器本地运行免费 AI 发丝分割。"
                  : "斜侧照为可选项。如果你想同时看挂耳染、内层染和鬓角层次，可以再补一张 45° 斜侧照。"}
              </p>
            </div>
          )}
        </div>

        <div className="hs-modal-foot">
          <small>青色区域为着色范围，所有照片与 AI 抠图均在当前浏览器本地执行，绝不上传服务器。</small>
          <div className="hs-modal-foot-btns">
            <button type="button" className="hs-btn" onClick={onClose}>取消</button>
            <button
              type="button"
              className="hs-btn hs-btn-primary"
              disabled={!ready}
              onClick={() => {
                if (!views[0]) return;
                onConfirm({
                  id: editingStyle?.id ?? `local-${Date.now()}`,
                  label: label.trim() || "自定义发型",
                  views: [views[0], views[1]],
                  isEdit: Boolean(editingStyle),
                });
              }}
            >
              {editingStyle ? "保存发区修改" : views[1] ? "双视角加入工作台" : "单图加入工作台"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
