/*
 * 星际战机·霓虹纪元
 * 单文件实现，命名空间隔离模块
 */
const NS = {}; // 全局命名空间
(function(){

'use strict';

/* ============================================================
 * 0. 工具函数 utils/math
 * ========================================================== */
NS.Util = {
  clamp(v,a,b){return v<a?a:v>b?b:v;},
  rand(a,b){return a+Math.random()*(b-a);},
  randInt(a,b){return Math.floor(a+Math.random()*(b-a+1));},
  dist(x1,y1,x2,y2){const dx=x2-x1,dy=y2-y1;return Math.sqrt(dx*dx+dy*dy);},
  angleTo(x1,y1,x2,y2){return Math.atan2(y2-y1,x2-x1);},
  lerp(a,b,t){return a+(b-a)*t;},
  TWO_PI:Math.PI*2
};

/* 对象池 */
NS.Pool = class Pool{
  constructor(factory,reset,cap){
    this.factory=factory;this.reset=reset;this.cap=cap;
    this.free=[];this.active=[];
  }
  obtain(){ return this.free.pop()||this.factory(); }
  release(o){ if(this.active.indexOf(o)<0)return; this.reset(o); this.free.push(o); }
  spawn(o){ this.active.push(o); return o; }
  update(dt,fn){
    for(let i=this.active.length-1;i>=0;i--){
      const o=this.active[i];
      fn(o,dt);
      if(o._dead){ this.active.splice(i,1); this.reset(o); this.free.push(o); }
    }
  }
  forEach(fn){ for(const o of this.active) fn(o); }
  clear(){ while(this.active.length){ const o=this.active.pop(); this.reset(o); this.free.push(o);} }
};

/* ============================================================
 * 1. 全局配置 config
 * ========================================================== */
NS.Config = {
  W:480,H:800,
  player:{w:34,h:36,speed:300,baseFire:0.12,invinTime:1.5,startHp:3,maxHp:5},
  bullets:{playerSpeed:560,enemySpeed:160,playerDmg:1},
  colors:{
    bg:'#05060f',cyan:'#00f0ff',magenta:'#ff2bd6',yellow:'#ffd400',
    player:'#00f0ff',enemy:'#ff4d4d',elite:'#ff2bd6',boss:'#b14dff',
    green:'#3dffa0',orange:'#ff9a3d',purple:'#b14dff',blue:'#3da6ff'
  },
  powerUpColors:{P:'#ff4d4d',S:'#3da6ff',B:'#ffd400',H:'#3dffa0',T:'#b14dff',X:'#ff9a3d',M:'#00f0ff'},
  combo:{window:3, tiers:[{n:0,m:1},{n:10,m:1.5},{n:30,m:2},{n:100,m:3}]},
  drops:{baseRate:0.12},
  boss:{big:{maxHp:680,width:200,height:130},mid:{maxHp:240,width:130,height:90}}
};

/* ============================================================
 * 2. 输入系统 Input
 * ========================================================== */
NS.Input = class Input{
  constructor(canvas){
    this.canvas=canvas;
    this.keys={};
    this.mouse={x:NS.Config.W/2,y:NS.Config.H/2,down:false,right:false};
    this.touchActive=false;
    this.touch={x:0,y:0};
    this.bombPressed=false;     // 边沿触发
    this.pauseToggle=false;
    this._bombLatch=false;
    this._pauseLatch=false;
    window.addEventListener('keydown',e=>{
      if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();
      this.keys[e.code]=true;
      if(e.code==='Space'||e.code==='KeyJ'){ if(!this._bombLatch){this.bombPressed=true;this._bombLatch=true;} }
      if(e.code==='KeyP'||e.code==='Escape'){ if(!this._pauseLatch){this.pauseToggle=true;this._pauseLatch=true;} }
    });
    window.addEventListener('keyup',e=>{
      this.keys[e.code]=false;
      if(e.code==='Space'||e.code==='KeyJ')this._bombLatch=false;
      if(e.code==='KeyP'||e.code==='Escape')this._pauseLatch=false;
    });
    canvas.addEventListener('mousemove',e=>{
      const r=canvas.getBoundingClientRect();
      const sx=canvas.width/r.width,sy=canvas.height/r.height;
      this.mouse.x=(e.clientX-r.left)*sx;
      this.mouse.y=(e.clientY-r.top)*sy;
    });
    canvas.addEventListener('mousedown',e=>{
      if(e.button===0)this.mouse.down=true;
      if(e.button===2)this.mouse.right=true;
    });
    canvas.addEventListener('mouseup',e=>{
      if(e.button===0)this.mouse.down=false;
      if(e.button===2)this.mouse.right=false;
    });
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    // 触摸
    canvas.addEventListener('touchstart',e=>{
      e.preventDefault();this.touchActive=true;
      const t=e.touches[0];const r=canvas.getBoundingClientRect();
      const sx=canvas.width/r.width,sy=canvas.height/r.height;
      this.touch.x=(t.clientX-r.left)*sx;this.touch.y=(t.clientY-r.top)*sy;
      this._touchStart={x:this.touch.x,y:this.touch.y,t:performance.now()};
    },{passive:false});
    canvas.addEventListener('touchmove',e=>{
      e.preventDefault();
      const t=e.touches[0];const r=canvas.getBoundingClientRect();
      const sx=canvas.width/r.width,sy=canvas.height/r.height;
      this.touch.x=(t.clientX-r.left)*sx;this.touch.y=(t.clientY-r.top)*sy;
    },{passive:false});
    canvas.addEventListener('touchend',e=>{
      e.preventDefault();this.touchActive=false;
      // 双击检测炸弹
      const now=performance.now();
      if(this._lastTouchEnd&&now-this._lastTouchEnd<300)this.bombPressed=true;
      this._lastTouchEnd=now;
    },{passive:false});
  }
  left(){return this.keys['ArrowLeft']||this.keys['KeyA'];}
  right(){return this.keys['ArrowRight']||this.keys['KeyD'];}
  up(){return this.keys['ArrowUp']||this.keys['KeyW'];}
  down(){return this.keys['ArrowDown']||this.keys['KeyS'];}
  slow(){return this.keys['ShiftLeft']||this.keys['ShiftRight']||this.mouse.right;}
  consumeBomb(){const b=this.bombPressed;this.bombPressed=false;return b;}
  consumePause(){const b=this.pauseToggle;this.pauseToggle=false;return b;}
};

/* ============================================================
 * 3. 音效 Audio (Web Audio 合成)
 * ========================================================== */
NS.Audio = class Audio{
  constructor(){
    this.ctx=null;this.enabled=true;this.bgmGain=null;
  }
  init(){
    if(this.ctx)return;
    try{ this.ctx=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){this.enabled=false;}
  }
  resume(){ if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume(); }
  beep(freq,dur,type='square',vol=0.06,sweepTo=null){
    if(!this.enabled||!this.ctx)return;
    const t=this.ctx.currentTime;
    const o=this.ctx.createOscillator();const g=this.ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t);
    if(sweepTo)o.frequency.exponentialRampToValueAtTime(Math.max(1,sweepTo),t+dur);
    g.gain.setValueAtTime(vol,t);
    g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g);g.connect(this.ctx.destination);
    o.start(t);o.stop(t+dur);
  }
  shoot(){ this.beep(880,0.05,'square',0.025,440); }
  enemyShoot(){ this.beep(220,0.08,'sawtooth',0.02,160); }
  explode(){ this.beep(120,0.25,'sawtooth',0.08,40); }
  hit(){ this.beep(200,0.04,'square',0.03,120); }
  powerup(){ this.beep(660,0.1,'sine',0.06,990); }
  bomb(){ this.beep(80,0.6,'sawtooth',0.12,30); }
  bossWarn(){ this.beep(440,0.3,'square',0.06,200); }
  hurt(){ this.beep(160,0.2,'square',0.08,80); }
  victory(){ this.beep(523,0.15,'sine',0.08);setTimeout(()=>this.beep(659,0.15,'sine',0.08),150);setTimeout(()=>this.beep(784,0.3,'sine',0.08),300); }
  gameover(){ this.beep(330,0.2,'sine',0.08,160);setTimeout(()=>this.beep(247,0.4,'sine',0.08,120),200); }
};

/* ============================================================
 * 4. 粒子系统 ParticleSystem
 * ========================================================== */
