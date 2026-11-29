// Team D (UI): Accessibility & display preferences (text size and reduced motion) stored in browser only.
import React, { useState } from 'react';

const TEXT_SIZE_KEY = 'rit_pref_text_size';
const REDUCE_MOTION_KEY = 'rit_pref_reduce_motion';

export function applySavedPreferences(): void {
  const size = localStorage.getItem(TEXT_SIZE_KEY) || 'normal';
  const reduce = localStorage.getItem(REDUCE_MOTION_KEY) === 'true';
  document.documentElement.style.fontSize =
    size === 'small' ? '14px' : size === 'large' ? '18px' : '16px';
  document.body.classList.toggle('reduce-motion', reduce);
}

export const SettingsView: React.FC = () => {
  const [textSize, setTextSize] = useState(() => localStorage.getItem(TEXT_SIZE_KEY) || 'normal');
  const [reduceMotion, setReduceMotion] = useState(
    () => localStorage.getItem(REDUCE_MOTION_KEY) === 'true',
  );
  const [savedMsg, setSavedMsg] = useState('');

  const save = (nextSize: string, nextReduce: boolean) => {
    localStorage.setItem(TEXT_SIZE_KEY, nextSize);
    localStorage.setItem(REDUCE_MOTION_KEY, String(nextReduce));
    applySavedPreferences();
    setSavedMsg('Preferences saved for this browser.');
  };

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="sub">Adjust display text size and motion preferences for comfortable reading.</p>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 560 }}>
        <div className="card-body">
          {savedMsg && (
            <div className="alert-banner ok" role="status" style={{ marginBottom: '1rem' }}>
              {savedMsg}
            </div>
          )}

          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="pref-text-size" className="form-label">Text size</label>
            <select
              id="pref-text-size"
              className="form-control"
              value={textSize}
              onChange={(e) => {
                const v = e.target.value;
                setTextSize(v);
                save(v, reduceMotion);
              }}
            >
              <option value="small">Small (14 px)</option>
              <option value="normal">Normal (16 px)</option>
              <option value="large">Large (18 px)</option>
            </select>
          </div>

          <div className="form-group">
            <label className="row" style={{ gap: '.6rem', alignItems: 'center', cursor: 'pointer' }}>
              <input
                id="pref-reduce-motion"
                type="checkbox"
                checked={reduceMotion}
                onChange={(e) => {
                  const v = e.target.checked;
                  setReduceMotion(v);
                  save(textSize, v);
                }}
              />
              <span>Reduce motion and transitions</span>
            </label>
          </div>
        </div>
      </div>
    </section>
  );
};
