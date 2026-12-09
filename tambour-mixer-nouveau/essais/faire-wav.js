const fs=require('fs');
const path=require('path');
const sr=44100, notes=[440,523.251,659.255], dur=1.0;
const n=Math.floor(sr*dur*notes.length);
const b=Buffer.alloc(44+n*2);
b.write('RIFF',0); b.writeUInt32LE(36+n*2,4); b.write('WAVE',8); b.write('fmt ',12); b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22); b.writeUInt32LE(sr,24); b.writeUInt32LE(sr*2,28); b.writeUInt16LE(2,32); b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(n*2,40);
for(let i=0;i<n;i++){const k=Math.floor(i/(sr*dur)), t=(i%(sr*dur))/sr; const env=Math.min(1,t*20)*Math.min(1,(dur-t)*10); const v=Math.sin(2*Math.PI*notes[k]*t)*0.55*env; b.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(v*32767))),44+i*2);}
fs.writeFileSync(path.join(__dirname,'melodie.wav'),b);
console.log('wav', b.length);
