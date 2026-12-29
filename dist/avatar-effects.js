'use strict';
// Browser-local graphic portrait treatments. TensorFlow.js computes the pixel
// representation, smoothing and edges; these presets are deterministic, not learned.
let avatarRuntime;
async function ensureAvatarRuntime(report=()=>{}){
 if(avatarRuntime)return avatarRuntime;
 avatarRuntime=(async()=>{
  const add=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>reject(Error('Could not load local image engine'));document.head.appendChild(s)});
  if(!window.tf){report('Loading local image engine…');await add('./vendor/tf-4.22.0.min.js')}
  if(!tf.wasm)await add('./vendor/tf-backend-wasm.min.js');
  if(tf.getBackend()!=='wasm'){tf.wasm.setWasmPaths('./vendor/');if(!await tf.setBackend('wasm'))throw Error('Could not start local image engine')}
  await tf.ready();return tf;
 })().catch(e=>{avatarRuntime=null;throw e});return avatarRuntime
}
const avatarCanvas=(w,h=w)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const cap=(v,min=0,max=255)=>Math.max(min,Math.min(max,v));
const mix=(a,b,t)=>a+(b-a)*t;
const rgb=(r,g,b)=>[r,g,b];
const paletteAt=(v,stops)=>{const p=cap(v,0,1)*(stops.length-1),i=Math.floor(p),t=p-i;return stops[i].map((a,c)=>mix(a,stops[Math.min(i+1,stops.length-1)][c],t))};
function luminance(r,g,b){return r*.2126+g*.7152+b*.0722}
function cropTo(canvas,img){const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,s=Math.max(canvas.width/w,canvas.height/h);const c=canvas.getContext('2d',{willReadFrequently:true});c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.imageSmoothingQuality='high';c.drawImage(img,(canvas.width-w*s)/2,(canvas.height-h*s)/2,w*s,h*s)}
function connectedLight(data,n){
 const mark=new Uint8Array(n*n),queue=new Uint32Array(n*n);let h=0,t=0;const add=i=>{if(i<0||i>=mark.length||mark[i])return;let k=i*4,min=Math.min(data[k],data[k+1],data[k+2]),max=Math.max(data[k],data[k+1],data[k+2]);if(min<238||max-min>18)return;mark[i]=1;queue[t++]=i};
 for(let i=0;i<n;i++){add(i);add(n*(n-1)+i);add(i*n);add(i*n+n-1)}while(h<t){const i=queue[h++];if(i%n>0)add(i-1);if(i%n<n-1)add(i+1);add(i-n);add(i+n)}return t>n*n*.06?mark:null;
}
function outputImage(c,data){c.getContext('2d').putImageData(data,0,0);return c}
async function makeGraphicAvatar(source,id,strength=1,report=()=>{}){
 await ensureAvatarRuntime(report);
 const n=id==='pixel'?80:512, input=avatarCanvas(n);cropTo(input,source);const ctx=input.getContext('2d',{willReadFrequently:true}),raw=ctx.getImageData(0,0,n,n),d=raw.data;const bg=connectedLight(d,n);
 report('Creating your avatar…');
 // Compute local contrast, blurred colors and edge strengths directly from image tensors.
 const [soft,edges]=tf.tidy(()=>{
  const img=tf.browser.fromPixels(input).toFloat().div(255).expandDims();
  const blur=tf.avgPool(img,3,1,'same').squeeze([0]);
  const lum=img.mul(tf.tensor1d([.2126,.7152,.0722])).sum(3).expandDims(3);
  const gx=tf.conv2d(lum,tf.tensor4d([-1,0,1,-2,0,2,-1,0,1],[3,3,1,1]),1,'same');
  const gy=tf.conv2d(lum,tf.tensor4d([-1,-2,-1,0,0,0,1,2,1],[3,3,1,1]),1,'same');
  return [blur,tf.sqrt(gx.square().add(gy.square())).squeeze()];
 });
 try{
  const colors=await soft.data(),edge=await edges.data(), out=ctx.createImageData(n,n),o=out.data;
  const p={
   print:[[20,22,40],[58,28,76],[125,43,93],[232,72,107],[255,192,109],[255,240,191]],
   neon:[[12,16,38],[38,37,98],[66,42,174],[184,51,166],[255,131,111],[255,229,180]],
   ink:[[21,23,34],[58,72,99],[120,151,171],[197,213,217],[245,241,224]]
  };
  for(let i=0;i<n*n;i++){
   const k=i*4,x=i%n,y=Math.floor(i/n),j=i*3;
   const sm=id==='pixel'?.04:.68,r=mix(d[k],colors[j]*255,sm),g=mix(d[k+1],colors[j+1]*255,sm),b=mix(d[k+2],colors[j+2]*255,sm);
   let l=luminance(r,g,b)/255,e=(x<2||x>=n-2||y<2||y>=n-2)?0:edge[i],v;
   if(id==='comic'){
    const t=cap((l-.1)*1.24,0,1),q=Math.round(t*9)/9, sat=1.28;
    const lum0=l*255;v=[r,g,b].map(c=>cap((c-lum0)*sat+q*225+13));
    const outlines=cap((e-.18)*1.9,0,.82);v=v.map((c,k)=>mix(c,[24,24,39][k],outlines));
    // Print halftone in shadows and midtones, not across highlights.
    const dx=(x%8)-4,dy=(y%8)-4,rad=cap((.62-t)*4.6,.0,2.8);
    if(dx*dx+dy*dy<rad*rad)v=v.map(c=>c*.74);
    if(bg?.[i]){const dx=(x-n*.56)/n,dy=(y-n*.43)/n;const halo=dx*dx+dy*dy<.235;v=halo?[253,215,105]:[242,116,91];if((x%10-5)**2+(y%10-5)**2<1.6)v=v.map(c=>c*.9)}
   }else if(id==='pixel'){
    // Deliberate big crisp pixels and limited palette; keep source color identity.
    const lc=cap(l*1.14-.045,0,1),s=1.2;
    v=[r,g,b].map(c=>cap(Math.round(cap((c-l*255)*s+lc*255)/32)*32));
    if(bg?.[i]){let dx=(x-n*.5)/n,dy=(y-n*.48)/n;v=dx*dx+dy*dy<.21?[112,202,188]:[49,89,119]}
   }else{
    let t=cap((l-.075)*1.19,0,1);
    if(id==='print'){
     const step=Math.round(t*5)/5;v=paletteAt(step,p.print);const h=(x+y)%9;if(h===0&&t<.6)v=v.map(c=>mix(c,22,.25));if(bg?.[i])v=[255,232,177];
    }else if(id==='neon'){
      v=paletteAt(t,p.neon);const outline=cap((e-.27)*1.3,0,.6);v=v.map((c,k)=>mix(c,[38,236,221][k],outline));if(bg?.[i]){let dx=(x-n*.5)/n,dy=(y-n*.46)/n;v=paletteAt(cap(.33-Math.sqrt(dx*dx+dy*dy)*.45,0,1),p.neon)}
    }else{v=paletteAt(t,p.ink);let outline=cap((e-.1)*2,0,.82);v=v.map((c,k)=>mix(c,p.ink[0][k],outline));if(bg?.[i])v=p.ink.at(-1)}
   }
   const amount=strength;
   for(let c=0;c<3;c++)o[k+c]=cap(mix(d[k+c],v[c],amount));o[k+3]=255;
  }
  outputImage(input,out);const final=avatarCanvas(1024),gx=final.getContext('2d');gx.imageSmoothingEnabled=id!=='pixel';gx.imageSmoothingQuality='high';gx.drawImage(input,0,0,1024,1024);return final;
 }finally{soft.dispose();edges.dispose()}
}
window.makeGraphicAvatar=makeGraphicAvatar;