NS.Particles = class Particles{
  constructor(){ this.list=[]; }
  emit(x,y,opts){
    const o=Object.assign({
      x,y,vx:0,vy:0,life:0.6,max:0.6,size:3,color:'#00f0ff',
      glow:true,grav:0,shape:'circle',shrink:true
    },opts);
    o._dead=false;o.t=0;
    this.list.push(o);
  }
  burst(x,y,color='#ffd400',count=14,speed=160,life=0.7,size=3){
    for(let i=0;i<count;i++){
      const a=NS.Util.rand(0,NS.Util.TWO_PI);
      const s=NS.Util.rand(speed*0.3,speed);
      this.emit(x,y,{vx:Math.cos(a)*s,vy:Math.sin(a)*s,life,max:life,color,size,glow:true});
    }
  }
  ring(x,y,color='#ffd400',count=20,speed=240){
    for(let i=0;i<count;i++){
      const a=(i/count)*NS.Util.TWO_PI;
      this.emit(x,y,{vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,life:0.4,max:0.4,color,size:2.5,glow:true});
    }
  }
  trail(x,y,color='#00f0ff'){
    this.emit(x+NS.Util.rand(-3,3),y,{vx:NS.Util.rand(-10,10),vy:NS.Util.rand(40,90),life:0.35,max:0.35,color,size:NS.Util.rand(2,4)});
  }
  shockwave(x,y,color='#ffd400'){
    this.emit(x,y,{vx:0,vy:0,life:0.5,max:0.5,color,size:6,shape:'ring',glow:false,shrink:false,radius:8,maxRadius:80});
  }
  update(dt){
    for(let i=this.list.length-1;i>=0;i--){
      const p=this.list[i];
      p.t+=dt;
      if(p.t>=p.life){ this.list.splice(i,1); continue; }
      p.x+=p.vx*dt; p.y+=p.vy*dt;
      p.vy+=p.grav*dt;
      if(p.shape==='ring'){ p.radius=NS.Util.lerp(p.radius,p.maxRadius,dt*8); }
    }
  }
  render(ctx){
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    // 先画普通粒子(按颜色批处理，避免频繁切换状态)
    for(const p of this.list){
      const k=1-p.t/p.life;
      ctx.globalAlpha=k;
      ctx.fillStyle=p.color;
      ctx.strokeStyle=p.color;
      if(p.shape==='ring'){
        ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(p.x,p.y,p.radius,0,NS.Util.TWO_PI);ctx.stroke();
      }else if(p.shape==='text'){
        ctx.globalCompositeOperation='source-over';
        ctx.font='bold 13px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(p.text||'',p.x,p.y);
        ctx.globalCompositeOperation='lighter';
      }else{
        const s=p.shrink?p.size*k:p.size;
        ctx.beginPath();ctx.arc(p.x,p.y,Math.max(0.1,s),0,NS.Util.TWO_PI);ctx.fill();
      }
    }
    ctx.restore();
  }
  clear(){ this.list.length=0; }
};

/* ============================================================
 * 5. 子弹 Bullet + 对象池 + 弹幕模式库 WeaponSystem
 * ========================================================== */
NS.Bullet = class Bullet{
  constructor(){
    this.x=0;this.y=0;this.vx=0;this.vy=0;
    this.radius=4;this.damage=1;
    this.owner='player';this.type='normal';
    this.color='#00f0ff';this.life=4;this._dead=false;
    this.target=null;this.tracking=0; // 追踪强度
    this.splitAt=-1;this.splitInto=0;this.splitSpeed=0;
    this.angle=0;this.spinSpeed=0;
    this.glow=true;
  }
};
NS.Bullets = class Bullets{
  constructor(){
    this.pool=new NS.Pool(()=>new NS.Bullet(),b=>{b._dead=false;b.target=null;},500);
  }
  spawn(opts){
    const b=this.pool.obtain();
    Object.assign(b,opts);
    b._dead=false;
    if(b.life===undefined)b.life=4;
    return this.pool.spawn(b);
  }
  update(dt,game){
    this.pool.update(dt,(b,dt)=>{
      b.life-=dt;
      if(b.life<=0){b._dead=true;return;}
      // 追踪
      if(b.target&&b.tracking>0&&b.owner==='enemy'){
        const tx=b.target.x,ty=b.target.y;
        const ang=Math.atan2(ty-b.y,tx-b.x);
        const cur=Math.atan2(b.vy,b.vx);
        let diff=ang-cur; while(diff>Math.PI)diff-=NS.Util.TWO_PI; while(diff<-Math.PI)diff+=NS.Util.TWO_PI;
        const speed=Math.hypot(b.vx,b.vy);
        const na=cur+NS.Util.clamp(diff,-b.tracking*dt,b.tracking*dt);
        b.vx=Math.cos(na)*speed; b.vy=Math.sin(na)*speed;
      }
      b.x+=b.vx*dt; b.y+=b.vy*dt;
      if(b.splitAt>0){
        b.splitAt-=dt;
        if(b.splitAt<=0){
          // 分裂
          for(let i=0;i<b.splitInto;i++){
            const a=(i/b.splitInto)*NS.Util.TWO_PI;
            this.spawn({x:b.x,y:b.y,vx:Math.cos(a)*b.splitSpeed,vy:Math.sin(a)*b.splitSpeed,radius:4,damage:b.damage,owner:'enemy',color:b.color,life:3});
          }
          b._dead=true;
        }
      }
      // 出界
      if(b.x<-30||b.x>NS.Config.W+30||b.y<-30||b.y>NS.Config.H+30)b._dead=true;
    });
  }
  forEach(fn){ this.pool.forEach(fn); }
  render(ctx){
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    for(const b of this.pool.active){
      ctx.fillStyle=b.color;
      if(b.owner==='player'){
        // 玩家子弹: 拉长光束 + 外层光晕(代替shadowBlur)
        const len=14;
        ctx.globalAlpha=0.4; ctx.fillRect(b.x-4,b.y-len*0.6,8,len); // 光晕
        ctx.globalAlpha=1;
        ctx.fillRect(b.x-2,b.y-len*0.6,4,len);
        ctx.fillStyle='#fff';
        ctx.fillRect(b.x-1,b.y-len*0.6,2,len);
      }else{
        // 外层光晕
        ctx.globalAlpha=0.35; ctx.beginPath();ctx.arc(b.x,b.y,b.radius*1.8,0,NS.Util.TWO_PI);ctx.fill();
        ctx.globalAlpha=1;
        ctx.beginPath();ctx.arc(b.x,b.y,b.radius,0,NS.Util.TWO_PI);ctx.fill();
        ctx.fillStyle='#fff';
        ctx.beginPath();ctx.arc(b.x,b.y,b.radius*0.4,0,NS.Util.TWO_PI);ctx.fill();
      }
    }
    ctx.restore();
  }
  clear(){ this.pool.clear(); }
  // 清除所有敌方子弹(炸弹)
  clearEnemy(game){
    let n=0;
    for(const b of this.pool.active){
      if(b.owner==='enemy'){ b._dead=true; n++; }
    }
    return n;
  }
};

/* 弹幕模式库 (供敌机/Boss调用) */
NS.BulletPatterns = {
  // 直射扇形
  fan(x,y,game,count=5,spread=0.6,speed=180,angleBase=Math.PI/2,color='#ff4d4d'){
    const a0=angleBase-spread/2;
    for(let i=0;i<count;i++){
      const a=a0+(i/Math.max(1,count-1))*spread;
      game.bullets.spawn({x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,radius:5,damage:1,owner:'enemy',color,life:5});
    }
  },
  // 平行多列
  parallel(x,y,game,count=4,gap=30,speed=200,color='#ff4d4d'){
    for(let i=0;i<count;i++){
      game.bullets.spawn({x:x+(i-(count-1)/2)*gap,y,vx:0,vy:speed,radius:5,damage:1,owner:'enemy',color,life:5});
    }
  },
  // 环形
  ring(x,y,game,count=16,speed=160,offset=0,color='#ff2bd6'){
    for(let i=0;i<count;i++){
      const a=(i/count)*NS.Util.TWO_PI+offset;
      game.bullets.spawn({x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,radius:5,damage:1,owner:'enemy',color,life:6});
    }
  },
  // 螺旋 (一次发射角度旋转)
  spiral(x,y,game,angle,speed=160,color='#b14dff'){
    game.bullets.spawn({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,radius:5,damage:1,owner:'enemy',color,life:6});
  },
  // 追踪弹
  tracked(x,y,game,target,speed=120,color='#ff9a3d'){
    const a=NS.Util.angleTo(x,y,target.x,target.y);
    game.bullets.spawn({x,y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,radius:5,damage:1,owner:'enemy',color,life:6,target,tracking:2});
  },
  // 分裂弹
  splitter(x,y,game,angle,speed=140,splitAfter=1.2,color='#b14dff'){
    game.bullets.spawn({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,radius:6,damage:1,owner:'enemy',color,life:4,splitAt:splitAfter,splitInto:6,splitSpeed:140});
  },
  // 随机散弹
  scatter(x,y,game,count=8,speed=150,color='#ff2bd6'){
    for(let i=0;i<count;i++){
      const a=NS.Util.rand(0,NS.Util.TWO_PI);
      const s=NS.Util.rand(speed*0.6,speed);
      game.bullets.spawn({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,radius:5,damage:1,owner:'enemy',color,life:5});
    }
  }
};

/* ============================================================
 * 6. 玩家 Player
 * ========================================================== */
