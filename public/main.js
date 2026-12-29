import {Renderer,loadVolume} from './renderer.js';
import {pose,framing,drawFrame,elevation} from './orbit.js';

const $=id=>document.getElementById(id);
const space=$('space'), frame=$('frame'), ctx=frame.getContext('2d');
const film=$('film'), body=document.body, modal=()=>document.querySelector('dialog[open]');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch=matchMedia('(pointer: coarse)').matches;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
const pointers=new Map();
const s=pose();
let playing=!reduce, gpu, video=false, ready=false, ratio=1, dirty=true;
let period=60, quality='auto', workPixels=touch?350000:960000, offset=0;
let last=0, moving=0, waitUntil=0, ticks=0, avg=18, target=1, drag;
let timer, hideTime;

function resize(){
  const w=innerWidth,h=innerHeight;
  const prev=ratio;
  ratio=Math.min(devicePixelRatio,2.5,Math.sqrt(4200000/(w*h)),4096/Math.max(w,h));
  space.width=frame.width=Math.round(w*ratio);
  space.height=frame.height=Math.round(h*ratio);
  s.x*=ratio/prev;s.y*=ratio/prev;
  dirty=true;
}
function refresh(){
  $('minus').disabled=target<=.58;
  $('plus').disabled=target>=5.5;
  $('cube').setAttribute('aria-pressed',String(s.box));
  $('cube').dataset.hint=s.box?'Hide frame':'Show frame';
  dirty=true;
}
function toggle(id,on,a,b){
  const button=$(id),icons=button.querySelectorAll('svg');
  icons[0].toggleAttribute('hidden',on);
  icons[1].toggleAttribute('hidden',!on);
  button.setAttribute('aria-label',button.dataset.hint=on?a:b);
}
function play(active){
  playing=active;
  toggle('play',!active,'Play orbit','Pause orbit');
  if(video){
    if(active&&!modal())film.play().catch(()=>play(false));else film.pause();
  }
  if(active){offset=s.pitch-elevation(s.yaw);waitUntil=0}
  dirty=true;
}
function reset(){
  if(video){film.currentTime=0;return;}
  Object.assign(s,pose(),{stars:s.stars,depth:s.depth,exposure:s.exposure,box:s.box});
  target=1;offset=0;waitUntil=performance.now()+1700;refresh();
}
function zoom(n){
  target=clamp(target*n,.58,5.5);
  refresh();
}
function settings(show){
  $('settings').hidden=!show;
  $('adjust').setAttribute('aria-expanded',String(show));
  body.classList.toggle('adjusting',show);
}
function appearance(){
  for(const k of ['stars','exposure','depth'])s[k]=Number($(k).value)/100;
  period=Number($('period').value);
  quality=$('detail').value;
  dirty=true;
}
function notice(text){
  clearTimeout(timer);$('loading').hidden=false;$('loading').textContent=text;
  timer=setTimeout(()=>$('loading').hidden=true,4000);
}
function render(still){
  const area=space.width*space.height;
  const fine=still||quality==='high';
  const pixels=quality==='low'?270000:workPixels;
  s.scale=fine?Math.min(1,Math.sqrt(3500000/area)):Math.min(1,Math.sqrt(pixels/area));
  s.samples=fine?(still?502:362):Math.floor(clamp(225*Math.sqrt(pixels/900000),90,300));
  const compact=innerWidth<=650 && innerHeight>550;
  const short=innerHeight<=550;
  const narrow=innerWidth/innerHeight<1.48;
  const extra=compact?231:short?(narrow?132:80):narrow?176:98;
  const shift=compact?24:short?(narrow?0:20):narrow?-2:26;
  const h=Math.max(space.height*.51,space.height-ratio*extra);
  s.span=framing(space.width,h,s);
  const view={...s,y:s.y-shift*ratio};
  const basis=gpu.draw(view);
  drawFrame(ctx,view,basis,ratio*clamp(Math.min(innerWidth,innerHeight)/855,.81,1.18));
  dirty=false;
}
function loop(now){
  if(video||!ready)return;
  const dt=Math.min(100,now-(last||now));last=now;
  if(!modal()&&!document.hidden){
    const spin=playing&&now>waitUntil;
    if(spin){
      s.yaw-=dt*.002*Math.PI/period;
      offset*=Math.exp(-dt*.00085);
      s.pitch=clamp(elevation(s.yaw)+offset,-1.53,1.53);
      dirty=true;
    }
    if(s.zoom!==target){
      const before=s.zoom;
      s.zoom+= (target-s.zoom)*(reduce?1:1-Math.exp(-dt*.017));
      if(Math.abs(s.zoom-target)<.001)s.zoom=target;
      s.x*=s.zoom/before;s.y*=s.zoom/before;dirty=true;
    }
    const active=spin||pointers.size||target!==s.zoom;
    if(active){
      if(moving&&dt>0 && quality==='auto'){
        avg=avg*.91+dt*.09;
        if(++ticks>21){
          if(avg>29)workPixels=Math.max(125000,workPixels*.69);
          else if(avg<20)workPixels=Math.min(1900000,workPixels*1.16);
          ticks=0;
        }
      }
      moving=now;
    }
    if(dirty||moving&&!active&&now-moving>75){
      render(!active);
      if(!active)moving=0;
    }
  }
  requestAnimationFrame(loop);
}
function fallback(error){
  if(video)return;
  console.warn('Falling back to the rendered film.',error);
  video=true;settings(false);
  body.classList.add('fallback');
  film.hidden=false;film.src='pillars-1080.mp4';
  play(playing);
  notice('Film mode · 3D rendering unavailable');
}

