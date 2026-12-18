import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

type Props={onResult:(text:string)=>void;label?:string};
export default function VoiceSearchButton({onResult,label='Голосовой поиск'}:Props){
 const [listening,setListening]=useState(false);
 const [unsupported,setUnsupported]=useState(false);
 const recognition=useRef<any>(null);
 useEffect(()=>()=>{try{recognition.current?.abort()}catch{}},[]);
 const start=()=>{
  const w=window as any;
  const Speech=w.SpeechRecognition||w.webkitSpeechRecognition;
  if(!Speech){setUnsupported(true);return;}
  try{
   const instance=new Speech();
   recognition.current=instance;
   instance.lang='ru-RU';
   instance.continuous=false;
   instance.interimResults=false;
   instance.maxAlternatives=1;
   instance.onstart=()=>{setListening(true);setUnsupported(false)};
   instance.onresult=(event:any)=>{
    const text=String(event.results?.[0]?.[0]?.transcript||'').trim();
    if(text)onResult(text);
   };
   instance.onerror=()=>setListening(false);
   instance.onend=()=>setListening(false);
   instance.start();
  }catch{setListening(false)}
 };
 const stop=()=>{try{recognition.current?.stop()}catch{}setListening(false)};
 return <button type="button" className={'voiceSearchButton'+(listening?' listening':'')} onClick={listening?stop:start} aria-label={unsupported?'Голосовой поиск не поддерживается':label} title={unsupported?'Голосовой ввод не поддерживается этим браузером':listening?'Остановить голосовой ввод':label}><Mic size={17}/>{listening&&<span className="voiceSearchPulse"/>}{unsupported&&<span className="voiceSearchUnsupported"><MicOff size={12}/></span>}</button>;
}
