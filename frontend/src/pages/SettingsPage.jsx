const RESOLUTION_OPTIONS = [
  { label: "480 x 270 (Fastest CPU)", width: 480, height: 270 },
  { label: "640 x 360 (Balanced Default)", width: 640, height: 360 },
  { label: "800 x 450 (Higher Detail)", width: 800, height: 450 },
];

export function SettingsPage({ settings, onChange, onReset }) {
  const currentRes = `${settings.inputWidth}x${settings.inputHeight}`;

  return (
    <div className="page-stack">
      <section className="card">
        <div className="stream-header">
          <div>
            <h3>Detection &amp; Pipeline Settings</h3>
            <p className="muted-sm">
              Safe runtime parameters applied whenever you click Run Analysis or Replay.
            </p>
          </div>
          <button type="button" className="btn-secondary" onClick={onReset}>
            Reset Defaults
          </button>
        </div>

        <div className="settings-grid">
          <div className="filter-group">
            <label htmlFor="confThreshold">
              Confidence Threshold ({Math.round(settings.confidenceThreshold * 100)}%)
            </label>
            <input
              id="confThreshold"
              type="range"
              min="0.20"
              max="0.75"
              step="0.05"
              value={settings.confidenceThreshold}
              onChange={(e) =>
                onChange({ ...settings, confidenceThreshold: Number.parseFloat(e.target.value) })
              }
            />
            <span className="muted-sm">
              Two-wheelers use a slightly lower internal sensitivity floor automatically.
            </span>
          </div>

          <div className="filter-group">
            <label htmlFor="frameSkip">Processing Interval (Frame Skip)</label>
            <select
              id="frameSkip"
              value={settings.frameSkip}
              onChange={(e) =>
                onChange({ ...settings, frameSkip: Number.parseInt(e.target.value, 10) })
              }
            >
              <option value={1}>Every frame (highest accuracy, slower on CPU)</option>
              <option value={2}>Every 2nd frame (recommended for Core i3 CPU)</option>
              <option value={3}>Every 3rd frame (lighter CPU load)</option>
            </select>
          </div>

          <div className="filter-group">
            <label htmlFor="resSelect">Inference Frame Resolution</label>
            <select
              id="resSelect"
              value={currentRes}
              onChange={(e) => {
                const [w, h] = e.target.value.split("x").map((n) => Number.parseInt(n, 10));
                onChange({ ...settings, inputWidth: w, inputHeight: h });
              }}
            >
              {RESOLUTION_OPTIONS.map((opt) => (
                <option key={opt.label} value={`${opt.width}x${opt.height}`}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label htmlFor="lineRatio">
              Virtual Counting Line Position ({Math.round(settings.lineYRatio * 100)}% from top)
            </label>
            <input
              id="lineRatio"
              type="range"
              min="0.15"
              max="0.85"
              step="0.05"
              value={settings.lineYRatio}
              onChange={(e) =>
                onChange({ ...settings, lineYRatio: Number.parseFloat(e.target.value) })
              }
            />
          </div>
        </div>

        <label className="toggle-label" style={{ marginTop: 14 }}>
          <input
            type="checkbox"
            checked={settings.alertsEnabled}
            onChange={(e) => onChange({ ...settings, alertsEnabled: e.target.checked })}
          />
          <span>Show live vehicle crossing alert banner during active analysis</span>
        </label>
      </section>
    </div>
  );
}
