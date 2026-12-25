import { useEffect, useMemo, useRef, useState } from 'react';
import { type DiscoveryTrack } from './MusicLibrary';
import MusicWorkspace from './MusicWorkspace';
import ShowWorkspace from './ShowWorkspace';
import { getWaveCoreBridge } from './wavecore/bridge';
import VoiceSearchButton from './VoiceSearchButton';
import { Activity, AudioLines, Heart, History, Home, ListMusic, Radio, Search, Settings2, SkipBack, SkipForward, Play, Pause, Volume2, VolumeX, Waves, Signal, LoaderCircle, Maximize2, X, Plus, SlidersHorizontal, ListPlus, Repeat2, Music2, Download, FolderInput, EyeOff, Undo2, Shuffle, Clapperboard } from 'lucide-react';

const WAVEROOM_ICON = typeof window !== 'undefined' && window.location.protocol === 'file:' ? './icon.svg' : '/WAVEROOM/icon.svg';

type Station={stationuuid:string;name:string;country:string;countrycode?:string;tags:string;url_resolved:string;fallbackUrls?:string[];favicon:string;bitrate:number;codec:string;lastcheckok?:number|boolean;lastchecktime_iso8601?:string;hls?:number;clickcount?:number};
type StationHealth={failures:number;checkedAt:number};
const STATION_HEALTH_RECHECK_MS=10*60*1000;
const STATION_HEALTH_STORAGE_KEY='wr-station-health-v1';

function probeStationSource(url:string):Promise<boolean>{
 return new Promise(resolve=>{
  const probe=document.createElement('audio');
  let settled=false;
  let timer=0;
  const finish=(working:boolean)=>{
   if(settled)return;
   settled=true;
   window.clearTimeout(timer);
   probe.removeEventListener('playing',onPlaying);
   probe.removeEventListener('canplay',onCanPlay);
   probe.removeEventListener('error',onError);
   probe.pause();
   probe.removeAttribute('src');
   probe.load();
   resolve(working);
  };
  const onPlaying=()=>finish(true);
  const onCanPlay=()=>finish(probe.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA);
  const onError=()=>finish(false);
  probe.preload='auto';
  probe.muted=true;
  probe.volume=0;
  probe.addEventListener('playing',onPlaying,{once:true});
  probe.addEventListener('canplay',onCanPlay,{once:true});
  probe.addEventListener('error',onError,{once:true});
  timer=window.setTimeout(()=>finish(probe.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA),6500);
  probe.src=url;
  probe.load();
  void probe.play().catch(()=>finish(false));
 });
}

async function probeStationStream(station:Station):Promise<boolean>{
 const sources=[station.url_resolved,...(station.fallbackUrls||[])].filter(Boolean);
 for(const source of sources){
  try{if(await probeStationSource(source))return true;}catch{/* Try the next stream URL. */}
 }
 return false;
}
type GenreAuditRow={name:string;count:number;status:'found'|'empty'|'error'};
type Genre={name:string;sub:string;tag:string;detail:string[]};
const API_HOSTS=['https://all.api.radio-browser.info/json','https://de1.api.radio-browser.info/json','https://nl1.api.radio-browser.info/json'];
async function radioFetch(path:string):Promise<Response>{
 let lastError:unknown;
 for(const host of API_HOSTS){
  try{
   const response=await fetch(host+path,{headers:{'Accept':'application/json','User-Agent':'WAVEROOM/0.2.0'},signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw new Error('Radio Browser HTTP '+response.status);
   return response;
  }catch(error){lastError=error;}
 }
 throw lastError instanceof Error?lastError:new Error('Radio Browser недоступен');
}
const stationSearchCache=new Map<string,{expires:number;data:Station[]}>();
async function fetchStationSearch(params:Record<string,string>,forceRefresh=false):Promise<Station[]>{
 const normalized={...params,limit:'120',hidebroken:params.hidebroken??'true',lastcheckok:params.lastcheckok??'true',bitrateMin:params.bitrateMin??'192',order:'clickcount',reverse:'true'};
 const cacheKey=JSON.stringify(Object.entries(normalized).sort(([a],[b])=>a.localeCompare(b)));
 const cached=stationSearchCache.get(cacheKey);
 if(!forceRefresh&&cached&&cached.expires>Date.now())return cached.data;
 const query=new URLSearchParams(normalized);
 const response=await radioFetch('/stations/search?'+query.toString());
 const data=await response.json();
 if(!Array.isArray(data))throw new Error('Сервис вернул некорректный каталог');
 // WAVEROOM is hosted over HTTPS: HTTP audio streams are blocked by browsers as mixed content.
 // Keep only recently checked, online HTTPS streams to avoid dead cards and failed playback.
 const stations=data.filter((s:Station)=>{
  if(!s.url_resolved||Number(s.bitrate)<Number(normalized.bitrateMin||0))return false;
  try{return new URL(s.url_resolved).protocol==='https:';}catch{return false;}
 });
 stationSearchCache.set(cacheKey,{expires:Date.now()+60_000,data:stations});
 return stations;
}
function uniqueStations(groups:Station[][]):Station[]{
 const seen=new Set<string>();
 return groups.flat().filter(s=>{
  const keys=[s.stationuuid,String(s.url_resolved||'').trim().toLowerCase()].filter(Boolean);
  if(keys.some(key=>seen.has(key)))return false;
  keys.forEach(key=>seen.add(key));
  return true;
 });
}
const RECORD_CHANNELS:Station[]=[
 ['liquid-funk','Liquid Funk','liquid funk, drum and bass','liquidfunk'],
 ['neurofunk','Neurofunk','neurofunk, drum and bass','neurofunk'],
 ['jungle','Jungle','jungle, drum and bass','jungle'],
 ['dubstep','Dubstep','dubstep','dub'],
 ['deep','Deep','deep house, house','deep'],
 ['tech-house','Tech House','tech house, house','techouse'],
 ['afro-house','Afro House','afro house, house','afrohouse'],
 ['techno','Techno','techno','techno'],
 ['ambient','Ambient','ambient','ambient'],
 ['chillout','Chill-Out','chillout, downtempo','chil'],
 ['breaks','Breaks','breaks, electronic','brks'],
 ['discofunk','Disco/Funk','disco, funk, soul','discofunk'],
 ['reggae','Reggae','reggae','reggae'],
 ['trance','Trancemission','trance, uplifting trance','tm'],
 ['progressive','Progressive','progressive house, progressive','progressive'],
 ['record','Record','electronic, dance','rr_main']
].map(([id,name,tags,slug])=>({stationuuid:'record-'+id,name:'Radio Record — '+name,country:'Russia',countrycode:'RU',tags:tags+', radio record',url_resolved:'https://radiorecord.hostingradio.ru/'+slug+'96.aacp',fallbackUrls:id==='record'?['https://icecast-record.cdnvideo.ru/record']:[],favicon:'https://radiorecord.ru/favicon.ico',bitrate:96,codec:'AAC',clickcount:1000000000} as Station));
const RECORD_GENRES:Record<string,string[]>={
 'Liquid Funk':['liquid-funk'],'Neurofunk':['neurofunk'],'Jungle':['jungle'],'Dubstep':['dubstep'],'Deep House':['deep'],'Tech House':['tech-house'],'Afro House':['afro-house'],'Techno':['techno'],'Ambient':['ambient'],'Dark Ambient':['ambient'],'Downtempo':['chillout'],'Chillout':['chillout'],'Disco & Funk':['discofunk'],'Funk':['discofunk'],'Nu Disco':['discofunk'],'Reggae':['reggae'],'Roots Reggae':['reggae'],'Trance':['trance'],'Uplifting Trance':['trance'],'Progressive House':['progressive'],'Progressive Trance':['progressive'],'Drum & Bass':['liquid-funk','neurofunk','jungle']
};
const GENRE_TERMS:Record<string,string[]>={
 'Drum & Bass':['drum and bass','drum & bass','drum n bass','dnb'],
 'Liquid Funk':['liquid funk','liquid dnb','liquid drum and bass','liquid drum & bass'],
 'Neurofunk':['neurofunk','neuro funk'],
 'Jungle':['jungle','ragga jungle'],
 'Jump Up':['jump up','jumpup'],
 'Dancefloor':['dancefloor dnb','dancefloor drum and bass','dancefloor'],
 'Atmospheric DnB':['atmospheric dnb','atmospheric drum and bass','intelligent dnb','intelligent drum and bass','ambient drum and bass','atmospheric'],
 'House':['house'],
 'Deep House':['deep house'],
 'Afro House':['afro house'],
 'Tech House':['tech house'],
 'Progressive House':['progressive house'],
 'Minimal House':['minimal house','microhouse'],
 'Soulful House':['soulful house',' soulful'],
 'Techno':['techno'],
 'Melodic Techno':['melodic techno'],
 'Peak Time':['peak time techno','peak time'],
 'Industrial':['industrial techno','industrial'],
 'Hypnotic':['hypnotic techno','hypnotic'],
 'Minimal':['minimal techno','minimal'],
 'Hard Techno':['hard techno'],
 'Trance':['trance'],
 'Uplifting Trance':['uplifting trance'],
 'Psytrance':['psytrance','psy trance','psych trance'],
 'Progressive Trance':['progressive trance'],
 'Vocal Trance':['vocal trance'],
 'Classic Trance':['classic trance','oldschool trance'],
 'Dubstep':['dubstep'],
 'Deep Dubstep':['deep dubstep','140 dubstep','deep 140'],
 'Riddim':['riddim dubstep','riddim'],
 'Brostep':['brostep'],
 '140':['140 dubstep','140 bpm','140'],
 'Future Garage':['future garage'],
 'Ambient':['ambient'],
 'Dark Ambient':['dark ambient'],
 'Space Ambient':['space ambient','space music'],
 'Drone':['drone ambient','drone'],
 'Downtempo':['downtempo'],
 'Chillout':['chillout','chill out'],
 'Hip-Hop':['hip hop','hip-hop','rap'],
 'Boom Bap':['boom bap'],
 'Trap':['trap'],
 'Jazz Rap':['jazz rap'],
 'Lo-Fi Hip-Hop':['lofi hip hop','lo-fi hip-hop','lofi'],
 'Old School':['old school hip hop','old school rap'],
 'Rock':['rock'],
 'Alternative Rock':['alternative rock','alt rock'],
 'Indie Rock':['indie rock'],
 'Classic Rock':['classic rock'],
 'Post-Rock':['post rock','post-rock'],
 'Hard Rock':['hard rock'],
 'Jazz & Blues':['jazz','blues'],
 'Jazz Fusion':['jazz fusion','fusion jazz'],
 'Smooth Jazz':['smooth jazz'],
 'Bebop':['bebop','be-bop'],
 'Blues':['blues'],
 'Nu Jazz':['nu jazz','nu-jazz'],
 'Disco & Funk':['disco','funk'],
 'Nu Disco':['nu disco','nu-disco'],
 'Funk':['funk'],
 'Soul':['soul'],
 'Italo Disco':['italo disco'],
 'Boogie':['boogie','boogie funk'],
 'Reggae & Dub':['reggae','dub'],
 'Roots Reggae':['roots reggae','roots'],
 'Dub':['dub reggae','dub'],
 'Dancehall':['dancehall'],
 'Dub Techno':['dub techno'],
 'Ska':['ska'],
 'Classical':['classical','classic'],
 'Orchestral':['orchestral','orchestra'],
 'Piano':['piano'],
 'Opera':['opera'],
 'Baroque':['baroque'],
 'Modern Classical':['modern classical','contemporary classical']
};
const normTag=(value:string)=>value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
async function findStationsByGenre(term:string,forceRefresh=false):Promise<Station[]>{
 const aliases=(GENRE_TERMS[term]||[term.toLowerCase()]).map(normTag).filter(Boolean);
 // Exact tags prevent unrelated genres from leaking into the results.
 const requests:Promise<Station[]>[]=aliases.map(tag=>fetchStationSearch({tag,tagExact:'true',...(term==='Liquid Funk'?{bitrateMin:'0'}:{})},forceRefresh));
 const liquidNames=['Liquid DnB','Bassdrive','DnB Liquified','Innersence Radio','Radio Record — Liquid Funk','Dutch Delite Drum and Bass','Future Pressure Radio','Different Drumz DnB Radio','DNB FM','Liquid DnB Station'];
 if(term==='Liquid Funk')requests.push(...liquidNames.map(name=>fetchStationSearch({name,bitrateMin:'0'},forceRefresh)));
 if(term==='Atmospheric DnB'){
  requests.push(
   fetchStationSearch({tagList:'atmospheric,drum and bass'},forceRefresh),
   fetchStationSearch({tagList:'intelligent,drum and bass'},forceRefresh),
   fetchStationSearch({tagList:'ambient,drum and bass'},forceRefresh),
   fetchStationSearch({tagList:'atmospheric,dnb'},forceRefresh),
   fetchStationSearch({tagList:'intelligent,dnb'},forceRefresh)
  );
 }
 const recordMatches=RECORD_CHANNELS.filter(station=>(RECORD_GENRES[term]||[]).some(id=>station.stationuuid==='record-'+id));
 const settled=await Promise.allSettled(requests);
 const successful=settled.filter((r):r is PromiseFulfilledResult<Station[]>=>r.status==='fulfilled');
 const liquidMatches=term==='Liquid Funk'?uniqueStations(successful.map(r=>r.value)).filter(station=>{
  const n=normTag(station.name);
  return liquidNames.some(name=>{
   const q=normTag(name);
   return n===q||n.includes(q)||q.includes(n);
  });
 }):[];
 if(!successful.length&&!recordMatches.length&&!liquidMatches.length)throw new Error('Radio Browser API недоступен');
 const candidates=uniqueStations(successful.map(r=>r.value)).sort((a,b)=>(Number((b as any).clickcount)||0)-(Number((a as any).clickcount)||0));
 return uniqueStations([candidates,recordMatches,liquidMatches]).filter(station=>{
  const tags=(station.tags||'').split(',').map(normTag).filter(Boolean);
  const directMatch=tags.some(tag=>aliases.includes(tag)) || recordMatches.some(record=>record.stationuuid===station.stationuuid) || liquidMatches.some(match=>match.stationuuid===station.stationuuid);
  const atmosphericDnbMatch=term==='Atmospheric DnB'
   && tags.some(tag=>['atmospheric','intelligent','ambient','intelligent dnb','atmospheric dnb','atmospheric drum and bass','ambient drum and bass'].includes(tag))
   && tags.some(tag=>['drum and bass','drum n bass','dnb','drum bass'].includes(tag));
  return directMatch||atmosphericDnbMatch;
 }).slice(0,100);
}
const genres:Genre[]=[
{name:'Drum & Bass',sub:'Liquid • Neurofunk • Jungle',tag:'drum and bass',detail:['Liquid Funk','Neurofunk','Jungle','Jump Up','Dancefloor','Atmospheric DnB']},
{name:'House',sub:'Deep • Afro • Tech • Progressive',tag:'house',detail:['Deep House','Afro House','Tech House','Progressive House','Minimal House','Soulful House']},
{name:'Techno',sub:'Melodic • Industrial • Minimal',tag:'techno',detail:['Melodic Techno','Peak Time','Industrial','Hypnotic','Minimal','Hard Techno']},
{name:'Trance',sub:'Uplifting • Psy • Progressive',tag:'trance',detail:['Uplifting Trance','Psytrance','Progressive Trance','Vocal Trance','Classic Trance']},
{name:'Dubstep',sub:'Deep • Riddim • Brostep',tag:'dubstep',detail:['Deep Dubstep','Riddim','Brostep','140','Future Garage']},
{name:'Ambient',sub:'Atmospheric • Downtempo',tag:'ambient',detail:['Dark Ambient','Space Ambient','Drone','Downtempo','Chillout']},
{name:'Hip-Hop',sub:'Rap • Boom Bap • Trap',tag:'hip hop',detail:['Boom Bap','Trap','Jazz Rap','Lo-Fi Hip-Hop','Old School']},
{name:'Rock',sub:'Alternative • Indie • Classic',tag:'rock',detail:['Alternative Rock','Indie Rock','Classic Rock','Post-Rock','Hard Rock']},
{name:'Jazz & Blues',sub:'Modern • Classic • Fusion',tag:'jazz',detail:['Jazz Fusion','Smooth Jazz','Bebop','Blues','Nu Jazz']},
{name:'Disco & Funk',sub:'Nu Disco • Soul • Funk',tag:'disco',detail:['Nu Disco','Funk','Soul','Italo Disco','Boogie']},
{name:'Reggae & Dub',sub:'Roots • Dancehall • Dub',tag:'reggae',detail:['Roots Reggae','Dub','Dancehall','Dub Techno','Ska']},
{name:'Classical',sub:'Orchestral • Piano • Opera',tag:'classical',detail:['Orchestral','Piano','Opera','Baroque','Modern Classical']},
{name:'Российские станции',sub:'Россия • Все музыкальные форматы',tag:'russian-stations',detail:[]}
];
const safeParse=<T,>(key:string,fallback:T):T=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}};
type PlaybackSnapshot={section:string;current:Station|null;discoveryTrack:DiscoveryTrack|null;discoveryTracks:DiscoveryTrack[];streamUrl:string;time:number;wasPlaying:boolean};
const readPlaybackSnapshot=():PlaybackSnapshot|null=>{try{return JSON.parse(localStorage.getItem('wr-playback-snapshot')||'null')}catch{return null}};
const initialPlaybackSnapshot=readPlaybackSnapshot();
function appArtworkFallback(event:React.SyntheticEvent<HTMLImageElement>){const image=event.currentTarget;if(image.dataset.waveroomFallback==='true'){image.style.display='none';return;}image.dataset.waveroomFallback='true';image.src=WAVEROOM_ICON;}
type NowPlayingInfo={title:string;artist?:string};
type UserPlaylist={id:string;name:string;tracks:DiscoveryTrack[];shuffle?:boolean};
async function fetchNowPlaying(station:Station):Promise<NowPlayingInfo|null>{
 try{
  const stream=new URL(station.url_resolved);
  const endpoints=[new URL('/status-json.xsl',stream.origin).toString(),new URL('/stats?sid=1&json=1',stream.origin).toString()];
  for(const endpoint of endpoints){
   try{
    const response=await fetch(endpoint,{signal:AbortSignal.timeout(4500),headers:{'Accept':'application/json'}});
    if(!response.ok)continue;
    const data=await response.json();
    const raw=data?.icestats?.source;
    const sources=Array.isArray(raw)?raw:raw?[raw]:[];
    const source=sources.find((x:any)=>x.listenurl===station.url_resolved||x.server_name||x.title)||sources[0];
    const title=String(source?.title||data?.songtitle||data?.song||'').trim();
    if(title)return {title};
   }catch{/* Station metadata may be unavailable or blocked by CORS. */}
  }
 }catch{/* Invalid stream URL. */}
 return null;
}

