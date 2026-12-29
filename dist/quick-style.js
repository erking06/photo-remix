/* v12: self-contained avatar renderer and controls */
(function(){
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
function cropTo(canvas,img){const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,s=Math.max(canvas.width/w,canvas.height/h);const c=canvas.getContext('2d',{willReadFrequently:true});c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.imageSmoothingQuality='high';c.drawImage(img,(canvas.width-w*s)/2,(canvas.height-h*s)/2,w*s,h*s)}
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
 const base=ring?[248,244,220]:inside?[247,213,138]:[30,77,92];
 const rays=Math.cos(Math.atan2(dy,dx)*18),dotX=(x%18)-9,dotY=(y%18)-9;
 let shade=inside?1-(dist/.408)*.045:1+(rays>0?.065:-.035);
 if(!ring&&dotX*dotX+dotY*dotY<(inside?3.3:7.0))shade*=inside?.935:.83;
 return base.map(c=>cap(c*shade));
}
function outputImage(c,data){c.getContext('2d').putImageData(data,0,0);return c}
async function makeGraphicAvatar(source,id,strength=1,report=()=>{}){
 await ensureAvatarRuntime(report);
 const n=id==='pixel'?128:1024, input=avatarCanvas(n);cropTo(input,source);const ctx=input.getContext('2d',{willReadFrequently:true}),raw=ctx.getImageData(0,0,n,n),d=raw.data;const bg=connectedLight(d,n);const matte=bg?null:await portraitMatte(source,n,report);
 report('Creating your avatar…');
 // Compute local contrast, blurred colors and edge strengths directly from image tensors.
 const [soft,edges]=tf.tidy(()=>{
  const img=tf.browser.fromPixels(input).toFloat().div(255).expandDims();
  const blur=tf.avgPool(img,id==='pixel'?3:bg?5:11,1,'same').squeeze([0]);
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
   const sm=id==='pixel'?.02:(bg?.[i]?0:(bg ? .64 : .88)*(1-cap(e*1.3,0,1)));
   const r=mix(d[k],colors[j]*255,sm),g=mix(d[k+1],colors[j+1]*255,sm),b=mix(d[k+2],colors[j+2]*255,sm);
   let l=luminance(r,g,b)/255,v;
   if(id==='pixel'){
    // 128x128 exactly, so each block is 8 pixels in a 1024 PNG.
    const lc=cap(l*1.065-.025,0,1),s=1.12;
    v=[r,g,b].map(c=>cap(Math.round(cap((c-l*255)*s+lc*255)/17)*17));

   }else{
    // Sharper comic ink, rich but natural colors, and subtle cel-style shading.
    // Already illustrated faces have no extra dot texture and retain their line work.
    const t=cap((l-.035)*1.07,0,1),steps=bg?14:10,q=Math.round(t*steps)/steps;
    const lum0=l*255,contrast=mix(t,q,bg ? .40 : .76)*248+3;
    v=[r,g,b].map(c=>cap((c-lum0)*1.13+contrast));
    const outlines=cap((e-.27)*.95,0,.52);
    v=v.map((c,k)=>mix(c,[24,26,33][k],outlines));
   }
   // Replace only confident background pixels and avoid white matte fringes.
   let a=bg?.[i]?0:matte?matte[i]:1;
   if(bg&&!bg[i]&&a===1){const isEdge=(x>0&&bg[i-1])||(x<n-1&&bg[i+1])||(y>0&&bg[i-n])||(y<n-1&&bg[i+n]);if(isEdge&&Math.min(d[k],d[k+1],d[k+2])>165){a=cap((255-Math.min(d[k],d[k+1],d[k+2]))/90,0,1);}}
   if(a<1){const b=backdropAt(id,x,y,n);v=v.map((c,j)=>mix(b[j],c,a))}
   const amount=strength;
   for(let c=0;c<3;c++)o[k+c]=cap(mix(d[k+c],v[c],amount));o[k+3]=255;
  }
  outputImage(input,out);const final=avatarCanvas(1024),gx=final.getContext('2d');gx.imageSmoothingEnabled=id!=='pixel';gx.imageSmoothingQuality='high';gx.drawImage(input,0,0,1024,1024);return final;
 }finally{soft.dispose();edges.dispose()}
}
window.makeGraphicAvatar=makeGraphicAvatar;

})();
'use strict';
const $=id=>document.getElementById(id);
const content=$('content-canvas'),reference=$('style-canvas'),result=$('quick-result');
const presets={comic:'Comic book',pixel:'Pixel art'};
const state={photo:null,style:null,ref:'comic',busy:false,hasResult:false,demo:false,error:false,comparing:false,rendered:null};
function notify(){window.dispatchEvent(new Event('portrait:state'))}
function status(msg,error=false){state.error=error;$('run-status').textContent=msg;$('run-status').classList.toggle('error',error);$('apply').hidden=!error||!state.photo;notify()}
function makeCanvas(n,h=n){const c=document.createElement('canvas');c.width=n;c.height=h;return c}
function loadImage(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Image could not be decoded'));img.src=url})}
async function readFile(file){
 if(!file)throw Error('No file selected');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)&&!(file.type===''&&/\.(jpe?g|png|webp)$/i.test(file.name)))throw Error('Choose a JPG, PNG or WebP image.');
 if(file.size>10*1024*1024)throw Error('Choose an image under 10 MB.');
 const url=URL.createObjectURL(file);try{const im=await loadImage(url);if(im.width*im.height>65e6)throw Error('Choose a smaller resolution image.');if(im.decode)await im.decode().catch(()=>{});const scale=Math.min(1,2048/Math.max(im.width,im.height));const decoded=makeCanvas(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)));decoded.getContext('2d').drawImage(im,0,0,decoded.width,decoded.height);return decoded}finally{URL.revokeObjectURL(url)}
}
function cover(canvas,img){const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,scale=Math.max(canvas.width/w,canvas.height/h),dw=w*scale,dh=h*scale;ctx.fillStyle='#ded8ca';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingQuality='high';ctx.drawImage(img,(canvas.width-dw)/2,(canvas.height-dh)/2,dw,dh)}
function preprocess(canvas){return tf.browser.fromPixels(canvas).toFloat().div(255).expandDims(0)}
function arrayShape(s){return '['+s.join(', ')+']'}
function qualityProbe(a,b){
 const size=32,ca=makeCanvas(size),cb=makeCanvas(size);const x=ca.getContext('2d',{willReadFrequently:true}),y=cb.getContext('2d',{willReadFrequently:true});x.drawImage(a,0,0,size,size);y.drawImage(b,0,0,size,size);
 const p=x.getImageData(0,0,size,size).data,q=y.getImageData(0,0,size,size).data;let mad=0,sa=0,sb=0,saa=0,sbb=0,sab=0,n=0;
 for(let i=0;i<p.length;i+=4){for(let c=0;c<3;c++)mad+=Math.abs(p[i+c]-q[i+c]);let u=.2126*p[i]+.7152*p[i+1]+.0722*p[i+2],v=.2126*q[i]+.7152*q[i+1]+.0722*q[i+2];sa+=u;sb+=v;saa+=u*u;sbb+=v*v;sab+=u*v;n++}
 let va=Math.max(0,saa-sa*sa/n),vb=Math.max(0,sbb-sb*sb/n),den=Math.sqrt(va*vb);let corr=den>1?(sab-sa*sb/n)/den:0;
 // A coarse check for obvious broken output, not an artistic quality score.
 if(va/n>20&&(vb/n<1||corr<.10))throw Error('Model output failed a basic image integrity check. Try a different reference or smaller input.');
 return mad/(n*3);
}
function finishPortrait(rendered,source){
 // Optional image-processing finish: keep crisp details and preserve connected near-white
 // plain backgrounds. It is not a second model or a claim of semantic face segmentation.
 const n=rendered.width,ctx=rendered.getContext('2d',{willReadFrequently:true}),sc=source.getContext('2d',{willReadFrequently:true});
 const result=ctx.getImageData(0,0,n,n),original=sc.getImageData(0,0,n,n),a=result.data,b=original.data;
 const seen=new Uint8Array(n*n),queue=new Int32Array(n*n);let head=0,tail=0;
 function add(i){if(i<0||i>=seen.length||seen[i])return;const k=i*4,r=b[k],g=b[k+1],bl=b[k+2];if(Math.min(r,g,bl)<235||Math.max(r,g,bl)-Math.min(r,g,bl)>20)return;seen[i]=1;queue[tail++]=i}
 for(let x=0;x<n;x++){add(x);add((n-1)*n+x)}for(let y=0;y<n;y++){add(y*n);add(y*n+n-1)}
 while(head<tail){const i=queue[head++],x=i%n;if(x)add(i-1);if(x<n-1)add(i+1);add(i-n);add(i+n)}
 const preserveBackground=tail>n*n*.08;
 for(let i=0;i<n*n;i++){const k=i*4,weight=preserveBackground&&seen[i]?1:.33;for(let j=0;j<3;j++)a[k+j]=a[k+j]*(1-weight)+b[k+j]*weight;a[k+3]=255}
 ctx.putImageData(result,0,0);
}

