/* TAMBOURÂ·5 â€” moteur sans interface
 * Pistes 1â€“4 : batterie (rendu hors ligne, cache, Web Worker) â€” repris de TAMBOURÂ·4.
 * Couche de contrôle : état, séquenceur, presets, aléatoire, tonalité, sauvegarde, API TB.
 * Le son est entièrement délégué à moteur/engine/pont.js (moteur audio isolé).
 * SÃ©quenceur de TAMBOURÂ·4 (Div, Mult, longueurs, modes, proba, odds, ratchets, locks, groove, shuffle) + durÃ©e de gate par pas.
 * API : TB.init(), TB.noteOn(piste, note, vÃ©locitÃ©), TB.noteOff(piste, note), TB.setParam(piste, nom, valeur), TB.play(), TB.stop(),
 *       TB.random.style(piste, style), TB.random.full(piste), TB.midi.enable(), TB.render(secondes) â†’ AudioBuffer, TB.wav(buffer) â†’ Blob.
 * Licence : GPL-3.0 (voir CREDITS.md).
 */
const TB=(()=>{
'use strict';
const DSP=TB_DRUM_DSP(),ALG=DSP.ALGOS,AI=DSP.AI,STY=TB_STYLES;
const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x,clone=o=>JSON.parse(JSON.stringify(o)),R=Math.random,rr=(a,b)=>a+R()*(b-a),pick=a=>a[R()*a.length|0];
const NV=8,KIND=['drum','drum','drum','drum','voix','fm','animal','nappe'],NAMES=['KICK','TOM','SNARE','HATS','VOIX','FM','ANIMAUX','NAPPES'];
const DIVS=[1,2,4,4/3,3/2],MULS=[1,2,3,4,8],PROBS=[100,90,50,25,10],ODDS=[[1,1],[1,2],[1,3],[1,4],[3,4],[7,8],[1,8]];
const GROOVE=[[1,.55,.75,.55,.9,.55,.75,.6,1,.55,.75,.55,.9,.6,.8,.65],[.6,.8,1,.75,.6,.85,1,.75,.6,.8,1,.75,.6,.85,1,.8],[1,.6,.7,1,.6,.7,1,.6,.8,.6,1,.6,.7,1,.6,.85]];
const BBDDIV=[1/8,1/4,3/8,1/2,3/4,1,1.5,2],LFOS=[8,4,2,1,.5,.25,.125];
const DPN=['tune','decay','p1','p2','cutoff','drive','send','level'];
const NOTEMAP={35:0,36:0,41:1,43:1,45:1,47:1,48:1,50:1,37:2,38:2,39:2,40:2,42:3,44:3,46:3,49:3,51:3,52:4,53:5,54:6,55:7};
const FTYPES=['LP','HP','BP','COMB','COMB-','MS20','LP24'];
const GROUPS=['HOLD','TRILL','1+1','1+2','1+3','2+2','2+4','3+3','3+9','4+4','6+6','8+8','16+16','32+32'];
const AMODES=['CMOS','PULSE','WHSTL','WING','GLOTT'];
// noms des boutons ANIMAL selon le mode (pages CREATURE / HABITS de JIANT)
const ALABELS={CMOS:[['mode','touch','couple','cap'],['hyst','rate','cgroup','fm']],PULSE:[['mode','click','q','size'],['detune','rate','group','temp']],
 WHSTL:[['mode','press','chaos','size'],['sweep','rate','group','temp']],WING:[['mode','buzz','drift','size'],['dopplr','rate','group','temp']],GLOTT:[['mode','mouth','rough','size'],['sweep','rate','group','air']]};
const VLABELS={off:[['vowel','vowel2','talk','shift'],['buzz','breath','reso','rand']],words:[['pos','theme','artic','shift'],['buzz','breath','reso','loop']]};

/* ============================ PARAMÃˆTRES PAR DÃ‰FAUT ============================ */
function common(){return{gain:1,tune:0,pan:0,img:1,vel:.8,atk:.005,dec:.3,sus:1,rel:.3,envDest:0,envAmt:0,a2:.01,d2:.4,s2:0,r2:.3,
 lfoRate:5,lfoWave:0,lfoMode:0,lfoFade:0,lfoDest:0,lfoDepth:0,lfoPhase:0,ftype:0,cut:18000,res:0,keytrk:0,
 vmode:0,poly:8,glide:0,prio:0,uniN:4,uniDet:12,mods:[{src:0,dst:'',amt:0},{src:0,dst:'',amt:0}]};}
const op=STY.op;
const DEFS={
 voix:()=>Object.assign(common(),{vowel:.45,vowel2:.1,talk:0,shift:0,buzz:.5,breath:.1,reso:.5,rand:.2,lang:0,lyric:0,text:'',cons:.5,pos:0,artic:.7,loop:0,theme:0,atk:.02,rel:.25}),
 animal:()=>Object.assign(common(),{mode:0,press:.7,chaos:.1,size:0,sweep:0,rate:4,group:0,temp:22,touch:0,couple:0,cap:.25,hyst:.35,fm:20,cgroup:0,
  click:1,q:.7,detune:.1,buzz:.5,drift:.3,dopplr:.3,mouth:.5,rough:.1,air:.2,atk:.005,rel:.12}),
 nappe:()=>Object.assign(common(),{eng:0,chord:3,inv:0,spread:0,uni:5,det:16,width:.85,sub:0,mid:.2,tex:.4,evo:.3,evoAmt:.4,fbreath:.25,chorus:.3,
  atk:.08,dec:.6,sus:.9,rel:.5,cut:5000,res:.15,envAmt:.25,poly:4}),
 fm:()=>Object.assign(common(),{alg:0,bright:1,ks:.3,atk:.001,dec:1,sus:1,rel:.3,
  ops:[op({ratio:1,lvl:.9,d:.8,s:.5}),op({ratio:2,lvl:.5,d:.3,s:.2,vel:.6}),op({ratio:3,lvl:.3,d:.4,s:.2}),op({ratio:1,lvl:.25,fb:.3,d:.3,s:.1})]})};
// hauteur d'un algorithme de batterie â†’ valeur du potard Tune
const tuneOfHz=(a,hz)=>{const[lo,hi]=ALG[a].rg||[200,2000];return clamp(Math.log(hz/lo)/Math.log(hi/lo));};
function drumDef(id,mode,filt,p){return{type:'drum',algo:AI[id],mode,filt,choke:0,poly:1,style:'',char:'',
 p:Object.assign({tune:.5,decay:.4,p1:.5,p2:.5,click:0,punch:0,pcurve:.5,sat:0,noise:0,ndec:.3,ncol:.6,crush:0,var:0,velb:0,pan:0,cutoff:1,drive:0,send:0,level:.8},p)};}
function synthDef(kind,root,mix){return{type:kind,root,mix:Object.assign({drive:0,send:0,level:.7},mix),p:DEFS[kind]()};}
const defKit=()=>({v:[
 drumDef('fold',1,0,{tune:tuneOfHz(AI.fold,57.7),decay:.42,p1:.25,p2:.45,cutoff:1,drive:.2,send:0,level:.85}),
 drumDef('complex',0,0,{tune:.42,decay:.35,p1:.3,p2:.35,cutoff:.9,drive:.1,send:.3,level:.7}),
 drumDef('reso',0,0,{tune:.5,decay:.32,p1:.6,p2:.4,cutoff:1,drive:.15,send:.15,level:.75}),
 drumDef('nhat',1,2,{tune:.5,decay:.22,p1:.6,p2:0,cutoff:.55,drive:0,send:.1,level:.6}),
 synthDef('voix',57,{send:.3,level:.65}),synthDef('fm',48,{drive:.25,send:.05,level:.7}),
 synthDef('animal',72,{send:.35,level:.55}),synthDef('nappe',60,{send:.4,level:.5})],
 bbd:{time:.45,fb:.4,tone:.5,ret:.6,mrate:.3,mdepth:.2,sync:1},rev:{size:.45,damp:.5,pre:.15,ret:.35},
 mst:{thr:.3,amt:.35,drive:.1,vol:.8},bus:{thr:.25,amt:.3},
 lfo:{rate:.45,shape:0,sync:1,dest:[0,0,0,5,0,0,0,0],depth:[0,0,0,.3,0,0,0,0]}});
const newStep=()=>({on:0,acc:0,rat:1,pr:0,odds:0,lk:null,nt:0,gt:1});
const newTrack=()=>({s:Array.from({length:64},newStep),mode:0,div:0,mul:0,len:16,mute:0,grv:1});
const newPat=()=>({t:Array.from({length:NV},newTrack),shuf:0,grv:0,galgo:0,ton:{on:0,root:0,sc:0,drums:1}});
function demoPat(){const p=newPat(),on=(t,i,o={})=>Object.assign(p.t[t].s[i],{on:1},o);
 [0,4,8,12].forEach(i=>on(0,i));on(0,10,{pr:2});on(0,14,{odds:1});
 on(1,3,{rat:2});on(1,7);on(1,10,{acc:1,rat:3,pr:2});p.t[1].len=12;
 on(2,4,{acc:1});on(2,12,{acc:1});on(2,15,{pr:3});
 for(let i=0;i<16;i++)on(3,i,i%2?{pr:3}:(i%4==2?{acc:1}:{}));
 on(4,6,{nt:0,gt:2});on(4,14,{nt:3,pr:1,gt:2});
 [[0,0],[3,0],[6,12],[8,0],[11,7],[14,10]].forEach(([i,n])=>on(5,i,{nt:n,acc:i%8==0?1:0,gt:.8}));
 on(6,9,{pr:2,gt:4});on(7,0,{nt:0,gt:7.5});on(7,8,{nt:5,gt:7.5});
 p.shuf=.12;p.grv=.35;return p;}
let S={bpm:120,quant:0,kit:defKit(),pat:demoPat(),midi:{mode:0,target:4,drumCh:10,pbr:2,vcurve:1}};

/* ============================ HISTORIQUE ============================ */
const H={u:[],r:[],cur:null};
const hsnap=()=>JSON.stringify({kit:S.kit,pat:S.pat});
function commit(){const s=hsnap();if(H.cur==null){H.cur=s;return;}if(s===H.cur)return;H.u.push(H.cur);if(H.u.length>80)H.u.shift();H.r=[];H.cur=s;}
function act(fn){commit();const r=fn();commit();return r;}
function restore(str){const o=JSON.parse(str);S.kit=o.kit;S.pat=o.pat;H.cur=str;pushAllParams();applyParams();}
function undo(){commit();if(!H.u.length)return false;H.r.push(H.cur);restore(H.u.pop());return true;}
function redo(){commit();if(!H.r.length)return false;H.u.push(H.cur);restore(H.r.pop());return true;}

let ctx=null;
const LATK='tambour5.latence';
function latPref(){try{return localStorage.getItem(LATK)||'min';}catch(e){return'min';}}
function setLatPref(v){try{localStorage.setItem(LATK,v);}catch(e){}}
/* Les fonctions audio vivent dans engine/pont.js, chargÃ© aprÃ¨s ce fichier.
 * Les appels de l'interface et du sÃ©quenceur passent par ce pont. */
function init(){if(!self.PONT)return Promise.reject(new Error('Moteur audio isolÃ© absent'));return self.PONT.init().then(()=>TB);}
function applyParams(){if(self.PONT)self.PONT.applyParams();}
function post(i,m){if(self.PONT)self.PONT.post(i,m);}
function drumHit(v,t,vel,lk,nt=0){if(self.PONT)self.PONT.drumHit(v,t,vel,lk,nt);}
function applyCont(now){if(self.PONT)self.PONT.applyCont(now);}
function noteOn(i,note,vel=1,t){if(self.PONT)self.PONT.noteOn(i,note,vel,t);}
function noteOff(i,note,t){if(self.PONT)self.PONT.noteOff(i,note,t);}
function allOff(){if(self.PONT)self.PONT.allOff();}
function prime(){if(self.PONT)self.PONT.prime();}
function render(sec,opt){if(!self.PONT)return Promise.reject(new Error('Moteur audio isolÃ© absent'));return self.PONT.render(sec,opt);}
function meter(){return self.PONT?self.PONT.meter():-120;}
function scope(i,arr){return self.PONT?self.PONT.scope(i,arr):null;}
function level(i){return self.PONT?self.PONT.level(i):-120;}
function ctl(i,y,v){if(self.PONT)self.PONT.ctl(i,y,v);}

/* ============================ LFO (pistes batterie) ============================ */
const lfoSt={ph:0,t:0};
function lfoHz(){const L=S.kit.lfo;return L.sync?(S.bpm/60)/LFOS[Math.min(6,Math.floor(L.rate*7))]:.1*Math.pow(200,L.rate);}
function lfoAdvance(now){lfoSt.ph+=(now-lfoSt.t)*lfoHz();lfoSt.t=now;}
function lfoVal(t){const ph=lfoSt.ph+(t-lfoSt.t)*lfoHz(),f=ph-Math.floor(ph),s=S.kit.lfo.shape*4,i=Math.floor(s),fr=s-i;
 const h=Math.sin(Math.floor(ph)*12.9898)*43758.5453,sh=(h-Math.floor(h))*2-1,W=[Math.sin(2*Math.PI*f),1-4*Math.abs(f-.5),2*f-1,f<.5?1:-1,sh];
 return i>=4?sh:W[i]*(1-fr)+W[i+1]*fr;}
const curLock=Array(NV).fill(null);
function effP(v,p,t){const lk=curLock[v];let x=(lk&&lk[p]!=null)?lk[p]:S.kit.v[v].p[p];const L=S.kit.lfo;if(L.dest[v]==DPN.indexOf(p)+1)x+=lfoVal(t)*L.depth[v]*.5;return clamp(x);}

/* ============================ PISTES SYNTHÃ‰ ============================ */
function setByPath(o,k,v){const ks=k.split('.');if(ks.length==2){const m=ks[0].match(/^op(\d)$/);if(m){o.ops[+m[1]-1][ks[1]]=v;return;}o[ks[0]][ks[1]]=v;return;}o[k]=v;}
function getByPath(o,k){const ks=k.split('.');if(ks.length==2){const m=ks[0].match(/^op(\d)$/);if(m)return o.ops[+m[1]-1][ks[1]];return o[ks[0]][ks[1]];}return o[k];}
function setParam(i,k,v,t){const kv=S.kit.v[i];
 if(kv.type=='drum'){if(['algo','mode','filt','choke','poly'].includes(k))kv[k]=v;else kv.p[k]=v;applyParams();return;}
 if(k.startsWith('mix.')){kv.mix[k.slice(4)]=v;applyParams();return;}
 if(k=='root'){kv.root=v;return;}
 setByPath(kv.p,k,v);if(k=='mods')post(i,{y:'P',p:clone(kv.p)});else post(i,t!=null?{y:'p',k,v,t}:{y:'p',k,v});}
function getParam(i,k){const kv=S.kit.v[i];if(kv.type=='drum')return k in kv?kv[k]:kv.p[k];if(k.startsWith('mix.'))return kv.mix[k.slice(4)];if(k=='root')return kv.root;return getByPath(kv.p,k);}
function pushParams(i){if(KIND[i]!='drum')post(i,{y:'P',p:clone(S.kit.v[i].p)});}
function pushAllParams(){for(let i=4;i<NV;i++)pushParams(i);}
function setFx(path,v){const[a,b]=path.split('.');S.kit[a][b]=v;applyParams();}
// noms des boutons selon le mode (pour la future interface et les contrÃ´leurs)
function labels(i){const kv=S.kit.v[i];if(kv.type=='animal')return ALABELS[AMODES[kv.p.mode|0]];if(kv.type=='voix')return kv.p.lang>0?VLABELS.words:VLABELS.off;
 if(kv.type=='drum')return[['algo','mode','tune','decay'],['p1','p2','click','noise']];if(kv.type=='fm')return[['alg','op1.ratio','op2.ratio','op2.lvl'],['op3.lvl','op4.lvl','op4.fb','bright']];return[['eng','chord','det','uni'],['cut','res','evo','chorus']];}

/* ============================ SÃ‰QUENCEUR ============================ */
const trk=Array.from({length:NV},()=>({tick:0,next:0,lk:null})),master={tick:0,next:0,c0:0,cyc:0};let timer=null,playing=0;
const base16=()=>60/S.bpm/4;
const listeners=[];function emit(e){for(const f of listeners)try{f(e)}catch(x){}}
function stepTrack(i,T,r){const dur=base16()*DIVS[T.div]/MULS[T.mul],len=Math.max(1,T.len),k=r.tick%len;let pos;
 if(T.mode==0)pos=k;else if(T.mode==1)pos=len-1-k;else if(T.mode==2){const per=Math.max(1,2*len-2),q=r.tick%per;pos=q<len?q:per-q;}else pos=Math.floor(R()*len);
 const pass=Math.floor(r.tick/len);let t=r.next;if(r.tick%2==1)t+=S.pat.shuf*.5*dur;
 const st=T.s[pos];emit({t,type:'pos',v:i,pos});
 if(st.on&&!T.mute){const[N,Dd]=ODDS[st.odds];
  if(pass%Dd<N&&R()*100<PROBS[st.pr]){let vel=st.acc?1:.72;
   if(T.grv&&S.pat.grv>0){const g=S.pat.galgo==3?R():GROOVE[S.pat.galgo][pos%16];vel*=1-S.pat.grv*(1-g)*.8;}
   if(KIND[i]=='drum'){curLock[i]=st.lk;const dn=stepNote(i,S.kit.v[i],st.nt||0);for(let j=0;j<st.rat;j++)drumHit(i,t+j*dur/st.rat,vel*(j?.85:1),st.lk,dn);}
   else{const kv=S.kit.v[i],n=stepNote(i,kv,st.nt||0);
    // locks : valeurs envoyÃ©es au dÃ©but du pas, puis rÃ©tablies au pas suivant
    if(r.lk){for(const x in r.lk)post(i,{y:'p',k:x,v:getByPath(kv.p,x),t:t-.0005});r.lk=null;}
    if(st.lk){for(const x in st.lk)post(i,{y:'p',k:x,v:st.lk[x],t:t-.0004});r.lk=st.lk;}
    const gd=Math.max(.02,(st.gt||1)*dur*.92);
    for(let j=0;j<st.rat;j++){const tj=t+j*dur/st.rat;post(i,{y:'on',n,v:vel*(j?.85:1),t:tj});post(i,{y:'off',n,t:tj+(st.rat>1?dur/st.rat*.8:gd)});}
    emit({t,type:'on',v:i,n});}}}
 r.tick++;r.next+=dur;}
function onCycle(t){master.cyc++;const kv=S.kit.v[4];if(kv.p.lang>0&&kv.p.loop>0&&master.cyc%kv.p.loop==0)post(4,{y:'syl',i:0,t});}
function sched(hz){hz=hz==null?ctx.currentTime+.12:hz;
 while(master.next<hz){const cyc=16*Math.ceil(Math.max(...S.pat.t.map(x=>x.len))/16);
  if(master.tick>0&&master.tick%cyc==0)onCycle(master.next);if(master.tick%4==0)emit({t:master.next,type:'beat'});master.tick++;master.next+=base16();}
 S.pat.t.forEach((T,i)=>{const r=trk[i];let guard=0;while(r.next<hz&&guard++<4096)stepTrack(i,T,r);});
 lfoAdvance(ctx.currentTime);applyCont(ctx.currentTime);}
function begin(t0){trk.forEach(r=>{r.tick=0;r.next=t0;r.lk=null});master.tick=0;master.c0=0;master.cyc=0;master.next=t0;
 lfoAdvance(ctx.currentTime);if(S.kit.lfo.sync)lfoSt.ph=-(t0-lfoSt.t)*lfoHz();}
async function play(){await init();if(playing)stop();prime();begin(ctx.currentTime+.08);playing=1;timer=setInterval(()=>sched(),20);sched();}
function stop(){playing=0;clearInterval(timer);timer=null;allOff();curLock.fill(null);}
function resyncTrack(i){if(!playing)return;const T=S.pat.t[i],r=trk[i],k=DIVS[T.div]/MULS[T.mul],p=master.tick-master.c0;r.tick=Math.max(0,Math.ceil(p/k-1e-6));r.next=master.next+(r.tick*k-p)*base16();}
function setBpm(b){S.bpm=clamp(b,20,420);applyParams();}

/* ============================ TONALITÃ‰ ============================ */
// une note racine (0 = do â€¦ 11 = si) et une gamme ; Ã  la lecture, chaque note des pistes mÃ©lodiques est ramenÃ©e sur la gamme
const TONAL=[{n:'Majeur',s:'MAJ',i:[0,2,4,5,7,9,11]},{n:'Mineur',s:'MIN',i:[0,2,3,5,7,8,10]},{n:'Mineur harm.',s:'MIN H',i:[0,2,3,5,7,8,11]},{n:'Dorien',s:'DOR',i:[0,2,3,5,7,9,10]},
 {n:'Phrygien',s:'PHRY',i:[0,1,3,5,7,8,10]},{n:'Lydien',s:'LYD',i:[0,2,4,6,7,9,11]},{n:'Mixolydien',s:'MIXO',i:[0,2,4,5,7,9,10]},{n:'Penta maj.',s:'PENT+',i:[0,2,4,7,9]},{n:'Penta min.',s:'PENTâˆ’',i:[0,3,5,7,10]},
 {n:'Blues',s:'BLUES',i:[0,3,5,6,7,10]},{n:'Hijaz',s:'HIJAZ',i:[0,1,4,5,7,8,10]},{n:'Japonaise',s:'JAP',i:[0,1,5,7,8]},{n:'Par tons',s:'TONS',i:[0,2,4,6,8,10]},{n:'Chromatique',s:'CHROM',i:[0,1,2,3,4,5,6,7,8,9,10,11]}];
const NOTES_FR=['DO','DOâ™¯','RÃ‰','MIâ™­','MI','FA','FAâ™¯','SOL','LAâ™­','LA','SIâ™­','SI'];
const TON=()=>{const p=S.pat;if(!p.ton)p.ton={on:0,root:0,sc:0,drums:1};return p.ton;};
// note la plus proche dans la gamme (Ã  Ã©galitÃ© : la plus grave)
function snapAbs(n){const T=TON();if(!T.on)return n;const sc=(TONAL[T.sc]||TONAL[0]).i,r=T.root|0,rel=n-r,o=Math.floor(rel/12),pc=rel-o*12;
 let best=0,bd=99;for(const d of sc.concat([12]))for(const x of[d,d-12]){const dd=Math.abs(pc-x);if(dd<bd){bd=dd;best=x;}}return r+o*12+best;}
const inKey=n=>{const T=TON();if(!T.on)return true;const sc=(TONAL[T.sc]||TONAL[0]).i,pc=((n-(T.root|0))%12+12)%12;return sc.includes(pc);};
// hauteur de base d'une piste de batterie (note MIDI, avec dÃ©cimales)
function drumNote(i){const kv=S.kit.v[i],A=ALG[kv.algo],[lo,hi]=A.rg||[200,2000],f=lo*Math.pow(hi/lo,kv.p.tune);return 69+12*Math.log2(f/440);}
// accorde les batteries : leur hauteur de base passe sur la note de la gamme la plus proche (Ã  la demande, annulable)
function tuneDrums(){if(!TON().on)return;for(let i=0;i<NV;i++){const kv=S.kit.v[i];if(kv.type!='drum'||ALG[kv.algo].mul)continue;
 const A=ALG[kv.algo],[lo,hi]=A.rg||[200,2000],m=snapAbs(Math.round(drumNote(i))),f=440*Math.pow(2,(m-69)/12);kv.p.tune=clamp(Math.log(f/lo)/Math.log(hi/lo));}applyParams();}
function setTonal(o){const T=TON();Object.assign(T,o||{});T.root=((T.root|0)%12+12)%12;T.sc=clamp(T.sc|0,0,TONAL.length-1);if(T.on&&T.drums&&o&&('root' in o||'sc' in o||'on' in o||'drums' in o))tuneDrums();emit({type:'ton'});return T;}
// note jouÃ©e par un pas : piste mÃ©lodique â†’ gamme ; batterie â†’ dÃ©calage ramenÃ© sur la gamme Ã  partir de sa hauteur de base
function stepNote(i,kv,nt){if(!TON().on)return KIND[i]=='drum'?nt:kv.root+nt;
 if(KIND[i]=='drum'){if(!nt)return 0;const b=Math.round(drumNote(i));return snapAbs(b+nt)-b;}return snapAbs(kv.root+nt);}

/* ============================ ALÃ‰ATOIRE ============================ */
const SCALES=[[0,3,5,7,10],[0,2,3,5,7,8,10],[0,2,4,7,9],[0,2,3,7,8]];
function applyRanges(i,r,keepBase,w){const kv=S.kit.v[i];const p=keepBase?kv.p:Object.assign(DEFS[kv.type](),{});
 for(const k in r){const x=STY.wval(r[k],k,w);if(k=='root'){kv.root=x;continue;}setByPath(p,k,x);}kv.p=p;}
function styles(i){const t=KIND[i];const m=t=='drum'?STY.DRUM:t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY;
 const o=Object.keys(m).map(k=>({id:k,n:m[k].n}));return t=='drum'?{styles:o,caracteres:Object.keys(STY.CHAR).map(k=>({id:k,n:STY.CHAR[k].n}))}:{styles:o};}
// style : clÃ© du style (vide = un style au hasard) Â· w : Ã©largissement des plages (1 = le style tel quel, 2+ = trÃ¨s variÃ© mais reconnaissable)
function randStyle(i,style,ch,w){const kv=S.kit.v[i],t=kv.type;w=w||1.35;
 if(t=='drum'){STY.genDrum(kv,style,ch,ALG,w);applyParams();emit({type:'kit',v:i});return kv;}
 const M=t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY;if(!M[style])style=pick(Object.keys(M));
 if(t=='voix'){const s=STY.VSTY[style];applyRanges(i,s.r,false,w);
  if(kv.p.lang>0&&kv.p.lyric==0){const W=STY.WORDS[kv.p.lang];kv.p.text=Array.from({length:2+R()*3|0},()=>pick(W)).join(' ');}}
 else if(t=='animal'){const s=STY.ASTY[style],name=pick(s.pre);presetAnimal(i,name,true);
  const p=kv.p,j=(s.j||.25)*w;for(const k of['press','chaos','sweep','cap','touch','couple','q','detune','buzz','drift','dopplr','mouth','rough','air'])if(typeof p[k]=='number')p[k]=k=='sweep'||k=='hyst'?clamp(p[k]+(R()*2-1)*j*.4,-1,1):clamp(p[k]+(R()*2-1)*j*.3);
  p.rate*=Math.pow(2,(R()*2-1)*j);p.size=Math.round(p.size+(R()*2-1)*j*8);if(p.mode==0)p.fm=clamp(p.fm+(R()*2-1)*j*10,0,100);kv.style=style;}
 else if(t=='nappe'){const s=STY.NSTY[style];applyRanges(i,s.r,false,w);if(w>1.6){kv.p.chord=R()*15|0;kv.p.inv=R()*3|0;if(R()<.4)kv.p.spread=R();}}
 else{const s=STY.FSTY[style];const o=s.f();kv.p=Object.assign(DEFS.fm(),o);kv.p.ops=o.ops;if(s.root)kv.root=s.root;
  if(w>1.1){const f=w-1;for(const q of kv.p.ops){q.lvl=clamp(q.lvl*rr(1-.45*f,1+.45*f));q.d=Math.max(.01,q.d*Math.pow(2,(R()*2-1)*f*1.2));q.r=Math.max(.01,q.r*Math.pow(2,(R()*2-1)*f));q.det=clamp((q.det||0)+(R()*2-1)*6*f,-20,20);
   if(R()<.25*f)q.ratio=pick([.5,1,2,3,4,5,7,1.41,2.76,3.5]);if(R()<.2*f)q.fb=clamp((q.fb||0)+R()*.5);}kv.p.ops[0].lvl=Math.max(.6,kv.p.ops[0].lvl);kv.p.bright=clamp(rr(.7,1.4),.5,1.5);}}
 kv.style=style||'';pushParams(i);emit({type:'kit',v:i});return kv;}
function randFull(i,style,ch){const kv=S.kit.v[i],t=kv.type;
 if(t=='drum'){const fam=ALG[kv.algo].fam,st=style||(STY.DRUM[kv.style]?kv.style:STY.DRUM[fam]?fam:'');
  if(st)return randStyle(i,st,ch||(R()<.45?pick(Object.keys(STY.CHAR)):''),2.3);return randStyle(i,null,ch);}
 const M=t=='voix'?STY.VSTY:t=='animal'?STY.ASTY:t=='nappe'?STY.NSTY:STY.FSTY,st=style||(M[kv.style]?kv.style:'');
 if(st)return randStyle(i,st,null,2.3);
 const p=DEFS[t]();const u=(a,b)=>rr(a,b);
 if(t=='voix')Object.assign(p,{vowel:R(),vowel2:R(),talk:R(),shift:u(-1,1),buzz:R(),breath:R()*.8,reso:R(),rand:R(),lang:R()<.4?1+(R()*3|0):0,lyric:R()<.3?1+(R()*8|0):0,artic:R(),cons:R(),vmode:R()*4|0,uniN:2+(R()*4|0),uniDet:u(4,25),glide:R()<.4?u(0,.2):0,atk:u(.005,.3),rel:u(.1,1)});
 else if(t=='animal')Object.assign(p,{mode:R()*5|0,press:u(.4,1),chaos:R()*.6,size:Math.round(u(-12,12)),sweep:u(-1,1),rate:.05*Math.pow(800,R()),group:R()*14|0,temp:u(10,35),touch:R()*.5,couple:R()*.6,cap:R(),hyst:u(-1,1),fm:u(0,50),cgroup:R()<.4?R():0,click:R(),q:R(),detune:R()*.6,buzz:R(),drift:R(),dopplr:R(),mouth:R(),rough:R(),air:R()*.7});
 else if(t=='nappe')Object.assign(p,{eng:R()*4|0,chord:R()*15|0,inv:R()*3|0,spread:R()<.3?R():0,uni:1+(R()*8|0),det:u(0,35),width:R(),sub:R()<.4?R()*.6:0,mid:R()*.5,tex:R(),evo:R(),evoAmt:R(),fbreath:R()*.7,chorus:R()*.7,atk:u(.01,1.5),rel:u(.2,2.5),cut:200*Math.pow(70,R()),res:R()*.6,envAmt:u(-.3,.6),ftype:R()<.75?0:pick([1,2,5,6])});
 else{Object.assign(p,{alg:R()*8|0,bright:u(.5,1.5),ks:R()*.6});p.ops=p.ops.map(o=>op({ratio:pick([.5,1,1,2,3,4,5,7,1.41,2.76]),det:u(-10,10),lvl:u(.1,.9),a:R()<.8?.001:u(.01,.5),d:u(.05,2),s:R()*.8,r:u(.05,1),fb:R()<.4?R()*.7:0,vel:R()*.8,wave:R()<.7?0:R()*4|0}));p.ops[0].lvl=u(.7,1);}
 kv.p=p;kv.style='';pushParams(i);emit({type:'kit',v:i});return kv;}
function randKit(group,style,ch){const lo=group==1?4:0,hi=group==1?8:group==0?4:8;for(let i=lo;i<hi;i++)style?randStyle(i,style,ch):randFull(i);}
// motif alÃ©atoire : chaque tirage choisit un caractÃ¨re (grille, euclidien, Ã©pars, dense, cassÃ©) et une densitÃ© trÃ¨s variable,
// pour que deux tirages ne se ressemblent pas ; les notes viennent de la gamme choisie (ou d'une gamme au hasard)
const FEEL=['grille','grille','euclide','epars','dense','casse'];
function euclid(k,n,rot){const a=[];for(let j=0;j<n;j++)a.push((Math.floor((j+1)*k/n)-Math.floor(j*k/n))?1:0);return a.map((_,j)=>a[((j+rot)%n+n)%n]);}
function tonalScale(){const T=TON();return T.on?(TONAL[T.sc]||TONAL[0]).i.slice():null;}
function genTrack(v,sc,dens,feel,genre){const T=S.pat.t[v];sc=sc||tonalScale()||pick(SCALES);dens=dens==null?rr(.4,1.6):dens;feel=feel||pick(FEEL);genre=genre||pick(GENRES);
 T.s=Array.from({length:64},newStep);const len=T.len,nt=k=>sc[((k%sc.length)+sc.length)%sc.length]+12*Math.floor(k/sc.length);
 const E=feel=='euclide'?euclid(Math.max(1,Math.round(len*rr(.12,v==3?.75:.5))),len,R()*len|0):null;
 const mot=Array.from({length:4},()=>R()*sc.length*1.6|0);// petite cellule mÃ©lodique rÃ©pÃ©tÃ©e et variÃ©e
 const D=feel=='epars'?dens*.45:feel=='dense'?dens*1.7:feel=='casse'?dens*1.1:dens;
 for(let j=0;j<len;j++){const q=j%16,beat=q%4==0,e8=q%2==0,st=T.s[j];let p=0;
  if(E)p=E[j]?1:0;
  else switch(v){
   case 0:p=genre=='quatre'?(beat?1:q==14?.25:.06):genre=='casse'?([0,10].includes(q)?1:[3,6,11,14].includes(q)?.35:.06):genre=='lent'?(q==0?1:q==11?.6:.05):(q==0?1:beat?.5:e8?.2:.12);break;
   case 1:p=beat?.12:e8?.22:.18;break;
   case 2:p=genre=='lent'?(q==8?1:.05):(q==4||q==12)?.95:(q==14||q==7||q==9||q==15)?.25:.06;break;
   case 3:p=genre=='lent'?(e8?.6:.25):e8?.85:.5;break;
   case 4:p=beat?.25:.12;break;case 5:p=beat?.55:e8?.38:.28;break;case 6:p=beat?.1:.06;break;
   case 7:p=q==0?(j%32==0?1:.6):q==8?.18:0;break;}
  if(feel=='casse'&&R()<.25)p=1-p;
  if(R()>=Math.min(1,p*(E?1:D)))continue;st.on=1;
  if(v==0)st.acc=q==0&&R()<.6?1:0;
  else if(v==2){st.acc=(q==4||q==12)?1:0;st.pr=(q==4||q==12)?0:(R()<.5?2:0);st.rat=R()<.1?2:1;}
  else if(v==3){st.acc=q%4==2&&R()<.6?1:0;st.rat=R()<.12?pick([2,3,4]):1;st.pr=!e8&&R()<.35?pick([1,2]):0;}
  else if(v==1){st.nt=pick([0,0,3,5,7,-5,12]);st.rat=R()<.08?2:1;}
  else if(v==4){st.nt=nt(R()<.6?mot[j%4]:R()*sc.length*1.5|0);st.pr=R()<.3?2:0;st.gt=pick([1,1,2,3]);}
  else if(v==5){st.nt=nt(R()<.55?mot[(j>>1)%4]:R()*sc.length*1.3|0)+(R()<.15?-12:R()<.12?12:0);st.acc=beat&&R()<.5?1:0;st.gt=pick([.5,.8,1,2]);}
  else if(v==6){st.pr=R()<.5?2:0;st.gt=pick([1,2,4]);st.nt=R()<.4?nt(R()*sc.length|0):0;}
  else if(v==7){st.nt=pick([0,0,sc[2]||5,sc[3]||7,-(12-(sc[sc.length-1]||10))]);st.gt=q==0?pick([7.5,15.5]):3.5;}}
 if(!T.s.slice(0,len).some(x=>x.on)){const j=v==2&&len>4?4:v==6||v==4?(len>8?8:0):0;T.s[j].on=1;}}
const GENRES=['droit','quatre','casse','lent'];
const POLY=[16,16,16,12,8,6,5,7,10,32,24];
function genAll(poly,grp){const sc=tonalScale()||pick(SCALES),d=rr(.45,1.5),ge=pick(GENRES),fe=R()<.3?'euclide':null;for(let v=0;v<NV;v++){if(grp!=null&&Math.floor(v/4)!=grp)continue;const T=S.pat.t[v];if(poly)T.len=v==0?16:pick(POLY);genTrack(v,sc,d*rr(.65,1.4),fe||(R()<.6?'grille':pick(FEEL)),ge);T.mute=0;}if(poly)for(let i=0;i<NV;i++)resyncTrack(i);}
function doubleSeq(){for(let v=0;v<NV;v++){const T=S.pat.t[v],L=T.len;if(L>=64)continue;const nl=Math.min(64,L*2);for(let j=L;j<nl;j++)T.s[j]=clone(T.s[j-L]);T.len=nl;}for(let i=0;i<NV;i++)resyncTrack(i);}
function clearAll(){for(let v=0;v<NV;v++)S.pat.t[v].s=Array.from({length:64},newStep);}

/* ============================ PRESETS ============================ */
function presetAnimal(i,name,noPush){const kv=S.kit.v[i],pr=STY.APRE[name];if(!pr||kv.type!='animal')return false;const p=DEFS.animal();for(const k in pr){if(k=='root')kv.root=pr.root;else p[k]=pr[k];}kv.p=p;kv.preset=name;if(!noPush)pushParams(i);return true;}
function presetVoix(i,name){const kv=S.kit.v[i],pr=STY.VPRE[name];if(!pr||kv.type!='voix')return false;kv.p=Object.assign(DEFS.voix(),pr);kv.preset=name;pushParams(i);return true;}
function presets(kind){return kind=='animal'?Object.keys(STY.APRE):kind=='voix'?Object.keys(STY.VPRE):[];}

/* ============================ MIDI ============================ */
const midi={acc:null,status:'MIDI inactif',inputs:[],log:null,learn:null,
 async enable(){if(!navigator.requestMIDIAccess){midi.status='Web MIDI indisponible ici (Chrome, Edge, Opera : oui Â· Safari, iPad, iPhone : non)';return false;}
  try{midi.acc=await navigator.requestMIDIAccess({sysex:false});}catch(e){midi.status='AccÃ¨s MIDI refusÃ© ('+(e&&e.name||e)+')';return false;}
  midi.acc.onstatechange=midi.bind;midi.bind();midi.status='MIDI actif';return true;},
 bind(){if(!midi.acc)return;midi.inputs=[];midi.acc.inputs.forEach(inp=>{inp.onmidimessage=e=>midi.on(e.data,inp.name);midi.inputs.push(inp.name);});if(midi.log)midi.log('EntrÃ©es : '+(midi.inputs.join(', ')||'aucune'));},
 // routage : canal 10 = batterie GM ; mode 0 (Omni) â†’ piste cible ; mode 1 â†’ canal n = piste n
 route(ch,note){const M=S.midi;if(ch==M.drumCh&&NOTEMAP[note]!=null)return{i:NOTEMAP[note],gm:1};if(M.mode==1&&ch>=1&&ch<=NV)return{i:ch-1};return{i:M.target};},
 on(d,src){const st=d[0]&0xF0,ch=(d[0]&15)+1;if(midi.log)midi.log(`${src} Â· ch${ch} Â· ${[...d].map(x=>x.toString(16).padStart(2,'0')).join(' ')}`);
  if(!ctx)return;if(ctx.state!='running')ctx.resume();
  if(st==0x90&&d[2]>0){const r=midi.route(ch,d[1]),vel=Math.pow(d[2]/127,S.midi.vcurve);
   if(r.gm){if(KIND[r.i]=='drum')drumHit(r.i,ctx.currentTime,vel,null,0);else noteOn(r.i,S.kit.v[r.i].root,vel);}else noteOn(r.i,d[1],vel);return;}
  if(st==0x80||(st==0x90&&d[2]==0)){const r=midi.route(ch,d[1]);if(!r.gm)noteOff(r.i,d[1]);else if(KIND[r.i]!='drum')noteOff(r.i,S.kit.v[r.i].root);return;}
  const r=midi.route(ch,-1),i=r.i,kv=S.kit.v[i];
  if(st==0xE0){const v=((d[2]<<7)|d[1])/8192-1;post(i,{y:'pb',v:v*S.midi.pbr});return;}
  if(st==0xB0){const c=d[1],x=d[2]/127;
   if(midi.learn){midi.learn(c,x);return;}
   if(c==1)post(i,{y:'mw',v:x});else if(c==64)post(i,{y:'sus',v:x>=.5?1:0});
   else if(c==7){if(kv.type=='drum')setParam(i,'level',x);else setParam(i,'mix.level',x);}
   else if(c==74){if(kv.type=='drum')setParam(i,'cutoff',x);else setParam(i,'cut',20*Math.pow(1000,x));}
   else if(c==71){if(kv.type!='drum')setParam(i,'res',x*.95);}
   else if(c==120||c==123)allOff();}}};

function wav(buf){const ch=buf.numberOfChannels,n=buf.length,sr=buf.sampleRate,b=new ArrayBuffer(44+n*ch*2),v=new DataView(b);let o=0;
 const w=s=>{for(let i=0;i<s.length;i++)v.setUint8(o++,s.charCodeAt(i));},u32=x=>{v.setUint32(o,x,true);o+=4;},u16=x=>{v.setUint16(o,x,true);o+=2;};
 w('RIFF');u32(36+n*ch*2);w('WAVE');w('fmt ');u32(16);u16(1);u16(ch);u32(sr);u32(sr*ch*2);u16(ch*2);u16(16);w('data');u32(n*ch*2);
 const D=[...Array(ch)].map((_,k)=>buf.getChannelData(k));for(let i=0;i<n;i++)for(let k=0;k<ch;k++){const x=Math.max(-1,Math.min(1,D[k][i]));v.setInt16(o,x<0?x*32768:x*32767,true);o+=2;}
 return new Blob([b],{type:'audio/wav'});}
function stats(buf){let pk=0,s2=0,nan=0,n=0;for(let k=0;k<buf.numberOfChannels;k++){const d=buf.getChannelData(k);for(let i=0;i<d.length;i++){const x=d[i];if(x!==x){nan++;continue;}const a=Math.abs(x);if(a>pk)pk=a;s2+=x*x;n++;}}
 return{peak:+pk.toFixed(3),rmsDb:+(10*Math.log10(s2/Math.max(1,n)+1e-12)).toFixed(1),nan};}

/* ============================ SAUVEGARDE ============================ */
const KEY='tambour5.v1';
function toJSON(){return JSON.stringify({format:'tambour5',version:1,bpm:S.bpm,quant:S.quant,kit:S.kit,pat:S.pat,midi:S.midi});}
function load(str){const j=typeof str=='string'?JSON.parse(str):str;if(!j||!j.kit||!j.pat)throw new Error('Fichier invalide');S.bpm=j.bpm||120;S.quant=j.quant||0;S.kit=j.kit;S.pat=j.pat;if(j.midi)S.midi=Object.assign(S.midi,j.midi);pushAllParams();applyParams();commit();}
function save(){try{localStorage.setItem(KEY,toJSON());return true;}catch(e){return false;}}
function restoreLocal(){try{const s=localStorage.getItem(KEY);if(s){load(s);return true;}}catch(e){}return false;}

if(typeof self!=='undefined')self.T5={S,KIND,NV,clone,clamp,ALG,DPN,R,DSP,effP,emit,lfoSt,lfoHz,lfoAdvance,lfoVal,curLock,getByPath,setParam,begin,sched,trk,master,
 get ctx(){return ctx},set ctx(v){ctx=v},get playing(){return playing},set playing(v){playing=v}};
commit();
return{get S(){return S},get ctx(){return ctx},get playing(){return playing},NAMES,KIND,ALGOS:ALG,FTYPES,GROUPS,AMODES,CHORDS_N:['Unisson','Octave','Quinte','Majeur','Mineur','Sus2','Sus4','7','Maj7','m7','9','m9','add9','Quartes','Quinte+oct'],
 init,play,stop,setBpm,noteOn,noteOff,allOff,hit:(i,vel=1,nt=0,t)=>{if(ctx)drumHit(i,t==null?ctx.currentTime:t,vel,null,nt);},
 setParam,getParam,setFx,labels,styles,on:f=>listeners.push(f),
 random:{style:(i,s,c)=>act(()=>randStyle(i,s,c)),full:(i,s,c)=>act(()=>randFull(i,s,c)),kit:(g,s,c)=>act(()=>randKit(g,s,c)),pattern:(i)=>act(()=>genTrack(i)),all:(poly,g)=>act(()=>genAll(poly,g))},
 preset:{animal:(i,n)=>act(()=>presetAnimal(i,n)),voix:(i,n)=>act(()=>presetVoix(i,n)),list:presets},
 seq:{double:()=>act(doubleSeq),clear:()=>act(clearAll),resync:resyncTrack,newStep,demo:()=>act(()=>{S.pat=demoPat();})},
 tonal:{SCALES:TONAL,NOTES:NOTES_FR,get:()=>TON(),set:o=>act(()=>setTonal(o)),snap:snapAbs,inKey,tuneDrums:()=>act(tuneDrums),stepNote:(i,nt)=>stepNote(i,S.kit.v[i],nt)},
 latency:{get:latPref,set:setLatPref},
 undo,redo,commit,save,load,toJSON,restoreLocal,midi,render,wav,stats,meter,scope,level,ctl,defaults:{kit:defKit,pat:demoPat},DSP};})();
if(typeof self!=='undefined')self.TB=TB;


