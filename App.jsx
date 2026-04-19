import { useEffect, useRef, useState } from "react";

const BG_OPTIONS = [
  {
    id: "jp-classic",
    label: "日式經典",
    desc: "藍白漸層",
    render: (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, "#aecde0");
      gradient.addColorStop(0.5, "#d6eaf5");
      gradient.addColorStop(1, "#f0f8ff");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "jp-blue",
    label: "證件藍底",
    desc: "純藍底色",
    render: (ctx, w, h) => {
      ctx.fillStyle = "#7db9d4";
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "jp-white",
    label: "簡潔白底",
    desc: "純白背景",
    render: (ctx, w, h) => {
      ctx.fillStyle = "#f8f9fb";
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "jp-meme",
    label: "炫彩藍底",
    desc: "放射漸層",
    render: (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w);
      gradient.addColorStop(0, "#00c6ff");
      gradient.addColorStop(0.5, "#1e90ff");
      gradient.addColorStop(1, "#0038b8");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },
  },
];

const OUTPUT_SIZE = 600;
const PROCESS_MAX_SIZE = 960;

const fontStyle = `
  @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;700;900&family=Noto+Serif+TC:wght@600;700&display=swap');
`;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function loadImageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("圖片載入失敗，請重新選擇檔案。"));
    image.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("圖片輸出失敗，請再試一次。"));
          return;
        }
        resolve(blob);
      },
      type,
      quality,
    );
  });
}

function colorDistance(data, offset, background) {
  const dr = data[offset] - background.r;
  const dg = data[offset + 1] - background.g;
  const db = data[offset + 2] - background.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function estimateBackgroundProfile(data, width, height) {
  const patch = clamp(Math.round(Math.min(width, height) * 0.08), 8, 36);
  const step = clamp(Math.round(patch / 4), 1, 6);
  const samples = [];

  function addRegion(startX, startY, endX, endY) {
    for (let y = startY; y < endY; y += step) {
      for (let x = startX; x < endX; x += step) {
        const offset = (y * width + x) * 4;
        samples.push([data[offset], data[offset + 1], data[offset + 2]]);
      }
    }
  }

  addRegion(0, 0, patch, patch);
  addRegion(width - patch, 0, width, patch);
  addRegion(0, height - patch, patch, height);
  addRegion(width - patch, height - patch, width, height);

  const edgeStep = clamp(Math.round(Math.min(width, height) * 0.04), 8, 24);
  for (let x = 0; x < width; x += edgeStep) {
    const top = x * 4;
    const bottom = ((height - 1) * width + x) * 4;
    samples.push([data[top], data[top + 1], data[top + 2]]);
    samples.push([data[bottom], data[bottom + 1], data[bottom + 2]]);
  }
  for (let y = 0; y < height; y += edgeStep) {
    const left = (y * width) * 4;
    const right = (y * width + (width - 1)) * 4;
    samples.push([data[left], data[left + 1], data[left + 2]]);
    samples.push([data[right], data[right + 1], data[right + 2]]);
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const [r, g, b] of samples) {
    sumR += r;
    sumG += g;
    sumB += b;
  }

  const count = samples.length || 1;
  const avgR = sumR / count;
  const avgG = sumG / count;
  const avgB = sumB / count;

  let variance = 0;
  for (const [r, g, b] of samples) {
    const dr = r - avgR;
    const dg = g - avgG;
    const db = b - avgB;
    variance += dr * dr + dg * dg + db * db;
  }

  const stdDev = Math.sqrt(variance / count);

  return {
    r: avgR,
    g: avgG,
    b: avgB,
    hardThreshold: clamp(stdDev * 1.5 + 18, 18, 42),
    softThreshold: clamp(stdDev * 2.4 + 30, 28, 68),
  };
}

function blurAlphaMask(source, width, height, passes = 2) {
  let current = source;

  for (let pass = 0; pass < passes; pass += 1) {
    const horizontal = new Uint8ClampedArray(source.length);
    const vertical = new Uint8ClampedArray(source.length);

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let sum = 0;
        let samples = 0;
        for (let offset = -1; offset <= 1; offset += 1) {
          const sampleX = x + offset;
          if (sampleX < 0 || sampleX >= width) {
            continue;
          }
          sum += current[y * width + sampleX];
          samples += 1;
        }
        horizontal[y * width + x] = Math.round(sum / samples);
      }
    }

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let sum = 0;
        let samples = 0;
        for (let offset = -1; offset <= 1; offset += 1) {
          const sampleY = y + offset;
          if (sampleY < 0 || sampleY >= height) {
            continue;
          }
          sum += horizontal[sampleY * width + x];
          samples += 1;
        }
        vertical[y * width + x] = Math.round(sum / samples);
      }
    }

    current = vertical;
  }

  return current;
}