function busy(v){state.busy=v;for(const id of ['content-file','style-file','strength','detail','use-demo','apply'])$(id).disabled=v;for(const b of document.querySelectorAll('[data-ref]'))b.disabled=v;$('export').disabled=v||!state.hasResult;$('compare').disabled=v||!state.hasResult;notify()}
function invalidate(){state.hasResult=false;state.rendered=null;state.comparing=false;result.hidden=true;$('result-empty').hidden=false;$('compare').textContent='Original';$('compare').disabled=true;$('export').disabled=true;notify()}
function showPhoto(){content.width=content.height=384;cover(content,state.photo);$('source-wrap').hidden=false;[['compare','Original']].forEach(([id,v])=>$(id).textContent=v)}
function drawOutput(canvas){const g=result.getContext('2d');g.clearRect(0,0,1024,1024);g.imageSmoothingQuality='high';g.drawImage(canvas,0,0,1024,1024);result.hidden=false;$('result-empty').hidden=true}
async function render(){if(!state.photo||(state.ref==='custom'&&!state.style))return;invalidate();status('Preparing image…');
 let input,refTensor,refVec,contentVec,blend,out;
 try{
 if(state.ref!=='custom'){
  state.rendered=await window.makeGraphicAvatar(state.photo,state.ref,+$('strength').value/100,msg=>status(msg));
  drawOutput(state.rendered);state.hasResult=true;state.comparing=false;status('Ready to download.');return;
 }
 const {styleNet,transformNet}=await loadNeuralModels(msg=>{status(msg.includes('Loading')?'Loading styles for the first time…':'Styling your photo…')});status('Styling your photo…');await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const alpha=+$('strength').value/100;
 input=tf.tidy(()=>preprocess(content));refTensor=tf.tidy(()=>preprocess(reference));refVec=tf.tidy(()=>styleNet.predict(refTensor));contentVec=tf.tidy(()=>styleNet.predict(input));blend=tf.tidy(()=>refVec.mul(alpha).add(contentVec.mul(1-alpha)));out=tf.tidy(()=>transformNet.predict([input,blend]).squeeze().clipByValue(0,1));
 const img=makeCanvas(content.width);await tf.browser.toPixels(out,img);qualityProbe(content,img);if($('detail').checked)finishPortrait(img,content);qualityProbe(content,img);state.rendered=makeCanvas(1024);const g=state.rendered.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(img,0,0,1024,1024);drawOutput(state.rendered);state.hasResult=true;state.comparing=false;status('Ready to download.');
 }catch(e){invalidate();status('Could not style this photo. '+(e.message||'Try another photo.'),true);throw e}
 finally{for(const t of [input,refTensor,refVec,contentVec,blend,out])t?.dispose()}
}
async function choosePreset(id){if(state.busy)return;busy(true);try{state.style=null;state.ref=id;$('strength').value=100;$('strength-value').textContent='100%';$('detail-wrap').hidden=true;$('style-label').textContent=presets[id];for(const b of document.querySelectorAll('[data-ref]'))b.setAttribute('aria-pressed',String(b.dataset.ref===id));if(state.photo)await render();else status('Ready when you are.')}catch(e){if(!state.error)status(e.message,true)}finally{busy(false)}}
async function loadFile(file,type='content'){if(state.busy)throw Error('Wait for the current image.');busy(true);try{const img=await readFile(file);if(type==='content'){state.photo=img;state.demo=false;$('content-label').textContent='Your original';showPhoto()}else{state.style=img;state.ref='custom';$('strength').value=75;$('strength-value').textContent='75%';$('detail-wrap').hidden=false;cover(reference,img);$('style-label').textContent='Your style';for(const b of document.querySelectorAll('[data-ref]'))b.setAttribute('aria-pressed','false')}if(state.photo&&(state.ref!=='custom'||state.style))await render();else status('Choose a portrait to begin.')}
 catch(e){if(!state.error)status(e.message,true);throw e}finally{busy(false)}}
