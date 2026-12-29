/* Portrait Remix — original local-only portrait framing and compositing.
   MediaPipe BlazeFace decoder follows its documented fixed-anchor layout.
   No face recognition, generation or network access to photos. */
'use strict';
(()=>{
 const $=id=>document.getElementById(id), OUT=1024, MASK=256;
 const src=$('hs-source-preview'),result=$('hs-result');
 const fileInput=$('hs-file'),download=$('hs-download');
 const edits=['hs-exposure','hs-zoom','hs-x','hs-y','hs-reset'];
 const backdrop={pearl:['#eff1ef','#d0d5d6'],slate:['#9dabb8','#536779'],warm:['#eee7db','#c9bdb0'],white:['#f9f9f9','#f9f9f9']};
 const rgb=s=>s.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16));
 const cnv=(w,h=w)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
 const pause=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
 let models=null,loading=null,image=null,face=null,crop=null,base=null,originalPixels=null,alpha=null,background='pearl',version=0,view='edited',timer=null,processing=false,valid=false;
 const notify=()=>window.dispatchEvent(new Event('portrait:state'));
 const say=(s,type='')=>{$('hs-status').textContent=s;$('hs-status').dataset.type=type;notify()};
 function busy(s){processing=!!s;$('hs-processing').hidden=!s;if(s)$('hs-progress-msg').textContent=s;download.disabled=processing||!valid;fileInput.disabled=false;for(const id of edits)$(id).disabled=processing||!face;notify()}
 function invalidate(){valid=false;download.disabled=true;result.hidden=true;$('hs-placeholder').hidden=false;$('hs-original').disabled=true;$('hs-edited').disabled=true;alpha=null;originalPixels=null;notify()}
 function check(id,value){$(id).textContent=value}
 function setView(v){view=v;$('hs-edited').setAttribute('aria-pressed',String(v==='edited'));$('hs-original').setAttribute('aria-pressed',String(v==='original'));if(valid)paint()}
 const script=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>reject(new Error('A local model runtime file could not load.'));document.head.append(s)});
 async function init(){
   if(models)return models;if(loading)return loading;
   loading=(async()=>{
     if(!window.tf)await script('vendor/tf-4.22.0.min.js');
     if(!tf.wasm)await script('vendor/tf-backend-wasm.min.js');
     tf.wasm.setWasmPaths('./vendor/');
     // Prefer the CPU-based WebAssembly backend; if it cannot initialize, CPU is slower but genuine.
     try {if(!(await tf.setBackend('wasm')))throw new Error('WASM unavailable');await tf.ready()}catch(_){if(!(await tf.setBackend('cpu')))throw new Error('Your browser has no supported TensorFlow.js backend.');await tf.ready()}
     const [finder,separator]=await Promise.all([tf.loadGraphModel('headshot-models/face/model.json'),tf.loadGraphModel('headshot-models/mask/model.json')]);
     return models={finder,separator,backend:tf.getBackend()};
   })();
   try{return await loading}finally{loading=null}
 }
 const anchors=[];
 for(const [dim,multiplicity] of [[16,2],[8,6]])for(let y=0;y<dim;y++)for(let x=0;x<dim;x++)for(let n=0;n<multiplicity;n++)anchors.push([(x+.5)/dim,(y+.5)/dim]);
 function overlap(a,b){const w=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)),h=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)),area=w*h;return area/(a.w*a.h+b.w*b.h-area||1)}
 async function locate(m,img){
   const test=cnv(128),ctx=test.getContext('2d'),w=img.width,h=img.height,scale=128/Math.max(w,h),ox=(128-w*scale)/2,oy=(128-h*scale)/2;
   ctx.fillStyle='#000';ctx.fillRect(0,0,128,128);ctx.drawImage(img,ox,oy,w*scale,h*scale);
   const raw=tf.tidy(()=>{const t=tf.browser.fromPixels(test).toFloat().mul(2/255).sub(1).expandDims(0);return m.finder.execute(t,'Identity:0')});
   let d;try {if(raw.shape.join(',')!=='1,896,17')throw new Error('Unexpected face-model output.');d=await raw.data()}finally{raw.dispose()}
   let found=[];
   for(let i=0;i<896;i++){
     const o=i*17,score=1/(1+Math.exp(-clamp(d[o],-100,100)));if(score<.56)continue;
     const [ax,ay]=anchors[i],cw=d[o+3],ch=d[o+4],cx=ax*128+d[o+1],cy=ay*128+d[o+2];
     if(cw<=0||ch<=0||!Number.isFinite(cx+cy+cw+ch))continue;
     const x=(cx-cw/2-ox)/scale,y=(cy-ch/2-oy)/scale,fw=cw/scale,fh=ch/scale;
     if(x+fw/2<0||x+fw/2>w||y+fh/2<0||y+fh/2>h||fw<Math.min(w,h)*.065)continue;
     found.push({score,x,y,w:fw,h:fh});
   }
   found.sort((a,b)=>b.score-a.score);
   if(!found.length||found[0].score<.67)throw new Error('No confident face detected. Choose a clear, front-facing photo of one person.');
   const groups=[];
   while(found.length&&groups.length<4){
     const top=found[0],near=found.filter(p=>overlap(top,p)>.30),weight=near.reduce((v,p)=>v+p.score,0);
     const merged={score:top.score,x:0,y:0,w:0,h:0};
     for(const p of near)for(const k of ['x','y','w','h'])merged[k]+=p[k]*p.score/weight;
     groups.push(merged);found=found.filter(p=>!near.includes(p));
   }
   if(groups.slice(1).some(p=>p.score>=.68&&p.w*p.h>groups[0].w*groups[0].h*.20))throw new Error('More than one face detected. Please use a photo of only yourself.');
   return groups[0];
 }
 function autoCrop(f,img){
   // Face box describes the face, not hair. Allow headroom and upper chest.
   const desired=Math.max(f.w*3.30,f.h*3.05),size=Math.min(desired,img.width,img.height);
   return {cx:f.x+f.w*.5,cy:f.y+f.h*.5+size*.12,size};
 }
 function currentCrop(){
   const zoom=+$('hs-zoom').value/100,a=base,c=Math.min(image.width,image.height,a.size/zoom);
   const cx=a.cx+(+$('hs-x').value/100)*c,cy=a.cy+(+$('hs-y').value/100)*c;
   let x=clamp(cx-c/2,0,image.width-c),y=clamp(cy-c/2,0,image.height-c);
   return {x,y,size:c};
 }
 function showOriginal(){
   if(!image)return;
   const g=src.getContext('2d'),s=Math.min(400/image.width,400/image.height),x=(400-image.width*s)*.5,y=(400-image.height*s)*.5;
   g.fillStyle='#edf1f0';g.fillRect(0,0,400,400);g.drawImage(image,x,y,image.width*s,image.height*s);
   if(crop){g.save();g.fillStyle='#141e218a';g.beginPath();g.rect(x,y,image.width*s,image.height*s);g.rect(x+crop.x*s,y+crop.y*s,crop.size*s,crop.size*s);g.fill('evenodd');g.lineWidth=3;g.strokeStyle='#fff';g.strokeRect(x+crop.x*s+.5,y+crop.y*s+.5,crop.size*s-1,crop.size*s-1);g.restore()}
   $('hs-source-wrap').hidden=false;$('hs-source-label').textContent='Your original';
 }
 function extract(c,size){
   const canvas=cnv(size),ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingQuality='high';ctx.drawImage(image,c.x,c.y,c.size,c.size,0,0,size,size);return canvas;
 }
 async function segment(m,source){
   const t=tf.tidy(()=>{const input=tf.browser.fromPixels(source).toFloat().div(255).expandDims(0);const pred=m.separator.predict(input);return tf.slice(pred,[0,0,0,1],[1,MASK,MASK,1]).reshape([MASK,MASK])});
   let p;try {p=new Float32Array(await t.data())}finally{t.dispose()}return p;
 }
 function component(p,faceX,faceY){
   // Keep only the foreground connected to the detected face, with a narrow margin.
   const N=MASK,total=N*N,px=clamp(Math.round(faceX*N),0,N-1),py=clamp(Math.round(faceY*N),0,N-1),seed=py*N+px;
   let sum=0,k=0;for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){const x=px+i,y=py+j;if(x>=0&&x<N&&y>=0&&y<N){sum+=p[y*N+x];k++}}
   if(!Number.isFinite(sum)||sum/k<.83||p[seed]<.50)throw new Error('The person mask could not reliably preserve the detected face. Choose a photo with a clearer subject and backdrop.');
   const seen=new Uint8Array(total),queue=new Int32Array(total);let front=0,tail=1;queue[0]=seed;seen[seed]=1;
   while(front<tail){const a=queue[front++],x=a%N,y=Math.floor(a/N);const tryAdd=b=>{if(!seen[b]&&p[b]>.18){seen[b]=1;queue[tail++]=b}};if(x>0)tryAdd(a-1);if(x<N-1)tryAdd(a+1);if(y>0)tryAdd(a-N);if(y<N-1)tryAdd(a+N)}
   let core=0,background=0,edge=0,max=0;
   for(let i=0;i<total;i++){const v=p[i];if(!Number.isFinite(v))throw new Error('The model returned unreadable mask values.');if(v>.93&&seen[i])core++;if(v<.06)background++;if(v>.18&&v<.85)edge++;max=Math.max(max,v);if(!seen[i]&&v>.18)p[i]=0}
   if(max<.95||core/total<.07||background/total<.025)throw new Error('The model cannot cleanly separate this photo from its background. Try more space around the head and shoulders.');
   if(core/total>.95)throw new Error('The portrait is too tightly cropped for reliable backdrop replacement.');
   return {core:core/total,background:background/total,edge:edge/total};
 }
 function upscale(mask,dst){
   // Bilinear probability interpolation, in pixel-center coordinates.
   const out=new Float32Array(dst*dst),k=MASK/dst;
   for(let y=0;y<dst;y++){const sy=clamp((y+.5)*k-.5,0,MASK-1),iy=Math.floor(sy),j=Math.min(iy+1,MASK-1),v=sy-iy;
    for(let x=0;x<dst;x++){const sx=clamp((x+.5)*k-.5,0,MASK-1),ix=Math.floor(sx),l=Math.min(ix+1,MASK-1),u=sx-ix;out[y*dst+x]=(mask[iy*MASK+ix]*(1-u)+mask[iy*MASK+l]*u)*(1-v)+(mask[j*MASK+ix]*(1-u)+mask[j*MASK+l]*u)*v}
   }return out;
 }
 function boxMean(a,n,r){
   // 2-pass box filter with clipped border; O(N), not per-pixel nested windows.
   const temp=new Float32Array(n*n),out=new Float32Array(n*n);
   for(let y=0;y<n;y++){let s=0;for(let x=0;x<=r;x++)s+=a[y*n+x];for(let x=0;x<n;x++){temp[y*n+x]=s/(Math.min(n-1,x+r)-Math.max(0,x-r)+1);if(x-r>=0)s-=a[y*n+x-r];if(x+r+1<n)s+=a[y*n+x+r+1]}}
   for(let x=0;x<n;x++){let s=0;for(let y=0;y<=r;y++)s+=temp[y*n+x];for(let y=0;y<n;y++){out[y*n+x]=s/(Math.min(n-1,y+r)-Math.max(0,y-r)+1);if(y-r>=0)s-=temp[(y-r)*n+x];if(y+r+1<n)s+=temp[(y+r+1)*n+x]}}
   return out;
 }
 function refine(p,data,n){
   // A grayscale guided filter aligns the coarse probability edge to real photo edges.
   // It cannot recover hair finer than the source or model mask; don't over-sharpen.
   const total=n*n,I=new Float32Array(total),II=new Float32Array(total),IP=new Float32Array(total),r=5,eps=.0025;
   for(let j=0;j<total;j++){const i=j*4,Ij=(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])/255;I[j]=Ij;II[j]=Ij*Ij;IP[j]=Ij*p[j]}
   const mi=boxMean(I,n,r),mp=boxMean(p,n,r),mii=boxMean(II,n,r),mip=boxMean(IP,n,r),A=new Float32Array(total),B=new Float32Array(total);
   for(let i=0;i<total;i++){const v=Math.max(0,mii[i]-mi[i]*mi[i]);A[i]=(mip[i]-mi[i]*mp[i])/(v+eps);B[i]=mp[i]-A[i]*mi[i]}
   const ma=boxMean(A,n,r),mb=boxMean(B,n,r),out=new Float32Array(total);
   for(let i=0;i<total;i++){
      const q=clamp(ma[i]*I[i]+mb[i],0,1),blend=.84*q+.16*p[i];
      out[i]=smooth(.48,.94,blend);
   }
   return out;
 }
 function paint(forceEdited=false){
   if(!originalPixels||!alpha)return;const g=result.getContext('2d',{willReadFrequently:true});
   if(view==='original'&&!forceEdited){g.putImageData(originalPixels,0,0);return}
   const data=originalPixels.data,output=g.createImageData(OUT,OUT),o=output.data,[light,dark]=backdrop[background].map(rgb);
   const amount=+$('hs-exposure').value/100;
   for(let y=0;y<OUT;y++)for(let x=0;x<OUT;x++){
     const j=y*OUT+x,i=j*4,a=alpha[j],dx=x/OUT-.5,dy=y/OUT-.28,grad=clamp(Math.sqrt(dx*dx+dy*dy)*1.16,0,1);
     for(let c=0;c<3;c++){
       const bg=light[c]*(1-grad)+dark[c]*grad,v=data[i+c]/255;
       // Gentle, reversible exposure in gamma space, preserving highlights and skin-tone relationships.
       const corrected=255*clamp(v+amount*2*v*(1-v),0,1);
       o[i+c]=Math.round(corrected*a+bg*(1-a));
     }o[i+3]=255;
   }
   g.putImageData(output,0,0)
 }
 function labels(){
   const e=+$('hs-exposure').value,z=+$('hs-zoom').value,x=+$('hs-x').value,y=+$('hs-y').value;
   $('hs-exposure-label').textContent=e===0?'Natural':(e>0?'+'+e:e)+'%';
   $('hs-zoom-label').textContent=z===100?'Auto':z+'%';
   const shift=n=>n===0?'Centered':(n>0?'+'+n:n)+'%';
   $('hs-x-label').textContent=shift(x);$('hs-y-label').textContent=shift(y);
 }
 async function process(token){
   if(!image||!face||token!==version)return;invalidate();busy('Separating subject…');check('hs-mask-check','Running');crop=currentCrop();showOriginal();
   const fcx=(face.x+face.w/2-crop.x)/crop.size,fcy=(face.y+face.h/2-crop.y)/crop.size;
   try{
     if(fcx<.15||fcx>.85||fcy<.10||fcy>.70||face.w/crop.size>.62)throw new Error('The crop is too tight or off-center. Zoom out or reset the framing.');
     const m=await init();await pause();if(token!==version)return;
     const source=extract(crop,MASK),p=await segment(m,source);if(token!==version)return;
     const stats=component(p,fcx,fcy);
     busy('Refining edges with real photo detail…');await pause();if(token!==version)return;
     const high=extract(crop,OUT);originalPixels=high.getContext('2d',{willReadFrequently:true}).getImageData(0,0,OUT,OUT);alpha=refine(upscale(p,OUT),originalPixels.data,OUT);
     if(token!==version)return;valid=true;view='edited';paint();
     result.hidden=false;$('hs-placeholder').hidden=true;$('hs-edited').disabled=false;$('hs-original').disabled=false;$('hs-edited').setAttribute('aria-pressed','true');$('hs-original').setAttribute('aria-pressed','false');
     check('hs-mask-check','Subject found');check('hs-native-check',Math.round(crop.size)+' px');busy('');
     const native=Math.round(crop.size),warn=native<800?' Source crop is '+native+' px, so the PNG is upscaled; detail is limited.':'';
     say('Ready to download.'+warn,warn?'warn':'');
   }catch(e){if(token!==version)return;invalidate();busy('');check('hs-mask-check','Not reliable');say(e.message||'Could not prepare the portrait. Choose another photo.','error')}
 }
 async function open(file){
   ++version;const token=version;clearTimeout(timer);face=null;base=null;crop=null;image=null;invalidate();$('hs-source-wrap').hidden=true;
   check('hs-face-check','Not run');check('hs-mask-check','Not run');check('hs-native-check','Not run');
   if(!file){busy('');return}
   if(file.size>35*1024*1024){busy('');say('Please select a photo smaller than 35 MB.','error');return}
   busy('Opening photo locally…');
   try{
      const url=URL.createObjectURL(file);
      try{const im=new Image();im.src=url;await im.decode();if(token!==version)return;
        if(im.naturalWidth<256||im.naturalHeight<256)throw new Error('Choose a larger photo, at least 256 × 256 pixels.');
        // Keep a high-resolution copy while bounding memory on mobile. No EXIF data is exported.
        const scale=Math.min(1,4096/Math.max(im.naturalWidth,im.naturalHeight)),w=Math.round(im.naturalWidth*scale),h=Math.round(im.naturalHeight*scale);
        image=cnv(w,h);const ctx=image.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);
      }finally{URL.revokeObjectURL(url)}
      if(token!==version)return;
      for(const [id,v]of [['hs-zoom',100],['hs-x',0],['hs-y',0],['hs-exposure',0]])$(id).value=v;labels();showOriginal();busy('Loading local vision models…');await pause();
      const m=await init();if(token!==version)return;busy('Detecting a single face…');await pause();
      face=await locate(m,image);if(token!==version)return;
      base=autoCrop(face,image);check('hs-face-check',Math.round(face.score*100)+'% model score');crop=currentCrop();await process(token);
   }catch(e){if(token!==version)return;face=null;base=null;invalidate();busy('');check('hs-face-check','Not reliable');say(e.message?.includes('decode')?'This browser could not open that photo. Try JPG or PNG.':(e.message||'Could not open the photo.'),'error')}
 }
 function scheduleCrop(){labels();if(!face||processing)return;crop=currentCrop();showOriginal();invalidate();say('Updating framing…');clearTimeout(timer);const token=++version;timer=setTimeout(()=>process(token),160)}
 fileInput.addEventListener('change',()=>{open(fileInput.files[0]);fileInput.value=''});
 const drop=$('hs-drop');for(const type of ['dragenter','dragover'])drop.addEventListener(type,e=>{e.preventDefault();drop.classList.add('dragover')});for(const type of ['dragleave','drop'])drop.addEventListener(type,e=>{e.preventDefault();drop.classList.remove('dragover')});drop.addEventListener('drop',e=>open(e.dataTransfer.files[0]));
 $('hs-backgrounds').addEventListener('click',e=>{const btn=e.target.closest('button[data-bg]');if(!btn)return;background=btn.dataset.bg;for(const b of $('hs-backgrounds').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===btn));if(valid){setView('edited');paint()}});
 $('hs-exposure').addEventListener('input',()=>{labels();if(valid){setView('edited');paint()}});
 for(const id of ['hs-zoom','hs-x','hs-y'])$(id).addEventListener('input',scheduleCrop);
 $('hs-reset').addEventListener('click',()=>{for(const [id,v]of [['hs-zoom',100],['hs-x',0],['hs-y',0]])$(id).value=v;scheduleCrop()});
 $('hs-edited').addEventListener('click',()=>setView('edited'));$('hs-original').addEventListener('click',()=>setView('original'));
 download.addEventListener('click',()=>{
   if(!valid||processing)return;
   // Export always the edited composition, regardless of before/after view.
   paint(true);result.toBlob(blob=>{if(view==='original')paint();if(!blob){say('Could not export PNG. Please try a different browser.','error');return}const url=URL.createObjectURL(blob),a=document.createElement('a');a.download='portrait-remix-headshot.png';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)},'image/png');
 });
 window.PortraitLab={loadFile:async(file)=>{if(processing)throw Error('Wait for the current photo to finish.');await open(file);if(!valid)throw Error($('hs-status').textContent)},getState:()=>({busy:processing,ready:!!image,hasResult:valid,demo:false,timing:null,status:processing?$('hs-progress-msg').textContent:$('hs-status').textContent,error:$('hs-status').dataset.type==='error'})};
 labels();
})();
