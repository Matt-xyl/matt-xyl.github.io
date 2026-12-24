import { StudioAudioEngine } from './audio-engine.js';

const $=(s)=>document.querySelector(s);
const all=(s)=>Array.from(document.querySelectorAll(s));
const root=document.documentElement;
const rooms=all('main section');
const entrance=$('#studio');
const canvas=$('#gallery');
const sound=$('#sound');
const engine=new StudioAudioEngine();
const movie=$('video');
const viewer=$('#viewer');
const menu=$('#menu');
const sheet=$('.sheet');
const zoom=$('.zoom');
const slider=$('input[type="range"]');
const advance=$('.advance');
const ambient=matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 531px)');
const chapter=[1,1,2,3,4,4];
const labels=['Scroll to explore','Selected films','Bottle proof','Launch kits','Inquire','Back to start'];
const findIndex=hash=>rooms.findIndex(r=>'#'+r.id===hash);
let index=Math.max(0,findIndex(location.hash));
let gallery=null;
let live=false;
let setup=0;
let delayed=false;
let observer;
let openingTimer;
root.classList.add('js');

function reveal(){
  if(!live)return;
  root.classList.remove('waiting');
  root.classList.add('ready');
  if(!index&&!delayed){
    root.classList.add('opening');
    clearTimeout(openingTimer);
    openingTimer=setTimeout(()=>root.classList.remove('opening'),2450);
  }
}

function activate(n){
  const last=index;
  if(n!==last){
    root.classList.remove('opening','waiting');
    engine.transition(n,Math.sign(n-last));
  }
  index=n;
  document.body.dataset.view=rooms[n].id;
  rooms.forEach((el,k)=>{
    el.classList.toggle('active',n===k);
    el.inert=live&&n!==k;
  });
  for(const a of all('nav a, header .inquire')){
    const to=findIndex(a.hash);
    const isCurrent=to===n || (to===0&&n===1&&a.closest('header'));
    if(isCurrent)a.setAttribute('aria-current','location');
    else a.removeAttribute('aria-current');
  }
  $('.count span').textContent=chapter[n];
  advance.href='#'+rooms[(n+1)%rooms.length].id;
  const label=n===0&&matchMedia('(pointer:coarse)').matches?'Swipe up':labels[n];
  advance.querySelector('span').textContent=label;
  advance.setAttribute('aria-label',label);
  gallery?.go(n);
}

function navigate(n,focus=false){
  if(n<0||n>=rooms.length)return;
  const room=rooms[n];
  if(live)activate(n);
  room.scrollIntoView({behavior:'instant',block:'start'});
  if(focus){
    const h=room.querySelector('h1,h2');
    h.tabIndex=-1;
    h.focus({preventScroll:true});
  }
}

function normal(){
  setup++;
  live=false;
  gallery?.stop();
  gallery=null;
  root.classList.remove('waiting','live','ready','opening');
  activate(index);
  observer?.disconnect();
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting)activate(rooms.indexOf(entry.target));
  },{rootMargin:'-42% 0px -42% 0px'});
  rooms.forEach(r=>observer.observe(r));
  if(index)rooms[index].scrollIntoView({behavior:'instant'});
}

async function enhance(){
  if(!ambient.matches||!('DecompressionStream' in window))return normal();
  const token=++setup;
  observer?.disconnect();
  live=true;
  delayed=false;
  root.classList.add('live');
  if(!index)root.classList.add('waiting');
  activate(index);
  navigate(index);
  // Never hold content behind the 3D load on a slow link.
  const timeout=setTimeout(()=>{
    delayed=true;
    root.classList.remove('waiting');
  },1800);
  try {
    const {openGallery}=await import('./scene-engine.js');
    if(token!==setup)return;
    const scene=await openGallery(canvas,index,()=>{
      if(token===setup)reveal();
    },()=>delayed||index!==0);
    if(token!==setup){scene?.stop();return}
    if(!scene)return normal();
    gallery=scene;
    gallery.go(index);
  } catch {
    if(token===setup)normal();
  } finally {
    clearTimeout(timeout);
  }
}

canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  normal();
});
canvas.addEventListener('webglcontextrestored',enhance);
ambient.addEventListener('change',enhance);
document.addEventListener('visibilitychange',()=>engine.mix());
enhance();

