import { useEffect, useRef, useState } from 'react';
import { Disc3, FolderOpen, Globe2, Music2 } from 'lucide-react';
import MusicLibrary, { type DiscoveryTrack } from './MusicLibrary';
import LocalMusicPlayer from './wavecore/LocalMusicPlayer';

type Props = {
  artistToOpen: string;
  onArtistOpened: () => void;
  onPlay: (track: DiscoveryTrack) => void;
  onAddToPlaylist: (track: DiscoveryTrack) => void;
  activeTrackId: string | null;
  playing: boolean;
  onTracksChange: (tracks: DiscoveryTrack[]) => void;
  onEnterLocal: () => void;
};

type MusicTab = 'online' | 'local';

export default function MusicWorkspace(props: Props) {
  const [tab, setTab] = useState<MusicTab>(() => {
    try { return localStorage.getItem('wr-music-workspace-tab') === 'local' ? 'local' : 'online'; }
    catch { return 'online'; }
  });
  const initialLocalEntryHandled = useRef(false);

  useEffect(() => {
    if (props.artistToOpen) setTab('online');
  }, [props.artistToOpen]);

  useEffect(() => {
    if (!initialLocalEntryHandled.current && tab === 'local' && !props.artistToOpen) {
      initialLocalEntryHandled.current = true;
      props.onEnterLocal();
    }
  }, [tab, props.artistToOpen, props.onEnterLocal]);

  const chooseTab = (next: MusicTab) => {
    if (next === tab) return;
    if (next === 'local') {
      initialLocalEntryHandled.current = true;
      props.onEnterLocal();
    }
    setTab(next);
    try { localStorage.setItem('wr-music-workspace-tab', next); } catch { /* Private browsing. */ }
  };

  return (
    <section className="musicWorkspace">
      <div className="waveWorkspaceHeading">
        <div>
          <div className="eyebrow">WAVEROOM · MUSIC WORKSPACE</div>
          <h1>MUSIC</h1>
          <p>Онлайн-каталог и локальная музыкальная библиотека в одном рабочем пространстве.</p>
        </div>
        <div className="waveWorkspaceMark"><Disc3 size={34}/><span>WAVECORE READY</span></div>
      </div>

      <div className="waveWorkspaceTabs" role="tablist" aria-label="Режим MUSIC">
        <button type="button" className={tab === 'online' ? 'active' : ''} onClick={() => chooseTab('online')} role="tab" aria-selected={tab === 'online'}>
          <Globe2 size={16}/> ONLINE DISCOVERY
        </button>
        <button type="button" className={tab === 'local' ? 'active' : ''} onClick={() => chooseTab('local')} role="tab" aria-selected={tab === 'local'}>
          <FolderOpen size={16}/> LOCAL LIBRARY
        </button>
      </div>

      {tab === 'online'
        ? <MusicLibrary {...props}/>
        : <LocalMusicPlayer/>}
    </section>
  );
}
