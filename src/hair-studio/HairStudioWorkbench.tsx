import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Columns2,
  Download,
  FolderDown,
  FolderUp,
  KeyRound,
  Layers,
  Lock,
  Paintbrush,
  Pipette,
  Plus,
  Redo2,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  X,
  ZoomIn,
} from "lucide-react";
import type {
  HairDyeState,
  HairMethod,
  HairPreprocessorAdapter,
  HairSavedPlan,
  HairStyleRuntime,
  HairViewRuntime,
} from "./types";
import {
  DEFAULT_DYE_STATE,
  GROWTH_TIMELINE_PRESETS,
  HAIR_COLOR_PRESETS,
  HAIR_METHODS,
  HAIR_METHOD_META,
  describeDyeState,
  hexToDyeTone,
  isLightHex,
  previewFadeHex,
  targetHex,
} from "./presets";
import { paintHair, prepareHair, type PreparedHair } from "./dye-engine";
import {
  downloadBlob,
  downloadCanvasPng,
  renderDesignSheet,
  renderGrowthTimelineSheet,
} from "./export-sheet";
import { loadVirtualDemoStyles } from "./demo-pack";
import { MaskEditorModal } from "./MaskEditorModal";
import { PromptWorkshopModal } from "./PromptWorkshopModal";
import { ByokModal } from "./ByokModal";
import {
  buildHairPackFromStyles,
  deletePlanFromDb,
  deleteStyleFromDb,
  hydrateHairPackEntry,
  loadAllStoredStyles,
  loadStoredPlans,
  savePlanToDb,
  saveStyleToDb,
  validateHairPack,
} from "./storage";
import "./hair-studio.css";

export interface HairStudioWorkbenchProps {
  /** Optional pluggable AI preprocessor adapter (disabled/null by default). */
  preprocessor?: HairPreprocessorAdapter | null;
}

const FADE_STEPS = [0, 0.33, 0.67, 1];

function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  c.getContext("2d")!.drawImage(src, 0, 0);
  return c;
}

function sameDye(a: HairDyeState, b: HairDyeState): boolean {
  return (Object.keys(DEFAULT_DYE_STATE) as (keyof HairDyeState)[]).every((k) => a[k] === b[k]);
}

function StyleThumb({ canvas }: { canvas: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.width = 68;
    el.height = 88;
    const ctx = el.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, el.width, el.height);
  }, [canvas]);
  return <canvas ref={ref} className="hs-style-thumb" aria-hidden="true" />;
}

