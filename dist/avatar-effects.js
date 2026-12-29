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
function luminance(r,g,b){return r*.2126+g*.7152+b*.0722}
function cropTo(canvas,img,nearest=false){const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,s=Math.max(canvas.width/w,canvas.height/h);const c=canvas.getContext('2d',{willReadFrequently:true});c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.imageSmoothingEnabled=!nearest;c.imageSmoothingQuality='high';c.drawImage(img,(canvas.width-w*s)/2,(canvas.height-h*s)/2,w*s,h*s)}
function connectedLight(data,n){
 const mark=new Uint8Array(n*n),queue=new Uint32Array(n*n);let h=0,t=0;const add=i=>{if(i<0||i>=mark.length||mark[i])return;let k=i*4,min=Math.min(data[k],data[k+1],data[k+2]),max=Math.max(data[k],data[k+1],data[k+2]);if(min<238||max-min>18)return;mark[i]=1;queue[t++]=i};
 for(let i=0;i<n;i++){add(i);add(n*(n-1)+i);add(i*n);add(i*n+n-1)}while(h<t){const i=queue[h++];if(i%n>0)add(i-1);if(i%n<n-1)add(i+1);add(i-n);add(i+n)}const corners=[0,n-1,(n-1)*n,n*n-1].reduce((sum,i)=>sum+mark[i],0);let borders=[0,0,0,0];for(let i=0;i<n;i++){borders[0]+=mark[i];borders[1]+=mark[(n-1)*n+i];borders[2]+=mark[i*n];borders[3]+=mark[i*n+n-1]}return corners>=3&&borders.filter(x=>x>n*.55).length>=3&&t>n*n*.08?mark:null;
}
let portraitMaskModel=null;
async function portraitMatte(source,n,report){
 // A compact pretrained MediaPipe segmentation model identifies the person.
 // It runs on the same local TensorFlow.js runtime. Skip replacement rather than
 // cut into a face or alter an unsuitable image when the mask is not confident.
 try{
  report('Finding portrait foreground…');
  if(!portraitMaskModel)portraitMaskModel=await tf.loadGraphModel('./avatar-models/model.json');
  const size=256,c=avatarCanvas(size);cropTo(c,source);
  const mask=tf.tidy(()=>{const t=tf.browser.fromPixels(c).toFloat().div(255).expandDims(0);return tf.slice(portraitMaskModel.predict(t),[0,0,0,1],[1,size,size,1]).reshape([size,size])});
  let p;try{p=await mask.data()}finally{mask.dispose()}
  let core=0,back=0,center=0,count=0,uncertain=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const v=p[y*size+x];if(!Number.isFinite(v))return null;if(v>.93)core++;if(v<.06)back++;if(v>.18&&v<.82)uncertain++;if(x>96&&x<160&&y>72&&y<170){center+=v;count++}}
  if(core<p.length*.09||back<p.length*.05||center/count<.82||uncertain>p.length*.22)return null;
  const out=new Float32Array(n*n),scale=size/n;
  for(let y=0;y<n;y++){const sy=cap((y+.5)*scale-.5,0,size-1),iy=Math.floor(sy),iy2=Math.min(iy+1,size-1),dy=sy-iy;for(let x=0;x<n;x++){const sx=cap((x+.5)*scale-.5,0,size-1),ix=Math.floor(sx),ix2=Math.min(ix+1,size-1),dx=sx-ix;const v=mix(mix(p[iy*size+ix],p[iy*size+ix2],dx),mix(p[iy2*size+ix],p[iy2*size+ix2],dx),dy);let a=cap((v-.38)/.50,0,1);out[y*n+x]=a*a*(3-2*a)}}
  return out;
 }catch(e){console.warn('Portrait separation unavailable; preserving original scene.');return null}
}
function backdropAt(id,x,y,n){
 const dx=(x-n*.50)/n,dy=(y-n*.48)/n,dist=Math.sqrt(dx*dx+dy*dy);
 if(id==='pixel')return dist<.458?[112,202,188]:[49,89,119];
 const ring=dist>.408&&dist<.419,inside=dist<.408;
 const base=ring?[249,245,223]:inside?[250,220,147]:[26,71,89];
 const rays=Math.cos(Math.atan2(dy,dx)*18),dotX=(x%18)-9,dotY=(y%18)-9;
 let shade=inside?1-(dist/.408)*.045:1+(rays>0?.065:-.035);
 if(!ring&&dotX*dotX+dotY*dotY<(inside?3.3:7.0))shade*=inside?.935:.83;
 return base.map(c=>cap(c*shade));
}
function outputImage(c,data){c.getContext('2d').putImageData(data,0,0);return c}
async function makeGraphicAvatar(source,id,strength=1,report=()=>{},settings={}){
 await ensureAvatarRuntime(report);
 const pixel=id==='pixel',grid=[96,128,160].includes(Number(settings.pixelSize))?Number(settings.pixelSize):160;const n=pixel?grid:1024,input=avatarCanvas(n);cropTo(input,source,pixel);const ctx=input.getContext('2d',{willReadFrequently:true}),raw=ctx.getImageData(0,0,n,n),d=raw.data;const plain=connectedLight(d,n);const replace=settings.background==='graphic'||settings.background==='white';const bg=replace?plain:null;const matte=replace&&!bg?await portraitMatte(source,n,report):null;
 report('Creating your avatar…');
 // Compute local contrast, blurred colors and edge strengths directly from image tensors.
 const [soft,edges]=tf.tidy(()=>{
  const img=tf.browser.fromPixels(input).toFloat().div(255).expandDims();
  const blur=tf.avgPool(img,id==='pixel'?3:plain?5:11,1,'same').squeeze([0]);
  const lum=img.mul(tf.tensor1d([.2126,.7152,.0722])).sum(3).expandDims(3);
  const gx=tf.conv2d(lum,tf.tensor4d([-1,0,1,-2,0,2,-1,0,1],[3,3,1,1]),1,'same');
  const gy=tf.conv2d(lum,tf.tensor4d([-1,-2,-1,0,0,0,1,2,1],[3,3,1,1]),1,'same');
  return [blur,tf.sqrt(gx.square().add(gy.square())).squeeze()];
 });
 try{
  const colors=await soft.data(),edge=await edges.data(), out=ctx.createImageData(n,n),o=out.data;
  for(let i=0;i<n*n;i++){
   const k=i*4,x=i%n,y=Math.floor(i/n),j=i*3;
   const e=(x<3||x>=n-3||y<3||y>=n-3)?0:edge[i];
   // Preserve details at strong edges, smooth only the flat interior of regions.
   const sm=id==='pixel'?0:(bg?.[i]?0:(plain ? .64 : .88)*(1-cap(e*1.3,0,1)));
   const r=mix(d[k],colors[j]*255,sm),g=mix(d[k+1],colors[j+1]*255,sm),b=mix(d[k+2],colors[j+2]*255,sm);
   let l=luminance(r,g,b)/255,v;
   if(id==='pixel'){
    // 160x160 grid, about 20% finer than the prior 128 grid.
    const lc=cap((l-.035)*1.10,0,1),s=1.17;
    // No antialias blur or averaged source samples. Reduce colors into distinct bands.
    v=[r,g,b].map(c=>cap(Math.round(cap((c-l*255)*s+lc*255)/24)*24));

   }else{
    // Sharper comic ink, rich but natural colors, and subtle cel-style shading.
    // Already illustrated faces have no extra dot texture and retain their line work.
    const t=cap((l-.035)*1.07,0,1),steps=plain?10:9,q=Math.round(t*steps)/steps;
    const lum0=l*255,contrast=mix(t,q,plain ? .58 : .76)*248+3;
    v=[r,g,b].map(c=>cap((c-lum0)*1.20+contrast));
    const outlines=cap((e-.22)*1.05,0,.58);
    v=v.map((c,k)=>mix(c,[24,24,36][k],outlines));
   }
   // Replace only confident background pixels and avoid white matte fringes.
   let a=bg?.[i]?0:matte?matte[i]:1;
   if(bg&&!bg[i]&&a===1){const isEdge=(x>0&&bg[i-1])||(x<n-1&&bg[i+1])||(y>0&&bg[i-n])||(y<n-1&&bg[i+n]);if(isEdge&&Math.min(d[k],d[k+1],d[k+2])>165){a=cap((255-Math.min(d[k],d[k+1],d[k+2]))/90,0,1);}}
   if(!replace&&plain?.[i])v=[d[k],d[k+1],d[k+2]];
   if(a<1){
    let b=settings.background==='white'?[255,255,255]:backdropAt(id,x,y,n);
    if(id==='comic'&&settings.background==='graphic'&&(bg||matte)){
      const fg=(xx,yy)=>{if(xx<0||xx>=n||yy<0||yy>=n)return 0;const q=yy*n+xx;return bg?1-bg[q]:matte[q]};
      // A narrow illustrated silhouette stroke and offset deep-blue print shadow.
      const stroke=Math.max(fg(x-3,y),fg(x+3,y),fg(x,y-3),fg(x,y+3),fg(x-2,y-2),fg(x+2,y+2));
      const shadow=fg(x-11,y-13);
      if(shadow>.6)b=b.map((c,j)=>mix(c,[34,52,60][j],.52*shadow));
      if(stroke>.65)b=b.map((c,j)=>mix(c,[32,35,43][j],.70*stroke));
    }
    v=v.map((c,j)=>mix(b[j],c,a))
   }
   const amount=strength;
   for(let c=0;c<3;c++)o[k+c]=cap(mix(d[k+c],v[c],amount));o[k+3]=255;
  }
  outputImage(input,out);const final=avatarCanvas(1024),gx=final.getContext('2d');gx.imageSmoothingEnabled=id!=='pixel';gx.imageSmoothingQuality='high';gx.drawImage(input,0,0,1024,1024);if(pixel)final.pixelPreview=input;final.backgroundRetained=replace&&!bg&&!matte;return final;
 }finally{soft.dispose();edges.dispose()}
}
window.makeGraphicAvatar=makeGraphicAvatar;
