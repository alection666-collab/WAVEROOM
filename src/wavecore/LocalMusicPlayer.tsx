import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Disc3, FileAudio, FolderOpen, FolderPlus, ListMusic, Maximize2, Minimize2, Pause, Play, RefreshCw, SkipBack, SkipForward, Square, Volume2 } from 'lucide-react';
import { getWaveCoreBridge, type WaveCorePickedFile } from './bridge';

type LocalTrack = {
  id: string;
  name: string;
  size: number;
  filePath?: string;
  url?: string;
  folderPath?: string;
};

const STORAGE_KEY = 'wr-local-music-v1';

function readTracks(): LocalTrack[] {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter((track: any) =>
      track && typeof track.id === 'string' && typeof track.name === 'string' &&
      typeof track.filePath === 'string'
    ) : [];
  } catch { return []; }
}

function createId() {
  return 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function formatSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return bytes >= 1024 * 1024
    ? (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    : Math.ceil(bytes / 1024) + ' KB';
}

export default function LocalMusicPlayer() {
  const bridge = getWaveCoreBridge();
  const audioRef = useRef<HTMLAudioElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const loadedCues = useRef(new Set<string>());
  const browserUrls = useRef(new Set<string>());
  const [tracks, setTracks] = useState<LocalTrack[]>(readTracks);
  const [libraryFolder, setLibraryFolder] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderScanning, setFolderScanning] = useState(false);
  const [activeId, setActiveId] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [playing, setPlaying] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(85);
  const [nativeReady, setNativeReady] = useState(false);
  const [backendError, setBackendError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const activeTrack = useMemo(() => tracks.find(track => track.id === activeId) || null, [tracks, activeId]);
  function applyFolderScan(folderPath: string, files: WaveCorePickedFile[]) {
    const filePaths = new Set(files.map(file => file.filePath));
    const active = tracks.find(track => track.id === activeId);
    if (active?.folderPath === folderPath && active.filePath && !filePaths.has(active.filePath)) {
      if (bridge && loadedCues.current.has(active.id)) {
        void bridge.stopCue(active.id).catch(() => undefined);
        void bridge.unloadCue(active.id).catch(() => undefined);
        loadedCues.current.delete(active.id);
      }
      setActiveId('');
      setSelectedId('');
      setPlaying(false);
      setPosition(0);
      setDuration(0);
    }

    setTracks(previous => {
      const previousByPath = new Map(previous.filter(track => track.filePath).map(track => [track.filePath as string, track]));
      const scanned = files.map(file => {
        const existing = previousByPath.get(file.filePath);
        return existing
          ? { ...existing, name: file.name, size: file.size, filePath: file.filePath, folderPath }
          : { id: createId(), name: file.name, size: file.size, filePath: file.filePath, folderPath };
      });
      const retained = previous.filter(track =>
        track.folderPath !== folderPath && (!track.filePath || !filePaths.has(track.filePath))
      );
      return [...retained, ...scanned];
    });
  }

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    const restoreFolder = async () => {
      try {
        const savedFolder = await bridge.getLocalLibraryFolder();
        if (!alive || !savedFolder) return;
        setLibraryFolder(savedFolder);
        setFolderScanning(true);
        const scan = await bridge.scanLocalLibraryFolder(savedFolder);
        if (!alive) return;
        applyFolderScan(savedFolder, scan.files);
        setMessage(
          'Папка восстановлена. Найдено файлов: ' + scan.files.length +
          (scan.truncated ? ' (показаны первые 20 000).' : '')
        );
      } catch (error) {
        if (alive) setMessage(
          'Не удалось прочитать сохранённую папку: ' +
          (error instanceof Error ? error.message : 'ошибка доступа') +
          '. Выбери папку заново.'
        );
      } finally {
        if (alive) setFolderScanning(false);
      }
    };
    void restoreFolder();
    return () => { alive = false; };
  }, [bridge]);

  async function chooseLibraryFolder() {
    if (!bridge) return;
    setFolderBusy(true);
    setFolderScanning(true);
    setMessage('');
    try {
      const result = await bridge.pickLocalLibraryFolder();
      if (!result) return;
      setLibraryFolder(result.folderPath);
      applyFolderScan(result.folderPath, result.files);
      setMessage(
        'Папка сохранена. Найдено аудиофайлов: ' + result.files.length +
        (result.truncated ? ' (первые 20 000).' : '')
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось выбрать папку с музыкой.');
    } finally {
      setFolderBusy(false);
      setFolderScanning(false);
    }
  }

  async function rescanLibraryFolder() {
    if (!bridge || !libraryFolder) return;
    setFolderScanning(true);
    setMessage('');
    try {
      const result = await bridge.scanLocalLibraryFolder(libraryFolder);
      applyFolderScan(result.folderPath, result.files);
      setMessage(
        'Библиотека обновлена. Найдено аудиофайлов: ' + result.files.length +
        (result.truncated ? ' (первые 20 000).' : '')
      );
    } catch (error) {
      setMessage(
        'Не удалось просканировать папку: ' +
        (error instanceof Error ? error.message : 'ошибка доступа') +
        '. Проверь путь и права доступа.'
      );
    } finally { setFolderScanning(false); }
  }


  useEffect(() => {
    if (bridge) {
      let alive = true;
      const check = async () => {
        try {
          const status = await bridge.getStatus();
          if (!alive) return;
          setNativeReady(status.ready);
          setBackendError(status.ready ? '' : status.error || '');
        } catch (error) {
          if (alive) setBackendError(error instanceof Error ? error.message : 'WAVECORE недоступен.');
        }
      };
      void check();
      const timer = window.setInterval(() => void check(), 1500);
      return () => { alive = false; window.clearInterval(timer); };
    }
    return undefined;
  }, [bridge]);

  useEffect(() => {
    try {
      const persistent = tracks.filter(track => !!track.filePath).map(({ id, name, size, filePath, folderPath }) =>
        ({ id, name, size, filePath, folderPath })
      );
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistent));
    } catch { /* Storage may be full or disabled. */ }
  }, [tracks]);

  useEffect(() => () => {
    browserUrls.current.forEach(url => URL.revokeObjectURL(url));
    browserUrls.current.clear();
    if (bridge) {
      const cueIds = [...loadedCues.current];
      loadedCues.current.clear();
      void (async () => {
        try { await bridge.stopAll(); } catch { /* The native host may already be closing. */ }
        for (const id of cueIds) {
          try { await bridge.unloadCue(id); } catch { /* Continue releasing the remaining cues. */ }
        }
        try { await bridge.setMasterGain(1); } catch { /* Restore unity gain when the host is available. */ }
      })();
    }
  }, [bridge]);

  useEffect(() => {
    if (!bridge || !nativeReady || !activeId) return;
    let alive = true;
    const update = async () => {
      try {
        const status = await bridge.getCueStatus(activeId);
        if (!alive) return;
        setPlaying(status.playing);
        setPosition(status.positionSeconds);
        setDuration(status.durationSeconds);
      } catch {
        // The cue may not have been loaded yet or may have just been removed.
      }
    };
    void update();
    const timer = window.setInterval(() => void update(), 350);
    return () => { alive = false; window.clearInterval(timer); };
  }, [bridge, nativeReady, activeId]);

  async function addNativeFiles() {
    if (!bridge) return;
    setBusy(true);
    setMessage('');
    try {
      const files: WaveCorePickedFile[] = await bridge.pickAudioFiles();
      const known = new Set(tracks.map(track => track.filePath).filter(Boolean));
      const additions = files
        .filter(file => !known.has(file.filePath))
        .map(file => ({ id: createId(), name: file.name, size: file.size, filePath: file.filePath }));
      setTracks(previous => {
        const latestPaths = new Set(previous.map(track => track.filePath).filter(Boolean));
        return [...previous, ...additions.filter(file => !latestPaths.has(file.filePath))];
      });
      if (additions.length) setMessage('Добавлено файлов: ' + additions.length);
      else if (files.length) setMessage('Выбранные файлы уже есть в библиотеке.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось добавить файлы.');
    } finally { setBusy(false); }
  }

  function addBrowserFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    const additions = files.map(file => ({
      id: createId(),
      name: file.name,
      size: file.size,
      url: URL.createObjectURL(file)
    }));
    additions.forEach(track => { if (track.url) browserUrls.current.add(track.url); });
    if (additions.length) {
      setTracks(previous => [...previous, ...additions]);
      setMessage('Добавлено файлов: ' + additions.length + '. Файлы доступны до закрытия вкладки.');
    }
    event.target.value = '';
  }

  async function playTrack(track: LocalTrack) {
    setBusy(true);
    setMessage('');
    setSelectedId(track.id);
    try {
      if (bridge) {
        if (!nativeReady) throw new Error(backendError || 'WAVECORE ещё запускается.');
        if (activeId === track.id && playing) return;

        // Local Library is a single-source player: never leave a second Cue playing.
        await bridge.stopAll();
        if (!loadedCues.current.has(track.id)) {
          if (!track.filePath) throw new Error('Для этого файла нет локального пути. Добавь его заново через Desktop.');
          await bridge.loadCue(track.id, track.filePath, true);
          loadedCues.current.add(track.id);
        }
        await bridge.setMasterGain(volume / 100);
        await bridge.playCue(track.id);
        setActiveId(track.id);
        setPlaying(true);
        return;
      }

      const element = audioRef.current;
      if (!element || !track.url) throw new Error('В браузере файл нужно добавить заново после обновления страницы.');
      if (activeId === track.id && !element.paused) return;
      element.pause();
      element.volume = volume / 100;
      element.src = track.url;
      element.load();
      await element.play();
      setActiveId(track.id);
      setPlaying(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось запустить трек.');
      setPlaying(false);
    } finally { setBusy(false); }
  }
  async function pauseOrResume() {
    if (!activeTrack) return;
    const element = audioRef.current;
    try {
      if (bridge) {
        if (playing) {
          await bridge.pauseCue(activeTrack.id);
          setPlaying(false);
        } else {
          await bridge.playCue(activeTrack.id);
          setPlaying(true);
        }
      } else if (element) {
        if (element.paused) { await element.play(); setPlaying(true); }
        else { element.pause(); setPlaying(false); }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Ошибка управления воспроизведением.');
    }
  }
  async function stop() {
    if (!activeTrack) return;
    try {
      if (bridge) await bridge.stopCue(activeTrack.id);
      else if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setPlaying(false);
      setPosition(0);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось остановить трек.');
    }
  }

  async function seek(value: number) {
    if (!activeTrack) return;
    setPosition(value);
    try {
      if (bridge) await bridge.seekCue(activeTrack.id, value);
      else if (audioRef.current) audioRef.current.currentTime = value;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось переместиться по треку.');
    }
  }

  async function changeVolume(value: number) {
    setVolume(value);
    try {
      if (bridge && nativeReady) {
        // Master Gain controls the actual WAVECORE output, including an already-playing Cue.
        await bridge.setMasterGain(value / 100);
      } else if (audioRef.current) {
        audioRef.current.volume = value / 100;
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось изменить громкость.');
    }
  }
  function stepTrack(direction: -1 | 1) {
    if (!tracks.length) return;
    const index = tracks.findIndex(track => track.id === activeId);
    const next = index < 0 ? 0 : (index + direction + tracks.length) % tracks.length;
    void playTrack(tracks[next]);
  }

  function removeTrack(track: LocalTrack) {
    if (bridge && loadedCues.current.has(track.id)) {
      void bridge.unloadCue(track.id).catch(() => undefined);
      loadedCues.current.delete(track.id);
    }
    if (track.url) {
      URL.revokeObjectURL(track.url);
      browserUrls.current.delete(track.url);
    }
    if (activeId === track.id) {
      setActiveId('');
      setPlaying(false);
      setPosition(0);
      setDuration(0);
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.removeAttribute('src'); }
    }
    setTracks(previous => previous.filter(item => item.id !== track.id));
  }

  return (
    <section className="localMusicPanel">
      <audio ref={audioRef} hidden onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
        onLoadedMetadata={event => setDuration(event.currentTarget.duration || 0)}
        onEnded={() => { setPlaying(false); setPosition(0); stepTrack(1); }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}/>

      <div className="wavePanelHeading">
        <div>
          <div className="eyebrow">LOCAL AUDIO · WAV / MP3 / FLAC</div>
          <h2>Моя музыка</h2>
          <p>Файлы с диска, отдельный локальный плеер и собственная очередь воспроизведения.</p>
        </div>
        <div className="localLibraryActions">
          {bridge && (
            <button className="waveSecondaryButton" disabled={folderBusy || folderScanning || !nativeReady} onClick={() => void chooseLibraryFolder()}>
              <FolderOpen size={16}/> {folderBusy ? 'Выбираем…' : 'Выбрать папку'}
            </button>
          )}
          <button className="wavePrimaryButton" disabled={busy || (!!bridge && !nativeReady)} onClick={() => bridge ? void addNativeFiles() : inputRef.current?.click()}>
            <FolderPlus size={16}/> {busy ? 'Добавляем…' : 'Добавить файлы'}
          </button>
        </div>
        {!bridge && <input ref={inputRef} className="waveHiddenInput" type="file" multiple accept=".wav,.mp3,.flac,audio/*" onChange={addBrowserFiles}/>}
      </div>

      <div className="waveEngineStatus">
        <span className={bridge && nativeReady ? 'on' : 'off'}/>
        <b>{bridge ? (nativeReady ? 'WAVECORE · WASAPI' : 'WAVECORE OFFLINE') : 'BROWSER AUDIO'}</b>
        <small>{bridge ? (nativeReady ? 'Нативный аудиодвижок подключён' : backendError || 'Ожидание запуска аудиодвижка') : 'Локальные файлы воспроизводятся средствами браузера'}</small>
      </div>

      {bridge && (
        <div className="localLibraryFolderBar">
          <div className="localLibraryFolderInfo">
            <FolderOpen size={16}/>
            <span>ПАПКА МУЗЫКИ</span>
            <b title={libraryFolder || 'Папка не выбрана'}>{libraryFolder || 'Папка не выбрана'}</b>
          </div>
          <button type="button" disabled={!libraryFolder || folderScanning || !nativeReady} onClick={() => void rescanLibraryFolder()}>
            <RefreshCw size={14} className={folderScanning ? 'folderRefreshSpinning' : ''}/>
            {folderScanning ? 'Сканируем…' : 'Пересканировать'}
          </button>
        </div>
      )}

      {message && <div className="waveInlineMessage">{message}</div>}

      <div className="localMusicLayout">
        <div className="localTrackList">
          <div className="localTrackListHeader"><span><ListMusic size={15}/> БИБЛИОТЕКА</span><small>{tracks.length} ФАЙЛОВ</small></div>
          {tracks.length ? tracks.map((track, index) => (
            <article key={track.id} className={'localTrackRow ' + ((activeId === track.id || selectedId === track.id) ? 'active ' : '') + (activeId === track.id && playing ? 'playing' : '')}>
              <button className="localTrackPlay" onClick={() => setSelectedId(track.id)} onDoubleClick={() => void playTrack(track)} title="Двойной клик для воспроизведения" aria-label={'Выбрать ' + track.name + '. Двойной клик для запуска'} disabled={busy || (!!bridge && !nativeReady)}>
                <span className="localTrackIndex">{activeId === track.id && playing ? <span className="localPlayingBars"><i/><i/><i/></span> : String(index + 1).padStart(2, '0')}</span>
                <span className="localTrackIcon">{activeId === track.id ? (playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>) : <FileAudio size={19}/>}</span>
                <span className="localTrackInfo"><b>{track.name}</b><small>{formatSize(track.size)} · {track.filePath ? 'Локальный файл' : 'Файл браузерной сессии'}</small></span>
              </button>
              <button className="localTrackRemove" title="Удалить из библиотеки" onClick={() => removeTrack(track)}>×</button>
            </article>
          )) : (
            <div className="localMusicEmpty"><Disc3 size={34}/><b>Библиотека пока пуста</b><span>Добавь WAV, MP3 или FLAC с компьютера.</span></div>
          )}
        </div>


      </div>

      {activeTrack && (
        <div className={'localMiniPlayer' + (collapsed ? ' collapsed' : '')}>
          <div className="localMiniIdentity">
            <span className={'localMiniArtwork' + (playing ? ' playing' : '')}><Disc3 size={23}/></span>
            <span className="localMiniTrackText"><b title={activeTrack.name}>{activeTrack.name}</b><small>{playing ? 'СЕЙЧАС ИГРАЕТ · LOCAL LIBRARY' : 'LOCAL LIBRARY · ПАУЗА'}</small></span>
          </div>
          {!collapsed && (
            <>
              <div className="localMiniProgress">
                <input aria-label="Перемотка локального трека" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(position, duration || 0)} disabled={duration <= 0} onChange={event => void seek(Number(event.target.value))}/>
                <div><small>{formatTime(position)}</small><small>{formatTime(duration)}</small></div>
              </div>
              <div className="localMiniVolume">
                <Volume2 size={15}/>
                <input aria-label="Громкость локального плеера" type="range" min="0" max="100" value={volume} onChange={event => void changeVolume(Number(event.target.value))}/>
                <small>{volume}%</small>
              </div>
            </>
          )}
          <div className="localMiniActions">
            {!collapsed && <button title="Предыдущий трек" aria-label="Предыдущий трек" disabled={!tracks.length} onClick={() => stepTrack(-1)}><SkipBack size={17}/></button>}
            <button className="main" title={playing ? 'Пауза' : 'Воспроизвести'} aria-label={playing ? 'Пауза' : 'Воспроизвести'} disabled={!activeTrack || busy} onClick={() => void pauseOrResume()}>{playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}</button>
            {!collapsed && <button title="Следующий трек" aria-label="Следующий трек" disabled={!tracks.length} onClick={() => stepTrack(1)}><SkipForward size={17}/></button>}
            {!collapsed && <button title="Стоп" aria-label="Стоп" disabled={!activeTrack} onClick={() => void stop()}><Square size={15}/></button>}
            <button title={collapsed ? 'Развернуть мини-плеер' : 'Свернуть мини-плеер'} aria-label={collapsed ? 'Развернуть мини-плеер' : 'Свернуть мини-плеер'} onClick={() => setCollapsed(value => !value)}>{collapsed ? <ChevronUp size={17}/> : <ChevronDown size={17}/>}</button>
            <button className="expand" title="Открыть полноэкранный плеер" aria-label="Открыть полноэкранный плеер" onClick={() => setFullScreen(true)}><Maximize2 size={17}/></button>
          </div>
        </div>
      )}

      {fullScreen && activeTrack && (
        <div className="localFullOverlay" role="dialog" aria-modal="true" aria-label="Полноэкранный локальный плеер">
          <button className="localFullClose" title="Свернуть полноэкранный плеер" aria-label="Свернуть полноэкранный плеер" onClick={() => setFullScreen(false)}><Minimize2 size={22}/></button>
          <div className={'localFullDisc' + (playing ? ' playing' : '')}><Disc3 size={92}/></div>
          <div className="eyebrow">WAVEROOM · LOCAL LIBRARY</div>
          <h1 title={activeTrack.name}>{activeTrack.name}</h1>
          <p>{playing ? 'Воспроизведение с локального диска' : 'Воспроизведение приостановлено'}</p>
          <div className="localFullProgress">
            <input aria-label="Перемотка локального трека" type="range" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(position, duration || 0)} disabled={duration <= 0} onChange={event => void seek(Number(event.target.value))}/>
            <div><small>{formatTime(position)}</small><small>{formatTime(duration)}</small></div>
          </div>
          <div className="localFullTransport">
            <button title="Предыдущий трек" disabled={!tracks.length} onClick={() => stepTrack(-1)}><SkipBack size={22}/></button>
            <button className="main" title={playing ? 'Пауза' : 'Воспроизвести'} disabled={!activeTrack || busy} onClick={() => void pauseOrResume()}>{playing ? <Pause size={25} fill="currentColor"/> : <Play size={25} fill="currentColor"/>}</button>
            <button title="Следующий трек" disabled={!tracks.length} onClick={() => stepTrack(1)}><SkipForward size={22}/></button>
            <button title="Стоп" disabled={!activeTrack} onClick={() => void stop()}><Square size={18}/></button>
          </div>
          <div className="localFullVolume"><Volume2 size={18}/><input aria-label="Громкость локального плеера" type="range" min="0" max="100" value={volume} onChange={event => void changeVolume(Number(event.target.value))}/><small>{volume}%</small></div>
        </div>
      )}
    </section>
  );
}