export function HairStudioWorkbench({ preprocessor = null }: HairStudioWorkbenchProps) {
  const [loading, setLoading] = useState(true);
  const [styles, setStyles] = useState<HairStyleRuntime[]>([]);
  const [activeStyleId, setActiveStyleId] = useState<string | null>(null);
  const [activeModelGroup, setActiveModelGroup] = useState<string>("all");
  const [state, setState] = useState<HairDyeState>({ ...DEFAULT_DYE_STATE });
  const [undoStack, setUndoStack] = useState<HairDyeState[]>([]);
  const [redoStack, setRedoStack] = useState<HairDyeState[]>([]);
  const [viewMode, setViewMode] = useState<"pair" | "front" | "side">("pair");
  const [comparing, setComparing] = useState(false);
  const [splitPos, setSplitPos] = useState(50);
  const [tab, setTab] = useState<"palette" | "pattern" | "growth">("palette");
  const [plans, setPlans] = useState<HairSavedPlan[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  // Modals
  const [maskModalOpen, setMaskModalOpen] = useState(false);
  const [editingStyle, setEditingStyle] = useState<HairStyleRuntime | null>(null);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [byokOpen, setByokOpen] = useState(false);
  const [largeModal, setLargeModal] = useState<{ open: boolean; angle: 0 | 1; showOrig: boolean }>({
    open: false,
    angle: 0,
    showOrig: false,
  });
  const [plansOpen, setPlansOpen] = useState(false);
  const [selectedPlanIdx, setSelectedPlanIdx] = useState(0);
  const [plansAngle, setPlansAngle] = useState<0 | 1>(0);
  const [designModalTitle, setDesignModalTitle] = useState("TonyCard · 发型设计卡（理发师沟通图）");
  const [designFileName, setDesignFileName] = useState("TonyCard-发型设计卡.png");
  const [designCanvas, setDesignCanvas] = useState<HTMLCanvasElement | null>(null);

  const frontBaseRef = useRef<HTMLCanvasElement | null>(null);
  const sideBaseRef = useRef<HTMLCanvasElement | null>(null);
  const frontPaintRef = useRef<HTMLCanvasElement | null>(null);
  const sidePaintRef = useRef<HTMLCanvasElement | null>(null);
  const largePicRef = useRef<HTMLCanvasElement | null>(null);
  const planNowRef = useRef<HTMLCanvasElement | null>(null);
  const planThenRef = useRef<HTMLCanvasElement | null>(null);
  const designHostRef = useRef<HTMLDivElement | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);
  const preparedCacheRef = useRef<Map<HairViewRuntime, PreparedHair>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const dragBeforeRef = useRef<HairDyeState | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Load persisted styles from IndexedDB; if empty, auto-load built-in AI virtual model demo for 0-second tryout!
  useEffect(() => {
    let alive = true;
    Promise.all([loadAllStoredStyles(), loadStoredPlans()])
      .then(async ([loadedStyles, loadedPlans]) => {
        if (!alive) return;
        setPlans(loadedPlans);
        if (loadedStyles.length > 0) {
          setStyles(loadedStyles);
          setActiveStyleId(loadedStyles[0].id);
        } else {
          const demoStyles = await loadVirtualDemoStyles();
          if (!alive) return;
          setStyles(demoStyles);
          setActiveStyleId(demoStyles[0]?.id ?? null);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const modelGroups = useMemo(() => {
    const groups: string[] = [];
    for (const s of styles) {
      if (s.modelGroup && !groups.includes(s.modelGroup)) groups.push(s.modelGroup);
    }
    return groups;
  }, [styles]);

  const visibleStyles = useMemo(() => {
    if (activeModelGroup === "all" || modelGroups.length <= 1) return styles;
    const filtered = styles.filter((s) => s.modelGroup === activeModelGroup || !s.modelGroup);
    return filtered.length > 0 ? filtered : styles;
  }, [styles, activeModelGroup, modelGroups]);

  const activeStyle = useMemo(
    () => styles.find((s) => s.id === activeStyleId) ?? visibleStyles[0] ?? styles[0] ?? null,
    [styles, visibleStyles, activeStyleId],
  );

  const hasSideView = Boolean(activeStyle?.views[1]);
  const effectiveViewMode: "pair" | "front" | "side" = hasSideView ? viewMode : "front";

  // Reset side-only modals/modes when switching to a single-photo style
  useEffect(() => {
    if (!hasSideView && viewMode === "side") {
      setViewMode("front");
    }
    if (!hasSideView && plansAngle === 1) {
      setPlansAngle(0);
    }
  }, [hasSideView, viewMode, plansAngle]);

  const getPrepared = useCallback((v: HairViewRuntime): PreparedHair => {
    const map = preparedCacheRef.current;
    let hit = map.get(v);
    if (!hit) {
      if (map.size >= 24) {
        const firstKey = map.keys().next().value;
        if (firstKey) map.delete(firstKey);
      }
      hit = prepareHair(v.base, v.mask, v.geo);
      map.set(v, hit);
    }
    return hit;
  }, []);

  // Sync base canvases whenever active style changes
  useEffect(() => {
    if (!activeStyle) return;
    const bases = [frontBaseRef.current, sideBaseRef.current];
    for (let i = 0; i < 2; i++) {
      const dst = bases[i];
      const view = activeStyle.views[i];
      if (!dst || !view) continue;
      dst.width = view.base.width;
      dst.height = view.base.height;
      dst.getContext("2d")!.drawImage(view.base, 0, 0);
    }
  }, [activeStyle]);

  // Paint dyed hair canvases whenever style or dye state changes
  useEffect(() => {
    if (!activeStyle) return;
    const paints = [frontPaintRef.current, sidePaintRef.current];
    const raf = requestAnimationFrame(() => {
      for (let i = 0; i < 2; i++) {
        const dst = paints[i];
        const view = activeStyle.views[i];
        if (!dst || !view) continue;
        paintHair(getPrepared(view), dst, state);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [activeStyle, state, getPrepared]);

  // Paint large zoom modal
  useEffect(() => {
    if (!largeModal.open || !activeStyle || !largePicRef.current) return;
    const v = activeStyle.views[largeModal.angle] ?? activeStyle.views[0];
    const dst = largePicRef.current;
    if (largeModal.showOrig) {
      dst.width = v.base.width;
      dst.height = v.base.height;
      dst.getContext("2d")!.drawImage(v.base, 0, 0);
    } else {
      paintHair(getPrepared(v), dst, state);
    }
  }, [largeModal, activeStyle, state, getPrepared]);

  // Paint compare plans modal
  useEffect(() => {
    if (!plansOpen || !activeStyle || plans.length === 0) return;
    const chosen = plans[Math.min(selectedPlanIdx, plans.length - 1)];
    if (!chosen) return;
    const chosenStyle = styles.find((s) => s.id === chosen.styleId) ?? activeStyle;
    const activeView = activeStyle.views[plansAngle] ?? activeStyle.views[0];
    const chosenView = chosenStyle.views[plansAngle] ?? chosenStyle.views[0];
    if (planNowRef.current) {
      paintHair(getPrepared(activeView), planNowRef.current, state);
    }
    if (planThenRef.current) {
      paintHair(getPrepared(chosenView), planThenRef.current, chosen.state);
    }
  }, [plansOpen, activeStyle, plans, selectedPlanIdx, plansAngle, styles, state, getPrepared]);

  // Mount exported design sheet canvas
  useEffect(() => {
    const host = designHostRef.current;
    if (!host) return;
    host.replaceChildren();
    if (designCanvas) {
      designCanvas.style.width = "100%";
      designCanvas.style.height = "auto";
      designCanvas.style.borderRadius = "10px";
      host.appendChild(designCanvas);
    }
  }, [designCanvas]);

  const commitChange = useCallback((patch: Partial<HairDyeState>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      if (!sameDye(prev, next)) {
        setUndoStack((u) => [...u.slice(-59), prev]);
        setRedoStack([]);
      }
      return next;
    });
  }, []);

  const previewSlider = useCallback((patch: Partial<HairDyeState>) => {
    setState((prev) => {
      if (!dragBeforeRef.current) dragBeforeRef.current = prev;
      return { ...prev, ...patch };
    });
  }, []);

  const finishSlider = useCallback(() => {
    const before = dragBeforeRef.current;
    dragBeforeRef.current = null;
    if (!before) return;
    setState((cur) => {
      if (!sameDye(before, cur)) {
        setUndoStack((u) => [...u.slice(-59), before]);
        setRedoStack([]);
      }
      return cur;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (!u.length) return u;
      const prev = u[u.length - 1];
      setState((cur) => {
        setRedoStack((r) => [...r, cur]);
        return prev;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (!r.length) return r;
      const next = r[r.length - 1];
      setState((cur) => {
        setUndoStack((u) => [...u, cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  const handleImportPackFile = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateHairPack(JSON.parse(text));
      const baseTime = Date.now();
      const hydrated: HairStyleRuntime[] = [];
      for (let i = 0; i < parsed.styles.length; i++) {
        const st = await hydrateHairPackEntry(parsed.styles[i], baseTime, i);
        await saveStyleToDb(st);
        hydrated.push(st);
      }
      setStyles((prev) => {
        const cleanPrev = prev.filter((s) => s.source !== "demo");
        return [...cleanPrev, ...hydrated];
      });
      const defIdx = Math.max(0, Math.min(hydrated.length - 1, parsed.defaultStyleIndex ?? 0));
      setActiveStyleId(hydrated[defIdx]?.id ?? hydrated[0].id);
      showToast(`已导入 ${hydrated.length} 档造型并保存在本机浏览器`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "造型包解析失败");
    }
  };

  const handleExportPack = async () => {
    const realStyles = styles.filter((s) => s.source !== "demo");
    if (!realStyles.length) {
      showToast("先上传自己的造型后再导出造型包");
      return;
    }
    try {
      const bundle = await buildHairPackFromStyles(realStyles);
      const blob = new Blob([JSON.stringify(bundle)], { type: "application/json" });
      downloadBlob(blob, `TonyCard-造型包-${realStyles.length}档.hairpack.json`);
      showToast("已导出造型包，可在其他设备的 TonyCard 中直接导入");
    } catch {
      showToast("导出造型包失败，请重试");
    }
  };

  const handleSavePlan = async () => {
    if (!activeStyle) return;
    const plan: HairSavedPlan = {
      id: `plan-${Date.now()}`,
      styleId: activeStyle.id,
      styleLabel: activeStyle.label,
      state: { ...state },
      createdAt: Date.now(),
    };
    if (activeStyle.persisted) {
      try {
        await savePlanToDb(plan);
      } catch {
        /* Fallback to in-memory plan */
      }
    }
    setPlans((prev) => [plan, ...prev].slice(0, 60));
    setSelectedPlanIdx(0);
    showToast(activeStyle.persisted ? "方案已保存在本机浏览器" : "示例方案仅在当前会话内有效");
  };

  const handleDeletePlan = async (id: string) => {
    setPlans((prev) => prev.filter((p) => p.id !== id));
    try {
      await deletePlanFromDb(id);
    } catch {
      /* ignore */
    }
  };

  const handleDeleteActiveStyle = async () => {
    if (!activeStyle) return;
    if (activeStyle.persisted) {
      await deleteStyleFromDb(activeStyle.id);
    }
    preparedCacheRef.current.delete(activeStyle.views[0]);
    if (activeStyle.views[1]) preparedCacheRef.current.delete(activeStyle.views[1]);
    setStyles((prev) => {
      const rest = prev.filter((s) => s.id !== activeStyle.id);
      setActiveStyleId(rest[0]?.id ?? null);
      return rest;
    });
    showToast(`已移除造型「${activeStyle.label}」`);
  };

  const handleReloadDemo = async () => {
    const demoStyles = await loadVirtualDemoStyles();
    setStyles((prev) => {
      const nonDemo = prev.filter((s) => s.source !== "demo");
      return [...nonDemo, ...demoStyles];
    });
    setActiveStyleId(demoStyles[0]?.id ?? null);
    showToast("已载入内置 AI 虚拟模特示例");
  };

  const handleExportDesignSheet = () => {
    if (!activeStyle || !frontPaintRef.current) return;
    const d = describeDyeState(state);
    const hasSide = Boolean(activeStyle.views[1] && sidePaintRef.current);
    const sheet = renderDesignSheet({
      front: cloneCanvas(frontPaintRef.current),
      side: hasSide && sidePaintRef.current ? cloneCanvas(sidePaintRef.current) : null,
      baseFront: cloneCanvas(activeStyle.views[0].base),
      baseSide: activeStyle.views[1] ? cloneCanvas(activeStyle.views[1].base) : null,
      styleLabel: activeStyle.label,
      methodLabel: d.methodLabel,
      colorName: d.colorName,
      hex: d.hex,
      settings: state,
    });
    setDesignModalTitle("TonyCard · 发型设计卡（理发师沟通图）");
    setDesignFileName(`TonyCard-发型设计卡-${activeStyle.label}.png`);
    setDesignCanvas(sheet);
  };

  const handleExportGrowthTimeline = () => {
    if (!activeStyle) return;
    const d = describeDyeState(state);
    const prepared = getPrepared(activeStyle.views[0]);
    const stages = GROWTH_TIMELINE_PRESETS.map((preset) => {
      const c = document.createElement("canvas");
      paintHair(prepared, c, { ...state, fade: preset.fade, roots: preset.roots });
      return {
        label: preset.label,
        sublabel: preset.sublabel,
        fade: preset.fade,
        roots: preset.roots,
        canvas: c,
      };
    });
    const sheet = renderGrowthTimelineSheet({
      styleLabel: activeStyle.label,
      methodLabel: d.methodLabel,
      colorName: d.colorName,
      hex: d.hex,
      stages,
    });
    setDesignModalTitle("TonyCard · 染后褪色与黑根生长时间轴（4 阶段对比）");
    setDesignFileName(`TonyCard-生长褪色时间轴-${activeStyle.label}-${d.colorName}.png`);
    setDesignCanvas(sheet);
  };

  const handleByokStylesGenerated = async (generated: HairStyleRuntime[]) => {
    for (const st of generated) {
      try {
        await saveStyleToDb(st);
      } catch {
        st.persisted = false;
      }
    }
    setStyles((prev) => [...prev.filter((s) => s.source !== "demo"), ...generated]);
    if (generated[0]) setActiveStyleId(generated[0].id);
    showToast(`已用自带 API Key 生成并导入 ${generated.length} 档造型`);
  };

  const desc = useMemo(() => describeDyeState(state), [state]);
  const methodMeta = HAIR_METHOD_META[state.method] ?? HAIR_METHOD_META.full;
  const depthTrack = useMemo(
    () => `linear-gradient(to right,${[0.1, 0.3, 0.5, 0.7, 0.94].map((d) => targetHex({ ...state, depth: d })).join(",")})`,
    [state.hue, state.saturation],
  );
  const satTrack = useMemo(
    () => `linear-gradient(to right,${[0, 0.33, 0.67, 1].map((s) => targetHex({ ...state, saturation: s })).join(",")})`,
    [state.hue, state.depth],
  );
  const fadeTrack = useMemo(
    () => `linear-gradient(to right,${FADE_STEPS.map((f) => previewFadeHex(state, f, state.lift)).join(",")})`,
    [state.hue, state.depth, state.saturation, state.lift],
  );

  return (
    <div className="hs-root">
      <input
        ref={packInputRef}
        type="file"
        accept=".json,.hairpack.json,application/json"
        hidden
        onChange={(e) => {
          void handleImportPackFile(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />

      {/* Top Action Bar */}
      <div className="hs-toolbar">
        <div className="hs-toolbar-left">
          <span className="hs-badge">
            <Lock size={12} aria-hidden="true" />
            纯浏览器本地试色 · 照片不上传
          </span>
          <button type="button" className="hs-chip-btn hs-workshop-trigger" onClick={() => setWorkshopOpen(true)}>
            <Wand2 size={13} />AI 换发型提示词工坊（3 种玩法）
          </button>
          <button type="button" className="hs-chip-btn" onClick={() => setByokOpen(true)}>
            <KeyRound size={13} />自带 Key 生图
          </button>
        </div>
        <div className="hs-toolbar-right">
          <button type="button" className="hs-icon-btn" disabled={!undoStack.length} onClick={handleUndo} title="撤销" aria-label="撤销">
            <Undo2 size={16} />
          </button>
          <button type="button" className="hs-icon-btn" disabled={!redoStack.length} onClick={handleRedo} title="重做" aria-label="重做">
            <Redo2 size={16} />
          </button>
          <button
            type="button"
            className="hs-btn"
            onClick={() => {
              commitChange({ ...DEFAULT_DYE_STATE });
              setComparing(false);
              showToast("已恢复默认月光银试色");
            }}
          >
            <RotateCcw size={14} />重置
          </button>
          <button type="button" className="hs-btn" disabled={!activeStyle} onClick={() => setPlansOpen(true)}>
            <Layers size={14} />方案
            {plans.length > 0 && <span className="hs-count-pill">{plans.length}</span>}
          </button>
          <button type="button" className="hs-btn" disabled={!activeStyle} onClick={handleExportGrowthTimeline}>
            <Sparkles size={14} />生长褪色对比图
          </button>
          <button type="button" className="hs-btn hs-btn-primary" disabled={!activeStyle} onClick={handleExportDesignSheet}>
            <Download size={14} />导出 Tony 设计卡
          </button>
        </div>
      </div>

      {loading ? (
        <div className="hs-empty-card">
          <p>正在载入 TonyCard 本地发型试色工作台与内置示例…</p>
        </div>
      ) : !activeStyle ? (
        <section className="hs-empty-card" aria-label="发型试色空状态引导">
          <h2>开始本地发型试色与设计卡制作</h2>
          <p>
            支持白/银色系与全色轮调色、8 种染法、独立褪色与新生黑根模拟。所有照片和发区均保留在你当前设备的浏览器本地，绝不上传服务器。
          </p>
          <div className="hs-empty-actions">
            <button
              type="button"
              className="hs-btn hs-btn-primary"
              onClick={() => {
                setEditingStyle(null);
                setMaskModalOpen(true);
              }}
            >
              <Upload size={15} />上传照片（单图即可试色）
            </button>
            <button type="button" className="hs-btn" onClick={() => setWorkshopOpen(true)}>
              <Wand2 size={15} />AI 换发型提示词工坊
            </button>
            <button type="button" className="hs-btn" onClick={() => packInputRef.current?.click()}>
              <FolderUp size={15} />导入造型包
            </button>
            <button type="button" className="hs-btn" onClick={() => void handleReloadDemo()}>
              <Sparkles size={15} />载入 AI 虚拟模特示例
            </button>
          </div>
        </section>
      ) : (
        <div className="hs-layout">
          {/* Left: Stage + Style Shelf + 3-Route Guide */}
          <div className="hs-studio-col">
            <div className="hs-stagebar">
              <div className="hs-current">
                <strong>{activeStyle.label}</strong>
                <span>{desc.methodLabel} · {desc.colorName}</span>
                {activeStyle.source === "demo" && (
                  <span className="hs-demo-pill">AI 虚拟模特示例</span>
                )}
              </div>
              <div className="hs-stagebar-actions">
                {hasSideView ? (
                  <div className="hs-seg" role="group" aria-label="视角切换">
                    <button type="button" aria-pressed={viewMode === "pair"} onClick={() => setViewMode("pair")} title="双视角">
                      <Columns2 size={14} />双视角
                    </button>
                    <button type="button" aria-pressed={viewMode === "front"} onClick={() => setViewMode("front")}>正面</button>
                    <button type="button" aria-pressed={viewMode === "side"} onClick={() => setViewMode("side")}>斜侧</button>
                  </div>
                ) : (
                  <span className="hs-badge">单图模式（可在「调整发区」补斜侧照）</span>
                )}
                <button
                  type="button"
                  className="hs-chip-btn"
                  aria-pressed={comparing}
                  onClick={() => {
                    setComparing((c) => !c);
                    setSplitPos(50);
                  }}
                >
                  {comparing ? "退出对照" : "原色对照"}
                </button>
              </div>
            </div>

            <div
              className={`hs-stage${comparing ? " is-comparing" : ""}`}
              data-view={effectiveViewMode}
              style={{ "--split": `${splitPos}%` } as React.CSSProperties}
            >
              {(["front", "side"] as const).map((sideKey, idx) => {
                const v = activeStyle.views[idx];
                if (!v) return null;
                const ratio = v.base.width / v.base.height;
                return (
                  <article
                    key={sideKey}
                    className={`hs-frame hs-frame-${sideKey}`}
                    style={{ "--ratio": ratio } as React.CSSProperties}
                  >
                    <div className="hs-picture">
                      <canvas ref={idx === 0 ? frontPaintRef : sidePaintRef} className="hs-paint" />
                      <canvas ref={idx === 0 ? frontBaseRef : sideBaseRef} className="hs-base" />
                      <div className="hs-split-line" aria-hidden="true" />
                      <input
                        className="hs-wipe"
                        type="range"
                        min={0}
                        max={100}
                        value={splitPos}
                        aria-label={idx === 0 ? "正面原色对照滑杆" : "斜侧原色对照滑杆"}
                        onChange={(e) => setSplitPos(Number(e.target.value))}
                      />
                    </div>
                    <span className="hs-angle-tag">{idx === 0 ? "正面" : "斜侧"}</span>
                    <button
                      type="button"
                      className="hs-zoom-btn"
                      aria-label={idx === 0 ? "放大正面" : "放大斜侧"}
                      onClick={() => setLargeModal({ open: true, angle: idx as 0 | 1, showOrig: false })}
                    >
                      <ZoomIn size={16} />
                    </button>
                  </article>
                );
              })}
            </div>

            {/* Saved / Demo Style Shelf */}
            <div className="hs-library">
              {modelGroups.length > 1 && (
                <div className="hs-model-tabs" role="group" aria-label="切换示例模特风格">
                  <button
                    type="button"
                    className="hs-chip-btn"
                    aria-pressed={activeModelGroup === "all"}
                    onClick={() => setActiveModelGroup("all")}
                  >
                    全部示例（{styles.length} 款）
                  </button>
                  {modelGroups.map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      className="hs-chip-btn"
                      aria-pressed={activeModelGroup === grp}
                      onClick={() => {
                        setActiveModelGroup(grp);
                        const firstInGroup = styles.find((s) => s.modelGroup === grp);
                        if (firstInGroup) setActiveStyleId(firstInGroup.id);
                      }}
                    >
                      {grp}
                    </button>
                  ))}
                </div>
              )}
              <div className="hs-styles-row" role="group" aria-label="选择发型档位">
                {visibleStyles.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className="hs-style-btn"
                    aria-pressed={st.id === activeStyle.id}
                    onClick={() => setActiveStyleId(st.id)}
                  >
                    <StyleThumb canvas={st.views[0].base} />
                    <span>{st.label}</span>
                  </button>
                ))}
              </div>
              <div className="hs-library-actions">
                <button
                  type="button"
                  className="hs-chip-btn"
                  onClick={() => {
                    setEditingStyle(activeStyle);
                    setMaskModalOpen(true);
                  }}
                >
                  <Paintbrush size={13} />调整发区
                </button>
                <button
                  type="button"
                  className="hs-chip-btn hs-btn-primary"
                  onClick={() => {
                    setEditingStyle(null);
                    setMaskModalOpen(true);
                  }}
                >
                  <Plus size={13} />上传我的照片
                </button>
                <button type="button" className="hs-chip-btn" onClick={() => setWorkshopOpen(true)}>
                  <Wand2 size={13} />AI 换发型提示词
                </button>
                <button type="button" className="hs-chip-btn" onClick={() => packInputRef.current?.click()}>
                  <FolderUp size={13} />导入造型包
                </button>
                <button type="button" className="hs-chip-btn" onClick={() => void handleExportPack()}>
                  <FolderDown size={13} />导出造型包
                </button>
                <button type="button" className="hs-chip-btn hs-btn-danger" onClick={() => void handleDeleteActiveStyle()}>
                  <Trash2 size={13} />移除当前
                </button>
              </div>
            </div>

            {/* Honest 3-Route Explanation Card */}
            <div className="hs-pipeline-card">
              <div>
                <strong>怎么换成你自己的多档发型？</strong>
                {preprocessor
                  ? ` 当前已接入外部预处理器 ${preprocessor.label}。`
                  : " ① 直接点「上传我的照片」单图本地免费 AI 抠发丝试色；② 点「AI 换发型提示词」用作者同款模板在 Gemini / ChatGPT 网页版生成白 T + 多档剪发图后拖回来对比；③ 极客也可在「自带 Key 生图」里填自己的 API Key 一键生图（作者不提供或代付任何 API）。"}
              </div>
            </div>
          </div>

          {/* Right: Dye Control Panel */}
          <aside className="hs-panel" aria-label="调色与染法控制面板">
            <div className="hs-pick-head">
              <label
                className="hs-color-picker"
                style={{ background: desc.hex, color: isLightHex(desc.hex) ? "#1d1d1f" : "#ffffff" }}
                title="自定义目标发色"
              >
                <input
                  type="color"
                  value={desc.hex}
                  aria-label="自定义目标发色"
                  onChange={(e) => commitChange(hexToDyeTone(e.target.value, state.hue))}
                />
                <Pipette size={18} />
              </label>
              <div className="hs-color-lines">
                <strong>{desc.colorName}</strong>
                <code>{desc.hex.toUpperCase()}</code>
              </div>
              <button type="button" className="hs-chip-btn" onClick={() => void handleSavePlan()}>
                <Plus size={13} />存方案
              </button>
            </div>

            <div className="hs-tabs" role="tablist" aria-label="调整项目">
              <button type="button" role="tab" aria-selected={tab === "palette"} onClick={() => setTab("palette")}>调色</button>
              <button type="button" role="tab" aria-selected={tab === "pattern"} onClick={() => setTab("pattern")}>染法</button>
              <button type="button" role="tab" aria-selected={tab === "growth"} onClick={() => setTab("growth")}>褪色与发根</button>
            </div>

            {tab === "palette" && (
              <div>
                <p className="hs-swatch-group-label">
                  <span>首排：白/银/浅冷精选</span>
                  <span>21 色</span>
                </p>
                <div className="hs-swatches" role="group" aria-label="发色预设">
                  {HAIR_COLOR_PRESETS.map((p) => {
                    const active = p.hex === desc.hex;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        className="hs-swatch"
                        style={{ background: p.hex }}
                        title={p.name}
                        aria-label={p.name}
                        aria-pressed={active}
                        onClick={() => commitChange({ ...p.patch })}
                      >
                        {active && <Check size={15} color={p.light ? "#1d1d1f" : "#ffffff"} strokeWidth={2.6} />}
                      </button>
                    );
                  })}
                </div>

                <div className="hs-controls">
                  <div className="hs-slider">
                    <div className="hs-slider-head">
                      <label htmlFor="hs-hue">色相</label>
                      <output htmlFor="hs-hue">{Math.round(state.hue)}°</output>
                    </div>
                    <input
                      id="hs-hue"
                      type="range"
                      min={0}
                      max={360}
                      value={Math.round(state.hue)}
                      style={{
                        "--track":
                          "linear-gradient(to right,#cb5c57,#de965b,#e6cd64,#85ba6c,#61af8e,#56acb8,#5e88ce,#7867cb,#ae60b1,#c55989,#cb5c57)",
                      } as React.CSSProperties}
                      onChange={(e) => previewSlider({ hue: Number(e.target.value) })}
                      onPointerUp={finishSlider}
                      onKeyUp={finishSlider}
                    />
                  </div>

                  <div className="hs-slider">
                    <div className="hs-slider-head">
                      <label htmlFor="hs-depth">明度</label>
                      <output htmlFor="hs-depth">{Math.round(state.depth * 100)}%</output>
                    </div>
                    <input
                      id="hs-depth"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(state.depth * 100)}
                      style={{ "--track": depthTrack } as React.CSSProperties}
                      onChange={(e) => previewSlider({ depth: Number(e.target.value) / 100 })}
                      onPointerUp={finishSlider}
                      onKeyUp={finishSlider}
                    />
                  </div>

                  <div className="hs-slider">
                    <div className="hs-slider-head">
                      <label htmlFor="hs-sat">饱和度</label>
                      <output htmlFor="hs-sat">{Math.round(state.saturation * 100)}%</output>
                    </div>
                    <input
                      id="hs-sat"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(state.saturation * 100)}
                      style={{ "--track": satTrack } as React.CSSProperties}
                      onChange={(e) => previewSlider({ saturation: Number(e.target.value) / 100 })}
                      onPointerUp={finishSlider}
                      onKeyUp={finishSlider}
                    />
                  </div>

                  <div className="hs-slider">
                    <div className="hs-slider-head">
                      <label htmlFor="hs-int">浓度</label>
                      <output htmlFor="hs-int">{Math.round(state.intensity * 100)}%</output>
                    </div>
                    <input
                      id="hs-int"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(state.intensity * 100)}
                      style={{ "--track": `linear-gradient(to right,#39332f,${desc.hex})` } as React.CSSProperties}
                      onChange={(e) => previewSlider({ intensity: Number(e.target.value) / 100 })}
                      onPointerUp={finishSlider}
                      onKeyUp={finishSlider}
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === "pattern" && (
              <div>
                <div className="hs-methods" role="group" aria-label="染法选择">
                  {HAIR_METHODS.map((m: HairMethod) => (
                    <button
                      key={m}
                      type="button"
                      className="hs-method-btn"
                      aria-pressed={state.method === m}
                      onClick={() => commitChange({ method: m })}
                    >
                      <span>{HAIR_METHOD_META[m].label}</span>
                    </button>
                  ))}
                </div>
                <p className="hs-note">{methodMeta.note}</p>

                <div className="hs-controls">
                  {methodMeta.posLabel && (
                    <div className="hs-slider">
                      <div className="hs-slider-head">
                        <label htmlFor="hs-pos">{methodMeta.posLabel}</label>
                        <output htmlFor="hs-pos">{Math.round(state.position * 100)}%</output>
                      </div>
                      <input
                        id="hs-pos"
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(state.position * 100)}
                        onChange={(e) => previewSlider({ position: Number(e.target.value) / 100 })}
                        onPointerUp={finishSlider}
                        onKeyUp={finishSlider}
                      />
                    </div>
                  )}

                  {methodMeta.rangeLabel && (
                    <div className="hs-slider">
                      <div className="hs-slider-head">
                        <label htmlFor="hs-range">{methodMeta.rangeLabel}</label>
                        <output htmlFor="hs-range">{Math.round(state.range * 100)}%</output>
                      </div>
                      <input
                        id="hs-range"
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(state.range * 100)}
                        onChange={(e) => previewSlider({ range: Number(e.target.value) / 100 })}
                        onPointerUp={finishSlider}
                        onKeyUp={finishSlider}
                      />
                    </div>
                  )}

                  <div className="hs-slider">
                    <div className="hs-slider-head">
                      <label htmlFor="hs-lift">提浅</label>
                      <output htmlFor="hs-lift">{Math.round(state.lift * 100)}%</output>
                    </div>
                    <input
                      id="hs-lift"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(state.lift * 100)}
                      style={{
                        "--track": `linear-gradient(to right,${previewFadeHex(state, 0, 0)},${previewFadeHex(state, 0, 1)})`,
                      } as React.CSSProperties}
                      onChange={(e) => previewSlider({ lift: Number(e.target.value) / 100 })}
                      onPointerUp={finishSlider}
                      onKeyUp={finishSlider}
                    />
                  </div>

                  {state.method === "streaks" && (
                    <button
                      type="button"
                      className="hs-btn"
                      onClick={() => commitChange({ seed: ((state.seed | 0) + 1) >>> 0 })}
                    >
                      <Shuffle size={14} />换一组挑染发束
                    </button>
                  )}
                </div>
              </div>
            )}

            {tab === "growth" && (
              <div>
                <p className="hs-swatch-group-label">
                  <span>染后生长时间轴（一键模拟褪色 + 长黑根）</span>
                  <span>4 阶段</span>
                </p>
                <div className="hs-timeline-grid" role="group" aria-label="染后生长时间轴">
                  {GROWTH_TIMELINE_PRESETS.map((tp) => {
                    const active =
                      Math.abs(state.fade - tp.fade) < 0.03 && Math.abs(state.roots - tp.roots) < 0.03;
                    return (
                      <button
                        key={tp.id}
                        type="button"
                        className="hs-timeline-btn"
                        aria-pressed={active}
                        onClick={() => commitChange({ fade: tp.fade, roots: tp.roots })}
                      >
                        <strong>{tp.label}</strong>
                        <span>{tp.sublabel}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="hs-fade-steps" role="group" aria-label="褪色快选">
                  {FADE_STEPS.map((f) => {
                    const bg = previewFadeHex(state, f, state.lift);
                    const light = isLightHex(bg);
                    return (
                      <button
                        key={f}
                        type="button"
                        className="hs-fade-step"
                        style={{ background: bg, color: light ? "#1d1d1f" : "#ffffff" }}
                        aria-pressed={Math.round(state.fade * 100) === Math.round(f * 100)}
                        onClick={() => commitChange({ fade: f })}
                      >
                        {Math.round(f * 100)}%
                      </button>
                    );
                  })}
                </div>

                <div className="hs-controls">
                  <div className="hs-slider">
                    <div className="hs-slider-head">
                      <label htmlFor="hs-fade">褪色</label>
                      <output htmlFor="hs-fade">{Math.round(state.fade * 100)}%</output>
                    </div>
                    <input
                      id="hs-fade"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(state.fade * 100)}
                      style={{ "--track": fadeTrack } as React.CSSProperties}
                      onChange={(e) => previewSlider({ fade: Number(e.target.value) / 100 })}
                      onPointerUp={finishSlider}
                      onKeyUp={finishSlider}
                    />
                  </div>

                  <div className="hs-slider">
                    <div className="hs-slider-head">
                      <label htmlFor="hs-roots">新生黑根</label>
                      <output htmlFor="hs-roots">{Math.round(state.roots * 100)}%</output>
                    </div>
                    <input
                      id="hs-roots"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(state.roots * 100)}
                      style={{ "--track": `linear-gradient(to right,${desc.hex},#211e1c)` } as React.CSSProperties}
                      onChange={(e) => previewSlider({ roots: Number(e.target.value) / 100 })}
                      onPointerUp={finishSlider}
                      onKeyUp={finishSlider}
                    />
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="hs-btn"
                      disabled={state.fade === 0 && state.roots === 0}
                      onClick={() => commitChange({ fade: 0, roots: 0 })}
                    >
                      <RotateCcw size={14} />还原刚染效果
                    </button>
                    <button
                      type="button"
                      className="hs-btn hs-btn-primary"
                      onClick={handleExportGrowthTimeline}
                    >
                      <Download size={14} />导出 4 格时间轴图
                    </button>
                  </div>
                </div>
                <p className="hs-note" style={{ marginTop: 12 }}>
                  褪色与新生黑根可分别独立调整。冷银/白金色褪色会逐渐露出暖底，实际变化因发质与漂浅次数而异。
                </p>
              </div>
            )}

            <div className="hs-summary">
              <button type="button" onClick={() => setTab("pattern")}>
                <span>染法</span>
                <strong>{desc.methodLabel}</strong>
              </button>
              <button type="button" onClick={() => setTab("growth")}>
                <span>褪色</span>
                <strong>{Math.round(state.fade * 100)}%</strong>
              </button>
              <button type="button" onClick={() => setTab("growth")}>
                <span>黑根</span>
                <strong>{Math.round(state.roots * 100)}%</strong>
              </button>
            </div>
            <p className="hs-foot">试色与提浅仅作视觉示意，实际发色以理发师发丝测试为准。</p>
          </aside>
        </div>
      )}

      {/* Route 1: Mask Editor / Local Photo Upload Modal */}
      <MaskEditorModal
        open={maskModalOpen}
        editingStyle={editingStyle}
        onClose={() => setMaskModalOpen(false)}
        onConfirm={async ({ id, label, views, isEdit }) => {
          const isDemoEdit = Boolean(editingStyle && editingStyle.source === "demo");
          const updated: HairStyleRuntime = {
            id: isDemoEdit ? `local-${Date.now()}` : id,
            label,
            views,
            persisted: true,
            source: editingStyle?.source === "pack" ? "pack" : editingStyle?.source === "byok" ? "byok" : "local",
            createdAt: editingStyle?.createdAt && !isDemoEdit ? editingStyle.createdAt : Date.now(),
          };
          if (editingStyle) {
            preparedCacheRef.current.delete(editingStyle.views[0]);
            if (editingStyle.views[1]) preparedCacheRef.current.delete(editingStyle.views[1]);
          }
          try {
            await saveStyleToDb(updated);
          } catch {
            updated.persisted = false;
          }
          setStyles((prev) => {
            if (isEdit && !isDemoEdit) return prev.map((s) => (s.id === id ? updated : s));
            return [...prev.filter((s) => s.source !== "demo"), updated];
          });
          setActiveStyleId(updated.id);
          setMaskModalOpen(false);
          showToast(isEdit ? "已更新发区并保存到本机" : `已加入造型「${label}」并保存到本机`);
        }}
      />

      {/* Route 2: Prompt Workshop Modal */}
      <PromptWorkshopModal
        open={workshopOpen}
        onClose={() => setWorkshopOpen(false)}
        onOpenUpload={() => {
          setEditingStyle(null);
          setMaskModalOpen(true);
        }}
        onOpenByok={() => setByokOpen(true)}
      />

      {/* Route 3: Optional BYOK Modal */}
      <ByokModal
        open={byokOpen}
        onClose={() => setByokOpen(false)}
        onStylesGenerated={handleByokStylesGenerated}
      />

      {/* Large Zoom Modal */}
      {largeModal.open && activeStyle && (
        <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label="放大查看">
          <div className="hs-modal">
            <div className="hs-modal-head">
              <div className="hs-seg">
                <button type="button" aria-pressed={largeModal.angle === 0} onClick={() => setLargeModal((m) => ({ ...m, angle: 0 }))}>正面</button>
                {hasSideView && (
                  <button type="button" aria-pressed={largeModal.angle === 1} onClick={() => setLargeModal((m) => ({ ...m, angle: 1 }))}>斜侧</button>
                )}
              </div>
              <button
                type="button"
                className="hs-chip-btn"
                aria-pressed={largeModal.showOrig}
                onClick={() => setLargeModal((m) => ({ ...m, showOrig: !m.showOrig }))}
              >
                {largeModal.showOrig ? "看试色" : "看原色"}
              </button>
              <button type="button" className="hs-icon-btn" onClick={() => setLargeModal((m) => ({ ...m, open: false }))} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            <canvas ref={largePicRef} className="hs-large-pic" />
            <div className="hs-modal-foot">
              <small>
                {largeModal.showOrig ? "原色" : "试色"} ·{" "}
                {(activeStyle.views[largeModal.angle] ?? activeStyle.views[0]).base.width} ×{" "}
                {(activeStyle.views[largeModal.angle] ?? activeStyle.views[0]).base.height} PNG
              </small>
              <button
                type="button"
                className="hs-btn hs-btn-primary"
                onClick={() => {
                  if (!largePicRef.current) return;
                  const tag = largeModal.showOrig ? "原色" : "试色";
                  const ang = largeModal.angle === 0 ? "正面" : "斜侧";
                  void downloadCanvasPng(largePicRef.current, `TonyCard-${tag}-${activeStyle.label}-${ang}.png`);
                }}
              >
                <Download size={14} />保存单张 PNG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Saved Plans Compare Modal */}
      {plansOpen && activeStyle && (
        <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label="方案对比">
          <div className="hs-modal">
            <div className="hs-modal-head">
              <h2>已存方案对比</h2>
              <button type="button" className="hs-icon-btn" onClick={() => setPlansOpen(false)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            {plans.length === 0 ? (
              <div className="hs-mask-empty">
                <p>还没有保存的试色方案，先保存当前调色再换一种对比。</p>
                <button type="button" className="hs-btn hs-btn-primary" onClick={() => void handleSavePlan()}>
                  保存当前方案
                </button>
              </div>
            ) : (
              <>
                <div className="hs-modal-foot">
                  <div className="hs-seg">
                    <button type="button" aria-pressed={plansAngle === 0} onClick={() => setPlansAngle(0)}>正面</button>
                    {hasSideView && (
                      <button type="button" aria-pressed={plansAngle === 1} onClick={() => setPlansAngle(1)}>斜侧</button>
                    )}
                  </div>
                  <small>仅在本设备浏览器保存方案参数</small>
                </div>
                <div className="hs-compare-grid">
                  <div className="hs-compare-card">
                    <canvas ref={planNowRef} />
                    <strong>当前 · {desc.colorName}</strong>
                    <small>
                      {activeStyle.label} · {desc.methodLabel} · 褪色 {Math.round(state.fade * 100)}% · 黑根{" "}
                      {Math.round(state.roots * 100)}%
                    </small>
                  </div>
                  <div className="hs-compare-card">
                    <canvas ref={planThenRef} />
                    {(() => {
                      const chosen = plans[Math.min(selectedPlanIdx, plans.length - 1)];
                      const cd = describeDyeState(chosen.state);
                      return (
                        <>
                          <strong>方案 {selectedPlanIdx + 1} · {cd.colorName}</strong>
                          <small>
                            {chosen.styleLabel} · {cd.methodLabel} · 褪色 {Math.round(chosen.state.fade * 100)}% · 黑根{" "}
                            {Math.round(chosen.state.roots * 100)}%
                          </small>
                        </>
                      );
                    })()}
                  </div>
                </div>
                <div className="hs-plan-chips">
                  {plans.map((p, idx) => {
                    const pd = describeDyeState(p.state);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="hs-plan-chip"
                        aria-pressed={idx === selectedPlanIdx}
                        onClick={() => setSelectedPlanIdx(idx)}
                      >
                        <span className="hs-plan-dot" style={{ background: pd.hex }} />
                        <span>{idx + 1} {p.styleLabel}·{pd.colorName}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="hs-modal-foot">
                  <button
                    type="button"
                    className="hs-btn hs-btn-danger"
                    onClick={() => {
                      const chosen = plans[Math.min(selectedPlanIdx, plans.length - 1)];
                      if (chosen) void handleDeletePlan(chosen.id);
                      setSelectedPlanIdx((i) => Math.max(0, i - 1));
                    }}
                  >
                    <Trash2 size={14} />移除方案
                  </button>
                  <button
                    type="button"
                    className="hs-btn hs-btn-primary"
                    onClick={() => {
                      const chosen = plans[Math.min(selectedPlanIdx, plans.length - 1)];
                      if (!chosen) return;
                      if (styles.some((s) => s.id === chosen.styleId)) setActiveStyleId(chosen.styleId);
                      commitChange({ ...chosen.state });
                      setPlansOpen(false);
                    }}
                  >
                    使用所选方案
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Design Sheet / Timeline Card Export Modal */}
      {designCanvas && (
        <div className="hs-modal-backdrop" role="dialog" aria-modal="true" aria-label={designModalTitle}>
          <div className="hs-modal">
            <div className="hs-modal-head">
              <h2>{designModalTitle}</h2>
              <button type="button" className="hs-icon-btn" onClick={() => setDesignCanvas(null)} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            <div ref={designHostRef} />
            <div className="hs-modal-foot">
              <small>仅在当前浏览器本地生成，含照片文件请妥善保管</small>
              <button
                type="button"
                className="hs-btn hs-btn-primary"
                onClick={() => void downloadCanvasPng(designCanvas, designFileName)}
              >
                <Download size={14} />保存高清 PNG
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="hs-toast" role="status">{toast}</div>}
    </div>
  );
}