async function removeBackgroundWithAlgorithm(file, onProgress) {
  onProgress(8, "正在載入圖片...");

  const objectUrl = URL.createObjectURL(file);

  try {
    const image = await loadImageFromUrl(objectUrl);
    const scale = Math.min(1, PROCESS_MAX_SIZE / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));

    await nextFrame();
    onProgress(20, "正在分析背景顏色...");

    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = width;
    sourceCanvas.height = height;

    const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    sourceCtx.drawImage(image, 0, 0, width, height);

    const sourceImage = sourceCtx.getImageData(0, 0, width, height);
    const profile = estimateBackgroundProfile(sourceImage.data, width, height);

    await nextFrame();
    onProgress(42, "正在分離主體與背景...");

    const total = width * height;
    const visited = new Uint8Array(total);
    const queue = new Uint32Array(total);
    let head = 0;
    let tail = 0;

    const pushPixel = (index) => {
      if (visited[index]) {
        return;
      }
      visited[index] = 1;
      queue[tail] = index;
      tail += 1;
    };

    const isBackgroundPixel = (index, threshold) => {
      const offset = index * 4;
      return colorDistance(sourceImage.data, offset, profile) <= threshold;
    };

    for (let x = 0; x < width; x += 1) {
      const topIndex = x;
      const bottomIndex = (height - 1) * width + x;
      if (isBackgroundPixel(topIndex, profile.hardThreshold)) {
        pushPixel(topIndex);
      }
      if (isBackgroundPixel(bottomIndex, profile.hardThreshold)) {
        pushPixel(bottomIndex);
      }
    }

    for (let y = 0; y < height; y += 1) {
      const leftIndex = y * width;
      const rightIndex = y * width + (width - 1);
      if (isBackgroundPixel(leftIndex, profile.hardThreshold)) {
        pushPixel(leftIndex);
      }
      if (isBackgroundPixel(rightIndex, profile.hardThreshold)) {
        pushPixel(rightIndex);
      }
    }

    while (head < tail) {
      const index = queue[head];
      head += 1;

      const x = index % width;
      const y = (index - x) / width;

      if (x > 0) {
        const next = index - 1;
        if (!visited[next] && isBackgroundPixel(next, profile.softThreshold)) {
          pushPixel(next);
        }
      }
      if (x < width - 1) {
        const next = index + 1;
        if (!visited[next] && isBackgroundPixel(next, profile.softThreshold)) {
          pushPixel(next);
        }
      }
      if (y > 0) {
        const next = index - width;
        if (!visited[next] && isBackgroundPixel(next, profile.softThreshold)) {
          pushPixel(next);
        }
      }
      if (y < height - 1) {
        const next = index + width;
        if (!visited[next] && isBackgroundPixel(next, profile.softThreshold)) {
          pushPixel(next);
        }
      }
    }

    await nextFrame();
    onProgress(66, "正在柔化邊緣...");

    const alphaMask = new Uint8ClampedArray(total);
    for (let index = 0; index < total; index += 1) {
      alphaMask[index] = visited[index] ? 0 : 255;
    }

    const softenedAlpha = blurAlphaMask(alphaMask, width, height, 2);

    const outputCanvas = document.createElement("canvas");
    outputCanvas.width = width;
    outputCanvas.height = height;

    const outputCtx = outputCanvas.getContext("2d");
    const outputImage = outputCtx.createImageData(width, height);

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;

    for (let index = 0; index < total; index += 1) {
      const offset = index * 4;
      const alpha = softenedAlpha[index] < 12 ? 0 : softenedAlpha[index];

      outputImage.data[offset] = sourceImage.data[offset];
      outputImage.data[offset + 1] = sourceImage.data[offset + 1];
      outputImage.data[offset + 2] = sourceImage.data[offset + 2];
      outputImage.data[offset + 3] = alpha;

      if (alpha > 20) {
        const x = index % width;
        const y = (index - x) / width;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }

    if (maxX < 0 || maxY < 0) {
      throw new Error("目前無法從這張圖片辨識出主體，建議換一張主體更明確的照片。");
    }

    outputCtx.putImageData(outputImage, 0, 0);

    await nextFrame();
    onProgress(82, "正在產生透明主體...");

    const blob = await canvasToBlob(outputCanvas, "image/png");

    return {
      blob,
      bounds: {
        x: minX,
        y: minY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
      },
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function composePortrait(transparentBlob, bgId, format, bounds) {
  const selectedBackground = BG_OPTIONS.find((item) => item.id === bgId) ?? BG_OPTIONS[0];
  const objectUrl = URL.createObjectURL(transparentBlob);

  try {
    const image = await loadImageFromUrl(objectUrl);
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;

    const ctx = canvas.getContext("2d");
    selectedBackground.render(ctx, OUTPUT_SIZE, OUTPUT_SIZE);

    const crop = bounds?.width && bounds?.height
      ? bounds
      : { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight };

    const targetHeight = OUTPUT_SIZE * 0.84;
    const scale = targetHeight / crop.height;
    const drawWidth = crop.width * scale;
    const drawHeight = crop.height * scale;
    const drawX = (OUTPUT_SIZE - drawWidth) / 2;
    const drawY = (OUTPUT_SIZE - drawHeight) / 2 + OUTPUT_SIZE * 0.035;

    ctx.drawImage(
      image,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      drawX,
      drawY,
      drawWidth,
      drawHeight,
    );

    return canvas.toDataURL(format === "png" ? "image/png" : "image/jpeg", 0.95);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function App() {
  const [phase, setPhase] = useState("upload");
  const [originalSrc, setOriginalSrc] = useState(null);
  const [resultSrc, setResultSrc] = useState(null);
  const [selectedBg, setSelectedBg] = useState("jp-classic");
  const [format, setFormat] = useState("jpg");
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState("等待上傳圖片");
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState(null);

  const fileInputRef = useRef(null);
  const originalBlobRef = useRef(null);
  const originalUrlRef = useRef(null);
  const cutoutBlobRef = useRef(null);
  const cutoutBoundsRef = useRef(null);

  useEffect(() => {
    return () => {
      if (originalUrlRef.current) {
        URL.revokeObjectURL(originalUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (phase !== "result" || !cutoutBlobRef.current) {
      return undefined;
    }

    let cancelled = false;

    (async () => {
      const nextResult = await composePortrait(
        cutoutBlobRef.current,
        selectedBg,
        format,
        cutoutBoundsRef.current,
      );

      if (!cancelled) {
        setResultSrc(nextResult);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [phase, selectedBg, format]);

  function updateProgress(nextProgress, message) {
    setProgress(nextProgress);
    setProgressMsg(message);
  }

  function clearProcessedState() {
    cutoutBlobRef.current = null;
    cutoutBoundsRef.current = null;
    setResultSrc(null);
  }

  function loadFile(file) {
    if (!file || !file.type.startsWith("image/")) {
      setError("請選擇圖片檔案。");
      return;
    }

    if (originalUrlRef.current) {
      URL.revokeObjectURL(originalUrlRef.current);
    }

    const objectUrl = URL.createObjectURL(file);
    originalUrlRef.current = objectUrl;
    originalBlobRef.current = file;

    clearProcessedState();
    setOriginalSrc(objectUrl);
    setError(null);
    setProgress(0);
    setProgressMsg("圖片已載入，可以開始自動去背。");
    setPhase("ready");
  }

  async function processImage() {
    if (!originalBlobRef.current) {
      return;
    }

    setError(null);
    setPhase("processing");
    updateProgress(4, "準備開始處理...");

    try {
      await nextFrame();

      const { blob, bounds } = await removeBackgroundWithAlgorithm(
        originalBlobRef.current,
        updateProgress,
      );

      cutoutBlobRef.current = blob;
      cutoutBoundsRef.current = bounds;

      updateProgress(92, "正在套用背景...");
      await nextFrame();

      const composedResult = await composePortrait(blob, selectedBg, format, bounds);

      setResultSrc(composedResult);
      updateProgress(100, "輸出完成");
      setPhase("result");
    } catch (processingError) {
      console.error(processingError);
      setError(`處理失敗：${processingError.message}`);
      setPhase("ready");
    }
  }

  function download() {
    if (!resultSrc) {
      return;
    }

    const link = document.createElement("a");
    link.href = resultSrc;
    link.download = `日式證件照_${Date.now()}.${format}`;
    link.click();
  }

  function reset() {
    if (originalUrlRef.current) {
      URL.revokeObjectURL(originalUrlRef.current);
      originalUrlRef.current = null;
    }

    originalBlobRef.current = null;
    clearProcessedState();

    setOriginalSrc(null);
    setError(null);
    setProgress(0);
    setProgressMsg("等待上傳圖片");
    setPhase("upload");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  const steps = [
    { id: "upload", number: 1, label: "放入照片", phases: ["upload", "ready"] },
    { id: "remove", number: 2, label: "自動去背", phases: ["processing"] },
    { id: "export", number: 3, label: "輸出成品", phases: ["result"] },
  ];

  return (
    <>
      <style>{fontStyle}</style>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          background: radial-gradient(circle at top, #12315c 0%, #0a1628 45%, #071120 100%);
        }

        button, input {
          font: inherit;
        }

        .root {
          min-height: 100vh;
          padding: 24px 16px 48px;
          display: flex;
          flex-direction: column;
          align-items: center;
          color: #e8f0fe;
          font-family: 'Noto Sans TC', sans-serif;
        }

        .header {
          text-align: center;
          margin-bottom: 28px;
        }

        .header-badge {
          display: inline-block;
          margin-bottom: 12px;
          padding: 6px 14px;
          border-radius: 999px;
          background: linear-gradient(135deg, #e53935, #c62828);
          color: #fff;
          font-size: 11px;
          font-weight: 900;
          letter-spacing: 2px;
        }

        .header h1 {
          font-family: 'Noto Serif TC', serif;
          font-size: clamp(28px, 5vw, 48px);
          line-height: 1.15;
          color: #fff;
        }

        .header h1 span {
          color: #64b5f6;
        }

        .header p {
          margin-top: 10px;
          color: #9cb5dc;
          font-size: 14px;
        }

        .card {
          width: 100%;
          max-width: 760px;
          background: rgba(12, 28, 52, 0.88);
          border: 1px solid #1f3d67;
          border-radius: 18px;
          padding: 28px;
          box-shadow: 0 24px 80px rgba(0, 0, 0, 0.28);
          backdrop-filter: blur(8px);
        }

        .steps {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 10px;
          margin-bottom: 26px;
        }

        .step-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .step {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #48688f;
          font-size: 13px;
          font-weight: 700;
        }

        .step.active {
          color: #64b5f6;
        }

        .step.done {
          color: #69c779;
        }

        .step-num {
          width: 24px;
          height: 24px;
          border: 2px solid currentColor;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
        }

        .step-sep {
          color: #355377;
          font-size: 11px;
        }

        .dropzone {
          border: 2px dashed #2d537f;
          border-radius: 14px;
          padding: 48px 24px;
          text-align: center;
          cursor: pointer;
          background: rgba(5, 15, 28, 0.65);
          transition: border-color 0.2s ease, transform 0.2s ease, background 0.2s ease;
        }

        .dropzone:hover,
        .dropzone.over {
          border-color: #64b5f6;
          background: rgba(13, 30, 53, 0.92);
          transform: translateY(-2px);
        }

        .dropzone-icon {
          font-size: 52px;
          margin-bottom: 12px;
        }

        .dropzone h2 {
          color: #d8e7ff;
          font-size: 20px;
          margin-bottom: 6px;
        }

        .dropzone p {
          color: #89a5cd;
          font-size: 14px;
        }

        .dropzone-btn {
          display: inline-block;
          margin-top: 18px;
          padding: 11px 22px;
          border: none;
          border-radius: 10px;
          background: linear-gradient(135deg, #1976d2, #0d47a1);
          color: #fff;
          font-weight: 800;
          cursor: pointer;
        }

        .preview-row {
          display: flex;
          flex-wrap: wrap;
          gap: 16px;
          margin-bottom: 24px;
        }

        .preview-box {
          flex: 1 1 260px;
        }

        .preview-label {
          margin-bottom: 8px;
          color: #7d9bc4;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 1.5px;
          text-transform: uppercase;
        }

        .preview-img {
          width: 100%;
          aspect-ratio: 1;
          object-fit: cover;
          border-radius: 12px;
          border: 1px solid #23466f;
          background: repeating-conic-gradient(#1a2a45 0% 25%, #0f1e35 0% 50%) 0 0 / 20px 20px;
        }

        .section-title {
          margin-bottom: 10px;
          color: #7d9bc4;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 1.5px;
          text-transform: uppercase;
        }

        .bg-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
          margin-bottom: 22px;
        }

        .bg-option {
          border: 2px solid transparent;
          border-radius: 12px;
          overflow: hidden;
          background: transparent;
          cursor: pointer;
          transition: border-color 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease;
          padding: 0;
        }

        .bg-option:hover {
          transform: translateY(-1px);
        }

        .bg-option.active {
          border-color: #64b5f6;
          box-shadow: 0 0 0 3px rgba(100, 181, 246, 0.25);
        }

        .bg-swatch {
          width: 100%;
          aspect-ratio: 1;
        }

        .bg-swatch.jp-classic {
          background: linear-gradient(180deg, #aecde0 0%, #d6eaf5 55%, #f0f8ff 100%);
        }

        .bg-swatch.jp-blue {
          background: #7db9d4;
        }

        .bg-swatch.jp-white {
          background: #f8f9fb;
          border-bottom: 1px solid #24466b;
        }

        .bg-swatch.jp-meme {
          background: radial-gradient(circle, #00c6ff, #0038b8);
        }

        .bg-name {
          padding: 8px 4px;
          text-align: center;
          color: #d3e4ff;
          font-size: 11px;
          line-height: 1.4;
        }

        .bg-desc {
          color: #6f8fb7;
          font-size: 10px;
        }

        .format-row {
          display: flex;
          gap: 10px;
          margin-bottom: 22px;
        }

        .fmt-btn {
          flex: 1;
          padding: 12px;
          border: 2px solid #23466f;
          border-radius: 10px;
          background: transparent;
          color: #9bb7dd;
          font-weight: 800;
          cursor: pointer;
          transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
        }

        .fmt-btn.active {
          border-color: #64b5f6;
          background: rgba(100, 181, 246, 0.12);
          color: #64b5f6;
        }

        .btn-primary,
        .btn-secondary,
        .btn-download {
          width: 100%;
          border: none;
          border-radius: 12px;
          cursor: pointer;
          transition: opacity 0.15s ease, transform 0.15s ease, border-color 0.15s ease;
        }

        .btn-primary,
        .btn-download {
          padding: 14px;
          color: #fff;
          font-size: 16px;
          font-weight: 900;
        }

        .btn-primary {
          background: linear-gradient(135deg, #e53935, #c62828);
        }

        .btn-download {
          margin-bottom: 10px;
          background: linear-gradient(135deg, #1976d2, #0d47a1);
        }

        .btn-secondary {
          padding: 12px;
          background: transparent;
          border: 2px solid #23466f;
          color: #64b5f6;
          font-weight: 800;
          margin-top: 10px;
        }

        .btn-primary:hover,
        .btn-secondary:hover,
        .btn-download:hover {
          opacity: 0.92;
          transform: translateY(-1px);
        }

        .progress-wrap {
          margin-top: 14px;
        }

        .progress-bar-bg {
          width: 100%;
          height: 9px;
          background: #0d1e35;
          border-radius: 999px;
          overflow: hidden;
          margin-bottom: 8px;
        }

        .progress-bar-fill {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #1976d2, #64b5f6);
          transition: width 0.3s ease;
        }

        .progress-text {
          display: flex;
          justify-content: space-between;
          color: #7f9bc3;
          font-size: 12px;
        }

        .processing-center {
          text-align: center;
          padding: 28px 0 12px;
        }

        .spinner {
          width: 58px;
          height: 58px;
          margin: 0 auto 16px;
          border: 4px solid #214165;
          border-top-color: #64b5f6;
          border-radius: 50%;
          animation: spin 0.85s linear infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .processing-center h3 {
          color: #d5e6ff;
          font-size: 17px;
          margin-bottom: 6px;
        }

        .processing-center p {
          color: #7f9bc3;
          font-size: 13px;
        }

        .error-box {
          margin-top: 14px;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid rgba(229, 57, 53, 0.35);
          background: rgba(229, 57, 53, 0.12);
          color: #ffb5b3;
          font-size: 13px;
        }

        .tip-box {
          margin-top: 16px;
          padding: 14px 16px;
          border-radius: 12px;
          background: rgba(16, 35, 63, 0.9);
          border: 1px solid #23466f;
          color: #9cb5dc;
          font-size: 13px;
          line-height: 1.7;
        }

        .result-badge {
          text-align: center;
          margin-bottom: 20px;
        }

        .result-badge h2 {
          font-family: 'Noto Serif TC', serif;
          font-size: 24px;
          color: #fff;
          margin-bottom: 6px;
        }

        .result-badge p {
          color: #8ea9d2;
          font-size: 14px;
        }

        .footer {
          margin-top: 16px;
          color: #4d6b92;
          font-size: 11px;
          text-align: center;
          letter-spacing: 1px;
        }

        @media (max-width: 700px) {
          .card {
            padding: 20px;
          }

          .bg-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
      `}</style>

      <div className="root">
        <div className="header">
          <div className="header-badge">JAPAN STYLE PHOTO MAKER</div>
          <h1>日式<span>證件照產生器</span></h1>
          <p>放入照片、自動去背、套用背景、下載輸出，一次完成。</p>
        </div>

        <div className="steps">
          {steps.map((step, index) => {
            const isDone =
              (step.number === 1 && ["processing", "result"].includes(phase)) ||
              (step.number === 2 && phase === "result");
            const isActive = step.phases.includes(phase);

            return (
              <div key={step.id} className="step-wrap">
                {index > 0 && <span className="step-sep">▶</span>}
                <span className={`step ${isDone ? "done" : isActive ? "active" : ""}`}>
                  <span className="step-num">{isDone ? "✓" : step.number}</span>
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>

        {(phase === "upload" || phase === "ready") && (
          <div className="card">
            {phase === "upload" && (
              <>
                <div
                  className={`dropzone ${dragOver ? "over" : ""}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragOver(false);
                    loadFile(event.dataTransfer.files[0]);
                  }}
                >
                  <div className="dropzone-icon">📸</div>
                  <h2>拖曳照片到這裡</h2>
                  <p>支援人物照、寵物照、玩偶照，只要是圖片都可以。</p>
                  <button type="button" className="dropzone-btn">
                    選擇圖片
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={(event) => loadFile(event.target.files[0])}
                />

                <div className="tip-box">
                  建議使用主體清楚、背景較單純的照片，自動去背效果會更穩定。
                </div>

                {error && <div className="error-box">⚠️ {error}</div>}
              </>
            )}

            {phase === "ready" && (
              <>
                <div className="preview-row">
                  <div className="preview-box">
                    <div className="preview-label">原始照片</div>
                    <img src={originalSrc} className="preview-img" alt="原始照片" />
                  </div>
                </div>

                <div className="section-title">選擇背景</div>
                <div className="bg-grid">
                  {BG_OPTIONS.map((background) => (
                    <button
                      key={background.id}
                      type="button"
                      className={`bg-option ${selectedBg === background.id ? "active" : ""}`}
                      onClick={() => setSelectedBg(background.id)}
                    >
                      <div className={`bg-swatch ${background.id}`} />
                      <div className="bg-name">
                        {background.label}
                        <div className="bg-desc">{background.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="section-title">輸出格式</div>
                <div className="format-row">
                  {["jpg", "png"].map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={`fmt-btn ${format === item ? "active" : ""}`}
                      onClick={() => setFormat(item)}
                    >
                      .{item.toUpperCase()}
                    </button>
                  ))}
                </div>

                <button type="button" className="btn-primary" onClick={processImage}>
                  開始自動去背並產生證件照
                </button>
                <button type="button" className="btn-secondary" onClick={reset}>
                  重新選圖
                </button>

                <div className="tip-box">
                  流程會依序執行：放圖 → 自動去背 → 套用背景 → 輸出圖片。
                </div>

                {error && <div className="error-box">⚠️ {error}</div>}
              </>
            )}
          </div>
        )}

        {phase === "processing" && (
          <div className="card">
            <div className="processing-center">
              <div className="spinner" />
              <h3>{progressMsg}</h3>
              <p>系統會自動去除背景並輸出成日式證件照風格。</p>
            </div>

            <div className="progress-wrap">
              <div className="progress-bar-bg">
                <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="progress-text">
                <span>處理進度</span>
                <span>{progress}%</span>
              </div>
            </div>
          </div>
        )}

        {phase === "result" && (
          <div className="card">
            <div className="result-badge">
              <h2>證件照已完成</h2>
              <p>你可以直接下載，也可以調整背景與輸出格式後再下載。</p>
            </div>

            <div className="preview-row">
              <div className="preview-box">
                <div className="preview-label">原始照片</div>
                <img src={originalSrc} className="preview-img" alt="原始照片" />
              </div>
              <div className="preview-box">
                <div className="preview-label">輸出結果</div>
                <img
                  src={resultSrc}
                  className="preview-img"
                  alt="輸出結果"
                  style={{ background: "none" }}
                />
              </div>
            </div>

            <div className="section-title">調整背景</div>
            <div className="bg-grid">
              {BG_OPTIONS.map((background) => (
                <button
                  key={background.id}
                  type="button"
                  className={`bg-option ${selectedBg === background.id ? "active" : ""}`}
                  onClick={() => setSelectedBg(background.id)}
                >
                  <div className={`bg-swatch ${background.id}`} />
                  <div className="bg-name">
                    {background.label}
                    <div className="bg-desc">{background.desc}</div>
                  </div>
                </button>
              ))}
            </div>

            <div className="section-title">輸出格式</div>
            <div className="format-row">
              {["jpg", "png"].map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`fmt-btn ${format === item ? "active" : ""}`}
                  onClick={() => setFormat(item)}
                >
                  .{item.toUpperCase()}
                </button>
              ))}
            </div>

            <button type="button" className="btn-download" onClick={download}>
              下載目前圖片
            </button>
            <button type="button" className="btn-secondary" onClick={reset}>
              再做一張
            </button>
          </div>
        )}

        <div className="footer">
          日式證件照產生器 · 自動去背、背景合成、圖片輸出
        </div>
      </div>
    </>
  );
}
