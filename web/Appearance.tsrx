import { useEffect, useState } from 'octane';
import { applyPalette, paletteIssue, palettes, readPalette, savePalette, type Palette } from './appearance';

export function Appearance() @{
  const [draft, setDraft] = useState(readPalette());
  const [saved, setSaved] = useState(draft);
  const [status, setStatus] = useState('');
  const issue = paletteIssue(draft);
  const isSelected = (palette: Palette) => draft.accent === palette.accent && draft.tint === palette.tint;

  useEffect(() => {
    const preview = document.getElementById('appearance-preview');
    if (preview) applyPalette(draft, preview);
  }, [draft]);

  const previewPalette = (palette: Palette) => {
    setDraft(palette);
    setStatus('');
  };

  const save = () => {
    if (issue) return;
    try {
      savePalette({ accent: draft.accent, tint: draft.tint });
      setSaved(draft);
      setStatus('Colors applied in this browser.');
    } catch {
      setStatus('This browser could not save your colors.');
    }
  };

  <section class="appearance" aria-labelledby="appearance-heading">
    <h2 id="appearance-heading">Appearance</h2>
    <div class="appearance-layout">
      <div class="appearance-controls">
        <fieldset>
          <legend>Presets</legend>
          <div class="appearance-options">
            @for (const palette of palettes; key palette.name) {
              <button class="app-button" type="button" aria-pressed={isSelected(palette)} onClick={() => previewPalette(palette)}>
                <span class="appearance-swatch" style={'background-color:' + palette.accent} aria-hidden="true"></span>
                {palette.name}
              </button>
            }
          </div>
        </fieldset>
        <div class="appearance-options appearance-colors">
          <label for="appearance-accent">Accent
            <span><input id="appearance-accent" type="color" value={draft.accent}
              onInput={event => previewPalette({ ...draft, accent: (event.target as HTMLInputElement).value })} />
              <code>{draft.accent}</code></span>
          </label>
          <label for="appearance-tint">Highlight
            <span><input id="appearance-tint" type="color" value={draft.tint}
              onInput={event => previewPalette({ ...draft, tint: (event.target as HTMLInputElement).value })} />
              <code>{draft.tint}</code></span>
          </label>
        </div>
        <button class="app-button" data-variant="primary" type="button" onClick={save} disabled={Boolean(issue) || isSelected(saved)}>
          Apply colors
        </button>
        <p class="appearance-status" role="status">{issue || status}</p>
      </div>
      <section id="appearance-preview" aria-labelledby="appearance-preview-heading">
        <h3 id="appearance-preview-heading">Library preview</h3>
        <article class="card">
          <div class="cover cover-placeholder appearance-cover" aria-hidden="true">Aeon</div>
          <div class="card-main">
            <span class="publication">Aeon</span>
            <h4>The art of attention</h4>
            <span class="appearance-link">Read essay</span>
          </div>
        </article>
        <span class="app-button" data-variant="primary">Save offline</span>
      </section>
    </div>
  </section>
}