// Keep real scroll destinations. Touch, assistive scrolling and URL fragments
// travel through the same document as a wheel step or a chapter link.
function sync(){
  if(!live)return;
  const next=Math.max(0,Math.min(rooms.length-1,Math.round(scrollY/entrance.offsetHeight)));
  if(next!==index)activate(next);
  if(location.hash&&findIndex(location.hash)!==next)history.replaceState(null,'','#'+rooms[next].id);
}
window.addEventListener('scroll',sync,{passive:true});
document.addEventListener('scrollsnapchange',sync);
window.addEventListener('hashchange',()=>{
  const n=findIndex(location.hash);
  if(n>=0)navigate(n);
});
document.addEventListener('click',e=>{
  const link=e.target.closest('a[href^="#"]');
  if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  const n=findIndex(link.hash);
  if(n<0)return;
  e.preventDefault();
  if(menu.open)menu.close();
  if(location.hash!==link.hash)history.pushState(null,'',link.hash);
  navigate(n,e.detail===0);
});

let lastWheel=0, lastStep=-Infinity, direction=0, sum=0;
window.addEventListener('wheel',e=>{
  if(!live||e.ctrlKey||e.metaKey||$('dialog[open]')||Math.abs(e.deltaX)>Math.abs(e.deltaY)||!e.deltaY)return;
  const step=Math.sign(e.deltaY);
  const now=performance.now();
  const elapsed=now-lastWheel;
  lastWheel=now;
  if(index+step<0||index+step>=rooms.length)return;
  e.preventDefault();
  if(step!==direction||elapsed>155)sum=0;
  else if(now-lastStep<630)return;
  direction=step;
  sum+=Math.abs(e.deltaY)*(e.deltaMode===1?20:e.deltaMode===2?innerHeight:1);
  if(sum<13)return;
  lastStep=now;
  sum=0;
  navigate(index+step);
},{passive:false});

document.addEventListener('keydown',e=>{
  if(!live||$('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,video,textarea,select'))return;
  if(e.key===' '&&e.target.closest('a,button,summary'))return;
  const n=({ArrowDown:index+1,PageDown:index+1,ArrowUp:index-1,PageUp:index-1,
    ' ':index+(e.shiftKey?-1:1),Home:0,End:rooms.length-1})[e.key];
  if(n===undefined||n<0||n>=rooms.length)return;
  e.preventDefault();
  if(!e.repeat)navigate(n,true);
});

let drag=null;
entrance.addEventListener('pointerdown',e=>{
  if(!live||!e.isPrimary||e.button!==0)return;
  drag={id:e.pointerId,x:e.clientX};
  entrance.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove',e=>{
  if(!live||!e.isPrimary)return;
  gallery?.point(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);
  if(drag&&drag.id===e.pointerId){
    gallery?.drag((e.clientX-drag.x)/innerWidth);
    drag.x=e.clientX;
  }
});
entrance.addEventListener('lostpointercapture',()=>{
  drag=null;
  gallery?.release();
});
document.documentElement.addEventListener('pointerleave',()=>gallery?.point(0,0));
document.addEventListener('dragstart',e=>{if(live&&!e.target.closest('dialog'))e.preventDefault()});

$('.menu-open').addEventListener('click',()=>menu.showModal());
for(const dialog of [viewer,menu]){
  dialog.querySelector('.close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
}
for(const link of all('[data-film]')){
  link.addEventListener('click',e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey)return;
    e.preventDefault();
    movie.hidden=false;
    movie.classList.toggle('wide',link.hasAttribute('data-wide'));
    sheet.hidden=true;
    movie.setAttribute('aria-label',link.getAttribute('aria-label'));
    movie.src=link.href;
    movie.muted=false;
    viewer.showModal();
    movie.play().catch(()=>{ /* Native controls remain available. */ });
  });
}
for(const type of ['playing','pause','ended','waiting','error']){
  movie.addEventListener(type,()=>engine.duck(type==='playing'));
}
viewer.addEventListener('close',()=>{
  if(!movie.hidden){
    movie.pause();
    movie.removeAttribute('src');
    movie.classList.remove('wide');
    movie.load();
    movie.hidden=true;
  }
  engine.duck(false);
  viewer.classList.remove('studying');
  viewer.setAttribute('aria-label','Studio work');
  viewer.querySelector('.close').setAttribute('aria-label','Close viewer');
  $('.viewer-logo').hidden=true;
  sheet.hidden=true;
  setZoom(false);
});

