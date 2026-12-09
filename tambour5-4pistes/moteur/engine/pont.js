/* TAMBOURÂ·5 â€” PONT AUDIO : tout le son du moteur isolÃ©.
 * Ce fichier est chargÃ© aprÃ¨s moteur.js : il lit l'Ã©tat S, le kit, le pattern et les
 * fonctions de contrÃ´le (effP, lfo..., emit) comme des liaisons globales de scripts
 * classiques. moteur.js ne contient plus aucun nÅ“ud audio.
 * Licence : GPL-3.0.
 */
const PONT=(()=>{
'use strict';
const TAUD=(typeof self!=='undefined'&&self.TB_AUDIO)||null;
const T5=(typeof self!=='undefined'&&self.T5)||null;
if(!T5)throw new Error('PONT : état T5 absent');
const {S,KIND,NV,clone,clamp,ALG,DPN,R,DSP,effP,emit,lfoSt,lfoHz,lfoAdvance,lfoVal,curLock,getByPath,setParam,begin,sched,trk,master}=T5;

/* ============================ CONTEXTE AUDIO ============================ */
/* Le son est construit par le moteur sÃ©parÃ© (moteur/engine/tambour-audio.js) :
 * briques, tranches, bus, BBD, rÃ©verbÃ©ration, compresseurs, mastering.
 * Ce fichier garde l'Ã©tat, le sÃ©quenceur, les presets, l'alÃ©atoire, la tonalitÃ© et
 * l'API historique : l'interface n'a pas changÃ©. */
let G=null,SR=48000,LIVE=null,O=null;
let MOTEUR=null,SRC=Array(NV).fill(null);
const nodes=SRC;

async function loadWorklet(c){
 if(!TAUD)throw new Error('Moteur audio isolÃ© absent : vÃ©rifier moteur/engine/tambour-audio.js');
 const source=(typeof window!=='undefined'&&window.TB_WORKLET_TEXT)||null;
 await TAUD.worklet.chargerWorklet(c,{url:'moteur/engine/worklet.js',source});}

function majG(){
 G={c:T5.ctx,an:MOTEUR.noeud('master.vu').sorties.out,
  V:Array.from({length:NV},(_,i)=>({inp:MOTEUR.noeud('t'+(i+1)).entree,scp:MOTEUR.noeud('t'+(i+1)).sorties.vu,cur:[]})),
  last:Array.from({length:NV},()=>({}))};
}

function construirePlan(){
 const p=TAUD.plan.standard(),N=id=>p.noeuds.find(n=>n.id===id);
 for(let i=0;i<NV;i++){
  const kv=S.kit.v[i],s=N('s'+(i+1)),t=N('t'+(i+1));
  if(KIND[i]==='drum'){
   // la batterie est dÃ©clenchÃ©e par drumHit (tampon rendu hors ligne) sur l'entrÃ©e de tranche
   s.brique='source.batterie';s.opts={};s.params={gain:0,pan:0};
  }else{
   s.brique='source.synthe';s.opts={kind:kv.type};s.params={reglages:clone(kv.p)};
  }
  t.opts={kind:KIND[i]==='drum'?'drum':'synthe'};
  t.params={drive:0,send:0,level:.7,pan:0,pfx:0,cutoff:20000};
 }
 N('retours').params={fx:0};
 N('master.mst').params={on:0};     // TAMBOURÂ·5 d'origine n'a pas de mastering
 N('fx.jeu').params={mix:.8,att:.35,hum:.5,sw:1};
 return p;
}

function creerMoteur(c){
 const m=new TAUD.Moteur(c,{qualite:'haute'});
 m.monter(construirePlan());
 return m;
}

function use(c,m){
 T5.ctx=c;SR=c.sampleRate;MOTEUR=m;LIVE=m;majG();
 SRC=Array(NV).fill(null);
 for(let i=4;i<NV;i++)SRC[i]=MOTEUR.noeud('s'+(i+1));
}

function applyParams(){
 if(!MOTEUR)return;
 const K=S.kit,B=K.bbd,ms=K.mst,R2=K.rev;
 MOTEUR.regler('bbd',Object.assign({bpm:S.bpm},B));
 MOTEUR.regler('reverb',R2);
 MOTEUR.regler('retours',{fx:0});
 MOTEUR.regler('master.mst',{on:0});
 const r=1+ms.amt*11;
 MOTEUR.regler('comp.master',{threshold:-ms.thr*40,ratio:r,makeup:Math.pow(10,ms.thr*40*(1-1/r)*.45/20)});
 MOTEUR.regler('master.mk','gain',1);
 MOTEUR.regler('master.drive','drive',ms.drive);
 MOTEUR.regler('master.vol','gain',ms.vol*ms.vol*1.1);
 const bu=K.bus,br=1+bu.amt*7,mk=Math.pow(10,bu.thr*36*(1-1/br)*.4/20);
 for(const id of['comp.batterie','comp.batterie.fx'])MOTEUR.regler(id,{threshold:-bu.thr*36,ratio:br,makeup:mk});
 K.v.forEach((kv,i)=>{
  const id='t'+(i+1);
  MOTEUR.regler(id,'pfx',0);
  if(kv.type!='drum'){
   MOTEUR.regler(id,'drive',kv.mix.drive);
   MOTEUR.regler(id,'send',kv.mix.send);
   MOTEUR.regler(id,'level',kv.mix.level);
  }else{
   MOTEUR.regler(id,'filtre',kv.filt||0);
  }
 });
 if(G)G.last.forEach(l=>{for(const x in l)delete l[x]});
 applyCont(T5.ctx.currentTime);
}
// latence demandÃ©e : 'min' (le plus petit tampon que le navigateur accepte), 'normale' ('interactive'), 'stable' ('balanced', pour les machines qui craquent)
const LATK='tambour5.latence';function latPref(){try{return localStorage.getItem(LATK)||'min';}catch(e){return'min';}}
function setLatPref(v){try{localStorage.setItem(LATK,v);}catch(e){}}
async function init(){
 if(LIVE)return true;
 if(!TAUD)throw new Error('Moteur audio isolÃ© absent');
 const lh=latPref();let c;
 try{c=TAUD.contexte.creerContexte({qualite:'haute',latenceHint:lh==='stable'?'balanced':'interactive'});}
 catch(e){c=new (window.AudioContext||window.webkitAudioContext)();}
 await loadWorklet(c);
 const m=creerMoteur(c);
 use(c,m);
 lfoSt.t=T5.ctx.currentTime;
 applyParams();
 if(T5.ctx.state!='running')await T5.ctx.resume().catch(()=>{});
 return true;
}
function mkNode(i){return SRC[i];}
function post(i,m){const n=SRC[i];if(n)n.envoyer(m);}
/* ============================ BATTERIE : rendu et cache ============================ */
const CACHE=new Map(),LAST=new Map(),PEND=new Set();let WK=null;
try{if(typeof Worker!='undefined'&&typeof Blob!='undefined'){const src='const D=('+TB_DRUM_DSP.toString()+')();onmessage=e=>{const d=e.data;let o;try{o=D.render(d.P,d.sr);}catch(err){o=new Float32Array(1);}postMessage({key:d.key,v:d.v,nt:d.P.nt||0,sr:d.sr,o},[o.buffer]);};';
 WK=new Worker(URL.createObjectURL(new Blob([src],{type:'application/javascript'})));
 WK.onmessage=e=>{const d=e.data;PEND.delete(d.key);putBuf(d.key,d.v,d.nt,d.o,d.sr);};WK.onerror=()=>{WK=null;PEND.clear();};}}catch(e){WK=null;}
function mkBuf(d,sr){const b=new AudioBuffer({numberOfChannels:1,length:Math.max(1,d.length),sampleRate:sr});b.copyToChannel(d,0);return b;}
function putBuf(key,v,nt,d,sr){const b=mkBuf(d,sr);CACHE.set(key,b);if(CACHE.size>400)CACHE.delete(CACHE.keys().next().value);if(v!=null&&!O)LAST.set(v,{b,nt});return b;}
const RK=['tune','decay','p1','p2','click','punch','pcurve','sat','noise','ndec','ncol','crush'];
function getBuf(v,P,async){const id=ALG[P.algo].id,noisy=!['fold','wt','simple','complex','zap','bbox'].includes(id)||P.noise>0;
 const key=[SR,P.algo,P.mode,P.q,...RK.map(k=>Math.round((P[k]||0)*400)),P.nt||0,noisy?(R()*2|0):0].join(',');
 let b=CACHE.get(key);if(b){CACHE.delete(key);CACHE.set(key,b);if(!O)LAST.set(v,{b,nt:P.nt||0});return{b,r:1};}
 if(async&&WK&&!O){const L=LAST.get(v);if(L){if(!PEND.has(key)){PEND.add(key);WK.postMessage({key,v,P,sr:SR});}return{b:L.b,r:Math.pow(2,((P.nt||0)-L.nt)/12)};}}
 return{b:putBuf(key,v,P.nt||0,DSP.render(P,SR),SR),r:1};}
const VAR=[[0,0,0],[.6,.4,-.08],[-.5,-.3,.05],[.25,-.5,-.12]];
function drumHit(v,t,vel,lk,nt=0){const kv=S.kit.v[v],L=S.kit.lfo,P={algo:kv.algo,mode:kv.mode,nt,q:S.quant};
 for(const k of RK){let x=(lk&&lk[k]!=null)?lk[k]:kv.p[k];const di=DPN.indexOf(k);if(di>=0&&L.dest[v]==di+1)x+=lfoVal(t)*L.depth[v]*.5;P[k]=clamp(x);}
 if(lk&&lk.algo!=null){P.algo=lk.algo;P.mode=lk.mode||0;}
 if(kv.p.var>0){const o=VAR[R()*4|0],w=kv.p.var;P.tune=clamp(P.tune+o[0]*w*.03);P.decay=clamp(P.decay+o[1]*w*.08);vel*=1+o[2]*w*1.5;}
 const gb=getBuf(v,P,!!(T5.playing&&!O)),src=T5.ctx.createBufferSource(),g=T5.ctx.createGain();t=Math.max(t,T5.ctx.currentTime);
 src.buffer=gb.b;if(gb.r!==1)src.playbackRate.value=gb.r;g.gain.value=clamp(vel,0,1.5);src.connect(g);
 let out=g;if(kv.p.velb>0){const f=T5.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=800*Math.pow(24,1-kv.p.velb*(1-clamp(vel)));g.connect(f);out=f;}
 if(kv.p.pan){const pn=T5.ctx.createStereoPanner();pn.pan.value=kv.p.pan;out.connect(pn);out=pn;}
 out.connect(G.V[v].inp);src.start(t);
 const cur=G.V[v].cur,poly=Math.max(1,kv.poly|0),cut=(c,rl)=>{c.g.gain.setTargetAtTime(0,t,rl);try{c.src.stop(t+rl*8)}catch(e){}};
 while(cur.length>=poly)cut(cur.shift(),.004);
 if(kv.choke)for(let j=0;j<4;j++)if(j!=v&&S.kit.v[j].choke==kv.choke){const cj=G.V[j].cur;while(cj.length)cut(cj.shift(),.006);}
 cur.push({src,g});src.onended=()=>{const k=cur.findIndex(x=>x.src===src);if(k>=0)cur.splice(k,1);};
 emit({t,type:'hit',v});}

function applyCont(now){if(!MOTEUR)return;for(let v=0;v<4;v++){const L=G.last[v],c=20*Math.pow(1000,effP(v,'cutoff',now)),d=effP(v,'drive',now),s=effP(v,'send',now),l=effP(v,'level',now);
 if(L.c==null||Math.abs(L.c-c)>.5){MOTEUR.regler('t'+(v+1),'cutoff',Math.min(c,SR*.45));L.c=c;}
 if(L.d!==d){MOTEUR.regler('t'+(v+1),'drive',d);L.d=d;}if(L.s!==s){MOTEUR.regler('t'+(v+1),'send',s);L.s=s;}if(L.l!==l){MOTEUR.regler('t'+(v+1),'level',l);L.l=l;}}}
function noteOn(i,note,vel=1,t){if(!T5.ctx)return;t=t==null?T5.ctx.currentTime:t;
 if(KIND[i]=='drum'){drumHit(i,t,vel,null,note-60);return;}const n=SRC[i];if(n)n.noteOn(note,clamp(vel),t);emit({t,type:'on',v:i,n:note});}
function noteOff(i,note,t){if(!T5.ctx||KIND[i]=='drum')return;const n=SRC[i];if(n)n.noteOff(note,t==null?T5.ctx.currentTime:t);}
function allOff(){for(let i=4;i<NV;i++){const n=SRC[i];if(n)n.toutesNotesOff();}}
function prime(){for(let v=0;v<4;v++){if(LAST.has(v))continue;const T=S.pat.t[v],st=T.s.slice(0,T.len).find(x=>x.on);if(!st)continue;const kv=S.kit.v[v],P={algo:kv.algo,mode:kv.mode,nt:st.nt||0,q:S.quant};for(const k of RK)P[k]=clamp(kv.p[k]);getBuf(v,P,false);}}
async function render(sec,opt={}){
 const sr=opt.sr||48000,c=new OfflineAudioContext(2,Math.ceil(sec*sr),sr);
 await loadWorklet(c);
 const prev={ctx:T5.ctx,MOTEUR,LIVE,G,SR,SRC,playing:T5.playing,trk:trk.map(r=>({...r})),master:{...master},lfo:{...lfoSt}};
 lfoSt.t=0;lfoSt.ph=0;
 try{
  const m=creerMoteur(c);use(c,m);applyParams();
  if(opt.pattern){begin(.05);T5.playing=1;sched(sec);T5.playing=prev.playing;}
  if(opt.fn)opt.fn({noteOn:(i,n,v,t)=>noteOn(i,n,v,t),noteOff:(i,n,t)=>noteOff(i,n,t),hit:(i,t,v=1,nt=0)=>drumHit(i,t,v,null,nt),setParam:(i,k,v,t)=>setParam(i,k,v,t),post:(i,m)=>post(i,m)});
  const buf=await c.startRendering();return buf;
 }finally{
  T5.ctx=prev.ctx;MOTEUR=prev.MOTEUR;LIVE=prev.LIVE;G=prev.G;SR=prev.SR;SRC=prev.SRC;T5.playing=prev.playing;
  trk.forEach((r,i)=>Object.assign(r,prev.trk[i]));Object.assign(master,prev.master);Object.assign(lfoSt,prev.lfo);
 }
}
function meter(){if(!G||!TAUD)return-120;return TAUD.analyse.niveau(G.an);}
// [interface] analyse par piste : forme d'onde et niveau (dB) de la piste i
const SCB=new Float32Array(512);
function scope(i,arr){if(!G||!G.V[i].scp||!TAUD)return null;return TAUD.analyse.forme(G.V[i].scp,arr||SCB);}
function level(i){const a=scope(i);if(!a)return-120;return TAUD.analyse.niveau(G.V[i].scp);}
// [interface] commande directe d'une piste synthÃ© : 'pb' (demi-tons), 'mw' (0..1), 'sus' (0/1), 'all'
function ctl(i,y,v){if(KIND[i]=='drum')return;post(i,{y,v});}

return {
 get ctx(){return T5.ctx}, get G(){return G},
 init, applyParams, applyCont, noteOn, noteOff, allOff, drumHit, post, prime,
 render, meter, scope, level, ctl
};
})();
if(typeof self!=='undefined')self.PONT=PONT;



