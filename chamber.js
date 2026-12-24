import * as T from './vendor/three.module.js';

// Architectural surfaces share meter-scale coordinates so the light stays fixed
// to each opening as the camera moves from chamber to chamber.
const vertex = /* glsl */`
varying vec3 P, N;
varying vec2 st;
void main(){
  P = (modelMatrix * vec4(position,1.)).xyz;
  N = normalize((vec4(normalMatrix * normal,0.) * viewMatrix).xyz);
  st = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(P,1.);
}`;

const light = /* glsl */`
varying vec3 P,N;
varying vec2 st;
uniform vec3 tint;
uniform float origin, lamp, aperture;
float grain(vec2 p) {
  return fract(52.982 * fract(dot(p, vec2(.06711056,.00583715))))-.5;
}
vec3 grade(vec3 c) {
  float f = smoothstep(1.4, 5.4, abs(P.x - cameraPosition.x) + .6*max(P.y,0.));
  return c * (1.-.42*f) + grain(gl_FragCoord.xy)*.011;
}
`;

const skylight = light + /* glsl */`
uniform sampler2D grainMap;
void main(){
  vec2 p = vec2(P.x-origin,P.y);
  float streak = texture2D(grainMap,p*vec2(.052,.009)).x;
  float vault = exp(-.22*abs(p.x-.14*p.y))*exp(-.10*abs(p.y-.1));
  float slit = exp(-1.25*abs(p.x-.15*p.y+.7));
  vec3 c = tint * (.17+.57*vault+.27*slit+.23*streak);
  c *= (.96-.57*smoothstep(.3,3.6,p.y));
  gl_FragColor=vec4(grade(c)*(.3+.7*aperture),1.);
}`;

const basalt = light + /* glsl */`
uniform sampler2D stone, strata, facets, ao;
uniform float rough;
vec3 perturb(vec3 n, vec2 uv, vec3 bump, float power) {
  vec3 a=dFdx(P), b=dFdy(P);
  vec2 u=dFdx(uv), v=dFdy(uv);
  vec3 T=cross(b,n)*u.x+cross(n,a)*v.x;
  vec3 B=cross(b,n)*u.y+cross(n,a)*v.y;
  float inv=inversesqrt(max(max(dot(T,T),dot(B,B)),1.e-12));
  return normalize(n*bump.z+power*(bump.x*T+bump.y*B)*inv);
}
void main(){
  vec3 p = P - vec3(origin,0.,0.);
  vec3 v = normalize(cameraPosition-P);
  vec3 n = normalize(N);
  vec2 uv = vec2((abs(n.x)>.5?p.z:p.x)+.14*p.y, abs(n.y)>.5?p.z:p.y)*.38;
  float fissure=texture2D(stone,uv).x;
  float fine=texture2D(stone,uv*3.8).x;
  float occ=1.;
  if(rough>.5){
    n = perturb(n,st,texture2D(facets,st).xyz*2.-1.,.84);
    occ=texture2D(ao,st).r;
  }
  n = perturb(n,uv,texture2D(strata,uv).xyz*2.-1.,rough>.5?.22:.38);
  float direction = sign(p.x);
  vec3 l = normalize(vec3(lamp*.9-p.x,3.6-p.y*.45,-3.6-p.z));
  vec3 key = normalize(vec3(-2.+lamp,2.8,1.));
  float edge = pow(1.-max(0.,dot(v,n)),4.);
  float diff = max(0.,dot(l,n));
  float sheen = pow(max(0.,dot(normalize(l+v),n)),18.);
  float wet = pow(max(0.,dot(normalize(key+v),n)),24.);
  float wash = pow(max(0.,dot(key,n)),2.);
  float base = (.45+3.2*fissure+1.4*fine);
  float rim = exp(-.57*abs(p.x-.14*p.y-.48*lamp));
  float low = smoothstep(-1.36,-.93,p.y);
  float channel = smoothstep(-3.8,-.8, p.z);
  float dist = smoothstep(.4,5.3,-p.z);
  float raking = exp(-1.9*abs(p.x-.25*p.y+1.05-.4*lamp));
  float value = .046+.048*wash+.065*diff+.105*diff*rim+.07*edge;
  value += .43*sheen*(.4+diff)+.23*wet+.07*raking;
  if(rough<.5){
    value *= .31+.34*low+.22*dist;
    value += (.11*diff+.09*raking)*smoothstep(-1.4,1.,p.y);
    value *= .62+.38*smoothstep(0.,.15,min(st.x,1.-st.x));
  }else{
    value+=.105*diff+.07*wash+.046*edge+.14*sheen;
    float shadow = 1.-smoothstep(.37,.64,length(p.xz*vec2(1.,1.85)));
    value *= (1.-shadow*.86)*(.55+.45*low);
  }
  vec3 color = tint*value*base*occ;
  float mist = (.29*dist+.105*(1.-channel))*rim*(.38+.62*low);
  float shaft=exp(-2.2*abs(p.x-p.y*.32+.96))*.081;
  color+=tint*shaft*smoothstep(-1.1,1.5,p.y);
  color += tint*mist*(.6+.55*rim);
  gl_FragColor = vec4(grade(color)*(.32+.68*aperture),1.);
}`;

