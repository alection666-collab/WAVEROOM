import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AudioLines, Disc3, Heart, History, Home, ListMusic, Radio, Search, Settings2, SkipBack, SkipForward, Play, Pause, Volume2, Waves, Signal, LoaderCircle, Maximize2, X, Plus, SlidersHorizontal, Globe2, ListPlus } from 'lucide-react';

type Station={stationuuid:string;name:string;country:string;tags:string;url_resolved:string;favicon:string;bitrate:number;codec:string};
type Genre={name:string;sub:string;tag:string;detail:string[]};
const API_HOSTS=['https://de1.api.radio-browser.info/json','https://nl1.api.radio-browser.info/json'];
async function radioFetch(path:string):Promise<Response>{
 let lastError:unknown;
 for(const host of API_HOSTS){
  try{
   const response=await fetch(host+path,{headers:{'Accept':'application/json','User-Agent':'WAVEROOM/0.2.0'}});
   if(!response.ok)throw new Error('Radio Browser HTTP '+response.status);
   return response;
  }catch(error){lastError=error;}
 }
 throw lastError instanceof Error?lastError:new Error('Radio Browser недоступен');
}
async function fetchStationSearch(params:Record<string,string>):Promise<Station[]>{
 const query=new URLSearchParams({...params,limit:'100',hidebroken:'true',order:'clickcount',reverse:'true'});
 const response=await radioFetch('/stations/search?'+query.toString());
 const data=await response.json();
 if(!Array.isArray(data))throw new Error('Сервис вернул некорректный каталог');
 return data.filter((s:Station)=>s.url_resolved);
}
function uniqueStations(groups:Station[][]):Station[]{
 const seen=new Set<string>();
 return groups.flat().filter(s=>!seen.has(s.stationuuid)&&!!seen.add(s.stationuuid));
}
async function findStationsByGenre(term:string):Promise<Station[]>{
 const normalized=term.toLowerCase().replace(/\\s+/g,' ').trim();
 const tags=normalized==='liquid funk'
  ? ['liquid funk','liquid','liquid dnb','liquid drum and bass','drum and bass','drum & bass','dnb']
  : [term];
 const results=await Promise.all(tags.map(tag=>fetchStationSearch({tag}).catch(()=>[])));
 return uniqueStations(results).slice(0,100);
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
{name:'Classical',sub:'Orchestral • Piano • Opera',tag:'classical',detail:['Orchestral','Piano','Opera','Baroque','Modern Classical']}
];
const safeParse=<T,>(key:string,fallback:T):T=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}};
export default function App(){
 const audio=useRef<HTMLAudioElement>(null);
 const [stations,setStations]=useState<Station[]>([]),[current,setCurrent]=useState<Station|null>(null),[playing,setPlaying]=useState(false),[loading,setLoading]=useState(false),[query,setQuery]=useState(''),[section,setSection]=useState('Обзор');
 const [favorites,setFavorites]=useState<Station[]>(()=>safeParse('wr-favorites',[])),[history,setHistory]=useState<Station[]>(()=>safeParse('wr-history',[])),[queue,setQueue]=useState<Station[]>(()=>safeParse('wr-queue',[]));
 const [volume,setVolume]=useState(72),[error,setError]=useState(''),[minBitrate,setMinBitrate]=useState(0),[country,setCountry]=useState('Все страны'),[fullPlayer,setFullPlayer]=useState(false),[selectedGenre,setSelectedGenre]=useState<Genre|null>(null);
 useEffect(()=>{loadPopular();},[]);
 useEffect(()=>{localStorage.setItem('wr-favorites',JSON.stringify(favorites));},[favorites]);
 useEffect(()=>{localStorage.setItem('wr-history',JSON.stringify(history.slice(0,40)));},[history]);
 useEffect(()=>{localStorage.setItem('wr-queue',JSON.stringify(queue));},[queue]);
 useEffect(()=>{if(audio.current)audio.current.volume=volume/100;},[volume]);
 async function loadPopular(tag?:string){
  setLoading(true);setError('');
  try{const path=tag?'/stations/bytag/'+encodeURIComponent(tag)+'?limit=60&hidebroken=true&order=clickcount&reverse=true':'/stations/topclick/60';const r=await radioFetch(path);const d=await r.json();if(!Array.isArray(d))throw Error('Сервис вернул некорректный каталог');setStations(d.filter((s:Station)=>s.url_resolved));}
  catch(e){setError(e instanceof Error?e.message:'Не удалось загрузить станции');}finally{setLoading(false);}
 }
 async function search(e?:React.FormEvent){
  e?.preventDefault();if(!query.trim())return;setLoading(true);setError('');
  try{
   const term=query.trim();
   const [byName,byTag]=await Promise.all([
    fetchStationSearch({name:term}).catch(()=>[]),
    fetchStationSearch({tag:term}).catch(()=>[])
   ]);
   let results=uniqueStations([byName,byTag]);
   if(!results.length&&/liquid\\s*(funk|dnb)|liquid drum/i.test(term))results=await findStationsByGenre('Liquid Funk');
   setStations(results);setSection('Поиск');setCountry('Все страны');
   if(!results.length)setError('Радиостанции по этому запросу не найдены. Попробуй Drum & Bass или DnB.');
  }catch{setError('Ошибка поиска радиостанций');}finally{setLoading(false);}
 }
 async function play(s:Station){
  setCurrent(s);setHistory(h=>[s,...h.filter(x=>x.stationuuid!==s.stationuuid)].slice(0,40));
  // Count a station selection as recommended by Radio Browser; failure must not block playback.
  void radioFetch('/url/'+encodeURIComponent(s.stationuuid)).catch(()=>undefined);
  if(audio.current){audio.current.src=s.url_resolved;audio.current.load();try{await audio.current.play();setPlaying(true);setError('');}catch{setPlaying(false);setError('Станция найдена, но поток не удалось запустить. Попробуй другую станцию.');}}
 }
 async function toggle(){if(!audio.current||!current)return;if(playing){audio.current.pause();setPlaying(false);}else{try{await audio.current.play();setPlaying(true);setError('');}catch{setError('Не удалось возобновить поток.');}}}
 function toggleFav(s:Station){setFavorites(f=>f.some(x=>x.stationuuid===s.stationuuid)?f.filter(x=>x.stationuuid!==s.stationuuid):[s,...f]);}
 function addQueue(s:Station){setQueue(q=>q.some(x=>x.stationuuid===s.stationuuid)?q:[...q,s]);}
 function playNext(){const next=queue[0];if(next){setQueue(q=>q.slice(1));void play(next);return;}const pool=filteredStations;const idx=pool.findIndex(s=>s.stationuuid===current?.stationuuid);if(pool.length)void play(pool[(idx+1+pool.length)%pool.length]);}
 const countries=useMemo(()=>['Все страны',...Array.from(new Set(stations.map(s=>s.country).filter(Boolean))).sort()], [stations]);
 const filteredStations=useMemo(()=>stations.filter(s=>(!minBitrate||s.bitrate>=minBitrate)&&(country==='Все страны'||s.country===country)),[stations,minBitrate,country]);
 const visible=section==='Избранное'?favorites:section==='История'?history:section==='Очередь'?queue:filteredStations;
 const menu=[['Обзор',Home],['Жанры',Disc3],['Радио',Radio],['Избранное',Heart],['История',History]] as const;
 function stationCard(s:Station){const liked=favorites.some(x=>x.stationuuid===s.stationuuid);return <article className="station" key={s.stationuuid}><button className="stationplay" onClick={()=>void play(s)}><div className="stationlogo">{s.favicon?<img src={s.favicon} onError={e=>e.currentTarget.style.display='none'}/>:<AudioLines/>}<Play className="overlay" size={18}/></div><div className="stationmeta"><b>{s.name}</b><span>{s.country||'Worldwide'} · {s.tags?.split(',').slice(0,2).join(' / ')||'Radio'}</span><small>{s.codec||'STREAM'} {s.bitrate?'· '+s.bitrate+' KBPS':''}</small></div></button><button className={'heart '+(liked?'liked':'')} title="Избранное" onClick={()=>toggleFav(s)}><Heart size={16} fill={liked?'currentColor':'none'}/></button><button className="addqueue" title="Добавить в очередь" onClick={()=>addQueue(s)}><Plus size={16}/></button></article>}
 return <div className="shell">
 <aside className="sidebar"><div className="brand"><div className="brandmark"><Waves/></div><div><b>WAVEROOM</b><small>PRO AUDIO EXPERIENCE</small></div></div><label>WORKSPACE</label><nav>{menu.map(([name,Icon])=><button className={section===name?'nav active':'nav'} key={name} onClick={()=>{setSection(name);if(name==='Обзор'||name==='Радио')void loadPopular();}}><Icon size={17}/>{name}{name==='Избранное'&&favorites.length>0?<small>{favorites.length}</small>:null}</button>)}</nav><label className="library">YOUR LIBRARY</label><button className={'nav '+(section==='Очередь'?'active':'')} onClick={()=>setSection('Очередь')}><ListMusic size={17}/>Очередь <small>{queue.length}</small></button><div className="sidebarfoot"><div className="livebox"><span>● LIVE RADIO</span><p>Открой волну своего настроения.</p></div><div className="profile"><div className="avatar">G</div><div><b>Гость</b><small>Локальный профиль</small></div><Settings2 size={17}/></div></div></aside>
 <main><header><div className="crumb">WAVEROOM <i>/</i> {section.toUpperCase()}</div><form className="search" onSubmit={search}><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск радиостанций..."/><kbd>ENTER</kbd></form><div className="avatar">G</div></header>
 <div className="content">
 {section==='Жанры'?<><div className="eyebrow">● SOUND DISCOVERY</div><h1>Исследуй <em>звучание.</em></h1><p className="lead">Электронная музыка и не только. Выбери направление или загляни в поджанры.</p><div className="genres">{genres.map((g,i)=><button className={'genre g'+(i%6)} key={g.name} onClick={()=>setSelectedGenre(g)}><small>{String(i+1).padStart(2,'0')}</small><AudioLines/><div><b>{g.name}</b><span>{g.sub}</span></div><i>↗</i></button>)}</div>{selectedGenre&&<section className="subgenres"><button className="closeSub" onClick={()=>setSelectedGenre(null)}><X size={15}/></button><div className="eyebrow">GENRE GUIDE</div><h2>{selectedGenre.name}</h2><p>{selectedGenre.sub}. Выбери поджанр для поиска станций в каталоге.</p><div className="taglist">{selectedGenre.detail.map(t=><button key={t} onClick={()=>{setQuery(t);setSelectedGenre(null);void (async()=>{setLoading(true);try{const results=await findStationsByGenre(t);setStations(results);setSection('Радио');if(!results.length)setError('В каталоге нет точного тега '+t+'. Попробуй поиск Drum & Bass / DnB.');}catch{setError('Не удалось найти станции по поджанру');}finally{setLoading(false);}})();}}>{t} ↗</button>)}</div></section>}</>
 :<><section className="hero"><div><div className="eyebrow">● THE SOUND OF NOW</div><h1>Твоя музыка.<br/><em>Твоя частота.</em></h1><p>Открывай новые жанры, находи радиостанции со всего мира и слушай без границ.</p><button className="primary" onClick={()=>setSection('Жанры')}><Waves size={16}/> Исследовать жанры</button></div><div className="visual"><div className={'vinyl '+(playing?'rotating':'')}><div><Waves size={35}/></div></div><div className={'bars '+(playing?'activeBars':'')}>{Array.from({length:28},(_,i)=><i key={i} style={{height:(10+((Math.sin(i*1.7)+1)*22)+((i*13)%14))+'px'}}/>)}</div><span><Signal size={13}/> {playing?'BROADCASTING LIVE':'WAVEROOM RADIO'}</span></div></section>
 <div className="sectiontitle"><div><div className="eyebrow">● LISTEN NOW</div><h2>{section==='Избранное'?'Твоё избранное':section==='История'?'Недавно слушали':section==='Очередь'?'Очередь воспроизведения':section==='Поиск'?'Результаты поиска':'Популярные станции'}</h2></div><button onClick={()=>{setSection('Радио');void loadPopular();}}>Все станции ↗</button></div>
 {['Радио','Поиск','Обзор'].includes(section)&&<div className="filters"><div><SlidersHorizontal size={15}/><span>ФИЛЬТРЫ</span></div><label><Globe2 size={14}/><select value={country} onChange={e=>setCountry(e.target.value)}>{countries.map(c=><option key={c}>{c}</option>)}</select></label><label><Signal size={14}/><select value={minBitrate} onChange={e=>setMinBitrate(Number(e.target.value))}><option value={0}>Любое качество</option><option value={64}>От 64 kbps</option><option value={128}>От 128 kbps</option><option value={192}>От 192 kbps</option><option value={320}>От 320 kbps</option></select></label><small>{filteredStations.length} станций</small></div>}
 {error&&<div className="error">{error}</div>}{loading?<div className="loading"><LoaderCircle className="spin"/> Загружаем эфиры...</div>:visible.length?<div className="stations">{visible.map(stationCard)}</div>:<div className="noResults"><AudioLines/><b>{section==='Избранное'?'Пока нет избранных станций':section==='История'?'История пока пуста':section==='Очередь'?'Очередь пока пуста':'Станции не найдены'}</b><p>Выбери станцию в каталоге или измени фильтры.</p></div>}
 </>}
 </div></main>
 <aside className="queue"><div className="eyebrow">UP NEXT</div><h3>Твоя очередь <span>{queue.length}</span></h3>{queue.length?<div className="queueList">{queue.map((s,i)=><div className="queueItem" key={s.stationuuid}><button onClick={()=>{setQueue(q=>q.filter(x=>x.stationuuid!==s.stationuuid));void play(s);}}><small>{String(i+1).padStart(2,'0')}</small><b>{s.name}</b></button><button onClick={()=>setQueue(q=>q.filter(x=>x.stationuuid!==s.stationuuid))}><X size={14}/></button></div>)}</div>:<div className="empty"><div><AudioLines size={25}/></div><b>Музыка начинается здесь</b><p>Добавляй станции кнопкой +, чтобы собрать очередь.</p></div>}<div className="tip"><Activity size={17}/><p><b>WAVEROOM TIP</b><br/>Добавляй станции в очередь или избранное, чтобы быстро возвращаться к любимому звучанию.</p></div><div className="quality">STREAM QUALITY<br/><b>{current?.bitrate?current.bitrate+' KBPS · '+(current.codec||'STREAM'):'AS PROVIDED BY SOURCE'}</b></div></aside>
 <footer className="player"><audio ref={audio} onEnded={()=>{setPlaying(false);playNext();}} onError={()=>{if(current)setError('Поток недоступен. Попробуй другую станцию.');setPlaying(false);}}/><div className="now"><div className="mini">{current?.favicon?<img src={current.favicon}/>:<Waves/>}</div><div><b>{current?.name||'WAVEROOM Radio'}</b><small>{current?.country||'Выбери станцию для воспроизведения'}</small></div>{current&&<button className="heart" onClick={()=>toggleFav(current)}><Heart size={16} fill={favorites.some(x=>x.stationuuid===current.stationuuid)?'currentColor':'none'}/></button>}</div><div className="controls"><div><button className="icon" onClick={()=>{const prev=history.find(s=>s.stationuuid!==current?.stationuuid);if(prev)void play(prev);}}><SkipBack/></button><button className="playbtn" disabled={!current} onClick={()=>void toggle()}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button><button className="icon" onClick={playNext}><SkipForward/></button></div><small><span className={playing?'live':''}/> {playing?'LIVE STREAM':'READY'}</small></div><div className="volume"><Volume2 size={17}/><input type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/><small>{volume}%</small><button className="expand" onClick={()=>setFullPlayer(true)} title="Полноэкранный плеер"><Maximize2 size={16}/></button></div></footer>
 {fullPlayer&&<div className="fullOverlay"><button className="fullClose" onClick={()=>setFullPlayer(false)}><X/></button><div className="fullDisc"><div><Waves size={48}/></div></div><div className="eyebrow">WAVEROOM · LIVE RADIO</div><h1>{current?.name||'Выбери радиостанцию'}</h1><p>{current?.country||'Весь мир'} · {current?.codec||'Интернет-радио'} {current?.bitrate?'· '+current.bitrate+' kbps':''}</p><div className={'fullWave '+(playing?'activeBars':'')}>{Array.from({length:48},(_,i)=><i key={i} style={{height:(8+Math.abs(Math.sin(i*.53))*48)+'px'}}/>)}</div><div className="fullControls"><button className="icon" onClick={()=>{const prev=history.find(s=>s.stationuuid!==current?.stationuuid);if(prev)void play(prev);}}><SkipBack/></button><button className="playbtn" onClick={()=>void toggle()} disabled={!current}>{playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button><button className="icon" onClick={playNext}><SkipForward/></button></div><div className="fullVolume"><Volume2/><input type="range" min="0" max="100" value={volume} onChange={e=>setVolume(Number(e.target.value))}/>{volume}%</div></div>}
 </div>;
}
