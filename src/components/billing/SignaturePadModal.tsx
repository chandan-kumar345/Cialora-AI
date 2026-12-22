"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Eraser,
  PenTool,
  RotateCcw,
  ShieldCheck,
  Stamp,
  Type,
  Upload,
  X,
} from "lucide-react";
import { BusinessSeal } from "@/components/billing/BusinessSeal";

export interface SignaturePayload {
  signatureDataUrl: string;
  signatoryName: string;
  signatoryTitle: string;
  inkColor: string;
  sealEnabled: boolean;
  sealText: string;
  saveAsDefault: boolean;
}

const INK_PRESETS = [
  { hex: "#1d4ed8", label: "Signature Blue" },
  { hex: "#1e3a8a", label: "Blueprint Navy" },
  { hex: "#0f172a", label: "Executive Ink" },
  { hex: "#5b21b6", label: "Royal Violet" },
];

const TYPE_STYLES = [
  {
    id: "italic",
    label: "Classic Script",
    font: 'italic 600 66px "Georgia", "Times New Roman", serif',
  },
  {
    id: "cursive",
    label: "Fluid Hand",
    font: 'italic 500 72px "Segoe Script", "Brush Script MT", "Apple Chancery", cursive',
  },
  {
    id: "editorial",
    label: "Executive Serif",
    font: 'italic 700 58px "Palatino Linotype", "Book Antiqua", "Georgia", serif',
  },
] as const;

type Stroke = Array<{ x: number; y: number; t: number }>;

const CANVAS_W = 600;
const CANVAS_H = 190;