const water = /* glsl */`
varying vec3 P,N;
varying vec2 st;
uniform mat4 reflectionMatrix;
uniform sampler2D reflection, ripple;
uniform float time;
uniform vec3 tint;
void main(){
  vec4 projected=reflectionMatrix*vec4(P,1.);
  vec2 uv=projected.xy/projected.w*.5+.5;
  vec2 q=P.xz;
  vec2 wav=texture2D(ripple,q*vec2(.24,.75)+vec2(time*.009,time*.021)).xy-.5;
  wav+=.5*(texture2D(ripple,q*vec2(.63,2.05)-vec2(.013,.018)*time).yx-.5);
  float a=sin(18.*q.y+time*.46+wav.x*3.+sin(q.x*5.+time*.18));
  wav+=.035*vec2(a,sin(q.y*31.+time*.83+a+q.x*1.7));
  float spread=.4+.8*smoothstep(-5.,2.,q.y);
  vec2 bend=vec2(.019,.082)*spread*wav;
  vec3 reflected=texture2D(reflection,uv+bend).rgb;
  float angle=abs(normalize(cameraPosition-P).y);
  float glint=pow(max(.0,wav.y+.54),8.)*.15;
  vec3 color = reflected*(.83-.95*angle)+tint*(.023+glint);
  color*=1.-.6*smoothstep(.8,2.9,q.y);
  gl_FragColor = vec4(color,1.);
}`;