export default function App(){
 const audio=useRef<HTMLAudioElement>(null),preloadedTrack=useRef<{id:string;url:string;audio:HTMLAudioElement}|null>(null),playRequest=useRef(0);
 const audioContext=useRef<AudioContext|null>(null),analyser=useRef<AnalyserNode|null>(null),audioSource=useRef<MediaElementAudioSourceNode|null>(null),eqFilters=useRef<BiquadFilterNode[]>([]),visualFrame=useRef<number>(0);
 const [visualLevels,setVisualLevels]=useState<number[]>(Array.from({length:28},()=>.12));
 const [trackWaveform,setTrackWaveform]=useState<number[]>([]),[trackTime,setTrackTime]=useState(0),[trackDuration,setTrackDuration]=useState(0),[repeatTrack,setRepeatTrack]=useState(false);
 const [discoveryTrack,setDiscoveryTrack]=useState<DiscoveryTrack|null>(()=>initialPlaybackSnapshot?.discoveryTrack||null),[discoveryTracks,setDiscoveryTracks]=useState<DiscoveryTrack[]>(()=>initialPlaybackSnapshot?.discoveryTracks||[]),[stations,setStations]=useState<Station[]>([]),[stationHealth,setStationHealth]=useState<Record<string,StationHealth>>(()=>safeParse(STATION_HEALTH_STORAGE_KEY,{})),[activeGenre,setActiveGenre]=useState(''),[refreshingGenre,setRefreshingGenre]=useState(false),[protectedByGenre,setProtectedByGenre]=useState<Record<string,Station[]>>(()=>safeParse('wr-protected-stations',{})),[manualGenreAssignments,setManualGenreAssignments]=useState<Record<string,{genre:string;station:Station}>>(()=>safeParse('wr-manual-genre-assignments',{})),[movingStationId,setMovingStationId]=useState(''),[hiddenStations,setHiddenStations]=useState<Station[]>(()=>safeParse('wr-hidden-stations',[])),[current,setCurrent]=useState<Station|null>(()=>initialPlaybackSnapshot?.current||null),[playing,setPlaying]=useState(false),[loading,setLoading]=useState(false),[query,setQuery]=useState(''),[section,setSection]=useState(()=>initialPlaybackSnapshot?.section||'Обзор');
 const [favorites,setFavorites]=useState<Station[]>(()=>safeParse('wr-favorites',[])),[history,setHistory]=useState<Station[]>(()=>safeParse('wr-history',[]));
 const [playlists,setPlaylists]=useState<UserPlaylist[]>(()=>safeParse('wr-user-playlists-v1',[])),[playlistDialog,setPlaylistDialog]=useState(false),[playlistTarget,setPlaylistTarget]=useState<DiscoveryTrack|null>(null),[playlistName,setPlaylistName]=useState(''),[expandedPlaylistId,setExpandedPlaylistId]=useState<string|null>(null);
 const [volume,setVolume]=useState(72),[muted,setMuted]=useState(false),[volumeOpen,setVolumeOpen]=useState(false),[nowPlaying,setNowPlaying]=useState<NowPlayingInfo|null>(null),[error,setError]=useState(''),[minBitrate,setMinBitrate]=useState(192),[fullPlayer,setFullPlayer]=useState(false),[selectedGenre,setSelectedGenre]=useState<Genre|null>(null),[eqOpen,setEqOpen]=useState(false),[eqEnabled,setEqEnabled]=useState(true),[eqValues,setEqValues]=useState<number[]>(()=>safeParse('wr-eq-values',[0,0,0,0,0])),[installPrompt,setInstallPrompt]=useState<any>(null),[installHelp,setInstallHelp]=useState(false);
 const [genreAudit,setGenreAudit]=useState<GenreAuditRow[]>([]),[auditRunning,setAuditRunning]=useState(false),[auditProgress,setAuditProgress]=useState(0);
 const [yandexSearchCopied,setYandexSearchCopied]=useState(false),[trackSearchOpen,setTrackSearchOpen]=useState(false);
 const [swipeDirection,setSwipeDirection]=useState<'left'|'right'>('left'),[fullPlayerClosing,setFullPlayerClosing]=useState(false);
 const playbackRestored=useRef(false);
 const [artistToOpen,setArtistToOpen]=useState('');
 const [stationChecksActive,setStationChecksActive]=useState(false);
 const [manualStationCheck,setManualStationCheck]=useState(false);
 const [manualCheckProgress,setManualCheckProgress]=useState(0);
 const [manualCheckTotal,setManualCheckTotal]=useState(0);
 const [manualCheckGenre,setManualCheckGenre]=useState('');
 const [manualCheckResult,setManualCheckResult]=useState<{genre:string;text:string}|null>(null);
 const [genreRefreshResult,setGenreRefreshResult]=useState<{genre:string;text:string;failed?:boolean}|null>(null);
 const stationHealthRef=useRef(stationHealth);
 stationHealthRef.current=stationHealth;
 const stationsRef=useRef(stations);
 stationsRef.current=stations;
 const stationPlaybackRef=useRef({stationuuid:'',playing:false});
 stationPlaybackRef.current={stationuuid:current?.stationuuid||'',playing};
 const stationProbeInFlight=useRef(new Set<string>());
 const stationProbeRun=useRef(false);
 const runStationCheckRef=useRef<()=>void>(()=>{});
 const openArtistFromPlayer=(artist:string)=>{if(!artist.trim())return;setArtistToOpen(artist);setSection('Music');};
 useEffect(()=>{try{localStorage.setItem(STATION_HEALTH_STORAGE_KEY,JSON.stringify(stationHealth));}catch{}},[stationHealth]);
 useEffect(()=>{
  let disposed=false;
  const runCheck=async()=>{
   if(disposed||stationProbeRun.current||document.visibilityState!=='visible')return;
   const now=Date.now();
   const candidates=stationsRef.current.filter(station=>{
    const id=station.stationuuid;
    const previous=stationHealthRef.current[id];
    if(stationProbeInFlight.current.has(id))return false;
    if(stationPlaybackRef.current.stationuuid===id)return false;
    return !previous||now-previous.checkedAt>=STATION_HEALTH_RECHECK_MS;
   });
   if(!candidates.length)return;
   stationProbeRun.current=true;
   setStationChecksActive(true);
   let cursor=0;
   const worker=async()=>{
    while(!disposed){
     const station=candidates[cursor++];
     if(!station)return;
     const id=station.stationuuid;
     if(stationProbeInFlight.current.has(id)||stationPlaybackRef.current.stationuuid===id)continue;
     stationProbeInFlight.current.add(id);
     try{
      const working=await probeStationStream(station);
      if(!disposed){
       const checkedAt=Date.now();
       setStationHealth(previous=>{
        const failures=working?0:(previous[id]?.failures||0)+1;
        return {...previous,[id]:{failures,checkedAt}};
       });
      }
     }finally{
      stationProbeInFlight.current.delete(id);
     }
    }
   };
   try{await Promise.all(Array.from({length:Math.min(3,candidates.length)},()=>worker()));}
   finally{
    stationProbeRun.current=false;
    if(!disposed)setStationChecksActive(false);
   }
  };
  runStationCheckRef.current=()=>{void runCheck();};
  void runCheck();
  const interval=window.setInterval(()=>void runCheck(),2*60*1000);
  const onVisibility=()=>{if(document.visibilityState==='visible')void runCheck();};
  document.addEventListener('visibilitychange',onVisibility);
  return ()=>{
   disposed=true;
   window.clearInterval(interval);
   document.removeEventListener('visibilitychange',onVisibility);
   runStationCheckRef.current=()=>{};
  };
 },[]);
 useEffect(()=>{if(stations.length)runStationCheckRef.current();},[stations]);
 useEffect(()=>{
  const saved=initialPlaybackSnapshot;
  const element=audio.current;
  if(!saved||!element){playbackRestored.current=true;return;}
  if(saved.streamUrl&&(saved.current||saved.discoveryTrack)){
   element.src=saved.streamUrl;
   element.load();
   const restorePosition=()=>{if(saved.time>0&&Number.isFinite(element.duration)&&element.duration>saved.time)element.currentTime=saved.time;};
   element.addEventListener('loadedmetadata',restorePosition,{once:true});
   if(saved.wasPlaying){
    void element.play().then(()=>setPlaying(true)).catch(()=>{setPlaying(false);setError('Нажми Play, чтобы продолжить воспроизведение после обновления страницы.');}).finally(()=>{playbackRestored.current=true;});
   }else playbackRestored.current=true;
  }else playbackRestored.current=true;
 },[]);
 useEffect(()=>{
  if(!playbackRestored.current)return;
  const element=audio.current;
  const snapshot:PlaybackSnapshot={section,current,discoveryTrack,discoveryTracks,streamUrl:element?.currentSrc||element?.src||'',time:element?.currentTime||0,wasPlaying:!!element&&!element.paused};
  try{localStorage.setItem('wr-playback-snapshot',JSON.stringify(snapshot));}catch{}
 },[section,current,discoveryTrack,discoveryTracks,playing]);
 useEffect(()=>{
  const element=audio.current;if(!element)return;
  const save=()=>{if(!playbackRestored.current)return;try{const previous=readPlaybackSnapshot();if(previous)localStorage.setItem('wr-playback-snapshot',JSON.stringify({...previous,streamUrl:element.currentSrc||element.src||previous.streamUrl,time:element.currentTime||0,wasPlaying:!element.paused}));}catch{}};
  element.addEventListener('timeupdate',save);window.addEventListener('pagehide',save);
  return()=>{element.removeEventListener('timeupdate',save);window.removeEventListener('pagehide',save);};
 },[]);

 const searchTrackOn=(provider:'yandex'|'spotify'|'soundcloud')=>{
  if(!discoveryTrack)return;
  const trackName=[discoveryTrack.title,discoveryTrack.artist].map(value=>value.trim()).filter(Boolean).join(' ').trim();
  const yandexUrl=new URL('https://music.yandex.ru/search/');
  yandexUrl.searchParams.set('text',trackName);
  const soundCloudUrl=new URL('https://soundcloud.com/search');
  soundCloudUrl.searchParams.set('q',trackName);
  const urls={
   yandex:yandexUrl.toString(),
   spotify:'https://open.spotify.com/search/'+encodeURIComponent(trackName),
   soundcloud:soundCloudUrl.toString()
  };
  const tab=window.open(urls[provider],'_blank');
  if(tab)tab.opener=null;
  else window.alert('Браузер заблокировал новую вкладку. Разреши всплывающие окна для WAVEROOM. Запрос уже подготовлен: '+trackName);
  setTrackSearchOpen(false);
 };
 const copyTrackName=async()=>{
  if(!discoveryTrack)return;
  const trackName=[discoveryTrack.title,discoveryTrack.artist].filter(Boolean).join(' ');
  try{
   if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(trackName);
   else{
    const field=document.createElement('textarea');field.value=trackName;field.style.position='fixed';field.style.opacity='0';document.body.appendChild(field);field.select();document.execCommand('copy');field.remove();
   }
   setYandexSearchCopied(true);window.setTimeout(()=>setYandexSearchCopied(false),2200);
  }catch{window.alert('Не удалось скопировать название.');}
 };
 const stationSeed=useMemo(()=>{const id=current?.stationuuid||'waveroom';let h=0;for(let i=0;i<id.length;i++)h=(h*31+id.charCodeAt(i))>>>0;return h;},[current?.stationuuid]);
 useEffect(()=>{loadPopular();},[]);
 useEffect(()=>{const onPrompt=(event:Event)=>{event.preventDefault();setInstallPrompt(event);};const onInstalled=()=>{setInstallPrompt(null);setInstallHelp(false);};window.addEventListener('beforeinstallprompt',onPrompt);window.addEventListener('appinstalled',onInstalled);return()=>{window.removeEventListener('beforeinstallprompt',onPrompt);window.removeEventListener('appinstalled',onInstalled);};},[]);
 const installApp=async()=>{if(installPrompt){await installPrompt.prompt();const choice=await installPrompt.userChoice;if(choice?.outcome==='accepted')setInstallPrompt(null);}else setInstallHelp(true);};
 useEffect(()=>{localStorage.setItem('wr-favorites',JSON.stringify(favorites));},[favorites]);
 useEffect(()=>{localStorage.setItem('wr-protected-stations',JSON.stringify(protectedByGenre));},[protectedByGenre]);
 useEffect(()=>{localStorage.setItem('wr-manual-genre-assignments',JSON.stringify(manualGenreAssignments));},[manualGenreAssignments]);
 useEffect(()=>{localStorage.setItem('wr-hidden-stations',JSON.stringify(hiddenStations));},[hiddenStations]);
 useEffect(()=>{localStorage.setItem('wr-history',JSON.stringify(history.slice(0,40)));},[history]);
 useEffect(()=>{localStorage.removeItem('wr-queue');},[]);
 useEffect(()=>{localStorage.setItem('wr-user-playlists-v1',JSON.stringify(playlists));},[playlists]);
 useEffect(()=>{localStorage.setItem('wr-eq-values',JSON.stringify(eqValues));eqFilters.current.forEach((filter,i)=>{if(filter)filter.gain.setTargetAtTime(eqEnabled?eqValues[i]||0:0,audioContext.current?.currentTime||0,.04);});},[eqValues,eqEnabled]);
 useEffect(()=>{if(audio.current){audio.current.volume=volume/100;audio.current.muted=muted;}},[volume,muted]);
 useEffect(()=>{if(audio.current)audio.current.loop=!!discoveryTrack&&repeatTrack;},[discoveryTrack?.id,repeatTrack]);
 useEffect(()=>{let cancelled=false;const index=discoveryTrack?discoveryTracks.findIndex(track=>track.id===discoveryTrack.id):-1;const next=repeatTrack||discoveryTrack?.source==='funkwhale'?null:discoveryTracks[index+1];if(!next){preloadedTrack.current=null;return()=>{cancelled=true;};}if(preloadedTrack.current?.id===next.id)return()=>{cancelled=true;};(async()=>{for(const host of ['https://discoveryprovider.audius.co/v1','https://api.audius.co/v1']){try{const response=await fetch(host+'/tracks/'+encodeURIComponent(next.id)+'/stream?no_redirect=true&app_name=WAVEROOM',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000)});if(!response.ok)continue;const payload=await response.json();const value=payload?.data;const url=typeof value==='string'?value:typeof value?.url==='string'?value.url:'';if(!url.startsWith('https://'))continue;if(cancelled)return;const buffered=new Audio();buffered.preload='auto';buffered.src=url;buffered.load();preloadedTrack.current={id:next.id,url,audio:buffered};return;}catch{if(cancelled)return;}}})();return()=>{cancelled=true;};},[discoveryTrack?.id,discoveryTracks,repeatTrack]);

 useEffect(()=>{
  let active=true;
  setTrackTime(0);setTrackDuration(discoveryTrack?.duration||0);setTrackWaveform([]);
  if(!discoveryTrack)return;
  (async()=>{
   for(const host of ['https://api.audius.co/v1','https://discoveryprovider.audius.co/v1']){
    try{
     const response=await fetch(host+'/tracks/'+encodeURIComponent(discoveryTrack.id)+'/waveform?app_name=WAVEROOM',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(6500)});
     if(!response.ok)continue;
     const json=await response.json();if(!active)return;
     const payload=json?.data??json;
     const candidates=[payload?.samples,payload?.waveform,payload?.peaks,payload?.amplitude,payload?.data,payload?.envelope?.samples,payload?.envelope?.peaks,payload?.amplitude_envelope?.samples,...(payload&&typeof payload==='object'?Object.values(payload):[])];
     const values=candidates.find((value:any)=>Array.isArray(value)&&value.length&&value.every((v:any)=>typeof v==='number'||typeof v==='object'));
     if(Array.isArray(values)&&values.length){
      const parsed=values.map((v:any)=>{const n=typeof v==='number'?v:Number(v?.amplitude??v?.value??v?.peak??v?.max??0);return Number.isFinite(n)?Math.max(0,Math.min(1,n)):0;});
      if(parsed.length)setTrackWaveform(parsed);return;
     }
    }catch{}
   }
  })();
  return()=>{active=false;};
 },[discoveryTrack?.id]);
 useEffect(()=>{
  const el=audio.current;if(!el)return;
  if(!discoveryTrack){setTrackTime(0);return;}
  const update=()=>{setTrackTime(Number.isFinite(el.currentTime)?el.currentTime:0);if(Number.isFinite(el.duration)&&el.duration>0)setTrackDuration(el.duration);};
  el.addEventListener('timeupdate',update);el.addEventListener('loadedmetadata',update);el.addEventListener('durationchange',update);
  const timer=window.setInterval(()=>{if(!el.paused)update();},50);
  update();
  return()=>{window.clearInterval(timer);el.removeEventListener('timeupdate',update);el.removeEventListener('loadedmetadata',update);el.removeEventListener('durationchange',update);};
 },[discoveryTrack?.id]);
 const seekTrack=(value:number)=>{const el=audio.current;if(!el||!discoveryTrack||!Number.isFinite(value))return;const max=Number.isFinite(el.duration)&&el.duration>0?el.duration:trackDuration;if(max>0){el.currentTime=Math.max(0,Math.min(max,value));setTrackTime(el.currentTime);}};
 const formatTrackTime=(value:number)=>{const n=Math.max(0,Math.floor(Number.isFinite(value)?value:0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')};
 const waveformBars=trackWaveform;
 useEffect(()=>{
  if(!playing)return;
  const protectPlayback=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  window.addEventListener('beforeunload',protectPlayback);
  return()=>window.removeEventListener('beforeunload',protectPlayback);
 },[playing]);
 useEffect(()=>{
  if(!playing){cancelAnimationFrame(visualFrame.current);setVisualLevels(Array.from({length:28},(_,i)=>.08+Math.abs(Math.sin(i*.7+stationSeed%17))*.12));return;}
  let alive=true;const data=analyser.current?new Uint8Array(analyser.current.frequencyBinCount):null;
  const tick=()=>{if(!alive)return;if(analyser.current&&data){analyser.current.getByteFrequencyData(data);const count=28;const levels=Array.from({length:count},(_,i)=>{const bin=Math.min(data.length-1,Math.floor(Math.pow(i/count,1.65)*data.length));return Math.max(.06,data[bin]/255);});setVisualLevels(levels);}else{const t=performance.now()/1000;setVisualLevels(Array.from({length:28},(_,i)=>.12+Math.abs(Math.sin(t*(2.2+(stationSeed%9)*.13)+i*.61+stationSeed%31))*.45));}visualFrame.current=requestAnimationFrame(tick);};
  visualFrame.current=requestAnimationFrame(tick);return()=>{alive=false;cancelAnimationFrame(visualFrame.current);};
 },[playing,stationSeed]);
 useEffect(()=>{
  let active=true;
  let timer:number|undefined;
  setNowPlaying(null);
  if(!current||!playing)return;
  const refresh=async()=>{const info=await fetchNowPlaying(current);if(active)setNowPlaying(info);};
  void refresh();
  timer=window.setInterval(()=>void refresh(),15000);
  return ()=>{active=false;if(timer!==undefined)window.clearInterval(timer);};
 },[current?.stationuuid,playing]);
 async function runGenreAudit(){
  if(auditRunning)return;
  const terms=Array.from(new Set(genres.flatMap(g=>g.detail)));
  setAuditRunning(true);setAuditProgress(0);setGenreAudit([]);
  const rows:GenreAuditRow[]=[];
  for(let i=0;i<terms.length;i++){
   const name=terms[i];
   try{const found=await findStationsByGenre(name);rows.push({name,count:found.length,status:found.length?'found':'empty'});}
   catch{rows.push({name,count:0,status:'error'});}
   setGenreAudit([...rows]);setAuditProgress(i+1);
  }
  setAuditRunning(false);
 }
 async function loadGenreStations(term:string){
  setLoading(true);setError('');setActiveGenre(term);
  try{
   const allMatches=await findStationsByGenre(term);
   const isSubgenre=genres.some(genre=>genre.detail.includes(term));
   const ranked=allMatches.sort((a,b)=>(Number((b as any).clickcount)||0)-(Number((a as any).clickcount)||0));
   const pinned=protectedByGenre[term]||[];
   const manuallyAssigned=Object.values(manualGenreAssignments).filter(item=>item.genre===term).map(item=>item.station);
   const reassignedAway= new Set(Object.values(manualGenreAssignments).filter(item=>item.genre!==term).map(item=>item.station.stationuuid));
   const results=isSubgenre?uniqueStations([manuallyAssigned,pinned,ranked.filter(item=>!reassignedAway.has(item.stationuuid))]).slice(0,Math.max(20,pinned.length,manuallyAssigned.length)):uniqueStations([manuallyAssigned,ranked.filter(item=>!reassignedAway.has(item.stationuuid))]);
   setStations(results);setSection('Радио');setMinBitrate(192);
   if(!results.length)setError('В каталоге пока нет станций с подтверждённым тегом «'+term+'».');
  }catch{setError('Не удалось загрузить станции этого жанра.');}
  finally{setLoading(false);}
 }
 async function loadRussianStations(){
  setLoading(true);setError('');setActiveGenre('');
  try{
   const [byCountry,byLanguage]=await Promise.allSettled([
    fetchStationSearch({countrycode:'RU',bitrateMin:'0'}),
    fetchStationSearch({language:'russian',bitrateMin:'0'})
   ]);
   const apiStations:Station[]=[];
   if(byCountry.status==='fulfilled')apiStations.push(...byCountry.value);
   if(byLanguage.status==='fulfilled')apiStations.push(...byLanguage.value);
   const results=uniqueStations([apiStations,RECORD_CHANNELS]).sort((a,b)=>(Number(b.clickcount)||0)-(Number(a.clickcount)||0));
   setStations(results);setSection('Радио');setMinBitrate(0);
   if(!results.length)setError('Не удалось найти российские радиостанции. Проверь подключение и повтори попытку.');
   else if(byCountry.status==='rejected'&&byLanguage.status==='rejected')setError('Каталог Radio Browser недоступен. Показаны встроенные российские эфиры Radio Record.');
  }catch{setStations(RECORD_CHANNELS);setSection('Радио');setMinBitrate(0);setError('Каталог Radio Browser недоступен. Показаны встроенные российские эфиры Radio Record.');}
  finally{setLoading(false);}
 }
 async function checkGenreBroadcasts(){
  if(!activeGenre||manualStationCheck)return;
  if(stationProbeRun.current){
   setManualCheckResult({genre:activeGenre,text:'Уже выполняется фоновая проверка. Повтори запрос после её завершения.'});
   return;
  }
  const candidates=stations.filter(station=>station.stationuuid.startsWith('record-')||!minBitrate||station.bitrate>=minBitrate);
  if(!candidates.length){
   setManualCheckResult({genre:activeGenre,text:'В этом списке пока нет станций для проверки.'});
   return;
  }
  const checkedGenre=activeGenre;
  stationProbeRun.current=true;
  setStationChecksActive(true);
  setManualStationCheck(true);
  setManualCheckGenre(checkedGenre);
  setManualCheckProgress(0);
  setManualCheckTotal(candidates.length);
  setManualCheckResult(null);
  let cursor=0;
  let completed=0;
  let workingCount=0;
  let unavailableCount=0;
  const worker=async()=>{
   while(true){
    const station=candidates[cursor++];
    if(!station)return;
    const id=station.stationuuid;
    let working=false;
    try{
     if(stationProbeInFlight.current.has(id)){
      while(stationProbeInFlight.current.has(id))await new Promise(resolve=>window.setTimeout(resolve,150));
     }
     if(stationPlaybackRef.current.stationuuid===id&&stationPlaybackRef.current.playing)working=true;
     else{
      stationProbeInFlight.current.add(id);
      working=await probeStationStream(station);
     }
    }catch{working=false;}
    finally{stationProbeInFlight.current.delete(id);}
    if(working)workingCount++;else unavailableCount++;
    const checkedAt=Date.now();
    setStationHealth(previous=>({
     ...previous,
     [id]:{failures:working?0:Math.max(2,(previous[id]?.failures||0)+1),checkedAt}
    }));
    completed++;
    setManualCheckProgress(completed);
   }
  };
  try{
   await Promise.all(Array.from({length:Math.min(3,candidates.length)},()=>worker()));
   const summary=unavailableCount
    ?'Проверка завершена: '+workingCount+' работают, '+unavailableCount+' временно скрыты. Они вернутся автоматически, когда поток восстановится.'
    :'Проверка завершена: все '+workingCount+' станций доступны.';
   setManualCheckResult({genre:checkedGenre,text:summary});
  }catch{
   setManualCheckResult({genre:checkedGenre,text:'Проверка завершилась с ошибкой. Попробуй ещё раз.'});
  }finally{
   stationProbeRun.current=false;
   setStationChecksActive(false);
   setManualStationCheck(false);
  }
 }
 async function refreshGenreStations(){
  if(!activeGenre||refreshingGenre)return;
  const checkedGenre=activeGenre;
  setRefreshingGenre(true);setError('');setGenreRefreshResult(null);
  try{
   const fresh=await findStationsByGenre(checkedGenre,true);
   const ranked=fresh.sort((a,b)=>(Number((b as any).clickcount)||0)-(Number((a as any).clickcount)||0));
   const pinned=protectedByGenre[checkedGenre]||[];
   const manuallyAssigned=Object.values(manualGenreAssignments).filter(item=>item.genre===checkedGenre).map(item=>item.station);
   const movedAway=new Set(Object.values(manualGenreAssignments).filter(item=>item.genre!==checkedGenre).map(item=>item.station.stationuuid));
   const pinnedIds=pinned.map(station=>station.stationuuid);
   const unpinned=ranked.filter(station=>!pinnedIds.includes(station.stationuuid)&&!movedAway.has(station.stationuuid));
   const next=uniqueStations([manuallyAssigned,pinned,unpinned]).slice(0,Math.max(20,pinned.length,manuallyAssigned.length));
   if(!next.length){
    setGenreRefreshResult({genre:checkedGenre,text:'Новых станций не найдено. Текущий список сохранён.'});
    return;
   }
   const previousIds=new Set(stations.map(station=>station.stationuuid));
   const added=next.filter(station=>!previousIds.has(station.stationuuid)).length;
   setStations(next);
   setGenreRefreshResult({genre:checkedGenre,text:'Каталог обновлён: '+next.length+' станций; новых — '+added+'.'});
  }catch{
   setGenreRefreshResult({genre:checkedGenre,text:'Не удалось получить свежий список. Прежние станции сохранены.',failed:true});
  }finally{setRefreshingGenre(false);}
 }
 function moveStationToGenre(station:Station,target:string){
  if(!target)return;
  setManualGenreAssignments(previous=>({...previous,[station.stationuuid]:{genre:target,station}}));
  setStations(previous=>previous.filter(item=>item.stationuuid!==station.stationuuid));
  setMovingStationId('');
  setError('Станция «'+station.name+'» перемещена в «'+target+'». Изменение сохранено на этом устройстве.');
 }
 function hideStation(station:Station){setHiddenStations(previous=>previous.some(item=>item.stationuuid===station.stationuuid)?previous:[...previous,station]);setStations(previous=>previous.filter(item=>item.stationuuid!==station.stationuuid));if(current?.stationuuid===station.stationuuid){audio.current?.pause();setPlaying(false);setCurrent(null);setFullPlayer(false);}}
 function restoreStation(station:Station){setHiddenStations(previous=>previous.filter(item=>item.stationuuid!==station.stationuuid));}
 function toggleStationProtection(station:Station){
  if(!activeGenre)return;
  setProtectedByGenre(previous=>{
   const saved=previous[activeGenre]||[];
   const next=saved.some(item=>item.stationuuid===station.stationuuid)?saved.filter(item=>item.stationuuid!==station.stationuuid):[...saved,station];
   return {...previous,[activeGenre]:next};
  });
 }
 async function loadPopular(tag?:string){
  setLoading(true);setError('');
  try{const results=await fetchStationSearch(tag?{tag}:{ });setStations(results);setActiveGenre('');setMinBitrate(192);}
  catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить станции');}finally{setLoading(false);}
 }
 async function searchText(raw:string){if(!raw.trim())return;setQuery(raw);setLoading(true);setError('');
  try{
   const term=raw.trim();
   const [byName,byTag]=await Promise.all([
    fetchStationSearch({name:term}).catch(()=>[]),
    fetchStationSearch({tag:term}).catch(()=>[])
   ]);
   let results=uniqueStations([byName,byTag]);
   if(!results.length&&/liquid\\s*(funk|dnb)|liquid drum/i.test(term))results=await findStationsByGenre('Liquid Funk');
   setStations(results);setActiveGenre('');setMinBitrate(0);setSection('Радио');
   if(!results.some(s=>Number(s.bitrate)>=192))setError('Не найдены станции с подтверждённым битрейтом от 192 kbps.');
  }catch{setError('Ошибка поиска радиостанций');}finally{setLoading(false);}
 }
 async function search(e?:React.FormEvent){e?.preventDefault();await searchText(query);}
  function openPlaylistDialog(track:DiscoveryTrack|null=discoveryTrack){setPlaylistTarget(track);setPlaylistName('');setPlaylistDialog(true);}
 function addTrackToPlaylist(playlistId:string,track:DiscoveryTrack){setPlaylists(previous=>previous.map(list=>list.id===playlistId?{...list,tracks:list.tracks.some(item=>item.id===track.id)?list.tracks:[...list.tracks,track]}:list));setPlaylistDialog(false);setError('Трек добавлен в плейлист.');}
 function createPlaylist(event:React.FormEvent){event.preventDefault();const name=playlistName.trim();if(!name)return;const id=typeof crypto!=='undefined'&&'randomUUID'in crypto?crypto.randomUUID():String(Date.now());setPlaylists(previous=>[...previous,{id,name,tracks:playlistTarget?[playlistTarget]:[],shuffle:false}]);setPlaylistDialog(false);setPlaylistName('');setError(playlistTarget?'Плейлист создан, трек добавлен.':'Плейлист создан.');}
  function playlistOrder(list:UserPlaylist){const tracks=[...list.tracks];if(list.shuffle){for(let i=tracks.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[tracks[i],tracks[j]]=[tracks[j],tracks[i]];}}return tracks;}
  function playPlaylist(list:UserPlaylist,track?:DiscoveryTrack){const ordered=playlistOrder(list);const start=track?ordered.findIndex(item=>item.id===track.id):-1;const sequence=start>0?[...ordered.slice(start),...ordered.slice(0,start)]:ordered;setDiscoveryTracks(sequence);setSection('Плейлисты');if(sequence[0])void playDiscovery(sequence[0]);}
  function togglePlaylistShuffle(listId:string){setPlaylists(previous=>previous.map(list=>list.id===listId?{...list,shuffle:!list.shuffle}:list));}

 async function enableTrackAudioProcessing(element:HTMLAudioElement){
  try{
   if(!audioContext.current){
    const Context=window.AudioContext||(window as any).webkitAudioContext;
    if(!Context)return false;
    const context:AudioContext=new Context();
    const source=context.createMediaElementSource(element);
    const frequencies=[60,250,1000,4000,12000];
    const filters=frequencies.map((frequency,index)=>{const filter=context.createBiquadFilter();filter.type='peaking';filter.frequency.value=frequency;filter.Q.value=index===0||index===4?0.8:1;return filter;});
    const meter=context.createAnalyser();meter.fftSize=256;
    source.connect(filters[0]);for(let i=0;i<filters.length-1;i++)filters[i].connect(filters[i+1]);
    filters[filters.length-1].connect(meter);meter.connect(context.destination);
    audioContext.current=context;audioSource.current=source;eqFilters.current=filters;analyser.current=meter;
    filters.forEach((filter,i)=>filter.gain.value=eqEnabled?(eqValues[i]||0):0);
   }
   if(audioContext.current.state==='suspended')await audioContext.current.resume();
   return true;
  }catch(error){console.warn('WAVEROOM EQ unavailable for this stream',error);return false;}
 }
 function stopOnlineForLocal(){
  ++playRequest.current;
  const element=audio.current;
  if(element){element.pause();element.removeAttribute('src');element.load();}
  if(preloadedTrack.current){
   preloadedTrack.current.audio.pause();
   preloadedTrack.current.audio.removeAttribute('src');
   preloadedTrack.current=null;
  }
  setCurrent(null);setDiscoveryTrack(null);setNowPlaying(null);setPlaying(false);
  setTrackTime(0);setTrackDuration(0);setTrackWaveform([]);
  setFullPlayer(false);setVolumeOpen(false);setError('');
 }
 async function playDiscovery(track:DiscoveryTrack){
  const element=audio.current;if(!element)return;
  const requestId=++playRequest.current;
  setDiscoveryTrack(track);setCurrent(null);setNowPlaying(null);setPlaying(false);setTrackTime(0);setTrackDuration(0);setError('Подключаем трек: '+track.title+'…');
  let streamUrl=track.source==='funkwhale'?track.streamUrl:(preloadedTrack.current?.id===track.id?preloadedTrack.current.url:'');
  if(preloadedTrack.current?.id===track.id){preloadedTrack.current.audio.pause();preloadedTrack.current=null;}
  const hosts=['https://discoveryprovider.audius.co/v1','https://discoveryprovider2.audius.co/v1','https://discoveryprovider3.audius.co/v1','https://discoveryprovider4.audius.co/v1','https://api.audius.co/v1'];
  try{
   const nativeBridge=getWaveCoreBridge();
   if(nativeBridge)await nativeBridge.stopAll();
   if(requestId!==playRequest.current)return;
   if(track.source!=='funkwhale'&&!streamUrl)for(const host of hosts){
    try{
     const response=await fetch(host+'/tracks/'+encodeURIComponent(track.id)+'/stream?no_redirect=true&app_name=WAVEROOM',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(9000)});
     if(!response.ok)throw new Error('HTTP '+response.status);
     const payload=await response.json();const value=payload?.data;
     if(typeof value==='string'&&value.startsWith('https://')){streamUrl=value;break;}
     if(typeof value?.url==='string'&&value.url.startsWith('https://')){streamUrl=value.url;break;}
     throw new Error('Audius не вернул адрес аудиопотока');
    }catch(error){if(error instanceof Error&&error.name==='AbortError')throw error;}
   }
   if(requestId!==playRequest.current)return;
   if(!streamUrl)throw new Error('Поток не предоставлен');
   element.pause();element.loop=repeatTrack;element.removeAttribute('crossorigin');element.src=streamUrl;element.load();
   await element.play();if(requestId===playRequest.current){setPlaying(true);setError('');}
  }catch{
   if(requestId===playRequest.current){setPlaying(false);const mediaError=element.error;setError('Не удалось запустить трек'+(mediaError?' (код '+mediaError.code+')':'')+'. Проверь доступность источника и попробуй другой трек.');}
  }
 }
 function recordStationHealth(station:Station,working:boolean){
  const checkedAt=Date.now();
  setStationHealth(previous=>({...previous,[station.stationuuid]:{failures:working?0:(previous[station.stationuuid]?.failures||0)+1,checkedAt}}));
 }
 async function play(s:Station){
  const element=audio.current;
  if(!element)return;
  const requestId=++playRequest.current;
  try{
   const nativeBridge=getWaveCoreBridge();
   if(nativeBridge)await nativeBridge.stopAll();
  }catch(error){
   if(requestId===playRequest.current)setError('Не удалось остановить локальное воспроизведение: '+(error instanceof Error?error.message:'ошибка аудиодвижка'));
   return;
  }
  if(requestId!==playRequest.current)return;
  setDiscoveryTrack(null);setCurrent(s);setPlaying(false);setError('Подключаемся к '+s.name+'…');
  setHistory(h=>[s,...h.filter(x=>x.stationuuid!==s.stationuuid)].slice(0,40));
  void radioFetch('/url/'+encodeURIComponent(s.stationuuid)).catch(()=>undefined);
  const sources=[s.url_resolved,...(s.fallbackUrls||[])].filter(Boolean);
  for(let index=0;index<sources.length;index++){
   if(requestId!==playRequest.current)return;
   try{
    element.pause();
    element.removeAttribute('crossorigin');
    element.src=sources[index];
    element.load();
    await element.play();
    await new Promise<void>((resolve,reject)=>{
     const cleanup=()=>{element.removeEventListener('playing',onPlaying);element.removeEventListener('error',onError);window.clearTimeout(timer);};
     const onPlaying=()=>{cleanup();resolve();};
     const onError=()=>{cleanup();reject(new Error('stream error'));};
     const timer=window.setTimeout(()=>{cleanup();reject(new Error('stream timeout'));},12000);
     element.addEventListener('playing',onPlaying,{once:true});
     element.addEventListener('error',onError,{once:true});
     if(!element.paused&&!element.ended&&element.readyState>=HTMLMediaElement.HAVE_FUTURE_DATA){cleanup();resolve();}
    });
    if(requestId!==playRequest.current)return;
    setPlaying(true);recordStationHealth(s,true);setError('');return;
   }catch{
    if(requestId!==playRequest.current)return;
    element.pause();
    if(index<sources.length-1)setError('Основной поток недоступен. Пробуем резервный сервер Radio Record…');
   }
  }
  if(requestId!==playRequest.current)return;
  setPlaying(false);
  recordStationHealth(s,false);
  setError('Не удалось запустить поток. Сервер станции может быть недоступен или заблокирован сетью.');
 }
 async function toggle(){if(!audio.current||(!current&&!discoveryTrack))return;if(playing){audio.current.pause();setPlaying(false);}else{try{await audio.current.play();setPlaying(true);setError('');}catch{setError('Не удалось возобновить поток.');}}}
 function toggleFav(s:Station){setFavorites(f=>f.some(x=>x.stationuuid===s.stationuuid)?f.filter(x=>x.stationuuid!==s.stationuuid):[s,...f]);}
 function playNext(){
  if(discoveryTrack){
   const queue=discoveryTracks;
   const index=queue.findIndex(track=>track.id===discoveryTrack.id);
   if(index>=0&&index<queue.length-1){void playDiscovery(queue[index+1]);return;}
   if(index===-1&&queue.length){setError('Обновляем список треков артиста. Повтори переход через мгновение.');return;}
   setError('Это последний трек в текущем списке.');return;
  }
  const pool=filteredStations;
  const index=pool.findIndex(station=>station.stationuuid===current?.stationuuid);
  if(pool.length)void play(pool[(index+1+pool.length)%pool.length]);
 }
 function playPrevious(){
  if(discoveryTrack){
   const queue=discoveryTracks;
   const index=queue.findIndex(track=>track.id===discoveryTrack.id);
   if(index>0){void playDiscovery(queue[index-1]);return;}
   if(index===-1&&queue.length){setError('Обновляем список треков артиста. Повтори переход через мгновение.');return;}
   const element=audio.current;
   if(element){element.currentTime=0;void element.play().then(()=>setPlaying(true)).catch(()=>setError('Не удалось перезапустить трек.'));}
   return;
  }
  const previous=history.find(station=>station.stationuuid!==current?.stationuuid);
  if(previous){void play(previous);return;}
  const pool=filteredStations;
  const index=pool.findIndex(station=>station.stationuuid===current?.stationuuid);
  if(pool.length)void play(pool[(index-1+pool.length)%pool.length]);
 }
 const touchStart=useRef<{x:number;y:number}|null>(null);
 const menuSwipeStart=useRef<{x:number;y:number}|null>(null);
 function handleMenuSwipeStart(e:React.TouchEvent<HTMLElement>){const target=e.target as HTMLElement;if(target.closest('input[type="range"],.playlistDialog,.eqPanel,.musicGenreFilters,.discoveryTabs,.genreModalBackdrop,.genreModal')){menuSwipeStart.current=null;return;}const t=e.touches[0];menuSwipeStart.current=t?{x:t.clientX,y:t.clientY}:null;}
 function handleMenuSwipeEnd(e:React.TouchEvent<HTMLElement>){const start=menuSwipeStart.current;menuSwipeStart.current=null;if(!start)return;const t=e.changedTouches?.[0];if(!t)return;const dx=t.clientX-start.x,dy=t.clientY-start.y;if(Math.abs(dx)<45||Math.abs(dx)<Math.abs(dy)*1.15)return;const routes=['Обзор','Music','SHOW','Плейлисты','Избранное','История','Настройки'];const active=['Жанры','Поиск','Радио'].includes(section)?'Обзор':section;const index=routes.indexOf(active);if(index<0)return;const next=dx<0?index+1:index-1;if(next>=0&&next<routes.length){setSwipeDirection(dx<0?'left':'right');setSection(routes[next]);}}
  function handleMenuSwipeCancel(){menuSwipeStart.current=null;}

 const closeFullPlayer=()=>{setFullPlayerClosing(true);window.setTimeout(()=>{setFullPlayer(false);setFullPlayerClosing(false);},260);};
 function handlePlayerTouchStart(e:React.TouchEvent<HTMLElement>){e.stopPropagation();const target=e.target as HTMLElement;if(target.closest('button,input,select')){touchStart.current=null;return;}const t=e.changedTouches[0];touchStart.current=t?{x:t.clientX,y:t.clientY}:null;}
 function handlePlayerTouchEnd(e:React.TouchEvent<HTMLElement>){
   e.stopPropagation();
   if(!touchStart.current)return;
   const t=e.changedTouches[0];const dx=t.clientX-touchStart.current.x;const dy=t.clientY-touchStart.current.y;touchStart.current=null;
   if(dy < -55 && Math.abs(dy)>Math.abs(dx)*1.2){setFullPlayerClosing(false);setFullPlayer(true);setVolumeOpen(false);return;}
   if(dy > 70 && Math.abs(dy)>Math.abs(dx)*1.2&&fullPlayer){closeFullPlayer();return;}
   if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.2){if(dx<0)playNext();else playPrevious();}
  }
 const filteredStations=useMemo(()=>stations.filter(s=>s.stationuuid.startsWith('record-')||!minBitrate||s.bitrate>=minBitrate),[stations,minBitrate]);
 const visibleRaw=section==='Избранное'?favorites:section==='История'?history:filteredStations;
 const hiddenStationIds=new Set(hiddenStations.map(station=>station.stationuuid));
 const unavailableStationIds=new Set(Object.entries(stationHealth).filter(([,health])=>health.failures>=2).map(([id])=>id));
 const visible=visibleRaw.filter(station=>!hiddenStationIds.has(station.stationuuid)&&(section==='Избранное'||section==='История'||!unavailableStationIds.has(station.stationuuid)));
 const menu=[['Обзор','Radio',Radio],['Music','Music',Music2],['SHOW','SHOW',Clapperboard],['Плейлисты','Плейлисты',ListMusic],['Избранное','Избранное',Heart],['История','История',History],['Настройки','Настройки',Settings2]] as const;
 function stationCard(s:Station){const protectedStation=!!activeGenre&&(protectedByGenre[activeGenre]||[]).some(item=>item.stationuuid===s.stationuuid);const liked=favorites.some(x=>x.stationuuid===s.stationuuid);const selected=current?.stationuuid===s.stationuuid;return <article className={'station '+(selected?'selected ':'')+(selected&&playing?'is-playing ':'')+(selected&&!playing?'is-connecting':'')} key={s.stationuuid}><button className="stationplay" onClick={()=>void play(s)}><div className="stationlogo"><img src={s.favicon||WAVEROOM_ICON} alt="" onError={appArtworkFallback}/>{selected&&playing?<span className="stationLive"><AudioLines size={10}/> LIVE</span>:selected?<span className="stationConnecting"><LoaderCircle size={12}/> CONNECTING</span>:<Play className="overlay" size={18}/>}</div><div className="stationmeta"><b>{s.name}{selected?<span className="selectedBadge">{playing?'СЕЙЧАС ИГРАЕТ':'ПОДКЛЮЧЕНИЕ'}</span>:null}</b><span>{s.country||'Worldwide'} · {s.tags?.split(',').slice(0,2).join(' / ')||'Radio'}</span><small>{s.codec||'STREAM'} {s.bitrate?'· '+s.bitrate+' KBPS':''}</small></div></button>{section==='Радио'&&activeGenre&&<label className="stationProtect" title="Не заменять эту станцию при обновлении поджанра"><input type="checkbox" checked={protectedStation} onChange={()=>toggleStationProtection(s)}/><span>✓</span></label>}<button className={'heart '+(liked?'liked':'')} title="Избранное" onClick={()=>toggleFav(s)}><Heart size={16} fill={liked?'currentColor':'none'}/></button></article>}
 return <div className="shell" onTouchStartCapture={handleMenuSwipeStart} onTouchEndCapture={handleMenuSwipeEnd} onTouchCancelCapture={handleMenuSwipeCancel}>
 <aside className="sidebar"><div className="brand"><div className="brandmark" aria-label="WAVEROOM"><img src="/WAVEROOM/icon.svg" alt="" /></div><div><b>WAVEROOM</b></div></div><label>WORKSPACE</label><nav>{menu.map(([route,label,Icon])=><button className={(section===route||(route==='Обзор'&&section==='Жанры'))?'nav active':'nav'} key={route} onClick={()=>setSection(route)}><Icon size={17}/>{label}{route==='Избранное'&&favorites.length>0?<small>{favorites.length}</small>:null}</button>)}</nav><div className="sidebarfoot"><div className="livebox"><span>● LIVE RADIO</span></div><div className="profile"><div className="avatar">G</div><div><b>Гость</b><small>Локальный профиль</small></div><Settings2 size={17}/></div></div></aside>
 <main>{['Обзор','Жанры','Радио','Поиск'].includes(section)&&<header><div className="crumb">WAVEROOM <i>/</i> {(section==='Обзор'?'RADIO':section.toUpperCase())}</div><form className="search" role="search" onSubmit={search}><Search size={16}/><input aria-label="Поиск радиостанций" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск радиостанций..."/><VoiceSearchButton onResult={text=>{setQuery(text);void searchText(text);}}/><kbd>ENTER</kbd></form><div className="avatar">G</div></header>}
 <div className={`content section-transition ${swipeDirection} ${['Обзор','Жанры','Радио','Поиск'].includes(section)?'':'noGlobalHeader'}`} key={section}>
 {section==='Music'?<MusicWorkspace artistToOpen={artistToOpen} onArtistOpened={()=>setArtistToOpen('')} onPlay={playDiscovery} onAddToPlaylist={openPlaylistDialog} activeTrackId={discoveryTrack?.id||null} playing={playing} onTracksChange={setDiscoveryTracks} onEnterLocal={stopOnlineForLocal}/>:section==='SHOW'?<ShowWorkspace/>:section==='Плейлисты'?<section className="userPlaylistsPage"><div className="eyebrow">WAVEROOM · YOUR COLLECTION</div><div className="userPlaylistsHeading"><div><h1>Мои плейлисты</h1><p>Твои подборки из Music Discovery.</p></div><button onClick={()=>openPlaylistDialog(null)}><Plus size={16}/> Новый плейлист</button></div>{playlists.length?<div className="userPlaylistGrid">{playlists.map(list=>{const lastTrack=list.tracks[list.tracks.length-1];const expanded=expandedPlaylistId===list.id;return <article className={'userPlaylistCard '+(expanded?'expanded':'')} key={list.id}><button className="userPlaylistCover" onClick={()=>setExpandedPlaylistId(expanded?null:list.id)} aria-expanded={expanded}><div className="userPlaylistArtwork">{lastTrack?.artwork?<img src={lastTrack.artwork} alt=""/>:<ListMusic size={38}/>}<span>{list.tracks.length} ТРЕКОВ</span></div><div className="userPlaylistCardMeta"><b>{list.name}</b><small>{lastTrack?'Последний трек: '+lastTrack.title:'Пока пустой плейлист'}</small></div><span className="playlistExpandMark">{expanded?'−':'+'}</span></button>{expanded&&<div className="userPlaylistDetails"><div className="userPlaylistActions"><button className="playlistPlayAll" disabled={!list.tracks.length} onClick={()=>playPlaylist(list)}><Play size={15} fill="currentColor"/> Играть все</button><button className={'playlistShuffle '+(list.shuffle?'active':'')} onClick={()=>togglePlaylistShuffle(list.id)} aria-pressed={!!list.shuffle}><Shuffle size={15}/> {list.shuffle?'Случайно':'По порядку'}</button><button className="deletePlaylist" onClick={()=>setPlaylists(previous=>previous.filter(item=>item.id!==list.id))}>Удалить</button></div>{list.tracks.length?<div className="userPlaylistTracks">{list.tracks.map((track,index)=><div className={'userPlaylistTrack '+(discoveryTrack?.id===track.id?'active':'')} key={track.id}><span className="playlistTrackNumber">{String(index+1).padStart(2,'0')}</span><img src={track.artwork||''} alt=""/><div><b>{track.title}</b><small>{track.artist}</small></div><button title="Слушать с этого трека и продолжить плейлист" onClick={()=>playPlaylist(list,track)}><Play size={16}/></button><button title="Удалить из плейлиста" onClick={()=>setPlaylists(previous=>previous.map(item=>item.id===list.id?{...item,tracks:item.tracks.filter(t=>t.id!==track.id)}:item))}><X size={15}/></button></div>)}</div>:<p className="userPlaylistEmpty">Добавляй треки из раздела «Music».</p>}</div>}</article>;})}</div>:<div className="userPlaylistEmpty large">Плейлистов пока нет. Создай первый и добавляй в него треки из Music Discovery.</div>}</section>:section==='Настройки'?<><div className="eyebrow">WAVEROOM · PREFERENCES</div><h1>Настройки</h1><p className="lead">Управление приложением и установкой на устройство.</p><section className="settingsCard"><div><b>Установить WAVEROOM</b><p>Добавь радиоплеер на главный экран устройства или в меню приложений.</p></div><button className="installAppButton" onClick={()=>void installApp()}><Download size={15}/><span>{installPrompt?'Установить':'Инструкция'}</span></button></section><section className="settingsCard"><div><b>Скрытые станции</b><p>{hiddenStations.length?`Скрыто станций: ${hiddenStations.length}. Их можно вернуть в каталог в любой момент.`:'Скрытых станций пока нет.'}</p>{hiddenStations.map(station=><div className="hiddenStationRow" key={station.stationuuid}><span>{station.name}</span><button onClick={()=>restoreStation(station)}><Undo2 size={14}/> Вернуть</button></div>)}</div></section><section className="settingsCard"><div><b>Качество потоков</b><p>В каталоге отображаются станции с указанным битрейтом от 192 kbps. Фактическое качество зависит от вещателя.</p></div></section><details className="catalogTools"><summary>Диагностика каталога</summary><div className="catalogToolsBody"><p>Проверка доступности 63 поджанров по тегам Radio Browser.</p><button disabled={auditRunning} onClick={()=>void runGenreAudit()}>{auditRunning?('Проверяем '+auditProgress+'/63…'):'Проверить каталог'}</button>{genreAudit.length>0&&<section className="genreAuditResults"><div className="auditSummary"><b>Результаты проверки</b><button className="auditClose" onClick={()=>setGenreAudit([])} aria-label="Скрыть результаты"><X size={16}/></button><span>{genreAudit.filter(x=>x.status==='found').length} есть · {genreAudit.filter(x=>x.status==='empty').length} нет · {genreAudit.filter(x=>x.status==='error').length} ошибок</span></div><div className="auditGrid">{genreAudit.map(row=><div className="auditRow" key={row.name}><span>{row.name}</span><b className={row.status}>{row.status==='found'?(row.count+' станций'):row.status==='empty'?'Нет станций':'API недоступен'}</b></div>)}</div></section>}</div></details></>:(section==='Жанры'||section==='Обзор')?<><div className="genres">{genres.map((g,i)=><button className={'genre g'+(i%6)} key={g.name} onClick={()=>{if(g.tag==='russian-stations'){void loadRussianStations();return;}setSelectedGenre(g);}}><small>{String(i+1).padStart(2,'0')}</small><AudioLines/><div><b>{g.name}</b><span>{g.sub}</span></div><i>↗</i></button>)}</div>{selectedGenre&&<div className="genreModalBackdrop" onClick={()=>setSelectedGenre(null)}><section className="subgenres genreModal" role="dialog" aria-modal="true" aria-labelledby="genre-modal-title" onClick={e=>e.stopPropagation()}><button className="closeSub" aria-label="Закрыть" onClick={()=>setSelectedGenre(null)}><X size={18}/></button><div className="eyebrow">GENRE GUIDE · SUBGENRES</div><h2 id="genre-modal-title">{selectedGenre.name}</h2><p>{selectedGenre.sub}. Выбери поджанр для поиска радиостанций.</p><div className="taglist"><button className="subgenreCard mainGenreTag" onClick={()=>{const g=selectedGenre;setSelectedGenre(null);void loadGenreStations(g.name);}}>Все станции жанра ↗</button>{selectedGenre.detail.map((t,i)=><button className="subgenreCard" key={t} onClick={()=>{setQuery(t);setSelectedGenre(null);void loadGenreStations(t);}}><small>{String(i+1).padStart(2,'0')} · SUBGENRE</small><AudioLines/><b>{t}</b><i>↗</i></button>)}</div></section></div>}</>
 :<><div className="sectiontitle"><div><div className="eyebrow">● LISTEN NOW</div><h2>{section==='Избранное'?'Твоё избранное':section==='История'?'Недавно слушали':section==='Поиск'?'Результаты поиска':'Популярные станции'}</h2></div><button onClick={()=>{setSection('Радио');void loadPopular();}}>Все станции ↗</button></div>
 {activeGenre&&section==='Радио'&&<div className="genreRefreshBar"><div><b>{activeGenre}</b><small>{filteredStations.length} станций в списке · {(protectedByGenre[activeGenre]||[]).length} закреплено</small>{manualStationCheck&&manualCheckGenre===activeGenre&&<small className="genreCheckProgress">Проверено {manualCheckProgress} из {manualCheckTotal} · осталось {Math.max(0,manualCheckTotal-manualCheckProgress)}</small>}{manualCheckResult?.genre===activeGenre&&<small className="genreCheckResult">{manualCheckResult.text}</small>}{genreRefreshResult?.genre===activeGenre&&<small className={'genreRefreshResult'+(genreRefreshResult.failed?' failed':'')}>{genreRefreshResult.text}</small>}</div><div className="genreRefreshActions"><button className="genreCheckButton" onClick={()=>void checkGenreBroadcasts()} disabled={stationChecksActive||manualStationCheck||refreshingGenre||loading||!filteredStations.length}>{manualStationCheck&&manualCheckGenre===activeGenre?<><LoaderCircle size={15} className="spin"/>Проверяем {manualCheckProgress}/{manualCheckTotal}</>:stationChecksActive?<><LoaderCircle size={15} className="spin"/>Идёт проверка…</>:<><Activity size={15}/>Проверить эфиры</>}</button><button title="Принудительно загрузить свежий список станций" onClick={()=>void refreshGenreStations()} disabled={refreshingGenre||loading||manualStationCheck||stationChecksActive}><LoaderCircle size={15} className={refreshingGenre?'spin':''}/>{refreshingGenre?'Загружаем…':'Обновить каталог'}</button></div></div>}{['Радио','Поиск','Обзор'].includes(section)&&<div className="filters"><div><SlidersHorizontal size={15}/><span>ФИЛЬТРЫ</span></div><label><Signal size={14}/><select value={minBitrate} onChange={e=>setMinBitrate(Number(e.target.value))}><option value={0}>Любой битрейт</option><option value={192}>От 192 kbps</option><option value={320}>От 320 kbps</option></select></label><small>{visible.length} станций{stationChecksActive?' · проверка потоков…':''}</small></div>}
 {error&&<div className="error">{error}</div>}{loading?<div className="loading"><LoaderCircle className="spin"/> Загружаем эфиры...</div>:visible.length?<div className="stations">{visible.map(stationCard)}</div>:<div className="noResults"><AudioLines/><b>{section==='Избранное'?'Пока нет избранных станций':section==='История'?'История пока пуста':'Станции не найдены'}</b><p>Выбери станцию в каталоге или измени фильтры.</p></div>}
 </>}
 </div></main>
 
 <audio ref={audio} onPlaying={()=>{setPlaying(true);setError('');}} onWaiting={()=>{if(current)setError('Буферизация потока…');}} onEnded={()=>{setPlaying(false);if(discoveryTrack&&!repeatTrack)playNext();else if(!discoveryTrack)playNext();}} onError={()=>{setPlaying(false);if(current)setError('Поток недоступен или заблокирован сетью.');else if(discoveryTrack)setError('Не удалось передать аудио. Попробуй другой трек или повтори позже.');}}/>
 {!fullPlayer&&(current||discoveryTrack)&&<footer className={"player"+(discoveryTrack?" hasDiscoveryTrack":"")} onTouchStart={handlePlayerTouchStart} onTouchEnd={handlePlayerTouchEnd}><div className="now"><div className="mini"><img src={discoveryTrack?.artwork||current?.favicon||WAVEROOM_ICON} alt={(discoveryTrack?.title||current?.name||'WAVEROOM')+' обложка'} onError={appArtworkFallback}/></div><div className="nowText"><b>{discoveryTrack?.title||current?.name||'WAVEROOM Radio'}</b><small>{discoveryTrack?<button type="button" className="playerArtistLink" onClick={()=>openArtistFromPlayer(discoveryTrack.artist)} title="Открыть страницу артиста">{discoveryTrack.artist}</button>:nowPlaying?.title||'LIVE RADIO'}</small>{discoveryTrack&&<input className="miniTrackSeek mobileMiniTrackSeek" aria-label="Перемотка текущего трека" type="range" min="0" max={Math.max(trackDuration,discoveryTrack.duration,1)} step="0.1" value={Math.min(trackTime,Math.max(trackDuration,discoveryTrack.duration,1))} onChange={event=>seekTrack(Number(event.target.value))}/>}<small className="nowQuality">{discoveryTrack?(discoveryTrack.source==='funkwhale'?'FUNKWHALE · ONLINE TRACK':'AUDIO CATALOG · ONLINE TRACK'):current?.bitrate?`${current.bitrate} KBPS · ${(current.codec||'STREAM').toUpperCase()}`:'QUALITY NOT REPORTED'}</small></div>{current&&<button className="heart" onClick={()=>toggleFav(current)}><Heart size={16} fill={favorites.some(x=>x.stationuuid===current.stationuuid)?'currentColor':'none'}/></button>}</div><div className="playerCenter"><div className="controls"><div>{discoveryTrack&&<button className={'icon repeatTrackButton '+(repeatTrack?'active':'')} title={repeatTrack?'Отключить повтор трека':'Повторять этот трек'} aria-label={repeatTrack?'Отключить повтор':'Повторять трек'} aria-pressed={repeatTrack} onClick={()=>setRepeatTrack(v=>!v)}><Repeat2 size={17}/></button>}<button className="icon" onClick={()=>{playPrevious();}}><SkipBack/></button><button className="playbtn" disabled={!current&&!discoveryTrack} onClick={()=>void toggle()}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button><button className="icon" onClick={playNext}><SkipForward/></button></div><small><span className={playing?'live':''}/> {playing?'LIVE STREAM':'READY'}</small></div>{discoveryTrack?<div className="miniTrackWaveform" aria-label="Шкала перемотки текущего трека"><input className="miniTrackSeek" aria-label="Перемотка трека" type="range" min="0" max={Math.max(trackDuration,discoveryTrack.duration,1)} step="0.1" value={Math.min(trackTime,Math.max(trackDuration,discoveryTrack.duration,1))} onChange={event=>seekTrack(Number(event.target.value))}/><div className="miniTrackWaveBars">{Array.from({length:64},(_,i)=>{const value=trackWaveform.length?trackWaveform[Math.floor(i*trackWaveform.length/64)]:0.08;return <i key={i} style={{height:(3+value*22)+'px',opacity:i/63<=(trackDuration?trackTime/trackDuration:0)?1:.34}}/>})}</div><div className="miniTrackWaveTimes"><span>{formatTrackTime(trackTime)}</span><span>{formatTrackTime(trackDuration||discoveryTrack.duration)}</span></div></div>:<div className={'playerVisualizer '+(playing?'activeBars':'')} aria-label="Визуализация звука">{visualLevels.slice(0,20).map((level,i)=><i key={i} style={{height:(4+level*25)+'px'}}/>)}</div>}</div><div className="volume"><button className="playerExpandButton" type="button" title="Развернуть плеер на весь экран" aria-label="Развернуть плеер на весь экран" onClick={()=>{setFullPlayerClosing(false);setVolumeOpen(false);setFullPlayer(true);}}><Maximize2 size={19}/></button><button className="muteButton" title="Громкость" aria-expanded={volumeOpen} onClick={()=>setVolumeOpen(v=>!v)}>{muted||volume===0?<VolumeX size={19}/>:<Volume2 size={19}/>}</button>{volumeOpen&&<div className="volumePopover"><input aria-label="Громкость" type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/><small>{volume}%</small><button onClick={()=>setMuted(v=>!v)}>{muted?'Включить звук':'Выключить звук'}</button></div>}</div></footer>}
   {playlistDialog&&<div className="playlistDialogBackdrop" onClick={()=>setPlaylistDialog(false)}><section className="playlistDialog" role="dialog" aria-modal="true" aria-labelledby="playlist-dialog-title" onClick={e=>e.stopPropagation()}><button className="playlistDialogClose" onClick={()=>setPlaylistDialog(false)} aria-label="Закрыть"><X size={18}/></button><div className="eyebrow">WAVEROOM · PLAYLISTS</div><h2 id="playlist-dialog-title">{playlistTarget?'Добавить трек в плейлист':'Создать плейлист'}</h2>{playlistTarget&&<p className="playlistTargetName">{playlistTarget.title} · {playlistTarget.artist}</p>}{playlists.length>0&&playlistTarget&&<div className="playlistChoices">{playlists.map(list=><button key={list.id} onClick={()=>addTrackToPlaylist(list.id,playlistTarget)}><ListMusic size={17}/><span><b>{list.name}</b><small>{list.tracks.length} треков</small></span><Plus size={17}/></button>)}</div>}<form onSubmit={createPlaylist}><label>Название нового плейлиста<input autoFocus value={playlistName} onChange={e=>setPlaylistName(e.target.value)} placeholder="Например, Liquid Funk Selection" maxLength={50}/></label><button type="submit" disabled={!playlistName.trim()}><Plus size={16}/> Создать{playlistTarget?' и добавить трек':''}</button></form></section></div>}{installHelp&&<div className="eqBackdrop" onClick={()=>setInstallHelp(false)}><section className="eqPanel installPanel" role="dialog" aria-modal="true" aria-labelledby="install-title" onClick={e=>e.stopPropagation()}><button className="eqClose" onClick={()=>setInstallHelp(false)} aria-label="Закрыть"><X/></button><div className="installHeroIcon"><Waves size={34}/></div><div className="eyebrow">WAVEROOM · APP INSTALL</div><h2 id="install-title">Установить WAVEROOM</h2><p>Добавь радиоплеер на главный экран — он будет открываться отдельным приложением.</p><div className="installSteps"><b>Android · Chrome</b><span>Открой меню ⋮ браузера и выбери «Установить приложение» или «Добавить на главный экран».</span><b>iPhone / iPad · Safari</b><span>Нажми «Поделиться» и выбери «На экран Домой».</span><b>Компьютер · Chrome / Edge</b><span>Нажми значок установки в адресной строке или выбери «Установить WAVEROOM» в меню браузера.</span></div><button className="installPrimary" onClick={()=>setInstallHelp(false)}>Понятно</button></section></div>}
 {eqOpen&&!fullPlayer&&<section className="playerEqPanel" aria-label="Эквалайзер"><div className="playerEqHeading"><b>Эквалайзер</b><button onClick={()=>setEqOpen(false)} aria-label="Закрыть эквалайзер"><X size={15}/></button></div><div className="eqTop"><b>{eqEnabled?'Эффект включён':'Эффект выключен'}</b><button className={'eqToggle '+(eqEnabled?'on':'')} onClick={()=>setEqEnabled(v=>!v)}>{eqEnabled?'ON':'OFF'}</button></div><div className="eqBands">{['60 Hz','250 Hz','1 kHz','4 kHz','12 kHz'].map((label,i)=><label className="eqBand" key={label}><b>{eqValues[i]>0?'+':''}{eqValues[i]} dB</b><input aria-label={label} type="range" min="-12" max="12" step="1" value={eqValues[i]||0} onChange={e=>setEqValues(v=>v.map((x,j)=>j===i?Number(e.target.value):x))}/><small>{label}</small></label>)}</div><div className="eqPresets"><button onClick={()=>setEqValues([0,0,0,0,0])}>Flat</button><button onClick={()=>setEqValues([5,3,0,2,4])}>Bass+</button><button onClick={()=>setEqValues([-2,1,4,3,1])}>Vocal</button><button onClick={()=>setEqValues([4,2,-1,2,4])}>Dance</button></div></section>}
 {fullPlayer&&<div className={"fullOverlay"+(fullPlayerClosing?" closing":"")} onTouchStart={handlePlayerTouchStart} onTouchEnd={handlePlayerTouchEnd}><button className="fullClose" onClick={closeFullPlayer}><X/></button><div className={"fullDisc"+(playing?" playing":"")} style={{"--beat-scale":(1+Math.min(.16,visualLevels.reduce((sum,value)=>sum+value,0)/visualLevels.length*.2)).toFixed(3)} as React.CSSProperties}><div className="discLabel"><img src={discoveryTrack?.artwork||current?.favicon||WAVEROOM_ICON} alt={(discoveryTrack?.title||current?.name||'WAVEROOM')+' обложка'} onError={appArtworkFallback}/></div></div><div className="eyebrow">WAVEROOM · LIVE RADIO</div><h1>{discoveryTrack?.title||nowPlaying?.title||current?.name||'Выбери радиостанцию'}</h1><p>{discoveryTrack?<button type="button" className="fullArtistLink" onClick={()=>openArtistFromPlayer(discoveryTrack.artist)} title="Открыть все треки и альбомы артиста">{discoveryTrack.artist}</button>:current?.name||'Интернет-радио'}</p><div className="fullQuality">{discoveryTrack?(discoveryTrack.source==="funkwhale"?"FUNKWHALE · ONLINE TRACK":"AUDIO CATALOG · ONLINE TRACK"):current?.bitrate?String(current.bitrate)+" KBPS · "+(current.codec||"STREAM").toUpperCase():"КАЧЕСТВО НЕ УКАЗАНО"}</div>{discoveryTrack?<div className="fullTrackWaveform"><div className="fullTrackWaveBars" aria-hidden="true">{Array.from({length:180},(_,i)=>{const value=waveformBars[Math.floor(i*waveformBars.length/180)]||0;return <i key={i} style={{height:(Math.max(5,value*100))+"px",opacity:i/179<=(trackDuration?trackTime/trackDuration:0)?1:.38}}/>})}<span className="waveformPlayhead" style={{left:((trackDuration?Math.max(0,Math.min(1,trackTime/trackDuration)):0)*100)+'%'}}/></div><input aria-label="Перемотка трека" type="range" min="0" max={Math.max(trackDuration,discoveryTrack.duration,1)} step="0.1" value={Math.min(trackTime,Math.max(trackDuration,discoveryTrack.duration,1))} onChange={e=>seekTrack(Number(e.target.value))}/><div className="trackWaveformTimes"><span>{formatTrackTime(trackTime)}</span><span>{formatTrackTime(trackDuration||discoveryTrack.duration)}</span></div></div>:<div className={'fullWave '+(playing?'activeBars':'')}>{Array.from({length:48},(_,i)=><i key={i} style={{height:(5+(visualLevels[i%28]||.1)*54)+'px',background:`linear-gradient(180deg,hsl(${(stationSeed%360+i*2)%360} 92% 78%),hsl(${(stationSeed%360+48+i*2)%360} 78% 55%))`}}/>)}</div>}<div className="fullControls">{discoveryTrack&&<button className={'icon repeatTrackButton '+(repeatTrack?'active':'')} title={repeatTrack?'Отключить повтор трека':'Повторять этот трек'} aria-label={repeatTrack?'Отключить повтор':'Повторять трек'} aria-pressed={repeatTrack} onClick={()=>setRepeatTrack(v=>!v)}><Repeat2 size={19}/></button>}<button className="icon" title="Предыдущий трек" onClick={playPrevious}><SkipBack/></button><button className="playbtn" title={playing?'Пауза':'Воспроизвести'} onClick={()=>void toggle()} disabled={!current&&!discoveryTrack}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button><button className="icon" title="Следующий трек" onClick={playNext}><SkipForward/></button></div><div className="fullLiveState"><span className={playing?'on':''}></span>{playing?'ВОСПРОИЗВОДИТСЯ В ЭФИРЕ':'ПАУЗА'}<button onClick={()=>current&&toggleFav(current)}>{current&&favorites.some(s=>s.stationuuid===current.stationuuid)?'♥ В избранном':'♡ В избранное'}</button></div>{trackSearchOpen&&discoveryTrack&&<div className="trackSearchBackdrop" onClick={()=>setTrackSearchOpen(false)}><section className="trackSearchDialog" role="dialog" aria-modal="true" aria-labelledby="trackSearchTitle" onClick={e=>e.stopPropagation()}><button className="trackSearchClose" onClick={()=>setTrackSearchOpen(false)} aria-label="Закрыть"><X size={18}/></button><div className="trackSearchEyebrow">WAVEROOM · ПОИСК</div><h3 id="trackSearchTitle">Найти этот трек</h3><p className="trackSearchName">{discoveryTrack.title}<small>{discoveryTrack.artist} · Название и исполнитель будут переданы в поиск сервиса</small></p><div className="trackSearchOptions"><button onClick={()=>searchTrackOn('yandex')}><span className="trackSearchBrand yandex">Я</span><span>Яндекс Музыка<small>Открыть поиск</small></span><span className="trackSearchArrow">↗</span></button><button onClick={()=>searchTrackOn('spotify')}><span className="trackSearchBrand spotify">●</span><span>Spotify<small>Открыть поиск</small></span><span className="trackSearchArrow">↗</span></button><button onClick={()=>searchTrackOn('soundcloud')}><span className="trackSearchBrand soundcloud">☁</span><span>SoundCloud<small>Открыть поиск</small></span><span className="trackSearchArrow">↗</span></button><button onClick={()=>{void copyTrackName();setTrackSearchOpen(false)}}><span className="trackSearchBrand copy"><Search size={17}/></span><span>Скопировать название<small>Для поиска в браузере</small></span><span className="trackSearchArrow">⧉</span></button></div></section></div>}<div className="fullStationActions">{discoveryTrack&&<><button className="fullStationAction" onClick={()=>setTrackSearchOpen(true)}><Search size={16}/> Искать трек</button><button className="fullStationAction" onClick={()=>openPlaylistDialog(discoveryTrack)}><ListPlus size={16}/> Добавить в плейлист</button></>}{current&&<><button className="fullStationAction" onClick={()=>hideStation(current)} title="Скрыть эту станцию"><EyeOff size={16}/> Скрыть станцию</button><button className="fullStationAction" onClick={()=>setMovingStationId(movingStationId===current.stationuuid?'':current.stationuuid)} aria-expanded={movingStationId===current.stationuuid}><FolderInput size={16}/> Переместить в жанр</button></>}{current&&movingStationId===current.stationuuid&&<div className="fullStationMovePanel"><label>Новый жанр / поджанр<select autoFocus defaultValue="" onChange={e=>moveStationToGenre(current,e.target.value)}><option value="" disabled>Выбери направление</option>{genres.map(g=><optgroup key={g.name} label={g.name}><option value={g.name}>{g.name}</option>{g.detail.map(d=><option key={d} value={d}>{d}</option>)}</optgroup>)}</select></label><button type="button" onClick={()=>setMovingStationId('')} aria-label="Отмена"><X size={15}/></button></div>}</div><div className="fullVolume"><button className="muteButton" title={muted?'Включить звук':'Выключить звук'} onClick={()=>setMuted(v=>!v)}>{muted||volume===0?<VolumeX/>:<Volume2/>}</button><input type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/>{volume}%</div><button className="fullEqToggle" onClick={()=>setEqOpen(v=>!v)} aria-expanded={eqOpen}><SlidersHorizontal size={17}/> ЭКВАЛАЙЗЕР</button>{eqOpen&&<section className="fullEqPanel" aria-label="Эквалайзер"><div className="playerEqHeading"><b>Эквалайзер</b><button onClick={()=>setEqOpen(false)} aria-label="Закрыть эквалайзер"><X size={15}/></button></div><div className="eqTop"><b>{eqEnabled?'Эффект включён':'Эффект выключен'}</b><button className={'eqToggle '+(eqEnabled?'on':'')} onClick={()=>setEqEnabled(v=>!v)}>{eqEnabled?'ON':'OFF'}</button></div><div className="eqBands">{['60 Hz','250 Hz','1 kHz','4 kHz','12 kHz'].map((label,i)=><label className="eqBand" key={label}><b>{eqValues[i]>0?'+':''}{eqValues[i]} dB</b><input aria-label={label} type="range" min="-12" max="12" step="1" value={eqValues[i]||0} onChange={e=>setEqValues(v=>v.map((x,j)=>j===i?Number(e.target.value):x))}/><small>{label}</small></label>)}</div><div className="eqPresets"><button onClick={()=>setEqValues([0,0,0,0,0])}>Flat</button><button onClick={()=>setEqValues([5,3,0,2,4])}>Bass+</button><button onClick={()=>setEqValues([-2,1,4,3,1])}>Vocal</button><button onClick={()=>setEqValues([4,2,-1,2,4])}>Dance</button></div></section>}</div>}
 </div>;
}
