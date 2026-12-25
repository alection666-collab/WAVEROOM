import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertOctagon, ArrowDown, ArrowUp, AudioLines, CheckCircle2, Circle, Clock3, FilePlus2, Pause, Play, Radio, Square, Volume2, X } from 'lucide-react';
import { getWaveCoreBridge, type WaveCorePickedFile, type WaveCoreCueStatus } from './wavecore/bridge';

type ShowCue = { id: string; name: string; filePath: string; size: number; streamFromDisk: boolean };
const STORAGE_KEY = 'wr-show-cues-v1';

function readCues(): ShowCue[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter((cue: any) =>
      cue && typeof cue.id === 'string' && typeof cue.name === 'string' && typeof cue.filePath === 'string'
    ) : [];
  } catch { return []; }
}

function newId() { return 'cue-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const value = Math.floor(seconds);
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
}
function fileSize(bytes: number) {
  return bytes >= 1024 * 1024 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
}

export default function ShowWorkspace() {
  const bridge = getWaveCoreBridge();
  const [cues, setCues] = useState<ShowCue[]>(readCues);
  const [selectedId, setSelectedId] = useState('');
  const [status, setStatus] = useState<WaveCoreCueStatus[]>([]);
  const [nativeReady, setNativeReady] = useState(false);
  const [backendError, setBackendError] = useState('');
  const [outputDescription, setOutputDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [preload, setPreload] = useState(true);
  const [message, setMessage] = useState('');
  const initialized = useRef(new Set<string>());

  const selectedCue = useMemo(() => cues.find(cue => cue.id === selectedId) || cues[0] || null, [cues, selectedId]);
  const statusById = useMemo(() => new Map(status.map(item => [item.id, item])), [status]);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cues)); } catch { /* Storage may be disabled. */ }
  }, [cues]);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const check = async () => {
      try {
        const result = await bridge.getStatus();
        if (!alive) return;
        setNativeReady(result.ready);
        setBackendError(result.ready ? '' : result.error || '');
        setOutputDescription(result.ready
          ? [
              result.playbackDeviceName || '',
              result.sampleRate ? (result.sampleRate / 1000).toFixed(1) + ' kHz' : '',
              result.channels ? result.channels + ' ch' : ''
            ].filter(Boolean).join(' · ')
          : '');
      } catch (error) {
        if (alive) setBackendError(error instanceof Error ? error.message : 'WAVECORE недоступен.');
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 1500);
    return () => { alive = false; window.clearInterval(timer); };
  }, [bridge]);

  useEffect(() => {
    if (!bridge || !nativeReady) return;
    let alive = true;
    const restore = async () => {
      for (const cue of cues) {
        if (!alive || initialized.current.has(cue.id)) continue;
        try {
          await bridge.loadCue(cue.id, cue.filePath, cue.streamFromDisk);
          initialized.current.add(cue.id);
        } catch (error) {
          if (alive) setMessage('Не удалось загрузить «' + cue.name + '»: ' + (error instanceof Error ? error.message : 'ошибка'));
        }
      }
    };
    void restore();
    return () => { alive = false; };
  }, [bridge, nativeReady, cues]);

  useEffect(() => {
    if (!bridge || !nativeReady || !cues.length) return;
    let alive = true;
    const refresh = async () => {
      const results: WaveCoreCueStatus[] = [];
      for (const cue of cues) {
        if (!alive || !initialized.current.has(cue.id)) continue;
        try { results.push(await bridge.getCueStatus(cue.id)); } catch { /* A cue can be removed while querying. */ }
      }
      if (alive) setStatus(results);
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1200);
    return () => { alive = false; window.clearInterval(timer); };
  }, [bridge, nativeReady, cues]);

  async function addCues() {
    if (!bridge) return;
    if (!nativeReady) { setMessage(backendError || 'SHOW требует Windows Desktop и WAVECORE.'); return; }
    setBusy(true);
    setMessage('');
    try {
      const files: WaveCorePickedFile[] = await bridge.pickAudioFiles();
      for (const file of files) {
        const cue: ShowCue = { id: newId(), name: file.name, filePath: file.filePath, size: file.size, streamFromDisk: !preload };
        try {
          await bridge.loadCue(cue.id, cue.filePath, cue.streamFromDisk);
          initialized.current.add(cue.id);
          setCues(previous => [...previous, cue]);
          setSelectedId(cue.id);
        } catch (error) {
          setMessage('Не удалось загрузить «' + file.name + '»: ' + (error instanceof Error ? error.message : 'ошибка'));
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось добавить Cue.');
    } finally { setBusy(false); }
  }

  async function go(cue: ShowCue | null = selectedCue) {
    if (!bridge || !cue || !nativeReady) return;
    setBusy(true);
    setMessage('');
    try {
      if (!initialized.current.has(cue.id)) {
        await bridge.loadCue(cue.id, cue.filePath, cue.streamFromDisk);
        initialized.current.add(cue.id);
      }
      await bridge.playCue(cue.id);
      setSelectedId(cue.id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось запустить Cue.');
    } finally { setBusy(false); }
  }

  async function fadeIn(cue: ShowCue) {
    if (!bridge || !nativeReady) return;
    try {
      if (!initialized.current.has(cue.id)) {
        await bridge.loadCue(cue.id, cue.filePath, cue.streamFromDisk);
        initialized.current.add(cue.id);
      }
      const targetGain = statusById.get(cue.id)?.gain ?? 1;
      await bridge.fadeCue(cue.id, 0, targetGain, 1500, true);
      setSelectedId(cue.id);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось запустить Fade In.'); }
  }

  async function fadeOut(cue: ShowCue) {
    if (!bridge || !nativeReady) return;
    try {
      const currentGain = statusById.get(cue.id)?.gain ?? 1;
      await bridge.fadeCue(cue.id, currentGain, 0, 1500, false);
    }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось выполнить Fade Out.'); }
  }

  async function pauseCue(cue: ShowCue) {
    if (!bridge) return;
    try { await bridge.pauseCue(cue.id); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось поставить Cue на паузу.'); }
  }

  async function stopCue(cue: ShowCue) {
    if (!bridge) return;
    try { await bridge.stopCue(cue.id); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось остановить Cue.'); }
  }

  async function panicStop() {
    if (!bridge || !cues.length) return;
    setBusy(true);
    try {
      await bridge.stopAll();
      setMessage('PANIC STOP · все Cue остановлены.');
    } catch (error) {
      setMessage('Ошибка Panic Stop: ' + (error instanceof Error ? error.message : 'неизвестная ошибка'));
    } finally { setBusy(false); }
  }

  async function setCueLevel(cue: ShowCue, gain: number) {
    if (!bridge || !nativeReady) return;
    try { await bridge.setCueGain(cue.id, gain); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось изменить уровень Cue.'); }
  }

  async function removeCue(cue: ShowCue) {
    if (bridge && initialized.current.has(cue.id)) {
      try { await bridge.unloadCue(cue.id); } catch { /* Remove it from the visual list anyway. */ }
      initialized.current.delete(cue.id);
    }
    setCues(previous => previous.filter(item => item.id !== cue.id));
    if (selectedId === cue.id) setSelectedId('');
  }

  function moveCue(cue: ShowCue, direction: -1 | 1) {
    setCues(previous => {
      const index = previous.findIndex(item => item.id === cue.id);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= previous.length) return previous;
      const result = [...previous];
      [result[index], result[next]] = [result[next], result[index]];
      return result;
    });
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // PANIC is an emergency action: it must work even when a button or
      // another control currently has keyboard focus.
      if (event.key === 'Escape') {
        if (event.repeat) return;
        event.preventDefault();
        void panicStop();
        return;
      }

      if (event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;

      const target = event.target as HTMLElement | null;
      // Keep normal typing and native form-control keyboard behavior intact.
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;

      // Space is the global GO key, including while a GO button has focus.
      if (event.code === 'F5' || event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        void go();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  return (
    <section className="showWorkspace">
      <div className="waveWorkspaceHeading showHeading">
        <div>
          <div className="eyebrow">WAVEROOM · LIVE SHOW CONTROL</div>
          <h1>SHOW</h1>
          <p>Рабочее пространство для Cue-листов, запусков, фейдов и управления концертным воспроизведением.</p>
        </div>
        <div className="showClock"><Clock3 size={17}/><span>SHOW CONTROL</span><small>WAVECORE</small></div>
      </div>

      {!bridge ? (
        <div className="showDesktopNotice"><AlertOctagon size={20}/><div><b>SHOW доступен в WAVEROOM Desktop</b><span>Открой Windows-версию, чтобы управлять Cue через нативный WAVECORE. В браузере радио и онлайн-каталог продолжают работать как обычно.</span></div></div>
      ) : (
        <div className={'waveEngineStatus ' + (nativeReady ? 'ready' : 'offline')}>
          <span className={nativeReady ? 'on' : 'off'}/>
          <b>{nativeReady ? 'WAVECORE · WASAPI ONLINE' : 'WAVECORE OFFLINE'}</b>
          <small>{nativeReady ? (outputDescription || 'Устройство вывода запущено') : backendError || 'Ожидание запуска движка'}</small>
        </div>
      )}

      <div className="showToolbar">
        <label className="showPreload"><input type="checkbox" checked={preload} onChange={event => setPreload(event.target.checked)}/><span>Предзагружать короткие Cue в память</span></label>
        <button className="wavePrimaryButton" onClick={() => void addCues()} disabled={!bridge || !nativeReady || busy}><FilePlus2 size={16}/> Добавить аудиофайлы</button>
        <button className="panicButton" onClick={() => void panicStop()} disabled={!bridge || !nativeReady || busy}><AlertOctagon size={16}/> PANIC STOP <kbd>ESC</kbd></button>
      </div>

      {message && <div className="waveInlineMessage">{message}</div>}

      <div className="showConsole">
        <div className="showCueHeader">
          <div><div className="eyebrow">CUE STACK</div><h2>Список команд</h2></div>
          <small>{cues.length} CUE · GO <kbd>F5</kbd></small>
        </div>

        {cues.length ? (
          <div className="showCueList">
            {cues.map((cue, index) => {
              const cueStatus = statusById.get(cue.id);
              const active = cue.id === selectedCue?.id;
              return (
                <article key={cue.id} className={'showCueRow ' + (active ? 'selected' : '') + (cueStatus?.playing ? ' playing' : '')}>
                  <button className="showCueSelect" onClick={() => setSelectedId(cue.id)}>
                    <span className="showCueNumber">{String(index + 1).padStart(2, '0')}</span>
                    <span className="showCueState">{cueStatus?.playing ? <AudioLines size={17}/> : <Circle size={15}/>}</span>
                    <span className="showCueInfo"><b>{cue.name}</b><small>{fileSize(cue.size)} · {cue.streamFromDisk ? 'DISK STREAM' : 'PRELOADED'}</small></span>
                  </button>
                  <span className="showCueTime">{cueStatus?.durationSeconds ? formatTime(cueStatus.durationSeconds) : '—:—'}</span>
                  <div className="showCueActions">
                    <button className="cueGo" title="GO — запуск Cue" disabled={!nativeReady || busy} onClick={() => void go(cue)}><Play size={14} fill="currentColor"/> GO</button>
                    <button title="Пауза" disabled={!nativeReady || busy} onClick={() => void pauseCue(cue)}><Pause size={13}/></button>
                    <button title="Fade In 1.5 s" disabled={!nativeReady || busy} onClick={() => void fadeIn(cue)}>IN</button>
                    <button title="Fade Out 1.5 s" disabled={!nativeReady || busy} onClick={() => void fadeOut(cue)}>OUT</button>
                    <button title="Stop and rewind" disabled={!nativeReady || busy} onClick={() => void stopCue(cue)}><Square size={13}/></button>
                    <button title="Move cue up" disabled={index === 0} onClick={() => moveCue(cue, -1)}><ArrowUp size={13}/></button>
                    <button title="Move cue down" disabled={index === cues.length - 1} onClick={() => moveCue(cue, 1)}><ArrowDown size={13}/></button>
                    <button className="cueDelete" title="Remove cue" onClick={() => void removeCue(cue)}><X size={14}/></button>
                  </div>
                  <div className="showCueLevel"><Volume2 size={13}/><input aria-label={'Уровень '+cue.name} type="range" min="0" max="150" value={Math.round((cueStatus?.gain ?? 1) * 100)} disabled={!nativeReady} onChange={event => void setCueLevel(cue, Number(event.target.value) / 100)}/><small>{Math.round((cueStatus?.gain ?? 1) * 100)}%</small></div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="showEmpty"><Radio size={34}/><b>Cue-лист пуст</b><span>Добавь первые звуковые файлы. Короткие сигналы можно загрузить в память заранее.</span></div>
        )}

        <div className="showBottomBar">
          <div><span className={status.some(item => item.playing) ? 'showSignal on' : 'showSignal'}/><b>{status.filter(item => item.playing).length} ACTIVE CHANNELS</b></div>
          <button className="showMainGo" disabled={!bridge || !nativeReady || !selectedCue || busy} onClick={() => void go()}><Play size={19} fill="currentColor"/> GO</button>
          <small>SPACE/F5 · запуск выбранного Cue<br/>ESC · Panic Stop</small>
        </div>
      </div>

      <div className="showFeatureFooter">
        <CheckCircle2 size={15}/><span>Готовы: независимые Cue, GO, Pause/Stop API, Fade, Loop, Panic Stop.</span>
        <span className="showPlanned">В следующем слое: MIDI, Wait, Groups, таймеры, маршрутизация ASIO.</span>
      </div>
    </section>
  );
}