const studies=all('.study');
const choices=$('.choices');
let current=0;
sheet.hidden=true;
viewer.append(sheet);
studies.forEach((study,i)=>{
  const button=document.createElement('button');
  button.setAttribute('aria-label',study.querySelector('h2').textContent);
  const thumb=study.querySelector('figure:nth-child(2) img').cloneNode();
  thumb.alt='';
  button.append(thumb);
  button.addEventListener('click',()=>selectStudy(i));
  choices.append(button);
});

function setZoom(large){
  sheet.classList.toggle('large',large);
  zoom.textContent=large?'Fit to screen':'Zoom in';
  zoom.setAttribute('aria-pressed',String(large));
  $('.studies').scrollTo(0,0);
}
function selectStudy(i){
  current=(i+studies.length)%studies.length;
  studies.forEach((study,n)=>{
    study.hidden=n!==current;
    choices.children[n].setAttribute('aria-pressed',String(n===current));
  });
  $('.studies').scrollTo(0,0);
}
function openStudies(){
  if(viewer.open)return;
  sheet.hidden=false;
  viewer.classList.add('studying');
  viewer.setAttribute('aria-label',sheet.getAttribute('aria-label'));
  viewer.querySelector('.close').setAttribute('aria-label','Back to proof');
  $('.viewer-logo').hidden=false;
  selectStudy(0);
  viewer.showModal();
}
$('#sheet').addEventListener('click',e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey)return;
  e.preventDefault();
  openStudies();
});
if(location.hash==='#angles'){
  history.replaceState(null,'','#proof');
  navigate(findIndex('#proof'));
  openStudies();
}
zoom.addEventListener('click',()=>setZoom(!sheet.classList.contains('large')));
$('.previous').addEventListener('click',()=>selectStudy(current-1));
$('.next').addEventListener('click',()=>selectStudy(current+1));
viewer.addEventListener('keydown',e=>{
  if(sheet.hidden||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();
  selectStudy(current+(e.key==='ArrowLeft'?-1:1));
  if(choices.contains(e.target))choices.children[current].focus();
});
let startSwipe;
const pair=$('.studies');
pair.addEventListener('pointerdown',e=>{
  if(sheet.classList.contains('large')||!e.isPrimary)return;
  startSwipe=e.clientX;
  pair.setPointerCapture(e.pointerId);
});
// End a horizontal swipe here so a browser fling cannot consume the next tap.
pair.addEventListener('touchmove',e=>{
  if(!e.cancelable||e.touches.length!==1||sheet.classList.contains('large'))return;
  if(Math.abs(e.touches[0].clientX-startSwipe)>12)e.preventDefault();
},{passive:false});
pair.addEventListener('pointerup',e=>{
  if(!pair.hasPointerCapture(e.pointerId))return;
  const dx=e.clientX-startSwipe;
  if(Math.abs(dx)>38)selectStudy(current-Math.sign(dx));
});
function compare(){
  slider.parentElement.style.setProperty('--split',slider.value+'%');
  slider.setAttribute('aria-valuetext',slider.value+'% clay, '+(100-slider.value)+'% final');
}
slider.addEventListener('input',compare);
compare();

const details=all('.catalogue details');
for(const item of details){
  item.setAttribute('name','launch-kit');
  item.addEventListener('toggle',()=>{
    if(item.open)for(const sibling of details)if(item!==sibling)sibling.open=false;
  });
}
sound.addEventListener('click',async()=>{
  try{
    const active=await engine.toggle();
    sound.setAttribute('aria-pressed',String(active));
    $('.sound-text').textContent=active?'Sound on':'Sound off';
  }catch{
    $('.sound-text').textContent='Sound unavailable';
  }
});

let clearNotice;
async function copy(text){
  try {
    await navigator.clipboard.writeText(text);
    return true;
  }catch{
    const original=document.activeElement;
    const field=document.createElement('textarea');
    field.value=text;
    field.style.cssText='position:fixed;left:0;top:0;opacity:0;user-select:text';
    document.body.append(field);
    field.select();
    try{return document.execCommand('copy')}catch{return false}
    finally{field.remove();original.focus({preventScroll:true})}
  }
}
for(const btn of all('[data-copy]')){
  btn.addEventListener('click',async()=>{
    const email=btn.dataset.copy==='address';
    const text=$(email?'.address':'#brief').textContent.trim();
    clearTimeout(clearNotice);
    if(await copy(text)){
      $('.notice').textContent=email?'Email copied':'Brief copied';
      clearNotice=setTimeout(()=>$('.notice').textContent='',2400);
    }else{
      window.prompt('Select and copy the text below',text);
    }
  });
}
