// One gesture-created graph. Only the room passes through the ducking gain.
// The films keep their own unmodified soundtrack and native volume controls.
export class StudioAudioEngine {
  active=false;
  ducked=false;

  start(){
    const Context=window.AudioContext || window.webkitAudioContext;
    const ctx=this.ctx=new Context();
    const master=this.master=ctx.createGain();
    master.gain.value=0;
    master.connect(ctx.destination);
    const tone=ctx.createBiquadFilter();
    tone.type='lowpass';
    tone.frequency.value=245;
    tone.Q.value=.72;
    tone.connect(master);
    const breathe=ctx.createOscillator();
    const depth=ctx.createGain();
    breathe.frequency.value=.084;
    depth.gain.value=54;
    breathe.connect(depth).connect(tone.frequency);
    breathe.start();

    // Slightly detuned partials sit around the bass note of the first film.
    for(const [frequency,level,pan] of [[43.65,.078,0],[87.31,.086,-.31],
      [87.47,.055,.37],[130.81,.046,.44],[207.65,.026,-.55],[392,.017,.23]]){
      const osc=ctx.createOscillator();
      const g=ctx.createGain(), position=ctx.createStereoPanner();
      osc.frequency.value=frequency;
      g.gain.value=level;
      position.pan.value=pan;
      osc.connect(g).connect(position).connect(tone);
      osc.start();
    }
    const water=ctx.createBuffer(1,ctx.sampleRate*6,ctx.sampleRate);
    const samples=water.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=(Math.random()-.5)*.29;
    const stream=ctx.createBufferSource();
    stream.buffer=water;
    stream.loop=true;
    stream.connect(tone);
    stream.start();
    // A short, diffuse stereo return for the glass and water transients.
    const room=ctx.createBuffer(2,Math.floor(ctx.sampleRate*1.85),ctx.sampleRate);
    for(let side=0;side<2;side++){
      const taps=room.getChannelData(side);
      for(let i=0;i<taps.length;i++)taps[i]=(Math.random()*2-1)*(1-i/taps.length)**3;
    }
    this.returnBus=ctx.createConvolver();
    this.returnBus.buffer=room;
    this.returnBus.connect(master);
  }

  mix(){
    if(!this.ctx)return;
    const now=this.ctx.currentTime;
    const level=!this.active||document.hidden?0:this.ducked?.018:.36;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(level,now,this.ducked?.045:.13);
  }

  async toggle(){
    if(!this.ctx)this.start();
    if(this.ctx.state==='suspended')await this.ctx.resume();
    this.active=!this.active;
    this.mix();
    if(this.active)this.transition(0,1);
    return this.active;
  }

  duck(playing){
    this.ducked=playing;
    this.mix();
  }

  transition(index,direction){
    if(!this.active||this.ducked)return;
    const c=this.ctx, now=c.currentTime;
    const root=[349.23,392,523.25,415.3,466.16,349.23][index];
    for(const [hz,end,level,offset,tail,pan] of [
      [106,47,.19,0,1.6,0], [root,root*.997,.061,.08,2.3,-.53],
      [root*2.004,root*2,.025,.13,1.55,.39], [root*.61,root*.77,.041,.24,.48,.6]
    ]){
      const a=now+offset;
      const osc=c.createOscillator(), gain=c.createGain(), spatial=c.createStereoPanner();
      osc.frequency.setValueAtTime(hz,a);
      osc.frequency.exponentialRampToValueAtTime(end,a+tail*.48);
      spatial.pan.setValueAtTime(pan*direction,a);
      spatial.pan.linearRampToValueAtTime(-pan*direction*.7,a+tail);
      gain.gain.setValueAtTime(0,a);
      gain.gain.linearRampToValueAtTime(level,a+.043);
      gain.gain.exponentialRampToValueAtTime(.00001,a+tail);
      osc.connect(gain).connect(spatial).connect(this.master);
      spatial.connect(this.returnBus);
      osc.start(a);
      osc.stop(a+tail+.1);
    }
  }
}