function trimAndExportCanvas(src: HTMLCanvasElement): string {
  const ctx = src.getContext("2d");
  if (!ctx) return src.toDataURL("image/png");
  const { width, height } = src;
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (d[(y * width + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return "";
  const pad = 14;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + pad * 2);
  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const octx = out.getContext("2d");
  if (!octx) return src.toDataURL("image/png");
  octx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toDataURL("image/png");
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  if (h.length !== 6) return [29, 78, 216];
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

export function SignaturePadModal({
  open,
  mode = "owner",
  businessName = "Your Business",
  initialSignatureDataUrl = "",
  initialName = "",
  initialTitle = "Authorized Signatory",
  initialInkColor = "#1d4ed8",
  initialSealEnabled = false,
  initialSealText = "",
  saving = false,
  onClose,
  onSave,
}: {
  open: boolean;
  mode?: "owner" | "client";
  businessName?: string;
  initialSignatureDataUrl?: string | null;
  initialName?: string | null;
  initialTitle?: string | null;
  initialInkColor?: string | null;
  initialSealEnabled?: boolean;
  initialSealText?: string | null;
  saving?: boolean;
  onClose: () => void;
  onSave: (payload: SignaturePayload) => void | Promise<void>;
}) {
  const [tab, setTab] = useState<"draw" | "type" | "upload">("draw");
  const [inkColor, setInkColor] = useState(initialInkColor || "#1d4ed8");
  const [name, setName] = useState(initialName || "");
  const [title, setTitle] = useState(initialTitle || "Authorized Signatory");
  const [typedText, setTypedText] = useState(initialName || "");
  const [typeStyle, setTypeStyle] = useState<(typeof TYPE_STYLES)[number]["id"]>("italic");
  const [sealEnabled, setSealEnabled] = useState(Boolean(initialSealEnabled));
  const [sealText, setSealText] = useState(initialSealText || businessName || "");
  const [saveAsDefault, setSaveAsDefault] = useState(true);
  const [uploadedPreview, setUploadedPreview] = useState<string>("");
  const [tintUpload, setTintUpload] = useState(true);
  const [rawUploadSrc, setRawUploadSrc] = useState<string>("");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const activeStrokeRef = useRef<Stroke>([]);

  useEffect(() => {
    if (!open) return;
    setInkColor(initialInkColor || "#1d4ed8");
    setName(initialName || "");
    setTitle(initialTitle || "Authorized Signatory");
    setTypedText(initialName || "");
    setSealEnabled(Boolean(initialSealEnabled));
    setSealText(initialSealText || businessName || "");
    setSaveAsDefault(true);
    setStrokes([]);
    setRawUploadSrc("");
    setUploadedPreview(initialSignatureDataUrl || "");
    setFormError(null);
    setTab("draw");
  }, [
    open,
    initialInkColor,
    initialName,
    initialTitle,
    initialSealEnabled,
    initialSealText,
    initialSignatureDataUrl,
    businessName,
  ]);

  const redrawStrokes = useCallback(
    (list: Stroke[], liveStroke?: Stroke) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.strokeStyle = inkColor;
      ctx.fillStyle = inkColor;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const all = liveStroke && liveStroke.length > 0 ? [...list, liveStroke] : list;
      for (const stroke of all) {
        if (stroke.length === 0) continue;
        if (stroke.length === 1) {
          ctx.beginPath();
          ctx.arc(stroke[0].x, stroke[0].y, 1.9, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        for (let i = 1; i < stroke.length; i++) {
          const prev = stroke[i - 1];
          const curr = stroke[i];
          const dt = Math.max(4, curr.t - prev.t);
          const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
          const speed = dist / dt;
          const width = Math.max(1.8, Math.min(4.0, 3.6 - speed * 1.15));
          ctx.lineWidth = width;
          ctx.beginPath();
          if (i === 1) {
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(curr.x, curr.y);
          } else {
            const p0 = stroke[i - 2];
            const mid1X = (p0.x + prev.x) / 2;
            const mid1Y = (p0.y + prev.y) / 2;
            const mid2X = (prev.x + curr.x) / 2;
            const mid2Y = (prev.y + curr.y) / 2;
            ctx.moveTo(mid1X, mid1Y);
            ctx.quadraticCurveTo(prev.x, prev.y, mid2X, mid2Y);
          }
          ctx.stroke();
        }
      }
    },
    [inkColor]
  );

  useEffect(() => {
    if (open && tab === "draw") {
      redrawStrokes(strokes);
    }
  }, [open, tab, strokes, inkColor, redrawStrokes]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, t: Date.now() };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
      t: Date.now(),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    activeStrokeRef.current = [pt];
    setFormError(null);
    redrawStrokes(strokes, activeStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    activeStrokeRef.current.push(pt);
    redrawStrokes(strokes, activeStrokeRef.current);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const finished = [...activeStrokeRef.current];
    activeStrokeRef.current = [];
    if (finished.length > 0) {
      setStrokes((prev) => [...prev, finished]);
    }
  };

  const renderTypedSignatureDataUrl = useCallback((): string => {
    const text = (typedText || name || "").trim();
    if (!text) return "";
    const style = TYPE_STYLES.find((s) => s.id === typeStyle) ?? TYPE_STYLES[0];
    const c = document.createElement("canvas");
    c.width = CANVAS_W;
    c.height = CANVAS_H;
    const ctx = c.getContext("2d");
    if (!ctx) return "";
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = inkColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let fontSize = style.id === "cursive" ? 72 : style.id === "italic" ? 66 : 58;
    const family = style.font.replace(/\d+px/, `${fontSize}px`);
    ctx.font = family;
    while (ctx.measureText(text).width > CANVAS_W - 56 && fontSize > 26) {
      fontSize -= 3;
      ctx.font = style.font.replace(/\d+px/, `${fontSize}px`);
    }
    ctx.save();
    ctx.translate(CANVAS_W / 2, CANVAS_H / 2 + 4);
    ctx.rotate(-0.03);
    ctx.fillText(text, 0, 0);
    // Subtle pen flourish underline
    const tw = Math.min(CANVAS_W - 90, ctx.measureText(text).width * 0.92);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.1;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(-tw / 2, fontSize * 0.42);
    ctx.quadraticCurveTo(0, fontSize * 0.56, tw / 2 + 10, fontSize * 0.34);
    ctx.stroke();
    ctx.restore();
    return trimAndExportCanvas(c);
  }, [typedText, name, typeStyle, inkColor]);

  const processUpload = useCallback(
    (dataUrl: string, applyBlueprintTint: boolean, colorHex: string) => {
      const img = new Image();
      img.onload = () => {
        const maxW = 560;
        const maxH = 180;
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);

        if (applyBlueprintTint) {
          const [tr, tg, tb] = hexToRgb(colorHex);
          const pixels = ctx.getImageData(0, 0, w, h);
          const d = pixels.data;
          for (let i = 0; i < d.length; i += 4) {
            const a = d[i + 3];
            if (a < 20) continue;
            const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            // Strip near-white paper background
            if (lum > 218) {
              d[i + 3] = 0;
            } else {
              const strength = Math.min(1, Math.max(0.15, (230 - lum) / 170));
              d[i] = tr;
              d[i + 1] = tg;
              d[i + 2] = tb;
              d[i + 3] = Math.round(Math.min(255, a * strength * 1.15));
            }
          }
          ctx.putImageData(pixels, 0, 0);
        }

        const trimmed = trimAndExportCanvas(c);
        setUploadedPreview(trimmed || c.toDataURL("image/png"));
        setFormError(null);
      };
      img.onerror = () => setFormError("Could not read that image file.");
      img.src = dataUrl;
    },
    []
  );

  useEffect(() => {
    if (rawUploadSrc) {
      processUpload(rawUploadSrc, tintUpload, inkColor);
    }
  }, [rawUploadSrc, tintUpload, inkColor, processUpload]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setFormError("Please upload a PNG, JPG, or WebP image.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setFormError("Please choose an image under 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setRawUploadSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    setFormError(null);
    let dataUrl = "";
    if (tab === "draw") {
      if (strokes.length > 0 && canvasRef.current) {
        dataUrl = trimAndExportCanvas(canvasRef.current);
      } else if (mode === "owner" && initialSignatureDataUrl && !rawUploadSrc) {
        dataUrl = initialSignatureDataUrl;
      }
    } else if (tab === "type") {
      dataUrl = renderTypedSignatureDataUrl();
    } else if (tab === "upload") {
      dataUrl = uploadedPreview;
    }

    if (mode === "owner" && !dataUrl) {
      setFormError("Please draw, type, or upload your signature first.");
      return;
    }
    if (mode === "client" && !name.trim()) {
      setFormError("Please enter your full name to accept this quotation.");
      return;
    }

    await onSave({
      signatureDataUrl: dataUrl,
      signatoryName: name.trim() || typedText.trim() || businessName,
      signatoryTitle: title.trim() || "Authorized Signatory",
      inkColor,
      sealEnabled,
      sealText: sealText.trim() || businessName,
      saveAsDefault,
    });
  };

  if (!open) return null;

  const isClient = mode === "client";
  const activeTypeFont =
    TYPE_STYLES.find((s) => s.id === typeStyle)?.font ?? TYPE_STYLES[0].font;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isClient ? "Sign and Accept Quotation" : "Owner Digital Signature Blueprint"}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="flex max-h-[94vh] w-full max-w-xl flex-col overflow-hidden rounded-t-[26px] border border-white/80 bg-white shadow-[0_32px_90px_-24px_rgba(30,27,75,0.55)] sm:rounded-[26px]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-[#172554] via-[#1e3a8a] to-[#4c1d95] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15">
              <PenTool className="h-4.5 w-4.5 text-sky-100" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight">
                {isClient
                  ? "Sign & Accept Quotation"
                  : "Digital Signature Blueprint"}
              </h3>
              <p className="text-[11px] text-blue-100/90">
                {isClient
                  ? "Add your digital signature to confirm acceptance."
                  : "Signs in crisp blueprint ink and saves permanently on your owner profile."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="cursor-pointer rounded-full bg-white/10 p-1.5 text-white transition hover:bg-white/25"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Tabs + Ink Colors */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              {(
                [
                  { id: "draw", label: "Draw", icon: PenTool },
                  { id: "type", label: "Type", icon: Type },
                  { id: "upload", label: "Upload", icon: Upload },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setFormError(null);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                    tab === id
                      ? "bg-[#1d4ed8] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Ink
              </span>
              {INK_PRESETS.map((ink) => (
                <button
                  key={ink.hex}
                  type="button"
                  title={ink.label}
                  onClick={() => setInkColor(ink.hex)}
                  className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                    inkColor === ink.hex
                      ? "scale-110 border-slate-900 ring-2 ring-blue-200"
                      : "border-white shadow-sm hover:scale-105"
                  }`}
                  style={{ backgroundColor: ink.hex }}
                />
              ))}
            </div>
          </div>

          {/* Draw Pad */}
          {tab === "draw" && (
            <div className="space-y-2">
              <div
                className="relative overflow-hidden rounded-2xl border-2 border-dashed border-blue-200/90 bg-[#f8fbff]"
                style={{
                  backgroundImage:
                    "radial-gradient(circle, rgba(29,78,216,0.14) 1px, transparent 1px)",
                  backgroundSize: "14px 14px",
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={CANVAS_W}
                  height={CANVAS_H}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="block h-[168px] w-full cursor-crosshair touch-none sm:h-[185px]"
                />
                {/* Signature guide baseline */}
                <div className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-blue-300/70" />
                <span className="pointer-events-none absolute bottom-2.5 left-6 text-[9.5px] font-bold uppercase tracking-[0.14em] text-blue-400">
                  Sign above this line
                </span>
                {strokes.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="rounded-full bg-white/85 px-3 py-1 text-[11px] font-semibold text-blue-500 shadow-xs">
                      Draw with mouse, finger, or stylus
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">
                  {strokes.length > 0
                    ? `${strokes.length} stroke${strokes.length === 1 ? "" : "s"} captured`
                    : initialSignatureDataUrl && !isClient
                      ? "Draw to replace current saved signature"
                      : isClient
                        ? "Optional — or switch to Type tab"
                        : "Blank canvas"}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes((p) => p.slice(0, -1))}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" /> Undo
                  </button>
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes([])}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                  >
                    <Eraser className="h-3 w-3" /> Clear
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Type Pad */}
          {tab === "type" && (
            <div className="space-y-3">
              <input
                type="text"
                value={typedText}
                onChange={(e) => {
                  setTypedText(e.target.value);
                  if (!name.trim() || name === typedText) setName(e.target.value);
                }}
                placeholder="Type your full name (e.g., Chandan Kumar)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-100"
              />
              <div
                className="flex h-[126px] items-center justify-center rounded-2xl border-2 border-dashed border-blue-200 bg-[#f8fbff] px-4"
                style={{
                  backgroundImage:
                    "radial-gradient(circle, rgba(29,78,216,0.14) 1px, transparent 1px)",
                  backgroundSize: "14px 14px",
                }}
              >
                <span
                  className="max-w-full truncate border-b border-blue-300/60 px-4 pb-1"
                  style={{
                    font: activeTypeFont,
                    fontSize: "clamp(28px, 6vw, 48px)",
                    color: inkColor,
                  }}
                >
                  {typedText.trim() || "Your Signature"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {TYPE_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setTypeStyle(st.id)}
                    className={`cursor-pointer rounded-xl border px-2 py-2 text-center text-[10.5px] font-bold transition ${
                      typeStyle === st.id
                        ? "border-blue-500 bg-blue-50 text-blue-800"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Upload Pad */}
          {tab === "upload" && (
            <div className="space-y-3">
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-200 bg-[#f8fbff] p-5 text-center transition hover:border-blue-400">
                {uploadedPreview ? (
                  <img
                    src={uploadedPreview}
                    alt="Uploaded signature preview"
                    className="max-h-24 w-auto object-contain"
                  />
                ) : (
                  <>
                    <Upload className="h-6 w-6 text-blue-500" />
                    <span className="font-bold text-slate-800">
                      Upload PNG, JPG, or photo of your signature
                    </span>
                    <span className="text-[10.5px] text-slate-500">
                      White paper background is automatically removed into blueprint ink
                    </span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={tintUpload}
                  onChange={(e) => setTintUpload(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 accent-blue-600"
                />
                <span>Auto-clean white background &amp; render in selected ink color</span>
              </label>
            </div>
          )}

          {/* Metadata Fields */}
          <div className={`grid gap-2.5 ${isClient ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
            <label className="space-y-1">
              <span className="text-[10.5px] font-bold text-slate-600">
                {isClient ? "Full Name (Signing Party) *" : "Signatory Name"}
              </span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isClient ? "Your full name" : "e.g., Chandan Kumar"}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </label>
            {!isClient && (
              <label className="space-y-1">
                <span className="text-[10.5px] font-bold text-slate-600">
                  Designation / Title
                </span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Authorized Signatory"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                />
              </label>
            )}
          </div>

          {/* Owner-only Official Circular Business Seal & Save-as-Default Blueprint */}
          {!isClient && (
            <div className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50/45 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-[11.5px] font-bold text-[#1e3a8a]">
                  <input
                    type="checkbox"
                    checked={sealEnabled}
                    onChange={(e) => setSealEnabled(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-700"
                  />
                  <Stamp className="h-3.5 w-3.5" />
                  <span>Include Official Circular Business Seal</span>
                </label>
                {sealEnabled && (
                  <BusinessSeal
                    label={sealText || businessName}
                    color={inkColor}
                    size={54}
                    className="-rotate-6 shrink-0"
                  />
                )}
              </div>

              {sealEnabled && (
                <input
                  type="text"
                  value={sealText}
                  onChange={(e) => setSealText(e.target.value)}
                  placeholder="Business name inside circular seal"
                  className="w-full rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 outline-none focus:border-blue-500"
                />
              )}

              <label className="flex cursor-pointer items-start gap-2 border-t border-blue-200/60 pt-2.5 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={saveAsDefault}
                  onChange={(e) => setSaveAsDefault(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-blue-700"
                />
                <span>
                  <strong className="text-[#1e3a8a]">
                    Save as owner signature blueprint
                  </strong>{" "}
                  — automatically applies this royal-blue signature &amp; seal to all future
                  quotations &amp; invoices.
                </span>
              </label>
            </div>
          )}

          {isClient && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] text-emerald-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                By accepting, a timestamped digital blueprint copy with your confirmation will
                be saved permanently for both you and <strong>{businessName}</strong>.
              </span>
            </div>
          )}

          {formError && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
              {formError}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSubmit()}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white shadow-sm transition disabled:opacity-60 ${
              isClient
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-gradient-to-r from-[#1d4ed8] to-[#4c1d95] hover:brightness-110"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>
              {saving
                ? "Saving Blueprint..."
                : isClient
                  ? "Sign & Accept Quotation"
                  : "Save Signature Blueprint"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
