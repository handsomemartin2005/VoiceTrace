'use strict';
// node pitch_period_test.js. Deterministic oscillators plus power-scaled
// white noise. The reference is the generating F0, not a second estimator.
const assert = require('node:assert/strict');
const {extract} = require('./dsp.js');
const sr = 16000, seconds = 1.6, tau = 2 * Math.PI;
const keys = [40,43,45,48,52,57,60,64,69,72,76,81,84];
const ordinary = [1,.62,.36,.21,.12];
function make(hz, coeffs, gain, depth = 0, snr = null) {
  const F = t => hz * 2 ** (depth * Math.sin(tau * 5.5 * t) / 1200);
  const tone = new Float32Array(sr * seconds), noise = new Float32Array(tone.length);
  let seed = Math.round(hz * 1024) + 7589, phi = 0, tt = 0, nn = 0;
  for (let i=0; i<tone.length; i++) {
    const env = Math.min(1, i/480, (tone.length-1-i)/480);
    let y = 0;
    for (let k=0; k<coeffs.length; k++) y += coeffs[k] * Math.sin((k+1)*phi + k*.31);
    phi += tau * F((i+.5)/sr)/sr;
    tone[i] = gain * env * y;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    noise[i] = seed/4294967296 - .5;
    tt += tone[i]**2;
    nn += noise[i]**2;
  }
  const scale = snr === null ? 0 : Math.sqrt(tt / nn) * 10 ** (-snr/20);
  for (let i=0; i<tone.length; i++) {
    tone[i] += scale*noise[i];
    assert(Math.abs(tone[i]) < 1, 'clipped fixture');
  }
  return {pcm:tone, F, noise};
}

const cents = (x,y) => Math.abs(1200*Math.log2(x/y));
const central = frames => frames.slice(20,140);
const tones = keys.map(k => 440 * 2**((k-69)/12));
const voiced = f => f.f > 50 && f.f <= 1650 && f.db > -70 && f.conf >= .53;
function checkGrid(snr, depth = 0) {
  const err=[];
  let count=0, fixed=0;
  for (const hz of tones) {
    const {pcm,F}=make(hz,ordinary,.14,depth,snr);
    const frames=central(extract(pcm,sr,'dry'));
    assert.equal(frames.length,120);
    for (const v of frames) {
      if (!voiced(v)) continue;
      count++;
      err.push(cents(v.f,F(v.t)));
      if (!v.correctedFrom) continue;
      fixed++;
      if (depth) continue;
      assert(v.conf <= .92 && v.hnr > 0);
      assert(Math.abs(v.h12 - 20*Math.log10(1/.62)) < 3);
      assert(Math.abs(v.h3Peak - 20*Math.log10(.36)) < 4);
      assert(v.upperCount >= 1 && Number.isFinite(v.upperDb));
    }
  }
  err.sort((a,b)=>a-b);
  const outside=err.filter(x=>x>50).length;
  const octave=err.filter(x=>Math.abs(x-1200)<=50).length;
  const p95=err[Math.ceil(.95*err.length)-1];
  console.log({snr,depth,count,outside,octave,fixed,p95});
  assert.equal(count,120*tones.length,'no improvement by dropping frames');
  return {outside,octave,p95};
}
const clean=checkGrid(20), noisy=checkGrid(6), vibrato=checkGrid(6,40);
assert.equal(clean.outside,0);
assert(noisy.p95 < 50 && noisy.octave < 65);
assert(vibrato.outside < 125);

// Genuine downward changes. Include a weak fundamental under a dominant H2.
// Inspect stable portions of the sustained notes, not the boundary windows.
function drop(c,base,ratio,snr) {
  const n=sr*seconds;
  const buf=new Float32Array(n),noise=new Float32Array(n);
  const f0=t=>t>=.44&&t<1.14 ? base/ratio : base;
  let phase=0,total=0,noiseT=0,seed=93+ratio;
  for(let i=0;i<n;i++){
    buf[i]=.13*c.reduce((a,w,j)=>a+w*Math.sin(phase*(j+1)+.18*j),0);
    phase+=tau*f0(i/sr)/sr;
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    noise[i]=seed/4294967296-.5;total+=buf[i]**2;noiseT+=noise[i]**2;
  }
  const mul=snr==null?0:Math.sqrt(total/noiseT)*10**(-snr/20);
  for(let i=0;i<n;i++)buf[i]+=mul*noise[i];
  return {pcm:buf,F:f0};
}
for (const ratio of [2,3,4,5,6]) {
  for (const [weights,snr] of [[ordinary,6],[[.07,1,.06,.52,.051,.31],3]]) {
    const {pcm,F}=drop(weights,531,ratio,snr);
    const result=extract(pcm,sr,'dry');
    for (const v of result) {
      if (v.t<.06 || v.t>=1.54 || Math.abs(v.t-.44)<.05 || Math.abs(v.t-1.14)<.05) continue;
      if (v.correctedFrom && v.correctedFrom < v.f) {
        assert(cents(v.f,F(v.t))<=50,'promoted a real low note or a strong overtone');
      }
    }
  }
}
// Quiet material below the final level gate has no usable period.
const loud=make(220,ordinary,.14,0,20).pcm;
const faint=make(440,ordinary,.00006,0,6).pcm;
const joined=new Float32Array(loud.length+faint.length);
joined.set(loud); joined.set(faint,loud.length);
assert(!extract(joined,sr,'dry').slice(180,300).some(v=>v.f || v.correctedFrom));

const {pcm, noise}=make(220,ordinary,.14,0,6);
for (const clip of [noise,new Float32Array(noise.length)]) {
  assert(!extract(clip,sr,'dry').some(v=>v.f || v.correctedFrom));
}
assert(!extract(pcm,sr,'mix').some(v=>v.correctedFrom && v.correctedFrom<v.f));
console.log('PASS noisy periods, genuine changes, weak fundamental, silence, noise and mixed audio');
