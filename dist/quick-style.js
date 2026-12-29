'use strict';
const $=id=>document.getElementById(id);
const content=$('content-canvas'),reference=$('style-canvas'),result=$('quick-result');
const presets={comic:'Comic book',pixel:'Pixel art',print:'Retro print',neon:'Neon',ink:'Ink portrait'};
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
  if(typeof window.makeGraphicAvatar!=='function')await import('./avatar-effects.js?v=11');
  if(typeof window.makeGraphicAvatar!=='function')throw Error('Image engine could not load. Refresh this page and try again.');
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
choosePreset('comic');
