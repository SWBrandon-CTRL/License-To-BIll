import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Type, Upload, Check, Trash2 } from 'lucide-react';
import type { SignatureMethod } from '../../shared/types';
import {
  buildCanvasFont,
  buildPreviewFont,
  computeFittedFontSizePx,
  CURSIVE_SIGNATURE_STYLES,
  DEFAULT_SIGNATURE_PLACEHOLDER,
  ensureSignatureFontLoaded,
  resolveSignaturePreviewText,
  syncTypedSignatureText,
} from './signatureStyles';

interface SignaturePadProps {
  initialDataUrl: string | null;
  initialMethod: SignatureMethod | null;
  defaultSignerName: string;
  onSaveSignature: (dataUrl: string | null, method: SignatureMethod | null) => void;
}

const MAX_UPLOAD_SIGNATURE_BYTES = 10 * 1024 * 1024; // 10 MiB
const ALLOWED_UPLOAD_MIME_TYPES = new Set(['image/png', 'image/jpeg']);

export const SignaturePad: React.FC<SignaturePadProps> = ({
  initialDataUrl,
  initialMethod,
  defaultSignerName,
  onSaveSignature,
}) => {
  const [tab, setTab] = useState<SignatureMethod>(initialMethod ?? 'draw');
  const [typedText, setTypedText] = useState(() => defaultSignerName.trim());
  const [typedStyleIdx, setTypedStyleIdx] = useState(0);
  const [applyingTyped, setApplyingTyped] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const prevDefaultSignerNameRef = useRef(defaultSignerName.trim());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync typed signature text when practitioner fullName updates unless manually edited
  useEffect(() => {
    const prevDefault = prevDefaultSignerNameRef.current;
    const nextDefault = defaultSignerName.trim();
    if (prevDefault === nextDefault) return;
    prevDefaultSignerNameRef.current = nextDefault;
    setTypedText((current) => syncTypedSignatureText(current, prevDefault, nextDefault));
  }, [defaultSignerName]);

  // Warm bundled cursive fonts when entering the Type tab so preview cards render immediately
  useEffect(() => {
    if (tab !== 'type') return;
    const sample = resolveSignaturePreviewText(typedText);
    for (const style of CURSIVE_SIGNATURE_STYLES) {
      void ensureSignatureFontLoaded(document.fonts, style, sample);
    }
  }, [tab]);

  // Initialize high-DPI drawing canvas
  useEffect(() => {
    if (tab !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.max(window.devicePixelRatio || 1, 2);
    const width = 520;
    const height = 150;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#14171C';
    setHasDrawn(false);
  }, [tab]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = 520 / rect.width;
    const scaleY = 150 / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#14171C';
      ctx.fill();
    }
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current || !lastPointRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 520, 150);
    setHasDrawn(false);
  };

  const applyDrawnSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) return;
    const dataUrl = canvas.toDataURL('image/png');
    onSaveSignature(dataUrl, 'draw');
  };

  const applyTypedSignature = async () => {
    const clean = typedText.trim();
    if (!clean || applyingTyped) return;
    const style = CURSIVE_SIGNATURE_STYLES[typedStyleIdx] ?? CURSIVE_SIGNATURE_STYLES[0];
    setApplyingTyped(true);
    try {
      await ensureSignatureFontLoaded(document.fonts, style, clean);

      const off = document.createElement('canvas');
      off.width = 960;
      off.height = 220;
      const ctx = off.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, off.width, off.height);
      const horizontalPadding = 28;
      const maxTextWidth = off.width - horizontalPadding * 2;

      ctx.font = buildCanvasFont(style);
      const measured = ctx.measureText(clean).width;
      const fittedSizePx = computeFittedFontSizePx(style.canvasSizePx, measured, maxTextWidth);
      ctx.font = buildCanvasFont(style, fittedSizePx);
      ctx.fillStyle = '#14171C';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(clean, horizontalPadding, 114);
      onSaveSignature(off.toDataURL('image/png'), 'type');
    } finally {
      setApplyingTyped(false);
    }
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);

    if (!ALLOWED_UPLOAD_MIME_TYPES.has(file.type.toLowerCase())) {
      setUploadError('Please choose a PNG or JPEG image file.');
      return;
    }
    if (file.size > MAX_UPLOAD_SIGNATURE_BYTES) {
      setUploadError('Signature image must be 10 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      setUploadError('Unable to read the selected image file.');
    };
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => {
        setUploadError('Selected file could not be decoded as a PNG or JPEG image.');
      };
      img.onload = () => {
        const maxW = 720;
        const maxH = 220;
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        onSaveSignature(off.toDataURL('image/png'), 'upload');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      {/* Current saved signature preview on Formal Stationery paper */}
      <div className="rounded-lg border border-silver/20 bg-obsidian-recessed p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-silver">
            Active PDF Signature Preview
          </span>
          {initialDataUrl && (
            <button
              type="button"
              onClick={() => onSaveSignature(null, null)}
              className="btn-ghost text-danger hover:text-danger-hover"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove Saved Signature
            </button>
          )}
        </div>

        <div className="rounded-md bg-[#FAF9F6] border border-silver/25 px-6 py-4 flex flex-col justify-end min-h-[96px]">
          {initialDataUrl ? (
            <>
              <img
                src={initialDataUrl}
                alt="Saved practitioner signature"
                className="max-h-14 max-w-[260px] object-contain object-left"
              />
              <div className="mt-1.5 border-t border-[#14171C]/60 w-64 pt-1 text-[11px] text-[#4B5563]">
                {defaultSignerName.trim() || 'Practitioner'} &bull; Stamped onto exported PDFs
              </div>
            </>
          ) : (
            <div className="text-xs text-[#6E7781] italic">
              No saved signature yet. Draw, type, or upload your signature below—or leave blank to
              sign printed PDFs by hand.
            </div>
          )}
        </div>
      </div>

      {/* Mode tabs */}
      <div className="inline-flex rounded-lg bg-obsidian-recessed p-1 border border-silver/20">
        <button
          type="button"
          onClick={() => setTab('draw')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
            tab === 'draw' ? 'bg-gold text-gold-ink font-semibold' : 'text-silver hover:text-ivory'
          }`}
        >
          <PenTool className="w-3.5 h-3.5" />
          Draw
        </button>
        <button
          type="button"
          onClick={() => setTab('type')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
            tab === 'type' ? 'bg-gold text-gold-ink font-semibold' : 'text-silver hover:text-ivory'
          }`}
        >
          <Type className="w-3.5 h-3.5" />
          Type
        </button>
        <button
          type="button"
          onClick={() => setTab('upload')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
            tab === 'upload'
              ? 'bg-gold text-gold-ink font-semibold'
              : 'text-silver hover:text-ivory'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          Upload Image
        </button>
      </div>

      {tab === 'draw' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-silver/25 bg-[#FAF9F6] overflow-hidden relative">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-[150px] cursor-crosshair touch-none block"
            />
            <div className="pointer-events-none absolute inset-x-8 bottom-7 border-b border-dashed border-[#14171C]/25" />
            {!hasDrawn && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[#6E7781]">
                Sign here with your mouse, trackpad, or stylus
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={applyDrawnSignature}
              disabled={!hasDrawn}
              className="btn-gold"
            >
              <Check className="w-4 h-4" />
              Use Drawn Signature
            </button>
            <button type="button" onClick={clearCanvas} className="btn-silver">
              <Eraser className="w-4 h-4" />
              Clear Pad
            </button>
          </div>
        </div>
      )}

      {tab === 'type' && (
        <div className="space-y-3">
          <div>
            <label className="tuxedo-label">Signature Text</label>
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={DEFAULT_SIGNATURE_PLACEHOLDER}
              className="tuxedo-input max-w-md"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {CURSIVE_SIGNATURE_STYLES.map((style, idx) => (
              <button
                key={style.id}
                type="button"
                onClick={() => setTypedStyleIdx(idx)}
                className={`rounded-lg border p-4 text-left transition ${
                  typedStyleIdx === idx
                    ? 'border-gold bg-[#FAF9F6] ring-2 ring-gold/40'
                    : 'border-silver/25 bg-[#F2F0EB] hover:border-gold/60'
                }`}
              >
                <div className="text-[11px] font-semibold tracking-wide text-[#5A626B] mb-2">
                  {style.label}
                </div>
                <div className="min-h-[54px] flex items-center">
                  <span
                    className="block w-full truncate text-[#14171C] py-1.5 leading-[1.35]"
                    style={{ font: buildPreviewFont(style) }}
                  >
                    {resolveSignaturePreviewText(typedText)}
                  </span>
                </div>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void applyTypedSignature()}
            disabled={!typedText.trim() || applyingTyped}
            className="btn-gold"
          >
            <Check className="w-4 h-4" />
            {applyingTyped ? 'Applying Signature…' : 'Use Typed Signature'}
          </button>
        </div>
      )}

      {tab === 'upload' && (
        <div className="space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg"
            onChange={handleUploadFile}
            className="hidden"
          />
          <div className="rounded-lg border border-dashed border-silver/35 bg-obsidian-recessed p-6 text-center">
            <Upload className="w-6 h-6 text-gold-text mx-auto mb-2" />
            <p className="text-sm text-ivory font-medium">
              Upload a transparent PNG or clean JPG of your signature
            </p>
            <p className="text-xs text-silver-muted mt-1 mb-4">
              Automatically sized for crisp stamping on your Formal Stationery PDF
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-gold"
            >
              Choose Signature Image
            </button>
            {uploadError && (
              <p className="mt-3 text-xs text-danger font-medium">{uploadError}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
