import * as T from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { buildGallery } from './chamber.js';

const ease = x=>1-(1-x)**4;
const blend = T.MathUtils.lerp;
const clamp = (x)=>T.MathUtils.clamp(x,0,1);
const smooth = x=>x*x*(3-2*x);

// https://threejs.org/docs/pages/WebGLRenderer.html
async function studioMap(url){
  // Pre-filtered from the 1K Studio Small 01 HDRI using r186 PMREMGenerator.
  const file=await fetch(url);
  const stream=file.body.pipeThrough(new DecompressionStream('deflate'));
  const pixels=new Uint16Array(await new Response(stream).arrayBuffer());
  const hdr=new T.DataTexture(pixels,768,1024,T.RGBAFormat,T.HalfFloatType);
  hdr.mapping=T.CubeUVReflectionMapping;
  hdr.minFilter=hdr.magFilter=T.LinearFilter;
  hdr.needsUpdate=true;
  return hdr;
}

export async function openGallery(canvas, initial, onReveal, skipIntro) {
  const context=canvas.getContext('webgl2',{alpha:false,antialias:true});
  if(!context) return null;
  const renderer = new T.WebGLRenderer({canvas,context,antialias:true});
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32,1,.12,40);
  scene.background = new T.Color(0x0c1013);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  const dir='./assets/chamber/';
  const loader = new GLTFLoader(), textures=new T.TextureLoader();
  // https://threejs.org/docs/pages/GLTFLoader.html
  const [product,boulder,hdr,...maps]=await Promise.all([
    loader.loadAsync('./assets/models/zara-bottle.glb'),loader.loadAsync(dir+'rock.glb'),
    studioMap(dir+'studio.pmrem'),
    ...['basalt.webp','basalt-normal.jpg','rock-normal.jpg','rock-ao.webp'].map(name=>textures.loadAsync(dir+name))
  ]);
  maps.forEach((m,i)=>{
    if(i<2) m.wrapS=m.wrapT=T.RepeatWrapping;
    else m.flipY=false;
    m.anisotropy=4;
  });
  // Three filters the HDR radiance for the enamel and lacquer roughness levels.
  // https://threejs.org/docs/pages/PMREMGenerator.html

  scene.environment=hdr;
  scene.environmentIntensity=.72;

  let rock;
  boulder.scene.traverse(o=>{if(o.isMesh) rock=o.geometry});
  const paint=buildGallery(scene,maps,rock);
  const bottle=product.scene;
  scene.add(bottle);
  const cap=bottle.getObjectByName('BottleCap');
  const body=bottle.getObjectByName('BottleBody');
  body.material.normalScale.setScalar(.22);
  body.material.roughness=.82;
  body.material.clearcoat=.23;
  body.material.clearcoatRoughness=.26;
  body.material.map.anisotropy=4;
  cap.material.color.setHex(0x2b2d31);
  cap.material.metalness=.84;
  cap.material.roughness=.15;
  const debris=[];
  bottle.traverse(o=>{
    if(/Shard|Pyrite/.test(o.name))debris.push(o);
    if(o.isMesh)o.material.side=T.FrontSide;
  });
  debris.forEach((o,i)=>{
    scene.attach(o);
    const sign=i%2?1:-1;
    o.position.set(sign*(.7+i*.154),-1.28+.04*Math.sin(i),.18+.44*Math.sin(i*3.8));
    o.visible=!o.name.includes('Pyrite');
    o.scale.multiplyScalar(.42);
    o.rotation.z=1.5+i;
  });
  const light=(color,x,y,z,power)=>{
    const l=new T.DirectionalLight(color,power);
    l.position.set(x,y,z);
    scene.add(l);
    return l;
  };
  const key=light(0xfff5db,-4,3,4,1.64);
  light(0xd0e3ff,3,1.1,-1.5,2.7);
  light(0xfff6e6,-2.3,.4,-1,2.25);
  light(0xfffbf5,0,4,-.2,1.55);
  const pointer=new T.Vector2(), cursor=new T.Vector2(),aim=new T.Vector3();
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  function resize(){
    const {clientWidth:w,clientHeight:h}=canvas;
    const budget=w<700?980000:2400000;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(budget/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  resize();
  const resizeObserver=new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  let running=true, first=true;
  let target=initial, from=initial, phase=initial, started=0, duration=1;
  let previous=0, elapsed=0, drag=0, twist=0, captured=false;
  function go(n){
    if(target===n)return;
    from=phase;
    target=n;
    duration=(from<1.01&&target<2?1250:1250+Math.abs(from-target)*110);
    started=performance.now();
    twist=0;
  }
  const stops=[0,0,13,26,39,39];
  const interpolate=(arr)=>{
    const k=Math.floor(phase);
    return blend(arr[k],arr[Math.min(k+1,5)],smooth(phase-k));
  };
  const frame=now=>{
    if(!running||!canvas.isConnected)return;
    if(document.hidden||document.querySelector('dialog[open]')){
      previous=0;
      requestAnimationFrame(frame);
      return;
    }
    const dt=previous?Math.min((now-previous)*.001,.065):0;
    previous=now;
    if(first&&(initial||skipIntro()))elapsed=3.3;
    elapsed+=dt*(target!==0&&elapsed<3.3?2:1);
    const u=clamp((now-started)/duration);
    phase=blend(from,target,smooth(u));
    cursor.lerp(pointer,1-Math.exp(-dt*4.2));
    drag=blend(drag,twist,1-Math.exp(-dt*6.3));
    if(!captured)twist*=Math.exp(-dt*2.35);
    const motion=reduce.matches?0:1;
    const open=!motion?1:smooth(clamp((elapsed+.13)/1.58));
    const intro=!motion?1:ease(clamp(elapsed/3.25));
    const x=interpolate(stops);
    const portrait=clamp((1.14-camera.aspect)/.61);
    const heat=interpolate([0,.43,.78,.13,.68,.94]);
    const distance=interpolate([6.88+2.06*portrait,4.15+1.8*portrait,6.65+1.05*portrait,6.9,7.7,6.1]);
    const shift=interpolate([-.17+.38*portrait,.12,-.23,.1,-.38,-.25]);
    const sweep=Math.sin(Math.PI*u);
    const focus=cursor.x*.11*motion;
    const push=(1-intro)*3.7;
    camera.position.set(x+focus+interpolate([0,.8,0,-.46,0,.32]),
      shift+.29+cursor.y*.085*motion+push*.18+sweep*.23,distance+push-sweep*.44);
    aim.set(x,shift,0);
    camera.lookAt(aim);
    const turn=interpolate([-.167,1.82,2.12,2.12,2.12,2.12]);
    bottle.rotation.set(-cursor.y*.045*motion,turn+focus*1.32+drag-(1-intro)*1.65,0);
    cap.position.y=.7601+interpolate([0,.21,.25,.25,.25,.25]);
    scene.environmentRotation.y=3.6+cursor.x*.31*motion+.22*Math.sin(elapsed*.26)*motion;
    key.position.set(-3+cursor.x*3.5,3+cursor.y,3.7);
    key.intensity=1.65*open;
    bottle.visible=phase<1.6;
    paint(renderer,camera,aim,elapsed*motion,open,cursor.x,heat);
    if(first){first=false;onReveal()}
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return {
    stop(){
      running=false;
      resizeObserver.disconnect();
      const resources=new Set([hdr,...maps]);
      scene.traverse(o=>{
        if(!o.isMesh)return;
        resources.add(o.geometry);
        resources.add(o.material);
        for(const v of Object.values(o.material))if(v?.isTexture)resources.add(v);
      });
      resources.forEach(r=>r.dispose());
      paint.dispose();
      renderer.dispose();
    },
    go,
    point(x,y){pointer.set(x,y)},
    drag(dx){captured=true;twist=T.MathUtils.clamp(twist+dx*4,-1.52,1.52)},
    release(){captured=false}
  };
}