async function useDemo(){if(state.busy)return;busy(true);try{state.photo=await loadImage('sample.svg');state.demo=true;$('content-label').textContent='Sample photo';showPhoto();await render()}catch(e){if(!state.error)status(e.message,true)}finally{busy(false)}}
async function rerender(){if(state.busy||!state.photo)return;busy(true);try{await render()}catch{}finally{busy(false)}}
$('content-file').addEventListener('change',async e=>{try{if(e.target.files[0])await loadFile(e.target.files[0])}catch{}finally{e.target.value=''}});
$('style-file').addEventListener('change',async e=>{try{if(e.target.files[0])await loadFile(e.target.files[0],'style')}catch{}finally{e.target.value=''}});
$('use-demo').addEventListener('click',useDemo);$('apply').addEventListener('click',rerender);
document.querySelectorAll('[data-ref]').forEach(b=>b.addEventListener('click',()=>choosePreset(b.dataset.ref)));
$('strength').addEventListener('input',()=>$('strength-value').textContent=$('strength').value+'%');$('strength').addEventListener('change',rerender);$('detail').addEventListener('change',rerender);
$('compare').addEventListener('click',()=>{if(!state.hasResult||state.busy)return;state.comparing=!state.comparing;drawOutput(state.comparing?content:state.rendered);$('compare').textContent=state.comparing?'Styled':'Original'});
$('export').addEventListener('click',()=>{if(!state.hasResult||state.busy)return;state.rendered.toBlob(b=>{if(!b){status('Download failed. Try again.',true);return}const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='portrait-remix.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)},'image/png')});
window.PortraitLab={loadFile,getState:()=>({busy:state.busy,ready:!!state.photo&&(state.ref!=='custom'||!!state.style),hasResult:state.hasResult,demo:state.demo,timing:null,status:$('run-status').textContent,error:state.error})};
document.querySelectorAll('[data-ref]').forEach(b=>{if(!presets[b.dataset.ref])b.hidden=true});
choosePreset('comic');
