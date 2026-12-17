import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Disc3, Search, Heart, RefreshCw, Play, Pause, AudioLines, Clock3, ChevronDown, ListPlus } from 'lucide-react';
export type DiscoveryTrack={id:string;title:string;artist:string;duration:number;artwork:string;genre:string;plays:number;streamUrl:string;permalink:string};
type AudiusTrack={id?:string;title?:string;user?:{name?:string};duration?:number;artwork?:{'150x150'?:string;'480x480'?:string;'1000x1000'?:string};genre?:string;play_count?:number;permalink?:string;is_stream_gated?:boolean;access?:string};
const APIS=['https://api.audius.co/v1','https://discoveryprovider.audius.co/v1'],API=APIS[0],PAGE_SIZE=100;
const CACHE='wr-audius-discovery-v2',FAV='wr-audius-favorites-v1';
const cacheKey=(term:string,g:string,sort:string)=>CACHE+'-'+btoa(unescape(encodeURIComponent([term.trim().toLowerCase(),g,sort].join('|'))));
function readGenreCache(key:string):DiscoveryTrack[]|null{try{const x=JSON.parse(localStorage.getItem(key)||'null');return Array.isArray(x?.items)?x.items:null}catch{return null}}
const GENRES=['Все жанры','Drum & Bass','Liquid Funk','Neurofunk','Jungle','Electronic','Dance','House','Techno','Dubstep','Ambient','Hip-Hop','Rock','Pop','Jazz','Classical'];
function readCache():DiscoveryTrack[]{try{const x=JSON.parse(localStorage.getItem(CACHE)||'null');return Array.isArray(x?.items)?x.items:[]}catch{return[]}}
function readFav():string[]{try{const x=JSON.parse(localStorage.getItem(FAV)||'[]');return Array.isArray(x)?x:[]}catch{return[]}}
function mapTrack(t:AudiusTrack):DiscoveryTrack|null{if(!t.id||!t.title||t.is_stream_gated||t.access==='blocked')return null;return{id:t.id,title:t.title,artist:t.user?.name||'Неизвестный артист',duration:Number(t.duration)||0,artwork:t.artwork?.['480x480']||t.artwork?.['150x150']||t.artwork?.['1000x1000']||'',genre:t.genre||'Electronic',plays:Number(t.play_count)||0,streamUrl:API+'/tracks/'+encodeURIComponent(t.id)+'/stream?app_name=WAVEROOM',permalink:t.permalink||''};}
function duration(n:number){if(!n)return'—:—';return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');}
type Props={onPlay:(track:DiscoveryTrack)=>void;onAddToPlaylist?:(track:DiscoveryTrack)=>void;activeTrackId:string|null;playing:boolean;onTracksChange?:(tracks:DiscoveryTrack[])=>void};
export default function MusicLibrary({onPlay,onAddToPlaylist,activeTrackId,playing,onTracksChange}:Props){
 const [tracks,setTracks]=useState<DiscoveryTrack[]>(readCache),[genre,setGenre]=useState(localStorage.getItem('wr-discovery-genre')||'Все жанры'),[query,setQuery]=useState(''),[loading,setLoading]=useState(false),[loadingMore,setLoadingMore]=useState(false),[error,setError]=useState(''),[favorites,setFavorites]=useState<string[]>(readFav),[mode,setMode]=useState<'popular'|'recent'>('popular'),[offset,setOffset]=useState(0),[hasMore,setHasMore]=useState(true);
 const controller=useRef<AbortController|null>(null),request=useRef(0);
 useEffect(()=>{onTracksChange?.(tracks)},[tracks,onTracksChange]);
 const load=useCallback(async(term:string,g:string,sort:'popular'|'recent',start=0,append=false)=>{
  if(start===0)controller.current?.abort();const abort=start===0?new AbortController():controller.current||new AbortController();if(start===0)controller.current=abort;
  const id=++request.current,key=cacheKey(term,g,sort),cached=start===0?readGenreCache(key):null;
  if(start===0){if(cached){setTracks(cached);setLoading(false);setError('');}else{setLoading(true);setError('');}}else setLoadingMore(true);
  try{
   const limit=term.trim()?50:PAGE_SIZE,params=new URLSearchParams({limit:String(limit),offset:String(start)});let path:string;
   if(!term.trim()&&sort==='popular'){params.set('time','week');if(g!=='Все жанры')params.set('genre',g);path='/tracks/trending?'+params.toString();}
   else{params.set('sort_method',sort==='recent'?'recent':'popular');if(term.trim())params.set('query',term.trim());if(g!=='Все жанры')params.set('genre',g);path='/tracks/search?'+params.toString();}
   let json:any=null,lastError:unknown=null;
   for(const host of APIS){try{const response=await fetch(host+path,{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(7000)]),headers:{Accept:'application/json'}});if(!response.ok)throw new Error('Audius HTTP '+response.status);json=await response.json();break;}catch(error){lastError=error;if(abort.signal.aborted)throw error;}}
   if(!json)throw lastError instanceof Error?lastError:new Error('Каталог недоступен');
   const rows=Array.isArray(json?.data)?json.data:[],items=rows.map(mapTrack).filter((x:DiscoveryTrack|null):x is DiscoveryTrack=>!!x);if(id!==request.current)return;
   setTracks((previous:DiscoveryTrack[]):DiscoveryTrack[]=>{const merged:DiscoveryTrack[]=append?[...previous,...items]:items;const unique:DiscoveryTrack[]=merged.filter((track:DiscoveryTrack,index:number)=>merged.findIndex((other:DiscoveryTrack)=>other.id===track.id)===index);if(start===0){localStorage.setItem(CACHE,JSON.stringify({items:unique}));localStorage.setItem(key,JSON.stringify({items:unique,updated:Date.now()}));}return unique;});
   setOffset(start+rows.length);setHasMore(rows.length>=limit);if(!items.length&&start===0)setError('В этом жанре пока нет доступных треков. Попробуй другой жанр или поиск.');
  }catch(e){if(id===request.current&&!(e instanceof Error&&e.name==='AbortError'))setError(cached?'Не удалось обновить каталог. Показаны сохранённые треки.':'Каталог Audius временно недоступен. Попробуй ещё раз.');}
  finally{if(id===request.current){setLoading(false);setLoadingMore(false);}}
 },[]);
 useEffect(()=>{void load('',genre,mode);return()=>controller.current?.abort()},[load]);
 const submit=(e?:{preventDefault:()=>void})=>{e?.preventDefault();void load(query,genre,mode,0,false)};
 const chooseGenre=(g:string)=>{setGenre(g);localStorage.setItem('wr-discovery-genre',g);void load(query,g,mode,0,false)};
 const chooseMode=(sort:'popular'|'recent')=>{setMode(sort);void load(query,genre,sort,0,false)};
 const toggleFavorite=(id:string)=>{const next=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];setFavorites(next);localStorage.setItem(FAV,JSON.stringify(next));};
 const visible=useMemo(()=>tracks.filter(t=>!favorites.includes('only')||favorites.includes(t.id)),[tracks,favorites]);
 return <section className="musicLibrary discovery">
  <div className="musicLibraryHero discoveryHero"><div><div className="eyebrow">WAVEROOM · GLOBAL MUSIC DISCOVERY</div><h1>Открой <em>музыку</em></h1><p>Еженедельные чарты и свежие треки Audius. Выбирай жанр и слушай прямо в WAVEROOM.</p><div className="musicLibraryStats"><span><b>{tracks.length}</b> ТРЕКОВ В ЛЕНТЕ</span><span><b>{GENRES.length-1}</b> НАПРАВЛЕНИЙ</span><span><b>{favorites.length}</b> ИЗБРАНО</span></div></div><div className="musicLibraryDisc"><Disc3 size={112}/></div></div>
  <form className="discoveryControls" onSubmit={submit}><label className="musicLibrarySearch"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название трека или исполнитель..."/></label><button className="discoveryRefresh" type="submit" disabled={loading}><Search size={16}/>{loading?'Ищем…':'Найти треки'}</button><button className="discoveryRefresh" type="button" onClick={()=>void load(query,genre,mode,0,false)} disabled={loading}><RefreshCw size={16} className={loading?'spin':''}/></button></form>
  <div className="musicGenreFilters">{GENRES.map(g=><button type="button" key={g} className={genre===g?'active':''} onClick={()=>chooseGenre(g)}>{g}</button>)}</div>
  <div className="discoveryTabs"><button type="button" className={mode==='popular'?'active':''} onClick={()=>chooseMode('popular')}>Топ за неделю</button><button type="button" className={mode==='recent'?'active':''} onClick={()=>chooseMode('recent')}>Свежие треки</button></div>
  {error&&<div className="discoveryNotice">{error}</div>}
  <div className="musicLibrarySectionTitle"><div><div className="eyebrow">AUDIUS · {mode==='popular'&&!query?'WEEKLY TRENDING':'LATEST & SEARCH'}</div><h2>{query?'Результаты поиска':genre==='Все жанры'?'Музыкальная лента':genre}</h2></div><span>{visible.length} ТРЕКОВ</span></div>
  {visible.length?<><div className="discoveryGrid">{visible.map(t=><article className="discoveryCard" key={t.id}><button type="button" className="discoveryCover discoveryPlayCover" onClick={()=>onPlay(t)} aria-label={'Слушать '+t.title}>{t.artwork?<img src={t.artwork} alt="" loading="lazy" decoding="async" onError={e=>{e.currentTarget.style.opacity='0'}}/>:<Disc3 size={48}/>}<span>{activeTrackId===t.id&&playing?<Pause size={27} fill="currentColor"/>:<Play size={27} fill="currentColor"/>}</span></button><div className="discoveryInfo"><small>{t.genre} · <Clock3 size={11}/> {duration(t.duration)}</small><b title={t.title}>{t.title}</b><span title={t.artist}>{t.artist}</span><div className="discoveryCardActions"><button type="button" onClick={()=>onPlay(t)}>{activeTrackId===t.id&&playing?'Сейчас играет':'▶ Слушать'}</button><button className="discoveryAddPlaylist" onClick={()=>onAddToPlaylist?.(t)} aria-label="Добавить в плейлист" title="Добавить в плейлист"><ListPlus size={16}/></button><button className={favorites.includes(t.id)?'saved':''} onClick={()=>toggleFavorite(t.id)} aria-label="В избранное"><Heart size={16} fill={favorites.includes(t.id)?'currentColor':'none'}/></button></div></div></article>)}</div>{hasMore&&<button className="discoveryLoadMore" type="button" disabled={loadingMore} onClick={()=>void load(query,genre,mode,offset,true)}>{loadingMore?<><RefreshCw size={15} className="spin"/> Загружаем…</>:<>Показать ещё треки <ChevronDown size={16}/></>}</button>}</>:loading?<div className="musicLibraryEmpty"><div><RefreshCw className="spin"/></div><h3>Подбираем музыку</h3><p>Загружаем недельный чарт выбранного направления…</p></div>:<div className="musicLibraryEmpty"><div><AudioLines/></div><h3>Пока нет результатов</h3><p>Измени запрос или выбери другой жанр.</p></div>}
  <div className="discoveryFootnote">В режиме «Топ за неделю» используются недельные тренды Audius с пагинацией. «Показать ещё» расширяет ленту; доступность стриминга проверяется для каждого трека. Это каталог Audius, а не полный список всех коммерческих релизов мира.</div>
 </section>;
}