export function buildGallery(scene, maps, rock) {
  const uniform = value=>({value});
  const common = {
    lamp:uniform(0), aperture:uniform(1), tint:uniform(new T.Vector3(.88,.936,1)),
    stone:uniform(maps[0]), strata:uniform(maps[1]), grainMap:uniform(maps[0]),
    facets:uniform(maps[2]), ao:uniform(maps[3])
  };
  const box = new T.BoxGeometry(), plane = new T.PlaneGeometry();
  rock.computeBoundingBox();
  rock.center();
  const size = rock.boundingBox.getSize(new T.Vector3());
  rock.scale(1/size.x,1/size.y,1/size.z);

  function buildRoom(i) {
    const origin = i*13;
    const room = new T.Group();
    room.position.x=origin;
    scene.add(room);
    const shader=(fragmentShader,rough=0)=>new T.ShaderMaterial({
      uniforms:{...common, origin:uniform(origin), rough:uniform(rough)},
      vertexShader:vertex,fragmentShader
    });
    const wall=shader(basalt), outcrop=shader(basalt,1);
    function shape(geo,mat,x,y,z,w,h,d,angle=0){
      const mesh = new T.Mesh(geo,mat);
      mesh.scale.set(w,h,d);
      mesh.position.set(x,y,z);
      mesh.rotation.y=angle;
      room.add(mesh);
      return mesh;
    }
    shape(plane,shader(skylight),0,1,-7,13,11,1);
    const doors=[];
    for(const s of [-1,1]){
      const offset = [0,.31,.4,.12][i];
      const split = 1.04+offset+s*[0,0,-.42,.1][i];
      shape(box,wall,s*(split+1.5),1.5,-5.6,3,8,2.35,-s*.06);
      shape(box,wall,s*(split+1.67),1.5,-3.75,2.55,8,1.35,s*.09);
      shape(box,wall,s*(split+1.8),1.5,-2.32,2.18,8,1.36,s*.06);
      shape(box,wall,s*(split+2.3),1.5,-1.14,2.3,8,1.2,s*.12);
      const outer = shape(box,wall,s*(4.48+offset*.4),1.6,.24,3.5,8,1.7,s*.08);
      doors.push({outer,x:outer.position.x,side:s});
      shape(box,wall,s*5.96,1.8,2,1,9,5);
      const edge = i===2 ? .45*s : 0;
      // Broken shelves erode the straight bays at the waterline.
      const ledges=[
        [3.28+edge,-1.27,.24,2.2,1.45,2.12,.4],
        [2.58+edge,-1.46,-.08,1.95,.8,1.1,1.1],
        [2.1+offset,-1.31,-1.94,2.22,.86,1.54,2.1],
        [1.73+offset,-1.32,-3.65,2.24,.55,1.52,2.85],
        [1.81+edge,-1.41,.2,.56,.32,.44,3.6],
        [1.52+edge,-1.4,.04,.28,.24,.34,.5],
        [2.22,-1.4,1.14,.58,.29,.72,.63],
        [2.81,-1.33,1.46,1.23,.81,1.1,1.23]
      ];
      for (const [x,y,z,w,h,d,r] of ledges) {
        const b=shape(rock,outcrop,s*x,y,z,w,h*(s>0?1.02:.9),d,r+s*1.61+i);
        b.rotation.z=s*(.12+.18*Math.sin(x*6));
      }
    }
    if(i===0){
      const shelf=shape(rock,outcrop,0,-1.34,0,2.03,.82,1.36,-.14);
      // Hone a level seat for the bottle while retaining the chipped perimeter.
      const seat=rock.clone();
      const pts=seat.attributes.position;
      for(let j=0;j<pts.count;j++){
        const r=Math.hypot(pts.getX(j)*2.03,pts.getZ(j)*1.36);
        if(pts.getY(j)>0) pts.setY(j,.415+Math.min(0,pts.getY(j)-.42)*T.MathUtils.smoothstep(r,.41,.88));
      }
      seat.computeVertexNormals();
      shelf.geometry=seat;
      shape(rock,outcrop,-.07,-1.44,.46,1.24,.65,.62,1.08);
      shape(rock,outcrop,.0,-1.385,.56,.84,.38,.46,2.3);
      shape(rock,outcrop,-.76,-1.33,.14,1.17,.55,1.12,2.1);
      shape(rock,outcrop,.87,-1.36,-.04,1.06,.61,.94,-1.3);
      shape(rock,outcrop,.59,-1.36,.47,.79,.31,.58,-2);
      shape(rock,outcrop,-1.22,-1.37,.49,.53,.22,.48,1.2);
    } else if(i===1){
      shape(box,wall,0,1,-5.7,.55,6,2);
      shape(box,wall,0,3.72,-3,10,3,3);
      shape(box,wall,0,-1.45,-1.7,5.2,.6,3);
    } else if(i===2){
      shape(box,wall,1.7,.6,-4,4.1,6,2,-.22);
    } else {
      shape(box,wall,0,3.1,-2,11,3,3);
      shape(box,wall,0,1.4,-5.7,4,7,1);
      for(let j=0;j<3;j++) shape(box,wall,0,-1.41+j*.12,-1.7-j*.8,7,.26,2.8);
    }
    return {room,doors};
  }
  const rooms=[0,1,2,3].map(buildRoom);
  const mirror=new T.PerspectiveCamera(), matrix=new T.Matrix4();
  const buffer=new T.WebGLRenderTarget(768,450);
  const time=uniform(0);
  const surface=new T.Mesh(plane,new T.ShaderMaterial({
    uniforms:{reflection:uniform(buffer.texture),reflectionMatrix:uniform(matrix),ripple:common.strata,time,tint:common.tint},
    vertexShader:vertex,fragmentShader:water
  }));
  surface.rotation.x=-Math.PI/2;
  surface.position.set(19,-1.35,-1);
  surface.scale.set(56,14,1);
  scene.add(surface);
  const cool = common.tint.value.clone(), warm = new T.Vector3(1,.835,.66);
  const paint=(renderer,camera,aim,t,open,pointer,heat)=>{
    common.lamp.value=pointer;
    common.aperture.value=open;
    common.tint.value.lerpVectors(cool,warm,heat);
    time.value=t;
    for (const {room,doors} of rooms){
      room.visible=Math.abs(camera.position.x-room.position.x)<10;
      for(const {outer,x,side} of doors){
        outer.position.x=x-side*(1-open)*2.98;
      }
    }
    // Project the scene from the reflected eye. The water samples this pass
    // with moving normals, so the reflection follows the live model and lens.
    mirror.copy(camera,false);
    mirror.position.y=-2.7-camera.position.y;
    mirror.lookAt(aim.x,-2.7-aim.y,aim.z);
    mirror.updateMatrixWorld();
    matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    surface.visible=false;
    renderer.setRenderTarget(buffer);
    renderer.render(scene,mirror);
    renderer.setRenderTarget(null);
    surface.visible=true;
    renderer.render(scene,camera);
  };
  paint.dispose=()=>buffer.dispose();
  return paint;
}
