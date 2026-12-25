import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Disc3, FileAudio, FolderPlus, ListMusic, Pause, Play, SkipBack, SkipForward, Square, Volume2 } from 'lucide-react';
import { getWaveCoreBridge, type WaveCorePickedFile } from './bridge';

type LocalTrack = {
  id: string;
  name: string;
  size: number;
  filePath?: string;
  url?: string;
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
  const [activeId, setActiveId] = useState('');
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(85);
  const [nativeReady, setNativeReady] = useState(false);
  const [backendError, setBackendError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const activeTrack = useMemo(() => tracks.find(track => track.id === activeId) || null, [tracks, activeId]);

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
      const persistent = tracks.filter(track => !!track.filePath).map(({ id, name, size, filePath }) =>
        ({ id, name, size, filePath })
      );
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistent));
    } catch { /* Storage may be full or disabled. */ }
  }, [tracks]);

  useEffect(() => () => {
    browserUrls.current.forEach(url => URL.revokeObjectURL(url));
    browserUrls.current.clear();
  }, []);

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
      const additions = files.map(file => ({ id: createId(), name: file.name, size: file.size, filePath: file.filePath }));
      if (additions.length) {
        setTracks(previous => [...previous, ...additions]);
        setMessage('Добавлено файлов: ' + additions.length);
      }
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
    try {
      if (bridge) {
        if (!nativeReady) throw new Error(backendError || 'WAVECORE ещё запускается.');
        if (activeId === track.id && playing) {
          await bridge.pauseCue(track.id);
          setPlaying(false);
          return;
        }

        if (activeId && activeId !== track.id && loadedCues.current.has(activeId)) {
          await bridge.stopCue(activeId);
        }
        if (!loadedCues.current.has(track.id)) {
          if (!track.filePath) throw new Error('Для этого файла нет локального пути. Добавь его заново через Desktop.');
          await bridge.loadCue(track.id, track.filePath, true);
          loadedCues.current.add(track.id);
        }
        await bridge.setCueGain(track.id, volume / 100);
        await bridge.playCue(track.id);
        setActiveId(track.id);
        setPlaying(true);
        return;
      }

      const element = audioRef.current;
      if (!element || !track.url) throw new Error('В браузере файл нужно добавить заново после обновления страницы.');
      if (activeId === track.id && !element.paused) {
        element.pause();
        setPlaying(false);
        return;
      }
      if (activeId === track.id && element.paused && element.currentSrc === track.url) {
        await element.play();
        setPlaying(true);
        return;
      }
      element.pause();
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
        if (playing) await bridge.pauseCue(activeTrack.id);
        else await bridge.playCue(activeTrack.id);
      } else if (element) {
        if (element.paused) await element.play();
        else element.pause();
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
      if (bridge && activeTrack && nativeReady) await bridge.setCueGain(activeTrack.id, value / 100);
      else if (audioRef.current) audioRef.current.volume = value / 100;
    } catch { setMessage('Не удалось изменить громкость.'); }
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
        <button className="wavePrimaryButton" disabled={busy || (!!bridge && !nativeReady)} onClick={() => bridge ? void addNativeFiles() : inputRef.current?.click()}>
          <FolderPlus size={16}/> {busy ? 'Добавляем…' : 'Добавить файлы'}
        </button>
        {!bridge && <input ref={inputRef} className="waveHiddenInput" type="file" multiple accept=".wav,.mp3,.flac,audio/*" onChange={addBrowserFiles}/>}
      </div>

      <div className="waveEngineStatus">
        <span className={bridge && nativeReady ? 'on' : 'off'}/>
        <b>{bridge ? (nativeReady ? 'WAVECORE · WASAPI' : 'WAVECORE OFFLINE') : 'BROWSER AUDIO'}</b>
        <small>{bridge ? (nativeReady ? 'Нативный аудиодвижок подключён' : backendError || 'Ожидание запуска аудиодвижка') : 'Локальные файлы воспроизводятся средствами браузера'}</small>
      </div>

      {message && <div className="waveInlineMessage">{message}</div>}

      <div className="localMusicLayout">
        <div className="localTrackList">
          <div className="localTrackListHeader"><span><ListMusic size={15}/> БИБЛИОТЕКА</span><small>{tracks.length} ФАЙЛОВ</small></div>
          {tracks.length ? tracks.map((track, index) => (
            <article key={track.id} className={'localTrackRow ' + (activeId === track.id ? 'active' : '')}>
              <button className="localTrackPlay" onClick={() => void playTrack(track)} disabled={busy || (!!bridge && !nativeReady)}>
                <span className="localTrackIndex">{activeId === track.id && playing ? <span className="localPlayingBars"><i/><i/><i/></span> : String(index + 1).padStart(2, '0')}</span>
                <span className="localTrackIcon"><FileAudio size={19}/></span>
                <span className="localTrackInfo"><b>{track.name}</b><small>{formatSize(track.size)} · {track.filePath ? 'Локальный файл' : 'Файл браузерной сессии'}</small></span>
              </button>
              <button className="localTrackRemove" title="Удалить из библиотеки" onClick={() => removeTrack(track)}>×</button>
            </article>
          )) : (
            <div className="localMusicEmpty"><Disc3 size={34}/><b>Библиотека пока пуста</b><span>Добавь WAV, MP3 или FLAC с компьютера.</span></div>
          )}
        </div>

        <aside className="localNowPlaying">
          <div className={'localDisc ' + (playing ? 'playing' : '')}><Disc3 size={45}/><span/></div>
          <div className="eyebrow">NOW PLAYING</div>
          <h3>{activeTrack?.name || 'Ничего не играет'}</h3>
          <p>{activeTrack ? (bridge ? 'WAVECORE native playback' : 'Browser audio playback') : 'Выбери композицию в библиотеке'}</p>
          <div className="localProgress">
            <input type="range" min="0" max={Math.max(1, duration)} step="0.1" value={Math.min(position, duration || 0)} disabled={!activeTrack || duration <= 0} onChange={event => void seek(Number(event.target.value))}/>
            <div><small>{formatTime(position)}</small><small>{formatTime(duration)}</small></div>
          </div>
          <div className="localTransport">
            <button title="Предыдущий трек" disabled={!tracks.length} onClick={() => stepTrack(-1)}><SkipBack size={18}/></button>
            <button className="main" title={playing ? 'Пауза' : 'Воспроизвести'} disabled={!activeTrack || busy} onClick={() => void pauseOrResume()}>{playing ? <Pause size={21} fill="currentColor"/> : <Play size={21} fill="currentColor"/>}</button>
            <button title="Следующий трек" disabled={!tracks.length} onClick={() => stepTrack(1)}><SkipForward size={18}/></button>
            <button title="Стоп" disabled={!activeTrack} onClick={() => void stop()}><Square size={16}/></button>
          </div>
          <div className="localVolume"><Volume2 size={16}/><input aria-label="Громкость локального плеера" type="range" min="0" max="100" value={volume} onChange={event => void changeVolume(Number(event.target.value))}/><small>{volume}%</small></div>
        </aside>
      </div>
    </section>
  );
}