NS.Player = class Player{
  constructor(game){
    this.game=game;
    this.w=NS.Config.player.w;this.h=NS.Config.player.h;
    this.x=NS.Config.W/2;this.y=NS.Config.H-90;
    this.speed=NS.Config.player.speed;
    this.hp=NS.Config.player.startHp;this.maxHp=NS.Config.player.maxHp;
    this.shield=0;
    this.weaponLevel=1;
    this.bombs=3;
    this.fireCooldown=0;
    this.invincibleTime=0;
    this.slowMode=false;
    this.trailTimer=0;
    this.options=[]; // 副机
    this.magnetTime=0;
  }
  update(dt){
    const input=this.game.input;
    let dx=0,dy=0;
    if(input.left())dx-=1; if(input.right())dx+=1;
    if(input.up())dy-=1; if(input.down())dy+=1;
    // 鼠标/触摸跟随
    if(input.mouse.down){
      const tx=input.mouse.x,ty=input.mouse.y;
      const a=Math.atan2(ty-this.y,tx-this.x);
      const d=Math.hypot(tx-this.x,ty-this.y);
      if(d>2){ dx=Math.cos(a); dy=Math.sin(a); }
    }
    if(input.touchActive){
      const tx=input.touch.x,ty=input.touch.y;
      const a=Math.atan2(ty-this.y,tx-this.x);
      const d=Math.hypot(tx-this.x,ty-this.y);
      if(d>2){ dx=Math.cos(a)*Math.min(1,d/40); dy=Math.sin(a)*Math.min(1,d/40); }
    }
    this.slowMode=input.slow();
    let spd=this.speed;
    if(this.slowMode)spd*=0.4;
    if(dx||dy){
      const len=Math.hypot(dx,dy)||1;
      this.x+=dx/len*spd*dt;
      this.y+=dy/len*spd*dt;
    }
    // 边界
    this.x=NS.Util.clamp(this.x,this.w/2,NS.Config.W-this.w/2);
    this.y=NS.Util.clamp(this.y,this.h/2,NS.Config.H-this.h/2);
    // 无敌
    if(this.invincibleTime>0)this.invincibleTime-=dt;
    if(this.magnetTime>0)this.magnetTime-=dt;
    // 射击
    this.fireCooldown-=dt;
    if(this.fireCooldown<=0){
      this.fire();
      this.fireCooldown=NS.Config.player.baseFire;
    }
    // 尾焰
    this.trailTimer-=dt;
    if(this.trailTimer<=0){
      this.game.particles.trail(this.x,this.y+this.h/2,'#00f0ff');
      this.game.particles.trail(this.x-6,this.y+this.h/2,'#3da6ff');
      this.game.particles.trail(this.x+6,this.y+this.h/2,'#3da6ff');
      this.trailTimer=0.02;
    }
    // 副机跟随
    for(let i=0;i<this.options.length;i++){
      const o=this.options[i];
      const targetX=this.x + (i===0?-30:30);
      const targetY=this.y+8;
      o.x=NS.Util.lerp(o.x,targetX,dt*8);
      o.y=NS.Util.lerp(o.y,targetY,dt*8);
      o.fire-=dt;
      if(o.fire<=0){
        this.game.bullets.spawn({x:o.x,y:o.y-12,vx:0,vy:-NS.Config.bullets.playerSpeed,radius:4,damage:1,owner:'player',color:'#00f0ff',life:3});
        o.fire=0.18;
      }
    }
  }
  fire(){
    this.game.audio.shoot();
    const lv=this.weaponLevel;
    const y=this.y-this.h/2;
    if(lv===1){
      this.game.bullets.spawn({x:this.x,y,vx:0,vy:-NS.Config.bullets.playerSpeed,radius:4,damage:1,owner:'player',color:'#00f0ff',life:3});
    }else if(lv===2){
      this.game.bullets.spawn({x:this.x-6,y,vx:-40,vy:-NS.Config.bullets.playerSpeed,radius:4,damage:1,owner:'player',color:'#00f0ff',life:3});
      this.game.bullets.spawn({x:this.x+6,y,vx:40,vy:-NS.Config.bullets.playerSpeed,radius:4,damage:1,owner:'player',color:'#00f0ff',life:3});
    }else if(lv===3){
      this.game.bullets.spawn({x:this.x,y,vx:0,vy:-NS.Config.bullets.playerSpeed,radius:4,damage:1.2,owner:'player',color:'#00f0ff',life:3});
      this.game.bullets.spawn({x:this.x-10,y,vx:-60,vy:-NS.Config.bullets.playerSpeed,radius:4,damage:1,owner:'player',color:'#ff2bd6',life:3,target:this.game.nearestEnemy(this.x,this.y),tracking:1.5,type:'tracked'});
      this.game.bullets.spawn({x:this.x+10,y,vx:60,vy:-NS.Config.bullets.playerSpeed,radius:4,damage:1,owner:'player',color:'#ff2bd6',life:3,target:this.game.nearestEnemy(this.x,this.y),tracking:1.5,type:'tracked'});
    }else if(lv===4){
      const sp=NS.Config.bullets.playerSpeed;
      for(let i=-2;i<=2;i++){
        this.game.bullets.spawn({x:this.x+i*8,y,vx:i*80,vy:-sp,radius:4,damage:1,owner:'player',color:'#00f0ff',life:3});
      }
      this.ensureOptions(2);
    }else if(lv===5){
      const sp=NS.Config.bullets.playerSpeed;
      this.game.bullets.spawn({x:this.x,y,vx:0,vy:-sp,radius:6,damage:2,owner:'player',color:'#ffd400',life:3});
      for(let i=-2;i<=2;i++){
        if(i===0)continue;
        this.game.bullets.spawn({x:this.x+i*8,y,vx:i*90,vy:-sp,radius:4,damage:1,owner:'player',color:'#00f0ff',life:3});
      }
      // 追踪导弹
      if(Math.random()<0.5){
        this.game.bullets.spawn({x:this.x,y,vx:NS.Util.rand(-100,100),vy:-sp*0.7,radius:4,damage:1.5,owner:'player',color:'#ff2bd6',life:4,target:this.game.nearestEnemy(this.x,this.y),tracking:3,type:'tracked'});
      }
      this.ensureOptions(2);
    }
  }
  ensureOptions(n){
    while(this.options.length<n){
      this.options.push({x:this.x,y:this.y,fire:0});
    }
    if(this.weaponLevel<4)this.options.length=0;
  }
  takeHit(){
    if(this.invincibleTime>0)return false;
    if(this.shield>0){
      this.shield--;
      this.game.particles.burst(this.x,this.y,'#3da6ff',16,200);
      this.invincibleTime=0.6;
      this.game.audio.hit();
      return false;
    }
    this.hp--;
    if(this.weaponLevel>1)this.weaponLevel--;
    this.options.length=0;
    this.invincibleTime=NS.Config.player.invinTime;
    this.game.audio.hurt();
    this.game.camera.shake(12,0.4);
    this.game.particles.burst(this.x,this.y,'#ff4d4d',20,240);
    return this.hp<=0;
  }
  render(ctx){
    // 闪烁
    if(this.invincibleTime>0&&Math.floor(this.invincibleTime*16)%2===0)return;
    ctx.save();
    ctx.translate(this.x,this.y);
    // 副机
    for(const o of this.options){
      ctx.save();ctx.translate(o.x-this.x,o.y-this.y);
      ctx.fillStyle='#00f0ff';ctx.shadowColor='#00f0ff';ctx.shadowBlur=12;
      ctx.beginPath();ctx.arc(0,0,5,0,NS.Util.TWO_PI);ctx.fill();
      ctx.restore();
    }
    // 机身
    ctx.shadowColor='#00f0ff';ctx.shadowBlur=16;
    ctx.fillStyle='#00f0ff';
    ctx.beginPath();
    ctx.moveTo(0,-this.h/2);
    ctx.lineTo(this.w/2,this.h/2);
    ctx.lineTo(this.w*0.25,this.h*0.3);
    ctx.lineTo(-this.w*0.25,this.h*0.3);
    ctx.lineTo(-this.w/2,this.h/2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle='#fff';
    ctx.beginPath();
    ctx.moveTo(0,-this.h/2+4);
    ctx.lineTo(4,4);
    ctx.lineTo(-4,4);
    ctx.closePath();
    ctx.fill();
    // 护盾
    if(this.shield>0){
      ctx.strokeStyle='#3da6ff';ctx.lineWidth=2;ctx.shadowBlur=14;
      ctx.globalAlpha=0.7+0.3*Math.sin(performance.now()/100);
      ctx.beginPath();ctx.arc(0,0,this.w*0.9,0,NS.Util.TWO_PI);ctx.stroke();
    }
    // 慢速判定圈
    if(this.slowMode){
      ctx.strokeStyle='#ffd400';ctx.lineWidth=1;ctx.shadowBlur=6;ctx.globalAlpha=0.8;
      ctx.beginPath();ctx.arc(0,0,5,0,NS.Util.TWO_PI);ctx.stroke();
    }
    ctx.restore();
  }
};

/* ============================================================
 * 7. 敌机 Enemy (7种类型)
 * ========================================================== */
NS.Enemy = class Enemy{
  constructor(type,x,y,game){
    this.game=game;this.type=type;this.x=x;this.y=y;
    this.vx=0;this.vy=0;this._dead=false;this.t=0;
    this.fireCooldown=NS.Util.rand(0.5,1.5);
    this.angle=0;
    this.setup();
  }
  setup(){
    const cfg={
      small:{w:24,h:24,hp:2,score:100,vy:120,color:'#ff4d4d',fire:1.6},
      interceptor:{w:26,h:26,hp:3,score:150,vy:90,color:'#ff9a3d',fire:1.4},
      heavy:{w:40,h:36,hp:10,score:400,vy:40,color:'#ff2bd6',fire:1.2},
      kamikaze:{w:22,h:22,hp:1,score:80,vy:280,color:'#ffd400',fire:99},
      laser:{w:36,h:32,hp:6,score:300,vy:30,color:'#b14dff',fire:2.5},
      elite:{w:34,h:34,hp:18,score:600,vy:36,color:'#ff2bd6',fire:1.0},
      mid:{w:NS.Config.boss.mid.width,h:NS.Config.boss.mid.height,hp:NS.Config.boss.mid.maxHp,score:3000,vy:0,color:'#b14dff',fire:1.0}
    };
    Object.assign(this,cfg[this.type]);
    this.maxHp=this.hp;
    this.shield=this.type==='elite'?5:0;
    this.chargeTime=0;this.laserActive=false;
    this.basex=this.x;this.firePattern=0;
    if(this.type==='mid'){
      this.phase=1;
      this.targetY=120;
      this.summonCd=8;
    }
  }
  update(dt,game){
    this.t+=dt;
    const p=game.player;
    switch(this.type){
      case 'small':
        this.vy=120; this.vx=Math.sin(this.t*2)*60;
        this.firePattern=Math.sin(this.t*0.5);
        break;
      case 'interceptor':
        { const a=Math.atan2(p.y-this.y,p.x-this.x);
          this.vx=Math.cos(a)*100; this.vy=Math.sin(a)*100*0.6+60; }
        break;
      case 'heavy':
        this.vy=40;
        break;
      case 'kamikaze':
        { const a=Math.atan2(p.y-this.y,p.x-this.x);
          this.vx=Math.cos(a)*200; this.vy=Math.sin(a)*200; }
        break;
      case 'laser':
        if(this.y<80){this.vy=0;} else {this.vy=30;}
        break;
      case 'elite':
        if(this.y<100){this.vy=36;} else {this.vy=10; this.vx=Math.sin(this.t*1.2)*40;}
        break;
      case 'mid':
        if(this.y<this.targetY)this.vy=60; else {this.vy=0; this.vx=Math.sin(this.t*0.8)*120; this.basex=this.x;}
        this.summonCd-=dt;
        break;
    }
    this.x+=this.vx*dt; this.y+=this.vy*dt;
    // 边界 (boss类不消失)
    if(this.type!=='mid' && (this.y>NS.Config.H+40||this.x<-50||this.x>NS.Config.W+50))this._dead=true;

    // 射击
    this.fireCooldown-=dt;
    if(this.type==='laser'){
      // 蓄力激光
      if(!this.laserActive){
        this.chargeTime+=dt;
        if(this.chargeTime>1.5){
          this.laserActive=true; this.laserTime=1.2; this.chargeTime=0;
          game.audio.enemyShoot();
        }
      }else{
        this.laserTime-=dt;
        // 检测玩家是否在激光范围
        const dx=p.x-this.x;
        if(Math.abs(dx)<14 && p.y>this.y){
          game.player.takeHit();
        }
        if(this.laserTime<=0){this.laserActive=false;}
      }
    }else if(this.fireCooldown<=0 && this.y>0 && this.y<NS.Config.H-100){
      this.shoot(game);
      this.fireCooldown=this.fire;
    }
    // 精英护盾
    if(this.type==='elite' && this.shield>0 && this.hp<this.maxHp){
      // 护盾可视化
    }
  }
  shoot(game){
    const p=game.player;
    switch(this.type){
      case 'small':
        NS.BulletPatterns.fan(this.x,this.y+10,game,3,0.4,140,Math.PI/2,this.color);
        break;
      case 'interceptor':
        { const a=NS.Util.angleTo(this.x,this.y,p.x,p.y);
          game.bullets.spawn({x:this.x,y:this.y,vx:Math.cos(a-0.2)*180,vy:Math.sin(a-0.2)*180,radius:5,owner:'enemy',color:this.color,life:5});
          game.bullets.spawn({x:this.x,y:this.y,vx:Math.cos(a+0.2)*180,vy:Math.sin(a+0.2)*180,radius:5,owner:'enemy',color:this.color,life:5}); }
        break;
      case 'heavy':
        NS.BulletPatterns.fan(this.x,this.y+10,game,5,1.0,140,Math.PI/2,this.color);
        break;
      case 'elite':
        if(this.firePattern%2===0){
          NS.BulletPatterns.ring(this.x,this.y,game,12,150,this.t*2,this.color);
        }else{
          NS.BulletPatterns.tracked(this.x,this.y,game,p,120,'#ff9a3d');
        }
        this.firePattern++;
        break;
      case 'mid':
        this.midBossShoot(game);
        break;
    }
    game.audio.enemyShoot();
  }
  midBossShoot(game){
    const p=game.player;
    if(this.phase===1){
      NS.BulletPatterns.fan(this.x,this.y+20,game,5,0.8,170,Math.PI/2,this.color);
      NS.BulletPatterns.tracked(this.x,this.y,game,p,110,'#ff9a3d');
    }else{
      NS.BulletPatterns.ring(this.x,this.y,game,16,150,this.t*3,this.color);
      NS.BulletPatterns.spiral(this.x,this.y,game,this.t*4,140,this.color);
    }
  }
  takeDamage(d,game){
    if(this.shield>0){
      this.shield--; return false;
    }
    this.hp-=d;
    game.particles.emit(this.x+NS.Util.rand(-8,8),this.y+NS.Util.rand(-8,8),{vx:0,vy:-20,life:0.2,max:0.2,color:'#fff',size:3});
    if(this.hp<=0){
      this.die(game); return true;
    }
    // 中Boss阶段切换
    if(this.type==='mid' && this.phase===1 && this.hp<this.maxHp*0.5){
      this.phase=2; game.particles.shockwave(this.x,this.y,'#b14dff');
      game.camera.shake(8,0.3);
    }
    return false;
  }
  die(game){
    this._dead=true;
    game.audio.explode();
    game.particles.burst(this.x,this.y,this.color,18,220,0.8,3);
    game.particles.shockwave(this.x,this.y,this.color);
    game.camera.shake(this.type==='mid'?10:4,0.2);
    game.addScore(this.score,this.x,this.y);
    game.kills++;
    game.combo.hit();
    // 掉落
    if(Math.random()<NS.Config.drops.baseRate || this.type==='heavy'||this.type==='elite'||this.type==='mid'||this.type==='laser'){
      const types=['P','S','B','H','T','X','M'];
      const t=types[NS.Util.randInt(0,6)];
      game.spawnPowerUp(this.x,this.y,t);
      if(this.type==='mid'){
        // 中Boss多掉
        game.spawnPowerUp(this.x-20,this.y,'P');
        game.spawnPowerUp(this.x+20,this.y,'B');
        game.spawnPowerUp(this.x,this.y,'H');
      }
    }
  }
  render(ctx){
    ctx.save();
    ctx.translate(this.x,this.y);
    ctx.shadowColor=this.color;ctx.shadowBlur=12;
    ctx.fillStyle=this.color;
    const w=this.w,h=this.h;
    switch(this.type){
      case 'small':
        ctx.beginPath();
        ctx.moveTo(0,h/2);ctx.lineTo(w/2,-h/2);ctx.lineTo(-w/2,-h/2);ctx.closePath();ctx.fill();
        break;
      case 'interceptor':
        ctx.beginPath();
        ctx.moveTo(0,h/2);ctx.lineTo(w/2,0);ctx.lineTo(w/4,-h/2);ctx.lineTo(-w/4,-h/2);ctx.lineTo(-w/2,0);ctx.closePath();ctx.fill();
        break;
      case 'heavy':
        ctx.fillRect(-w/2,-h/2,w,h);
        ctx.fillStyle='#fff';ctx.fillRect(-w/4,-h/4,w/2,h/2);
        break;
      case 'kamikaze':
        ctx.beginPath();ctx.arc(0,0,w/2,0,NS.Util.TWO_PI);ctx.fill();
        ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,w/5,0,NS.Util.TWO_PI);ctx.fill();
        break;
      case 'laser':
        ctx.fillRect(-w/2,-h/2,w,h);
        if(this.chargeTime>0){ ctx.fillStyle='#fff';ctx.globalAlpha=this.chargeTime/1.5;ctx.fillRect(-3,0,6,h); }
        break;
      case 'elite':
        ctx.beginPath();
        for(let i=0;i<6;i++){const a=i/6*NS.Util.TWO_PI;const x=Math.cos(a)*w/2,y=Math.sin(a)*h/2;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();ctx.fill();
        if(this.shield>0){ctx.strokeStyle='#3da6ff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,w*0.7,0,NS.Util.TWO_PI);ctx.stroke();}
        break;
      case 'mid':
        this.renderMidBoss(ctx);
        break;
    }
    // 血条 (大单位)
    if(this.type==='heavy'||this.type==='elite'||this.type==='laser'||this.type==='mid'){
      const r=this.hp/this.maxHp;
      ctx.shadowBlur=0;
      ctx.fillStyle='rgba(0,0,0,.5)';ctx.fillRect(-w/2,-h/2-8,w,3);
      ctx.fillStyle=this.color;ctx.fillRect(-w/2,-h/2-8,w*r,3);
    }
    ctx.restore();
    // 激光渲染 (用分层矩形代替shadowBlur，性能更优)
    if(this.type==='laser'&&this.laserActive){
      ctx.save();
      ctx.globalCompositeOperation='lighter';
      ctx.fillStyle=this.color;
      ctx.globalAlpha=0.25; ctx.fillRect(this.x-16,this.y,32,NS.Config.H-this.y); // 外光晕
      ctx.globalAlpha=0.5;  ctx.fillRect(this.x-8,this.y,16,NS.Config.H-this.y); // 中层
      ctx.globalAlpha=0.8;  ctx.fillRect(this.x-4,this.y,8,NS.Config.H-this.y);   // 内层
      ctx.fillStyle='#fff'; ctx.globalAlpha=1; ctx.fillRect(this.x-2,this.y,4,NS.Config.H-this.y); // 核心
      ctx.restore();
    }
  }
  renderMidBoss(ctx){
    const w=this.w,h=this.h;
    ctx.beginPath();
    ctx.moveTo(-w/2,-h/4);ctx.lineTo(-w/3,-h/2);ctx.lineTo(w/3,-h/2);ctx.lineTo(w/2,-h/4);
    ctx.lineTo(w/2,h/4);ctx.lineTo(w/3,h/2);ctx.lineTo(-w/3,h/2);ctx.lineTo(-w/2,h/4);
    ctx.closePath();ctx.fill();
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,8,0,NS.Util.TWO_PI);ctx.fill();
  }
};

/* ============================================================
 * 8. 大 Boss (3阶段)
 * ========================================================== */
NS.Boss = class Boss{
  constructor(game,isBig){
    this.game=game;this.isBig=isBig;
    const cfg=isBig?NS.Config.boss.big:NS.Config.boss.mid;
    this.x=NS.Config.W/2;this.y=-100;
    this.targetY=120;
    this.w=cfg.width;this.h=cfg.height;
    this.maxHp=cfg.maxHp;this.hp=cfg.maxHp;
    this.phase=1;
    this.phaseThresholds=[0.66,0.33];
    this.t=0;
    this.fireCooldown=2;
    this.summonCooldown=8;
    this.moveDir=1;
    this.moveSpeed=80;
    this.isEnraged=false;
    this.entering=true;
    this.dying=false;this.deathT=0;
    this.name='霓虹主宰 NEO-X';
    this.color='#b14dff';
    this._dead=false;
  }
  update(dt,game){
    this.t+=dt;
    if(this.entering){
      this.y+=40*dt;
      if(this.y>=this.targetY){this.y=this.targetY;this.entering=false;}
      return;
    }
    if(this.dying){
      this.deathT+=dt;
      // 链式爆炸
      if(Math.random()<0.5){
        game.particles.burst(this.x+NS.Util.rand(-this.w/2,this.w/2),this.y+NS.Util.rand(-this.h/2,this.h/2),'#ffd400',8,180,0.6,3);
        game.audio.explode();
      }
      if(this.deathT>2.5){
        this._dead=true;
        game.bossDefeated();
      }
      return;
    }
    // 移动
    this.x+=this.moveDir*this.moveSpeed*dt;
    const minX=this.w/2-20, maxX=NS.Config.W-this.w/2+20;
    if(this.x>=maxX){this.moveDir=-1;}
    if(this.x<=minX){this.moveDir=1;}
    this.x=NS.Util.clamp(this.x,minX,maxX);

    // 阶段检查
    const r=this.hp/this.maxHp;
    if(this.phase===1 && r<=0.66){ this.enterPhase(2); }
    else if(this.phase===2 && r<=0.33){ this.enterPhase(3); }

    // 射击
    this.fireCooldown-=dt;
    if(this.fireCooldown<=0){
      this.attack(game);
      const baseFire = this.phase===3?0.7:this.phase===2?1.0:1.3;
      this.fireCooldown = this.isEnraged?baseFire*0.66:baseFire;
    }
    // 召唤
    this.summonCooldown-=dt;
    if(this.summonCooldown<=0){
      const n=this.phase===1?2:1;
      for(let i=0;i<n;i++){
        const e=new NS.Enemy('small',this.x+NS.Util.rand(-40,40),this.y+this.h/2,game);
        game.enemies.push(e);
      }
      this.summonCooldown = this.phase===1?8:6;
    }
  }
  enterPhase(p){
    this.phase=p;
    this.isEnraged=p===3;
    this.moveSpeed = p===3?160:p===2?120:80;
    const g=this.game;
    g.particles.shockwave(this.x,this.y,this.color);
    g.camera.shake(15,0.5);
    g.audio.bossWarn();
    g.flashRed=0.4;
    // 清屏弹幕转场
    if(p>=2){
      NS.BulletPatterns.ring(this.x,this.y,g,20,200,this.t,this.color);
    }
  }
  attack(game){
    const p=game.player;
    if(this.phase===1){
      // 三向扇形 + 周期环形
      NS.BulletPatterns.fan(this.x,this.y+this.h/2,game,3,0.5,160,Math.PI/2,'#ff4d4d');
      if(Math.floor(this.t)%2===0){
        NS.BulletPatterns.ring(this.x,this.y,game,14,140,this.t,this.color);
      }
    }else if(this.phase===2){
      // 螺旋 + 追踪
      for(let i=0;i<3;i++){
        NS.BulletPatterns.spiral(this.x,this.y,game,this.t*3+i*2.1,150,this.color);
      }
      if(Math.random()<0.4)NS.BulletPatterns.tracked(this.x,this.y,game,p,130,'#ff9a3d');
    }else{
      // 交叉螺旋 + 分裂 + 散弹
      NS.BulletPatterns.spiral(this.x,this.y,game,this.t*4,160,this.color);
      NS.BulletPatterns.spiral(this.x,this.y,game,-this.t*4,160,'#ff2bd6');
      if(Math.random()<0.3){
        const a=NS.Util.angleTo(this.x,this.y,p.x,p.y);
        NS.BulletPatterns.splitter(this.x,this.y,game,a,140,1.0,this.color);
      }
      if(Math.random()<0.2)NS.BulletPatterns.scatter(this.x,this.y,game,6,150,'#ffd400');
    }
    game.audio.enemyShoot();
  }
  takeDamage(d,game){
    if(this.entering||this.dying)return false;
    this.hp-=d;
    if(this.hp<=0){
      this.hp=0;
      this.dying=true;
      game.audio.bomb();
      game.camera.shake(20,1.0);
      game.slowMo=0.2; game.slowMoTime=2.5;
      game.flashWhite=0.6;
      return true;
    }
    return false;
  }
  render(ctx){
    ctx.save();
    ctx.translate(this.x,this.y);
    const w=this.w,h=this.h;
    ctx.shadowColor=this.color;ctx.shadowBlur=20;
    // 主体
    ctx.fillStyle=this.color;
    ctx.beginPath();
    ctx.moveTo(-w/2,0);ctx.lineTo(-w/3,-h/2);ctx.lineTo(w/3,-h/2);ctx.lineTo(w/2,0);
    ctx.lineTo(w/3,h/2);ctx.lineTo(-w/3,h/2);ctx.closePath();ctx.fill();
    // 核心
    const pulse=0.5+0.5*Math.sin(this.t*6);
    ctx.fillStyle='#fff';ctx.globalAlpha=pulse;
    ctx.beginPath();ctx.arc(0,0,14,0,NS.Util.TWO_PI);ctx.fill();
    ctx.globalAlpha=1;
    // 翼
    ctx.fillStyle='#ff2bd6';
    ctx.fillRect(-w/2-10,-h/4,10,h/2);
    ctx.fillRect(w/2,-h/4,10,h/2);
    // 阶段指示
    if(this.phase>=3){
      ctx.strokeStyle='#ffd400';ctx.lineWidth=2;ctx.globalAlpha=0.6;
      ctx.beginPath();ctx.arc(0,0,w*0.7,0,NS.Util.TWO_PI);ctx.stroke();
    }
    ctx.restore();
  }
};

/* ============================================================
 * 9. 道具 PowerUp
 * ========================================================== */
NS.PowerUp = class PowerUp{
  constructor(x,y,type){
    this.x=x;this.y=y;this.type=type;this.vy=80;this.vx=0;
    this.radius=12;this._dead=false;this.t=0;
    this.color=NS.Config.powerUpColors[type];
  }
  update(dt,game){
    this.t+=dt;
    this.y+=this.vy*dt;
    this.x+=Math.sin(this.t*2)*30*dt;
    if(this.y>NS.Config.H+20)this._dead=true;
    // 磁吸
    if(game.player.magnetTime>0){
      const a=NS.Util.angleTo(this.x,this.y,game.player.x,game.player.y);
      const d=NS.Util.dist(this.x,this.y,game.player.x,game.player.y);
      if(d<180){
        this.x+=Math.cos(a)*300*dt;
        this.y+=Math.sin(a)*300*dt;
      }
    }
  }
  render(ctx){
    ctx.save();
    ctx.translate(this.x,this.y);
    ctx.rotate(Math.sin(this.t*3)*0.2);
    ctx.shadowColor=this.color;ctx.shadowBlur=14;
    ctx.fillStyle=this.color;
    ctx.globalAlpha=0.85+0.15*Math.sin(this.t*8);
    ctx.beginPath();
    for(let i=0;i<6;i++){const a=i/6*NS.Util.TWO_PI;const r=this.radius*(i%2?0.6:1);const x=Math.cos(a)*r,y=Math.sin(a)*r;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();ctx.fill();
    ctx.fillStyle='#fff';
    ctx.font='bold 12px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowBlur=0;
    ctx.fillText(this.type,0,1);
    ctx.restore();
  }
  apply(game){
    const p=game.player;
    switch(this.type){
      case 'P': p.weaponLevel=Math.min(5,p.weaponLevel+1); break;
      case 'S': p.shield=Math.min(3,p.shield+1); break;
      case 'B': p.bombs=Math.min(9,p.bombs+1); break;
      case 'H': p.hp=Math.min(p.maxHp,p.hp+1); break;
      case 'T': game.enemySlowTime=5; break;
      case 'X': game.doubleScoreTime=8; break;
      case 'M': p.magnetTime=6; break;
    }
    game.audio.powerup();
    game.particles.burst(this.x,this.y,this.color,10,150);
    game.addScore(50,this.x,this.y);
  }
};

/* ============================================================
 * 10. 摄像机 (震动)
 * ========================================================== */
NS.Camera = class Camera{
  constructor(){this.x=0;this.y=0;this.shakeAmt=0;this.shakeTime=0;}
  shake(amt,time){this.shakeAmt=Math.max(this.shakeAmt,amt);this.shakeTime=Math.max(this.shakeTime,time);}
  update(dt){
    if(this.shakeTime>0){
      this.shakeTime-=dt;
      const k=this.shakeTime>0?this.shakeTime/0.4:0;
      this.x=NS.Util.rand(-1,1)*this.shakeAmt*k;
      this.y=NS.Util.rand(-1,1)*this.shakeAmt*k;
      if(this.shakeTime<=0){this.shakeAmt=0;this.x=0;this.y=0;}
    }
  }
  apply(ctx){ctx.save();ctx.translate(this.x,this.y);}
  restore(ctx){ctx.restore();}
};

/* ============================================================
 * 11. 背景 Background
 * ========================================================== */
NS.Background = class Background{
  constructor(){
    this.stars=[];
    for(let i=0;i<120;i++){
      this.stars.push({x:Math.random()*NS.Config.W,y:Math.random()*NS.Config.H,z:Math.random()*0.8+0.2});
    }
    this.nebula=0;
  }
  update(dt){
    for(const s of this.stars){
      s.y+=s.z*120*dt;
      if(s.y>NS.Config.H){s.y=0;s.x=Math.random()*NS.Config.W;}
    }
    this.nebula+=dt*0.05;
  }
  render(ctx){
    // 深空渐变
    const g=ctx.createLinearGradient(0,0,0,NS.Config.H);
    g.addColorStop(0,'#0a0e2a');g.addColorStop(1,'#05060f');
    ctx.fillStyle=g;ctx.fillRect(0,0,NS.Config.W,NS.Config.H);
    // 星云
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=0.15;
    for(let i=0;i<3;i++){
      const x=NS.Config.W/2+Math.cos(this.nebula+i*2)*100;
      const y=NS.Config.H/2+Math.sin(this.nebula*0.7+i)*150;
      const rg=ctx.createRadialGradient(x,y,0,x,y,200);
      rg.addColorStop(0,i%2?'#ff2bd6':'#00f0ff');rg.addColorStop(1,'transparent');
      ctx.fillStyle=rg;ctx.fillRect(0,0,NS.Config.W,NS.Config.H);
    }
    ctx.restore();
    // 星星
    for(const s of this.stars){
      ctx.fillStyle=`rgba(255,255,255,${s.z})`;
      ctx.fillRect(s.x,s.y,s.z*2,s.z*2);
    }
    // 网格地平线
    ctx.save();
    ctx.strokeStyle='rgba(0,240,255,0.08)';ctx.lineWidth=1;
    const off=(this.nebula*100)%40;
    for(let y=off;y<NS.Config.H;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(NS.Config.W,y);ctx.stroke();}
    for(let x=0;x<=NS.Config.W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,NS.Config.H);ctx.stroke();}
    ctx.restore();
  }
};

/* ============================================================
 * 12. 关卡/生成系统 SpawnSystem
 * ========================================================== */
NS.SpawnSystem = class SpawnSystem{
  constructor(game){this.game=game;this.timer=0;this.waveIndex=0;this.level=1;}
  setLevel(l){this.level=l;this.timer=0;this.waveIndex=0;}
  update(dt){
    if(this.game.state!=='PLAYING')return;
    if(this.game.boss)return; // Boss战时不生成
    this.timer+=dt;
    const waves=this.currentWaves();
    if(this.waveIndex>=waves.length)return;
    const w=waves[this.waveIndex];
    if(this.timer>=w.t){
      this.spawnWave(w);
      this.waveIndex++;
    }
    // 关卡完成 -> 召唤Boss
    if(this.waveIndex>=waves.length){
      this.timer=0;
      if(this.level<4){
        this.game.startLevel(this.level+1);
      }else{
        // 已是Boss关完成由bossDefeated处理
      }
    }
  }
  currentWaves(){
    // 每关波次
    const W=NS.Config.W;
    if(this.level===1){
      return [
        {t:1,type:'small',count:3,x:W*0.3},
        {t:3,type:'small',count:3,x:W*0.7},
        {t:5,type:'interceptor',count:2,x:W*0.5},
        {t:7.5,type:'small',count:4,x:W*0.5},
        {t:10,type:'kamikaze',count:2,x:W*0.5},
        {t:13,finish:true}
      ];
    }else if(this.level===2){
      return [
        {t:1,type:'small',count:4,x:W*0.3},
        {t:3,type:'interceptor',count:3,x:W*0.5},
        {t:5.5,type:'heavy',count:1,x:W*0.5},
        {t:8,type:'small',count:5,x:W*0.5},
        {t:11,type:'mid',count:1,x:W*0.5}, // 中Boss
        {t:20,finish:true}
      ];
    }else if(this.level===3){
      return [
        {t:1,type:'interceptor',count:4,x:W*0.3},
        {t:3.5,type:'heavy',count:2,x:W*0.5},
        {t:6,type:'laser',count:2,x:W*0.5},
        {t:9,type:'elite',count:1,x:W*0.5},
        {t:12,type:'small',count:6,x:W*0.5},
        {t:15,type:'kamikaze',count:3,x:W*0.5},
        {t:18,type:'elite',count:2,x:W*0.5},
        {t:24,finish:true}
      ];
    }else if(this.level===4){
      // Boss关：小怪骚扰
      return [
        {t:2,type:'small',count:3,x:W*0.5},
        {t:8,type:'interceptor',count:2,x:W*0.5},
        {t:16,type:'small',count:3,x:W*0.5},
        {t:9999,finish:true}
      ];
    }
    return [];
  }
  spawnWave(w){
    if(w.finish)return;
    const W=NS.Config.W;
    for(let i=0;i<w.count;i++){
      let x=w.x;
      if(w.count>1)x=W*((i+1)/(w.count+1));
      const e=new NS.Enemy(w.type,x,-30,this.game);
      this.game.enemies.push(e);
    }
  }
};

/* ============================================================
 * 13. 计分系统 ScoreSystem
 * ========================================================== */
NS.Combo = class Combo{
  constructor(){this.count=0;this.timer=0;}
  hit(){this.count++;this.timer=NS.Config.combo.window;}
  update(dt){ if(this.timer>0){this.timer-=dt; if(this.timer<=0)this.count=0;} }
  multiplier(){
    const tiers=NS.Config.combo.tiers;
    let m=1;
    for(const t of tiers)if(this.count>=t.n)m=t.m;
    return m;
  }
};

/* ============================================================
 * 14. 游戏主类 Game
 * ========================================================== */
NS.Game = class Game{
  constructor(canvas){
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d');
    this.input=new NS.Input(canvas);
    this.audio=new NS.Audio();
    this.bg=new NS.Background();
    this.camera=new NS.Camera();
    this.particles=new NS.Particles();
    this.bullets=new NS.Bullets();
    this.player=null;
    this.enemies=[];
    this.powerUps=[];
    this.boss=null;
    this.combo=new NS.Combo();
    this.spawn=new NS.SpawnSystem(this);
    this.state='MENU'; // MENU/PLAYING/PAUSED/GAME_OVER/VICTORY/STORY
    this.score=0;this.kills=0;this.maxCombo=0;
    this.level=1;
    this.flashWhite=0;this.flashRed=0;
    this.slowMo=1;this.slowMoTime=0;
    this.enemySlowTime=0;
    this.doubleScoreTime=0;
    this.lastTime=0;
    this.menuT=0;
    this.storyText='';this.storyT=0;
    this.bossTime=0;
    this.bindResize();
  }
  bindResize(){
    const resize=()=>{
      const stage=document.getElementById('stage');
      const h=Math.max(400, window.innerHeight-20);
      const w=h*480/800;
      stage.style.width=w+'px';
      stage.style.height=h+'px';
      this.canvas.style.width='100%';
      this.canvas.style.height='100%';
    };
    window.addEventListener('resize',resize);
    resize();
  }
  start(){
    this.audio.init();
    requestAnimationFrame(this.loop.bind(this));
  }
  newGame(){
    this.audio.init();
    this.audio.resume();
    // 清空输入边沿触发，防止菜单按键误带入游戏(如误触炸弹)
    this.input.bombPressed=false;
    this.input.pauseToggle=false;
    this.player=new NS.Player(this);
    this.enemies=[];
    this.powerUps=[];
    this.boss=null;
    this.bullets.clear();
    this.particles.clear();
    this.combo=new NS.Combo();
    this.score=0;this.kills=0;this.maxCombo=0;
    this.level=1;
    this.flashWhite=0;this.flashRed=0;
    this.slowMo=1;this.slowMoTime=0;
    this.enemySlowTime=0;
    this.doubleScoreTime=0;
    this.bossSpawnTimer=null;
    this.bossTime=0;
    this.startLevel(1);
  }
  startLevel(lv){
    this.level=lv;
    this.spawn.setLevel(lv);
    this.storyText = lv===1?'第一区域 · 教学航段':lv===2?'第二区域 · 精英突袭':lv===3?'第三区域 · 弹幕风暴':'终局 · 霓虹主宰 NEO-X';
    this.storyT=2.5;
    this.state='PLAYING';
    if(lv===4){
      // Boss关: 用游戏内计时器生成 Boss(避免暂停丢失)
      this.bossSpawnTimer=1.5;
    }
  }
  spawnPowerUp(x,y,type){
    this.powerUps.push(new NS.PowerUp(x,y,type));
  }
  nearestEnemy(x,y){
    let best=null,bd=1e9;
    for(const e of this.enemies){const d=NS.Util.dist(x,y,e.x,e.y);if(d<bd){bd=d;best=e;}}
    if(this.boss){const d=NS.Util.dist(x,y,this.boss.x,this.boss.y);if(d<bd){best=this.boss;}}
    return best;
  }
  addScore(amount,x,y){
    const m=this.combo.multiplier()*(this.doubleScoreTime>0?2:1);
    const s=Math.floor(amount*m);
    this.score+=s;
    if(this.combo.count>this.maxCombo)this.maxCombo=this.combo.count;
    if(x!==undefined){
      // 飘字
      this.particles.emit(x,y,{vx:0,vy:-40,life:0.8,max:0.8,color:'#ffd400',size:0,shape:'text',text:'+'+s,shrink:false});
    }
  }
  useBomb(){
    if(this.player.bombs<=0)return;
    this.player.bombs--;
    this.audio.bomb();
    this.camera.shake(15,0.5);
    this.flashWhite=0.4;
    this.player.invincibleTime=Math.max(this.player.invincibleTime,1.5);
    // 清屏弹
    const n=this.bullets.clearEnemy(this);
    this.addScore(n*5);
    // 对敌机伤害
    for(const e of this.enemies){
      e.takeDamage(5,this);
    }
    if(this.boss)this.boss.takeDamage(20,this);
    this.particles.ring(this.player.x,this.player.y,'#ffd400',24,300);
  }
  bossDefeated(){
    this.boss=null;
    this.state='VICTORY';
    this.audio.victory();
    // 满级奖励
    this.player.weaponLevel=5;
    this.player.bombs=9;
    this.player.shield=3;
  }
  update(dt){
    // 慢动作
    if(this.slowMoTime>0){
      this.slowMoTime-=dt;
      dt*=this.slowMo;
      if(this.slowMoTime<=0)this.slowMo=1;
    }
    this.menuT+=dt;
    this.bg.update(dt);
    this.camera.update(dt);
    if(this.flashWhite>0)this.flashWhite-=dt*1.5;
    if(this.flashRed>0)this.flashRed-=dt*1.5;

    if(this.state==='PLAYING'){
      // 故事过场
      if(this.storyT>0){
        this.storyT-=dt;
        // 过场期间仍可移动但暂停生成
      }
      if(this.input.consumePause()){this.state='PAUSED';return;}
      if(this.input.consumeBomb())this.useBomb();
      this.player.update(dt);
      this.spawn.update(dt);
      // 敌方子弹减速
      const slowFactor=this.enemySlowTime>0?0.5:1;
      if(this.enemySlowTime>0)this.enemySlowTime-=dt;
      if(this.doubleScoreTime>0)this.doubleScoreTime-=dt;
      // 子弹 (慢动作时敌方子弹随之减速)
      const bDt = this.slowMoTime>0 ? dt*this.slowMo : dt;
      this.bullets.update(bDt,this);
      // 敌机
      for(let i=this.enemies.length-1;i>=0;i--){
        const e=this.enemies[i];
        e.update(dt,this);
        if(e._dead)this.enemies.splice(i,1);
      }
      // Boss
      if(this.boss){
        this.boss.update(dt,this);
        this.bossTime+=dt;
        if(this.boss._dead)this.boss=null;
      }else if(this.bossSpawnTimer!==undefined && this.bossSpawnTimer!==null){
        // 关卡4 Boss生成倒计时
        this.bossSpawnTimer-=dt;
        if(this.bossSpawnTimer<=0){
          this.bossSpawnTimer=null;
          this.boss=new NS.Boss(this,true);
          this.bossTime=0;
          this.audio.bossWarn();
          this.camera.shake(10,0.6);
        }
      }
      // 道具
      for(let i=this.powerUps.length-1;i>=0;i--){
        const pu=this.powerUps[i];
        pu.update(dt,this);
        if(NS.Util.dist(pu.x,pu.y,this.player.x,this.player.y)<this.player.w/2+pu.radius){
          pu.apply(this);pu._dead=true;
        }
        if(pu._dead)this.powerUps.splice(i,1);
      }
      this.particles.update(dt);
      this.combo.update(dt);
      // 碰撞
      this.collide();
      // 玩家死亡
      if(this.player.hp<=0){
        this.state='GAME_OVER';
        this.audio.gameover();
        this.particles.burst(this.player.x,this.player.y,'#ff4d4d',40,300,1.2,4);
        this.camera.shake(20,0.6);
      }
    }else if(this.state==='PAUSED'){
      if(this.input.consumePause())this.state='PLAYING';
    }else if(this.state==='MENU'){
      if(this.input.keys['Enter']||this.input.keys['Space']||this.input.mouse.down||this.input.touchActive){
        this.newGame();
      }
    }else if(this.state==='GAME_OVER'||this.state==='VICTORY'){
      if(this.input.keys['Enter']||this.input.keys['Space']){
        if(this.state==='VICTORY')this.state='MENU';
        else this.newGame();
      }
    }
  }
  collide(){
    const p=this.player;
    // 玩家子弹 vs 敌机/Boss
    this.bullets.forEach(b=>{
      if(b.owner!=='player'||b._dead)return;
      // 敌机
      for(const e of this.enemies){
        if(e._dead)continue;
        if(NS.Util.dist(b.x,b.y,e.x,e.y)<e.w/2+b.radius){
          e.takeDamage(b.damage,this);
          b._dead=true;
          this.particles.emit(b.x,b.y,{vx:0,vy:0,life:0.15,max:0.15,color:'#fff',size:4});
          return;
        }
      }
      // Boss
      if(this.boss && !this.boss.entering && !this.boss.dying){
        const dx=Math.abs(b.x-this.boss.x),dy=Math.abs(b.y-this.boss.y);
        if(dx<this.boss.w/2 && dy<this.boss.h/2){
          this.boss.takeDamage(b.damage,this);
          b._dead=true;
          this.particles.emit(b.x,b.y,{vx:0,vy:0,life:0.15,max:0.15,color:'#fff',size:4});
        }
      }
    });
    // 敌方子弹 vs 玩家
    this.bullets.forEach(b=>{
      if(b.owner!=='enemy'||b._dead)return;
      if(p.invincibleTime>0)return;
      const r=p.slowMode?5:p.w*0.35;
      if(NS.Util.dist(b.x,b.y,p.x,p.y)<r+b.radius){
        b._dead=true;
        p.takeHit();
      }
    });
    // 敌机撞击玩家
    for(const e of this.enemies){
      if(e._dead)continue;
      if(p.invincibleTime>0)continue;
      if(NS.Util.dist(e.x,e.y,p.x,p.y)<e.w/2+p.w*0.35){
        e.takeDamage(99,this);
        p.takeHit();
      }
    }
  }
  render(){
    const ctx=this.ctx;
    ctx.clearRect(0,0,NS.Config.W,NS.Config.H);
    this.bg.render(ctx);
    this.camera.apply(ctx);
    // 实体
    if(this.state!=='MENU'){
      if(this.player)this.player.render(ctx);
      for(const e of this.enemies)e.render(ctx);
      if(this.boss)this.boss.render(ctx);
      for(const pu of this.powerUps)pu.render(ctx);
      this.bullets.render(ctx);
      this.particles.render(ctx);
    }
    this.camera.restore(ctx);
    // 文字飘字 (粒子中text)
    // 闪屏
    if(this.flashWhite>0){ctx.fillStyle=`rgba(255,255,255,${this.flashWhite})`;ctx.fillRect(0,0,NS.Config.W,NS.Config.H);}
    if(this.flashRed>0){ctx.fillStyle=`rgba(255,40,40,${this.flashRed*0.5})`;ctx.fillRect(0,0,NS.Config.W,NS.Config.H);}
    // UI
    this.renderUI();
  }
  renderUI(){
    const ctx=this.ctx;
    if(this.state==='MENU'){this.renderMenu();return;}
    if(this.state==='PAUSED'){this.renderHUD();this.renderPause();return;}
    if(this.state==='GAME_OVER'){this.renderHUD();this.renderGameOver();return;}
    if(this.state==='VICTORY'){this.renderHUD();this.renderVictory();return;}
    this.renderHUD();
    // 故事过场
    if(this.storyT>0){
      ctx.save();
      ctx.fillStyle='rgba(0,0,0,0.6)';ctx.fillRect(0,NS.Config.H/2-40,NS.Config.W,80);
      ctx.fillStyle='#00f0ff';ctx.font='bold 22px monospace';ctx.textAlign='center';
      ctx.shadowColor='#00f0ff';ctx.shadowBlur=10;
      ctx.fillText(this.storyText,NS.Config.W/2,NS.Config.H/2+8);
      ctx.restore();
    }
  }
  renderHUD(){
    const ctx=this.ctx;
    ctx.save();
    // 顶部分数
    ctx.fillStyle='#00f0ff';ctx.font='bold 16px monospace';ctx.textAlign='left';
    ctx.shadowColor='#00f0ff';ctx.shadowBlur=6;
    ctx.fillText('SCORE '+this.score,10,22);
    // 连击
    const cm=this.combo.multiplier();
    if(this.combo.count>1){
      ctx.textAlign='center';
      ctx.fillStyle=cm>=2?'#ffd400':'#fff';
      ctx.fillText(this.combo.count+' COMBO ×'+cm.toFixed(1),NS.Config.W/2,22);
    }
    // 关卡进度
    ctx.textAlign='right';ctx.fillStyle='#ff2bd6';
    ctx.fillText('LV.'+this.level+' / 4',NS.Config.W-10,22);
    // 左下：生命+护盾
    ctx.shadowBlur=4;
    ctx.textAlign='left';
    for(let i=0;i<this.player.hp;i++){
      ctx.fillStyle='#ff4d4d';
      ctx.beginPath();ctx.moveTo(10+i*16,NS.Config.H-14);ctx.lineTo(16+i*16,NS.Config.H-24);ctx.lineTo(22+i*16,NS.Config.H-14);ctx.lineTo(16+i*16,NS.Config.H-8);ctx.closePath();ctx.fill();
    }
    for(let i=0;i<this.player.shield;i++){
      ctx.strokeStyle='#3da6ff';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(10+i*14,NS.Config.H-30,5,0,NS.Util.TWO_PI);ctx.stroke();
    }
    // 右下：武器+炸弹
    ctx.textAlign='right';
    ctx.fillStyle='#00f0ff';ctx.font='bold 12px monospace';
    ctx.fillText('WPN '+this.player.weaponLevel+'/5',NS.Config.W-10,NS.Config.H-30);
    ctx.fillStyle='#ffd400';
    ctx.fillText('BOMB ×'+this.player.bombs,NS.Config.W-10,NS.Config.H-14);
    // Boss血条
    if(this.boss){
      const bw=NS.Config.W-60, bh=10;
      const bx=30, by=40;
      ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(bx-2,by-2,bw+4,bh+4);
      const r=this.boss.hp/this.boss.maxHp;
      const seg = this.boss.phase;
      ctx.fillStyle='#b14dff';ctx.shadowColor='#b14dff';ctx.shadowBlur=8;
      ctx.fillRect(bx,by,bw*r,bh);
      // 分段线
      ctx.shadowBlur=0;ctx.strokeStyle='#fff';
      for(const th of [0.66,0.33]){
        ctx.beginPath();ctx.moveTo(bx+bw*th,by);ctx.lineTo(bx+bw*th,by+bh);ctx.stroke();
      }
      ctx.fillStyle='#fff';ctx.font='10px monospace';ctx.textAlign='center';
      ctx.fillText(this.boss.name+' · P'+this.boss.phase,NS.Config.W/2,by-4);
    }
    ctx.restore();
  }
  renderMenu(){
    const ctx=this.ctx;
    const t=this.menuT;
    ctx.save();
    ctx.textAlign='center';
    // Logo
    ctx.font='bold 38px monospace';
    ctx.fillStyle='#00f0ff';ctx.shadowColor='#00f0ff';ctx.shadowBlur=20;
    ctx.fillText('星际战机',NS.Config.W/2,200);
    ctx.fillStyle='#ff2bd6';ctx.shadowColor='#ff2bd6';
    ctx.font='bold 28px monospace';
    ctx.fillText('霓虹纪元',NS.Config.W/2,245);
    // 副标题闪烁
    ctx.fillStyle='#ffd400';ctx.shadowColor='#ffd400';ctx.font='14px monospace';
    ctx.globalAlpha=0.5+0.5*Math.sin(t*3);
    ctx.fillText('NEON STRIKE · STELLAR ERA',NS.Config.W/2,275);
    ctx.globalAlpha=1;
    // 开始按钮
    ctx.fillStyle='#00f0ff';ctx.shadowColor='#00f0ff';ctx.shadowBlur=10;
    ctx.font='bold 20px monospace';
    ctx.globalAlpha=0.6+0.4*Math.sin(t*4);
    ctx.fillText('▶ 按 空格/回车/点击 开始 ◀',NS.Config.W/2,420);
    ctx.globalAlpha=1;
    // 操作说明
    ctx.fillStyle='#fff';ctx.font='12px monospace';ctx.shadowBlur=0;
    ctx.fillText('— 操作说明 —',NS.Config.W/2,490);
    ctx.textAlign='left';ctx.fillStyle='#aaa';
    const lines=[
      'WASD / 方向键   移动',
      '鼠标左键按住     跟随移动',
      'Shift / 右键     慢速精准(显示判定圈)',
      '空格 / J         释放炸弹(清屏)',
      'P / Esc          暂停',
      '触摸             拖动移动 / 双击炸弹'
    ];
    for(let i=0;i<lines.length;i++)ctx.fillText(lines[i],90,520+i*22);
    // 提示
    ctx.textAlign='center';ctx.fillStyle='#888';ctx.font='11px monospace';
    ctx.fillText('击败霓虹主宰 NEO-X 即可通关',NS.Config.W/2,760);
    ctx.restore();
  }
  renderPause(){
    const ctx=this.ctx;
    ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(0,0,NS.Config.W,NS.Config.H);
    ctx.fillStyle='#00f0ff';ctx.font='bold 36px monospace';ctx.textAlign='center';
    ctx.shadowColor='#00f0ff';ctx.shadowBlur=14;
    ctx.fillText('PAUSED',NS.Config.W/2,NS.Config.H/2);
    ctx.font='14px monospace';ctx.fillStyle='#fff';
    ctx.fillText('按 P / Esc 继续',NS.Config.W/2,NS.Config.H/2+40);
  }
  renderGameOver(){
    const ctx=this.ctx;
    ctx.fillStyle='rgba(0,0,0,.7)';ctx.fillRect(0,0,NS.Config.W,NS.Config.H);
    ctx.fillStyle='#ff4d4d';ctx.font='bold 40px monospace';ctx.textAlign='center';
    ctx.shadowColor='#ff4d4d';ctx.shadowBlur=14;
    ctx.fillText('GAME OVER',NS.Config.W/2,NS.Config.H/2-40);
    ctx.fillStyle='#fff';ctx.font='16px monospace';ctx.shadowBlur=4;
    ctx.fillText('得分  '+this.score,NS.Config.W/2,NS.Config.H/2);
    ctx.fillText('最高连击  '+this.maxCombo,NS.Config.W/2,NS.Config.H/2+24);
    ctx.fillText('击杀  '+this.kills,NS.Config.W/2,NS.Config.H/2+48);
    ctx.fillStyle='#00f0ff';ctx.font='14px monospace';
    ctx.globalAlpha=0.6+0.4*Math.sin(this.menuT*4);
    ctx.fillText('按 空格/回车 重新开始',NS.Config.W/2,NS.Config.H/2+100);
    ctx.globalAlpha=1;
  }
  renderVictory(){
    const ctx=this.ctx;
    ctx.fillStyle='rgba(0,20,40,.75)';ctx.fillRect(0,0,NS.Config.W,NS.Config.H);
    ctx.fillStyle='#ffd400';ctx.font='bold 38px monospace';ctx.textAlign='center';
    ctx.shadowColor='#ffd400';ctx.shadowBlur=16;
    ctx.fillText('VICTORY',NS.Config.W/2,NS.Config.H/2-60);
    ctx.fillStyle='#fff';ctx.font='14px monospace';ctx.shadowBlur=4;
    ctx.fillText('霓虹主宰已被击破',NS.Config.W/2,NS.Config.H/2-24);
    ctx.fillText('得分  '+this.score,NS.Config.W/2,NS.Config.H/2+10);
    ctx.fillText('最高连击  '+this.maxCombo,NS.Config.W/2,NS.Config.H/2+34);
    ctx.fillText('击杀  '+this.kills,NS.Config.W/2,NS.Config.H/2+58);
    ctx.fillText('Boss耗时  '+this.bossTime.toFixed(1)+'s',NS.Config.W/2,NS.Config.H/2+82);
    ctx.fillStyle='#00f0ff';
    ctx.globalAlpha=0.6+0.4*Math.sin(this.menuT*4);
    ctx.fillText('按 空格/回车 返回菜单',NS.Config.W/2,NS.Config.H/2+130);
    ctx.globalAlpha=1;
  }
  loop(ts){
    let dt=(ts-this.lastTime)/1000;
    this.lastTime=ts;
    if(dt>0.1)dt=0.1; // 防止跳帧
    this.update(dt);
    this.render();
    requestAnimationFrame(this.loop.bind(this));
  }
};

/* ============================================================
 * 15. 启动
 * ========================================================== */
const canvas=document.getElementById('game');
const game=new NS.Game(canvas);
window.game=game; // 暴露引用便于调试
// 在 iframe 内嵌入时隐藏返回按钮(避免跳错页面)
if(window.self!==window.top){
  var _b=document.getElementById('back-btn');
  if(_b)_b.style.display='none';
}
game.start();

})();
