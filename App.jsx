import { useState, useRef, useCallback } from "react";

// ── Background options ────────────────────────────────────────────────────────
const BG_OPTIONS = [
  {
    id: "jp-classic",
    label: "証明写真",
    desc: "Blue-White Gradient",
    render: (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0,   "#aecde0");
      grad.addColorStop(0.5, "#d6eaf5");
      grad.addColorStop(1,   "#f0f8ff");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "jp-blue",
    label: "青色",
    desc: "Solid Blue",
    render: (ctx, w, h) => {
      ctx.fillStyle = "#7db9d4";
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "jp-white",
    label: "白色",
    desc: "Pure White",
    render: (ctx, w, h) => {
      ctx.fillStyle = "#f8f9fb";
      ctx.fillRect(0, 0, w, h);
    },
  },
  {
    id: "jp-meme",
    label: "カオス",
    desc: "Meme Blue 💥",
    render: (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, w);
      grad.addColorStop(0,   "#00c6ff");
      grad.addColorStop(0.5, "#1e90ff");
      grad.addColorStop(1,   "#0038b8");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    },
  },
];

// ── Shared font face ──────────────────────────────────────────────────────────
const fontStyle = `
  @import url('https://fonts.googleapis.com/css2?family=Zen+Antique+Soft&family=M+PLUS+Rounded+1c:wght@400;700;900&display=swap');
`;

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [phase, setPhase]           = useState("upload");   // upload | processing | result
  const [originalSrc, setOriginalSrc] = useState(null);
  const [resultSrc, setResultSrc]   = useState(null);
  const [selectedBg, setSelectedBg] = useState("jp-classic");
  const [format, setFormat]         = useState("jpg");
  const [progress, setProgress]     = useState(0);
  const [progressMsg, setProgressMsg] = useState("起動中...");
  const [dragOver, setDragOver]     = useState(false);
  const [error, setError]           = useState(null);

  const fileInputRef = useRef(null);
  const canvasRef    = useRef(null);
  const originalBlobRef = useRef(null);

  // ── Load image file ─────────────────────────────────────────────────────────
  const loadFile = useCallback((file) => {
    if (!file || !file.type.startsWith("image/")) {
      setError("画像ファイルを選択してください！");
      return;
    }
    setError(null);
    const url = URL.createObjectURL(file);
    setOriginalSrc(url);
    originalBlobRef.current = file;
    setPhase("ready");
  }, []);

  const onFileChange = (e) => loadFile(e.target.files[0]);
  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    loadFile(e.dataTransfer.files[0]);
  };

  // ── Composite: transparent PNG + background ─────────────────────────────────
  const composite = useCallback(async (transparentBlob, bgId) => {
    const bg = BG_OPTIONS.find(b => b.id === bgId);
    const img = new Image();
    const url = URL.createObjectURL(transparentBlob);
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = url;
    });

    const SIZE = 600;
    const canvas = canvasRef.current;
    canvas.width  = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");

    // Draw background
    bg.render(ctx, SIZE, SIZE);

    // Draw subject centered, scaled to fill ~80% height
    const scale = (SIZE * 0.85) / img.height;
    const dw = img.width  * scale;
    const dh = img.height * scale;
    const dx = (SIZE - dw) / 2;
    const dy = (SIZE - dh) / 2 + SIZE * 0.03;
    ctx.drawImage(img, dx, dy, dw, dh);

    URL.revokeObjectURL(url);
    return canvas.toDataURL(format === "jpg" ? "image/jpeg" : "image/png", 0.95);
  }, [format]);

  // ── Main processing pipeline ────────────────────────────────────────────────
  const processImage = useCallback(async () => {
    if (!originalBlobRef.current) return;
    setPhase("processing");
    setProgress(0);
    setProgressMsg("ライブラリを読み込み中…");
    setError(null);

    try {
      // Dynamic import of background removal lib
      const { removeBackground } = await import(
        "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.4.5/+esm"
      );

      setProgressMsg("AIが背景を解析中…");
      setProgress(10);

      const transparentBlob = await removeBackground(originalBlobRef.current, {
        publicPath: "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.4.5/dist/browser/",
        progress: (key, cur, total) => {
          if (total > 0) {
            const pct = Math.round((cur / total) * 80) + 10;
            setProgress(Math.min(pct, 90));
            if (key.includes("fetch")) setProgressMsg("モデルをダウンロード中…");
            else if (key.includes("run"))  setProgressMsg("背景を削除中…");
          }
        },
      });

      setProgressMsg("背景を合成中…");
      setProgress(95);

      const dataUrl = await composite(transparentBlob, selectedBg);
      setResultSrc(dataUrl);
      setProgress(100);
      setProgressMsg("完成！");
      setPhase("result");
    } catch (err) {
      console.error(err);
      setError(`エラーが発生しました: ${err.message}`);
      setPhase("ready");
    }
  }, [selectedBg, composite]);

  // ── Re-apply background without re-running AI ───────────────────────────────
  // (stored transparent blob not kept in this demo; just re-process)
  // ── Download ────────────────────────────────────────────────────────────────
  const download = () => {
    const a = document.createElement("a");
    a.href = resultSrc;
    a.download = `証明写真_${Date.now()}.${format}`;
    a.click();
  };

  const reset = () => {
    setPhase("upload");
    setOriginalSrc(null);
    setResultSrc(null);
    originalBlobRef.current = null;
    setProgress(0);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <>
      <style>{fontStyle}</style>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #0a1628; }

        .root {
          min-height: 100vh;
          background: #0a1628;
          font-family: 'M PLUS Rounded 1c', sans-serif;
          color: #e8f0fe;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 24px 16px 48px;
        }

        /* ── Header ── */
        .header {
          text-align: center;
          margin-bottom: 32px;
        }
        .header-badge {
          display: inline-block;
          background: linear-gradient(135deg, #e53935, #c62828);
          color: #fff;
          font-size: 11px;
          font-weight: 900;
          letter-spacing: 3px;
          padding: 4px 14px;
          border-radius: 2px;
          margin-bottom: 10px;
        }
        .header h1 {
          font-family: 'Zen Antique Soft', serif;
          font-size: clamp(26px, 5vw, 48px);
          font-weight: 400;
          line-height: 1.1;
          color: #fff;
        }
        .header h1 span {
          color: #64b5f6;
        }
        .header p {
          margin-top: 8px;
          font-size: 13px;
          color: #90a4d0;
        }

        /* ── Card ── */
        .card {
          width: 100%;
          max-width: 680px;
          background: #0f2040;
          border: 1px solid #1e3a60;
          border-radius: 16px;
          padding: 28px;
          margin-bottom: 20px;
        }

        /* ── Drop zone ── */
        .dropzone {
          border: 2px dashed #2a4d7a;
          border-radius: 12px;
          padding: 48px 24px;
          text-align: center;
          cursor: pointer;
          transition: all .2s;
          background: #071120;
        }
        .dropzone:hover, .dropzone.over {
          border-color: #64b5f6;
          background: #0d1e35;
        }
        .dropzone-icon {
          font-size: 48px;
          margin-bottom: 12px;
        }
        .dropzone h2 {
          font-size: 18px;
          font-weight: 700;
          margin-bottom: 6px;
          color: #cce0ff;
        }
        .dropzone p {
          font-size: 13px;
          color: #5a7aa8;
        }
        .dropzone-btn {
          display: inline-block;
          margin-top: 16px;
          padding: 10px 24px;
          background: linear-gradient(135deg, #1565c0, #0d47a1);
          color: #fff;
          border-radius: 8px;
          font-weight: 700;
          font-size: 14px;
          border: none;
          cursor: pointer;
          transition: opacity .15s;
        }
        .dropzone-btn:hover { opacity: .85; }

        /* ── Preview row ── */
        .preview-row {
          display: flex;
          gap: 16px;
          align-items: flex-start;
          flex-wrap: wrap;
        }
        .preview-box {
          flex: 1 1 240px;
        }
        .preview-label {
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 2px;
          color: #5a7aa8;
          margin-bottom: 8px;
          text-transform: uppercase;
        }
        .preview-img {
          width: 100%;
          aspect-ratio: 1;
          object-fit: cover;
          border-radius: 10px;
          border: 1px solid #1e3a60;
          background: repeating-conic-gradient(#1a2a45 0% 25%, #0f1e35 0% 50%) 0 0 / 20px 20px;
        }

        /* ── Options ── */
        .section-title {
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 2px;
          color: #5a7aa8;
          margin-bottom: 10px;
          text-transform: uppercase;
        }
        .bg-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
          margin-bottom: 20px;
        }
        .bg-option {
          border: 2px solid transparent;
          border-radius: 10px;
          overflow: hidden;
          cursor: pointer;
          transition: all .15s;
          background: none;
          padding: 0;
        }
        .bg-option.active {
          border-color: #64b5f6;
          box-shadow: 0 0 0 3px rgba(100,181,246,.25);
        }
        .bg-swatch {
          width: 100%;
          aspect-ratio: 1;
          border-radius: 8px;
        }
        .bg-swatch.jp-classic {
          background: linear-gradient(180deg, #aecde0 0%, #d6eaf5 50%, #f0f8ff 100%);
        }
        .bg-swatch.jp-blue {
          background: #7db9d4;
        }
        .bg-swatch.jp-white {
          background: #f8f9fb;
          border: 1px solid #2a4d7a;
        }
        .bg-swatch.jp-meme {
          background: radial-gradient(circle, #00c6ff, #0038b8);
        }
        .bg-name {
          font-size: 11px;
          color: #90a4d0;
          text-align: center;
          padding: 4px 2px;
        }

        .format-row {
          display: flex;
          gap: 10px;
          margin-bottom: 20px;
        }
        .fmt-btn {
          flex: 1;
          padding: 10px;
          border-radius: 8px;
          border: 2px solid #1e3a60;
          background: transparent;
          color: #90a4d0;
          font-weight: 700;
          font-size: 14px;
          cursor: pointer;
          font-family: 'M PLUS Rounded 1c', sans-serif;
          transition: all .15s;
        }
        .fmt-btn.active {
          border-color: #64b5f6;
          color: #64b5f6;
          background: rgba(100,181,246,.08);
        }

        /* ── Buttons ── */
        .btn-primary {
          width: 100%;
          padding: 14px;
          background: linear-gradient(135deg, #e53935, #c62828);
          color: #fff;
          font-weight: 900;
          font-size: 16px;
          border: none;
          border-radius: 10px;
          cursor: pointer;
          font-family: 'M PLUS Rounded 1c', sans-serif;
          letter-spacing: 1px;
          transition: opacity .15s, transform .1s;
        }
        .btn-primary:hover { opacity: .9; transform: translateY(-1px); }
        .btn-primary:active { transform: translateY(0); }
        .btn-primary:disabled { opacity: .4; cursor: not-allowed; transform: none; }

        .btn-secondary {
          width: 100%;
          padding: 12px;
          background: transparent;
          color: #64b5f6;
          font-weight: 700;
          font-size: 14px;
          border: 2px solid #1e3a60;
          border-radius: 10px;
          cursor: pointer;
          font-family: 'M PLUS Rounded 1c', sans-serif;
          margin-top: 10px;
          transition: border-color .15s;
        }
        .btn-secondary:hover { border-color: #64b5f6; }

        .btn-download {
          width: 100%;
          padding: 14px;
          background: linear-gradient(135deg, #1565c0, #0d47a1);
          color: #fff;
          font-weight: 900;
          font-size: 16px;
          border: none;
          border-radius: 10px;
          cursor: pointer;
          font-family: 'M PLUS Rounded 1c', sans-serif;
          letter-spacing: 1px;
          transition: opacity .15s, transform .1s;
          margin-bottom: 10px;
        }
        .btn-download:hover { opacity: .9; transform: translateY(-1px); }

        /* ── Progress ── */
        .progress-wrap {
          margin-bottom: 20px;
        }
        .progress-bar-bg {
          width: 100%;
          height: 8px;
          background: #0d1e35;
          border-radius: 4px;
          overflow: hidden;
          margin-bottom: 8px;
        }
        .progress-bar-fill {
          height: 100%;
          background: linear-gradient(90deg, #1565c0, #64b5f6);
          border-radius: 4px;
          transition: width .3s ease;
        }
        .progress-text {
          font-size: 12px;
          color: #5a7aa8;
          display: flex;
          justify-content: space-between;
        }

        /* ── Processing animation ── */
        .processing-center {
          text-align: center;
          padding: 32px 0;
        }
        .spinner {
          width: 56px;
          height: 56px;
          border: 4px solid #1e3a60;
          border-top-color: #64b5f6;
          border-radius: 50%;
          animation: spin .8s linear infinite;
          margin: 0 auto 16px;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        .processing-center h3 {
          font-size: 16px;
          color: #cce0ff;
          margin-bottom: 4px;
        }
        .processing-center p {
          font-size: 12px;
          color: #5a7aa8;
        }

        /* ── Steps indicator ── */
        .steps {
          display: flex;
          justify-content: center;
          gap: 8px;
          margin-bottom: 28px;
        }
        .step {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          color: #2a4d7a;
          font-weight: 700;
        }
        .step.active { color: #64b5f6; }
        .step.done   { color: #43a047; }
        .step-num {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 11px;
          border: 2px solid currentColor;
        }
        .step-sep { color: #1e3a60; font-size: 10px; }

        /* ── Error ── */
        .error-box {
          background: rgba(229,57,53,.1);
          border: 1px solid rgba(229,57,53,.3);
          border-radius: 8px;
          padding: 10px 14px;
          font-size: 13px;
          color: #ef9a9a;
          margin-top: 12px;
        }

        /* ── Result badge ── */
        .result-badge {
          text-align: center;
          margin-bottom: 20px;
        }
        .result-badge h2 {
          font-family: 'Zen Antique Soft', serif;
          font-size: 22px;
          color: #fff;
          margin-bottom: 4px;
        }
        .result-badge p {
          font-size: 13px;
          color: #90a4d0;
        }

        /* ── Footer ── */
        .footer {
          text-align: center;
          font-size: 11px;
          color: #2a4d7a;
          margin-top: 12px;
          letter-spacing: 1px;
        }
      `}</style>

      <canvas ref={canvasRef} style={{ display: "none" }} />

      <div className="root">
        {/* Header */}
        <div className="header">
          <div className="header-badge">🇯🇵 CERTIFIED FAKE ID PHOTO GENERATOR</div>
          <h1>証明写真<span>メーカー</span></h1>
          <p>Upload anything · Remove background · Apply JP passport blue · Download</p>
        </div>

        {/* Step indicator */}
        <div className="steps">
          {[
            { n: 1, label: "アップロード", phases: ["upload","ready"] },
            { n: 2, label: "AI処理",       phases: ["processing"]     },
            { n: 3, label: "完成",         phases: ["result"]         },
          ].map((s, i) => {
            const isDone   = (s.n === 1 && ["processing","result"].includes(phase))
                           || (s.n === 2 && phase === "result");
            const isActive = s.phases.includes(phase);
            return (
              <>
                {i > 0 && <span key={`sep${i}`} className="step-sep">▶</span>}
                <span key={s.n} className={`step ${isDone ? "done" : isActive ? "active" : ""}`}>
                  <span className="step-num">{isDone ? "✓" : s.n}</span>
                  {s.label}
                </span>
              </>
            );
          })}
        </div>

        {/* ── Phase: UPLOAD ── */}
        {(phase === "upload" || phase === "ready") && (
          <div className="card">
            {/* Drop zone */}
            {phase === "upload" && (
              <div
                className={`dropzone ${dragOver ? "over" : ""}`}
                onClick={() => fileInputRef.current.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
              >
                <div className="dropzone-icon">📸</div>
                <h2>画像をドラッグ＆ドロップ</h2>
                <p>人間でも、猫でも、ぬいぐるみでも全部OK</p>
                <button className="dropzone-btn">ファイルを選択</button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={onFileChange}
                />
              </div>
            )}

            {/* Preview + options */}
            {phase === "ready" && (
              <>
                <div className="preview-row" style={{ marginBottom: 24 }}>
                  <div className="preview-box">
                    <div className="preview-label">元の画像</div>
                    <img src={originalSrc} className="preview-img" alt="original" />
                  </div>
                </div>

                {/* Background selector */}
                <div className="section-title">背景を選択</div>
                <div className="bg-grid">
                  {BG_OPTIONS.map(bg => (
                    <button
                      key={bg.id}
                      className={`bg-option ${selectedBg === bg.id ? "active" : ""}`}
                      onClick={() => setSelectedBg(bg.id)}
                    >
                      <div className={`bg-swatch ${bg.id}`} />
                      <div className="bg-name">{bg.label}<br/><span style={{fontSize:10,color:"#3a5a80"}}>{bg.desc}</span></div>
                    </button>
                  ))}
                </div>

                {/* Format selector */}
                <div className="section-title">出力形式</div>
                <div className="format-row">
                  {["jpg", "png"].map(f => (
                    <button
                      key={f}
                      className={`fmt-btn ${format === f ? "active" : ""}`}
                      onClick={() => setFormat(f)}
                    >
                      .{f.toUpperCase()}
                      {f === "jpg" && <span style={{fontSize:10,fontWeight:400,marginLeft:4}}>小さい</span>}
                      {f === "png" && <span style={{fontSize:10,fontWeight:400,marginLeft:4}}>透過あり</span>}
                    </button>
                  ))}
                </div>

                {/* Process button */}
                <button className="btn-primary" onClick={processImage}>
                  🪄 AIで背景を削除する
                </button>
                <button className="btn-secondary" onClick={reset}>
                  やり直す
                </button>

                {error && <div className="error-box">⚠️ {error}</div>}
              </>
            )}
          </div>
        )}

        {/* ── Phase: PROCESSING ── */}
        {phase === "processing" && (
          <div className="card">
            <div className="processing-center">
              <div className="spinner" />
              <h3>{progressMsg}</h3>
              <p>初回はモデルのダウンロードで少し時間がかかります</p>
            </div>
            <div className="progress-wrap">
              <div className="progress-bar-bg">
                <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="progress-text">
                <span>処理中...</span>
                <span>{progress}%</span>
              </div>
            </div>
          </div>
        )}

        {/* ── Phase: RESULT ── */}
        {phase === "result" && (
          <div className="card">
            <div className="result-badge">
              <h2>✅ 証明写真が完成しました！</h2>
              <p>ダウンロードして履歴書に貼ってください（自己責任で）</p>
            </div>

            <div className="preview-row" style={{ marginBottom: 24 }}>
              <div className="preview-box">
                <div className="preview-label">元の画像</div>
                <img src={originalSrc} className="preview-img" alt="original" />
              </div>
              <div className="preview-box">
                <div className="preview-label">✨ 完成</div>
                <img src={resultSrc} className="preview-img" alt="result" style={{background:"none"}} />
              </div>
            </div>

            <button className="btn-download" onClick={download}>
              ⬇ .{format.toUpperCase()} でダウンロード
            </button>
            <button className="btn-secondary" onClick={reset}>
              もう一枚作る
            </button>
          </div>
        )}

        <div className="footer">
          証明写真メーカー · For joke purposes only · 本物の証明写真には使用しないでください
        </div>
      </div>
    </>
  );
}