function clean(on){settings(false);body.classList.toggle('clean',on)}
function reveal(){
  clearTimeout(hideTime);
  if(!document.fullscreenElement&&!body.classList.contains('theater'))return;
  cleanIfNeeded();
  hideTime=setTimeout(()=>{
    if(!modal()&&!pointers.size&&$('settings').hidden&&!document.querySelector('button:hover,a:hover'))clean(true);
  },2700);
}
function cleanIfNeeded(){if(body.classList.contains('clean'))clean(false)}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
    else throw Error('Use theater mode');
  }catch{
    body.classList.toggle('theater');
    toggle('expand',body.classList.contains('theater'),'Exit full screen','Full screen');
    if(body.classList.contains('theater'))clean(true);else clean(false);
  }
}
document.addEventListener('fullscreenchange',()=>{
  clean(false);toggle('expand',!!document.fullscreenElement,'Exit full screen','Full screen');reveal();
});
function gesture(){
  const [a,b]=[...pointers.values()];
  if(!a)return;
  const x=b?(a.x+b.x)/2:a.x,y=b?(a.y+b.y)/2:a.y;
  return {x,y,pinch:b?Math.hypot(a.x-b.x,a.y-b.y):0,pan:a.pan||!!b};
}
space.onpointerdown=e=>{
  if(video||e.button>2)return;
  reveal();cleanIfNeeded();
  space.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.shiftKey||e.button!==0});
  drag=gesture();
  play(false);
};
space.onpointermove=e=>{
  const pt=pointers.get(e.pointerId);if(!pt)return;
  pt.x=e.clientX;pt.y=e.clientY;
  const next=gesture();
  const dx=next.x-drag.x,dy=next.y-drag.y;
  if(next.pan){
    s.x=clamp(s.x+dx*ratio,-space.width*.75*s.zoom,space.width*.75*s.zoom);
    s.y=clamp(s.y+dy*ratio,-space.height*.75*s.zoom,space.height*.75*s.zoom);
    if(next.pinch&&drag.pinch)zoom(next.pinch/drag.pinch);
  }else{
    const speed=3.4/Math.min(innerWidth,innerHeight)/Math.sqrt(s.zoom);
    s.yaw-=dx*speed;
    s.pitch=clamp(s.pitch+dy*speed,-1.53,1.53);
  }
  drag=next;dirty=true;
};
space.onpointerup=space.onlostpointercapture=space.onpointercancel=e=>{
  pointers.delete(e.pointerId);drag=gesture();dirty=true;
};
space.oncontextmenu=e=>e.preventDefault();
space.addEventListener('wheel',e=>{
  e.preventDefault();
  zoom(Math.exp(clamp(-e.deltaY*(e.ctrlKey?.009:e.deltaMode?.032:.0016),-.54,.54)));
},{passive:false});
space.ondblclick=reset;
window.addEventListener('resize',resize);
window.addEventListener('pointermove',reveal);
window.addEventListener('pointerdown',e=>{
  if(!$('settings').contains(e.target)&&!$('adjust').contains(e.target))settings(false);
});
window.addEventListener('keydown',e=>{
  if(modal()||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,select'))return;
  if(e.key===' '&&e.target.matches('button'))return;
  const key=e.key.toLowerCase();
  if(key===' ')play(!playing);
  else if(key==='r')reset();
  else if(key==='h')clean(!body.classList.contains('clean'));
  else if(key==='f')fullscreen();
  else if(key==='escape'){settings(false);clean(false)}
  else if(video)return;
  else if(key==='+'||key==='=')zoom(1.2);
  else if(key==='-')zoom(1/1.2);
  else if(key==='b')$('cube').click();
  else if(key.startsWith('arrow')){
    play(false);
    s.yaw+=(key==='arrowleft'?1:key==='arrowright'?-1:0)*.065;
    s.pitch=clamp(s.pitch+(key==='arrowup'?1:key==='arrowdown'?-1:0)*.055,-1.53,1.53);
    dirty=true;
  }else return;
  e.preventDefault();
});
$('play').onclick=()=>play(!playing);
$('plus').onclick=()=>zoom(1.32);
$('minus').onclick=()=>zoom(1/1.32);
$('reset').onclick=reset;
$('expand').onclick=fullscreen;
$('cube').onclick=()=>{s.box=!s.box;refresh()};
$('adjust').onclick=()=>settings($('settings').hidden);
$('settings').oninput=appearance;
$('defaults').onclick=()=>{
  for(const k of ['stars','depth','exposure'])$(k).value=$(k).defaultValue;
  $('period').value=60;$('detail').value='auto';appearance();
};
$('snap').onclick=()=>{
  if(!ready)return;
  render(true);
  const out=document.createElement('canvas');out.width=space.width;out.height=space.height;
  const img=out.getContext('2d');img.drawImage(space,0,0);img.drawImage(frame,0,0);
  const a=document.createElement('a');a.download='Pillars of Creation.png';
  a.href=out.toDataURL();a.click();
};
const targetInput=$('target'), preview=$('prompt-text'), copy=$('copy-prompt');
const examples=document.querySelectorAll('.examples button');
const targetName=$('target-name'), message=$('copy-message');
const copyHint=message.textContent;
function promptFade(){
  preview.classList.toggle('end',preview.scrollHeight-preview.clientHeight-preview.scrollTop<2);
}
preview.onscroll=promptFade;
new ResizeObserver(promptFade).observe(preview);
let copiedTimer;
function feedback(done=false, text=copyHint){
  clearTimeout(copiedTimer);
  copy.querySelector('span').textContent=done?'Copied':'Copy prompt';
  const [sheets,check]=copy.querySelectorAll('svg');
  sheets.toggleAttribute('hidden',done);
  check.toggleAttribute('hidden',!done);
  message.textContent=text;
  copy.classList.toggle('copied',done);
  if(done)copiedTimer=setTimeout(()=>feedback(),2500);
}
function editTarget(){
  const target=targetInput.value.trim();
  targetName.textContent=target||'[TARGET]';
  $('clear-target').hidden=!targetInput.value;
  for(const button of examples)
    button.setAttribute('aria-pressed',String(button.dataset.target===target));
  preview.scrollTop=0;
  feedback();
}
targetInput.oninput=editTarget;
$('clear-target').onclick=()=>{
  targetInput.value='';editTarget();targetInput.focus();
};
for(const button of examples)button.onclick=()=>{
  targetInput.value=button.getAttribute('aria-pressed')==='true'?'':button.dataset.target;
  editTarget();
};
copy.onclick=async()=>{
  const prompt=Array.from(preview.children,p=>p.textContent).join('\n\n');
  try{
    await navigator.clipboard.writeText(prompt);
    feedback(true,'Prompt copied to clipboard.');
  }catch{
    preview.focus();
    const selection=window.getSelection();
    selection.selectAllChildren(preview);
    preview.classList.add('end');
    feedback(false,'Text selected. Use your device’s Copy command.');
  }
};
$('prompt-dialog').addEventListener('close',()=>feedback());

for(const [key,id] of [['about','info'],['reference','photo'],['save','downloads'],['remix','prompt-dialog']]){
  const d=$(id);
  $(key).onclick=()=>{
    settings(false);
    if(video)film.pause();
    d.showModal();
    d.scrollTop=0;
    if(id==='prompt-dialog'){
      preview.scrollTop=0;
      promptFade();
    }
  };
  d.onclick=e=>{
    const r=d.getBoundingClientRect();
    if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();
  };
  d.onclose=()=>{if(video&&playing)film.play().catch(()=>play(false));reveal()};
}
space.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback('GPU context lost')});
document.addEventListener('visibilitychange',()=>{last=0;dirty=true});
async function start(){
  resize();refresh();play(playing);
  const [data,stars]=await Promise.all([loadVolume(160),fetch('stars.bin').then(r=>r.arrayBuffer())]);
  gpu=new Renderer(space,new Float32Array(stars));
  gpu.setField(data,160);
  render(true);ready=true;
  body.classList.add('ready');$('loading').hidden=true;
  waitUntil=performance.now()+1700;
  requestAnimationFrame(loop);
  if(navigator.connection?.saveData)return;
  try{
    const fine=await loadVolume(320);
    gpu.setField(fine,320);
    dirty=true;
  }catch(err){
    console.warn('Keeping the compact volume',err);
    gpu.gl.activeTexture(gpu.gl.TEXTURE0);
    gpu.gl.bindTexture(gpu.gl.TEXTURE_3D,gpu.tex);
  }
}
start().catch(fallback);
