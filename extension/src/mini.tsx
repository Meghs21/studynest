// Small always-visible timer.
// Opens as a little window; "Keep on top" moves it into a Picture-in-Picture
// window, which Chrome keeps above every other app (VS Code, PDFs, Word…).
import './shim';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { advance, fmtClock, LABEL, load, pause, remainingOf, save, start, type ExtState } from './shared';
import { loadSound, saveSound, type SoundState } from './sound';
import './mini.css';

interface DocPiP { requestWindow(o?: { width?: number; height?: number }): Promise<Window>; window: Window | null }
const docPiP = (window as unknown as { documentPictureInPicture?: DocPiP }).documentPictureInPicture;

function useStored<T>(key: string, loader: () => Promise<T>) {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    loader().then(setV);
    const on = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && c[key]?.newValue) setV(c[key].newValue as T);
    };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** Always read the latest saved state before changing it (the popup may have changed it). */
const act = async (fn: (s: ExtState) => ExtState) => save(fn(await load()));

function Mini({ win, floating, onFloat }: { win: Window; floating: boolean; onFloat?: () => void }) {
  const s = useStored<ExtState>('state', load);
  const snd = useStored<SoundState>('sound', loadSound);
  const [now, setNow] = useState(Date.now());
  const running = !!s?.timer.endAt;

  // Tick with the timers of the window that is on screen, so Chrome doesn't slow them down.
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = win.setInterval(() => setNow(Date.now()), 250);
    return () => win.clearInterval(id);
  }, [running, win]);

  if (!s) return <div className="mini" />;
  const t = s.timer;
  const rem = remainingOf(t, now);
  const pct = Math.min(100, (1 - rem / t.duration) * 100);
  const task = t.mode === 'focus' ? s.todos.find((x) => x.id === s.currentTaskId && !x.done)?.text : undefined;
  const hasMix = !!snd && Object.values(snd.volumes).some((v) => v > 0);

  return (
    <div className={`mini mode-${t.mode}${running ? ' run' : ''}`}>
      <div className="m-row">
        <div className="m-info">
          <span className="m-mode">{LABEL[t.mode]}{!running && rem < t.duration ? ' · paused' : ''}</span>
          <span className="m-clock">{fmtClock(rem)}</span>
        </div>
        <div className="m-btns">
          <button className="m-btn main" title={running ? 'Pause' : 'Start'} onClick={() => act((x) => (x.timer.endAt ? pause(x) : start(x)))}>
            {running ? '⏸' : '▶'}
          </button>
          <button className="m-btn" title="Skip to next" onClick={() => act((x) => advance(x, false))}>⏭</button>
          {hasMix && (
            <button className="m-btn" title={snd!.playing ? 'Mute sounds' : 'Play sounds'} onClick={() => saveSound({ ...snd!, playing: !snd!.playing })}>
              {snd!.playing ? '🔊' : '🔇'}
            </button>
          )}
        </div>
      </div>
      {task && <div className="m-task" title={task}>🎯 {task}</div>}
      {!floating && (
        docPiP
          ? <button className="m-float" onClick={onFloat}>📌 Keep on top of all windows</button>
          : <p className="m-note">Drag this small window wherever you like.</p>
      )}
      <div className="m-bar"><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function copyStyles(to: Document) {
  for (const sheet of [...document.styleSheets]) {
    try {
      const st = to.createElement('style');
      st.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n');
      to.head.append(st);
    } catch {
      if (sheet.href) { const l = to.createElement('link'); l.rel = 'stylesheet'; l.href = sheet.href; to.head.append(l); }
    }
  }
}

function App() {
  const [floating, setFloating] = useState(false);
  const [err, setErr] = useState('');

  const float = async () => {
    if (!docPiP) return;
    let w: Window;
    try { w = await docPiP.requestWindow({ width: 260, height: 110 }); } catch {
      setErr("Chrome couldn't pop it out. Update Chrome, or just keep this small window open.");
      return;
    }
    copyStyles(w.document);
    w.document.title = 'StudyNest';
    const el = w.document.createElement('div');
    w.document.body.append(el);
    const root = createRoot(el);
    root.render(<Mini win={w} floating />);
    setFloating(true);
    // Closing the floating clock closes this helper window too.
    w.addEventListener('pagehide', () => { root.unmount(); window.close(); });
    // Tuck the helper window away; the floating clock stays on screen.
    if (chrome.windows) chrome.windows.getCurrent((cw) => { if (cw.id != null) chrome.windows.update(cw.id, { state: 'minimized' }); });
  };

  if (floating) {
    return (
      <div className="mini">
        <p className="m-note">📌 Your timer is floating on top. Close the little clock to stop. Keep this window open (it can stay minimised).</p>
      </div>
    );
  }
  return (
    <>
      <Mini win={window} floating={false} onFloat={float} />
      {err && <p className="m-err">{err}</p>}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
