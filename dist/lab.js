'use strict';
// The lab reuses the existing Apache-2.0 checkpoints and local WASM loader.
// No user image is sent over the network. No model weights are changed here.
const $=id=>document.getElementById(id);
const content=$('content-canvas'),reference=$('style-canvas'),result=$('result-canvas');
const presets={warm:'Warm brushwork',expressive:'Water Lilies',classic:'Paris Street; Rainy Day',soft:'Poppy Field (Giverny)',stilllife:'Magnolias on Light Blue Velvet Cloth'};
const state={timing:null,photo:null,style:null,ref:'warm',refName:'Warm brushwork',busy:false,ready:false,hasResult:false,logs:[]};
const controls=['content-file','style-file','strength','resolution','detail','use-demo','apply'];
function notify(){window.dispatchEvent(new Event('portrait:state'))}
function status(msg,error=false){$('run-status').textContent=msg;$('run-status').classList.toggle('error',error);notify()}
function makeCanvas(n,h=n){const c=document.createElement('canvas');c.width=n;c.height=h;return c}
function loadImage(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Image could not be decoded'));img.src=url})}
async function readFile(file){
 if(!file)throw Error('No file selected');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)&&!(file.type===''&&/\.(jpe?g|png|webp)$/i.test(file.name)))throw Error('Choose a JPG, PNG or WebP image.');
 if(file.size>10*1024*1024)throw Error('Choose an image under 10 MB.');
 const url=URL.createObjectURL(file);try{const im=await loadImage(url);if(im.width*im.height>65e6)throw Error('Choose a smaller resolution image.');if(im.decode)await im.decode().catch(()=>{});const scale=Math.min(1,2048/Math.max(im.width,im.height));const decoded=makeCanvas(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)));decoded.getContext('2d').drawImage(im,0,0,decoded.width,decoded.height);return decoded}finally{URL.revokeObjectURL(url)}
}
function cover(canvas,img){const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,scale=Math.max(canvas.width/w,canvas.height/h),dw=w*scale,dh=h*scale;ctx.fillStyle='#ded8ca';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingQuality='high';ctx.drawImage(img,(canvas.width-dw)/2,(canvas.height-dh)/2,dw,dh)}
function setBusy(v){state.busy=v;for(const id of controls)$(id).disabled=v;for(const b of document.querySelectorAll('[data-ref]'))b.disabled=v;$('apply').disabled=v||!state.ready;$('export').disabled=v||!state.hasResult;document.querySelectorAll('.upload:has(input)').forEach(e=>e.setAttribute('aria-disabled',String(v)));notify()}
function invalidate(msg='Ready. Apply style to see your result.'){state.hasResult=false;state.timing=null;result.hidden=true;$('result-empty').hidden=false;$('result-label').textContent='1024 × 1024 export';$('export').disabled=true;for(const id of ['style-shape','output-shape'])$(id).textContent='Run to inspect';for(const id of ['backend','inference-time','tensor-memory','pixel-diff'])$(id).textContent='—';status(msg)}
function redrawPhoto(){if(!state.photo)return;const n=+$('resolution').value;content.width=content.height=n;cover(content,state.photo);$('input-shape').textContent='[1, '+n+', '+n+', 3]';for(const id of ['pixel-x','pixel-y']){$(id).max=n-1;$(id).value=Math.min(n-1,Math.round(n/2))}inspectPixel()}
function redrawStyle(){if(state.style)cover(reference,state.style)}
async function selectPreset(id){
 if(state.busy)return;setBusy(true);
 try{const img=await loadImage('reference/'+id+'.jpg');state.style=img;state.ref=id;state.refName=presets[id];$('style-label').textContent=state.refName+(id==='warm'?' · original reference':' · public-domain artwork');for(const b of document.querySelectorAll('[data-ref]'))b.setAttribute('aria-pressed',String(b.dataset.ref===id));redrawStyle();invalidate()}
 catch(e){status('Reference image is unavailable. Choose your own style instead.',true)}
 finally{setBusy(false)}
}
async function loadLocalFile(file,type){if(state.busy)throw Error('Wait for the current operation to finish.');setBusy(true);
 try{const img=await readFile(file);if(type==='content'){state.photo=img;$('content-label').textContent='Your photo · processed locally';redrawPhoto()}else{state.style=img;state.ref='custom';state.refName='Custom style';$('style-label').textContent='Your style reference · processed locally';for(const b of document.querySelectorAll('[data-ref]'))b.setAttribute('aria-pressed','false');redrawStyle()}state.ready=!!state.style&&!!state.photo;invalidate()}
 catch(e){status(e.message,true);throw e}finally{setBusy(false)}
}
async function changeFile(input,type){if(state.busy||!input.files.length)return;try{await loadLocalFile(input.files[0],type)}catch(e){}finally{input.value=''}}
function inspectPixel(){
 if(!state.photo)return;
 const n=content.width,x=Math.max(0,Math.min(n-1,+$('pixel-x').value)),y=Math.max(0,Math.min(n-1,+$('pixel-y').value)),ctx=content.getContext('2d',{willReadFrequently:true});
 const data=ctx.getImageData(x,y,1,1).data,p=[data[0],data[1],data[2]];
 $('pixel-position').textContent='Pixel ('+x+', '+y+')';
 ['r','g','b'].forEach((ch,i)=>{$(ch+'-meter').value=p[i];$(ch+'-number').textContent=p[i]});
 $('raw-pixel').textContent='['+p.join(', ')+']';$('norm-pixel').textContent='['+p.map(v=>(v/255).toFixed(3)).join(', ')+']';
 const g=$('pixel-canvas').getContext('2d'),k=30;g.clearRect(0,0,150,150);
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
  const X=Math.max(0,Math.min(n-1,x+dx)),Y=Math.max(0,Math.min(n-1,y+dy)),d=ctx.getImageData(X,Y,1,1).data;
  g.fillStyle='rgb('+d[0]+','+d[1]+','+d[2]+')';g.fillRect((dx+2)*k,(dy+2)*k,k,k);
  if(dx===0&&dy===0){g.strokeStyle='#fff';g.lineWidth=3;g.strokeRect(60+1.5,60+1.5,27,27)}
 }
}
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
function logRun(info){state.logs.push(info);const row=document.createElement('tr');for(const v of [state.logs.length,info.reference,info.strength+'%',info.size+' px',info.detail?'Detail':'Raw',info.ms.toFixed(0)+' ms',info.diff.toFixed(1)+' / 255']){const td=document.createElement('td');td.textContent=v;row.append(td)}if(state.logs.length===1)$('history').replaceChildren();$('history').prepend(row);$('export-log').disabled=false}
async function run(){
 if(state.busy||!state.ready)return;setBusy(true);invalidate('Preparing local model…');
 let input=null,refTensor=null,refVec=null,contentVec=null,blend=null,out=null;
 try{
  const {styleNet,transformNet}=await loadNeuralModels(msg=>status(msg));
  status('Running both pretrained networks on this device…');
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const n=content.width,percent=+$('strength').value,alpha=percent/100,t0=performance.now();
  // The only operations learned from data are the graph models themselves.
  input=tf.tidy(()=>preprocess(content));refTensor=tf.tidy(()=>preprocess(reference));const tPrep=performance.now();
  refVec=tf.tidy(()=>styleNet.predict(refTensor));contentVec=tf.tidy(()=>styleNet.predict(input));
  blend=tf.tidy(()=>refVec.mul(alpha).add(contentVec.mul(1-alpha)));const tStyle=performance.now();
  out=tf.tidy(()=>transformNet.predict([input,blend]).squeeze().clipByValue(0,1));const tTransform=performance.now();
  const img=makeCanvas(n);await tf.browser.toPixels(out,img);const tDone=performance.now(),ms=tDone-t0;state.timing=[{label:'Preprocessing',value:tPrep-t0},{label:'Style predictor',value:tStyle-tPrep},{label:'Image transformer',value:tTransform-tStyle},{label:'Pixel conversion',value:tDone-tTransform}];qualityProbe(content,img);const detail=$('detail').checked;if(detail)finishPortrait(img,content);const diff=qualityProbe(content,img);
  const g=result.getContext('2d');g.clearRect(0,0,1024,1024);g.imageSmoothingQuality='high';g.drawImage(img,0,0,1024,1024);
  $('input-shape').textContent=arrayShape(input.shape);$('style-shape').textContent=arrayShape(refVec.shape);$('output-shape').textContent=arrayShape(out.shape);
  $('backend').textContent=tf.getBackend().toUpperCase();$('inference-time').textContent=(ms/1000).toFixed(2)+' s';$('tensor-memory').textContent=(tf.memory().numBytes/1024/1024).toFixed(1)+' MB';$('pixel-diff').textContent=diff.toFixed(1);
  result.hidden=false;$('result-empty').hidden=true;state.hasResult=true;$('result-label').textContent=n+'px model output · upscaled to 1024px';status('Style applied locally. Your experiment has been recorded.');
  logRun({reference:state.refName,strength:percent,size:n,detail,ms,diff,backend:tf.getBackend()});
 }catch(e){console.error(e);status('Could not apply style: '+(e.message||'model error')+'. Try changing the reference or resolution.',true)}
 finally{for(const t of [input,refTensor,refVec,contentVec,blend,out])t?.dispose();setBusy(false)}
}
function downloadBlob(blob,filename){if(!blob){status('Export failed. Try again.',true);return}const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)}
function exportLog(){if(!state.logs.length)return;const esc=v=>'"'+String(v).replace(/"/g,'""')+'"';let csv='run,reference,strength_percent,input_px,detail_finish,inference_ms,mean_abs_rgb_diff,backend\n';csv+=state.logs.map((r,i)=>[i+1,r.reference,r.strength,r.size,r.detail,r.ms.toFixed(2),r.diff.toFixed(3),r.backend].map(esc).join(',')).join('\n');downloadBlob(new Blob([csv],{type:'text/csv'}),'portrait-remix-experiments.csv')}
async function initialize(){setBusy(true);try{[state.photo,state.style]=await Promise.all([loadImage('sample-abstract.svg'),loadImage('reference/warm.jpg')]);state.ready=true;redrawPhoto();redrawStyle();invalidate()}catch(e){status('Demo could not load. Refresh or use the classic studio.',true)}finally{setBusy(false)}}
$('content-file').addEventListener('change',e=>changeFile(e.target,'content'));$('style-file').addEventListener('change',e=>changeFile(e.target,'style'));
document.querySelectorAll('[data-ref]').forEach(b=>b.addEventListener('click',()=>selectPreset(b.dataset.ref)));
$('strength').addEventListener('input',()=>{$('strength-value').textContent=$('strength').value+'%';invalidate('Strength changed. Apply style to run again.')});
$('detail').addEventListener('change',()=>invalidate('Finishing changed. Apply style to run again.'));
$('resolution').addEventListener('change',()=>{redrawPhoto();invalidate('Input size changed. Apply style to run again.')});
$('use-demo').addEventListener('click',async()=>{if(state.busy)return;setBusy(true);try{state.photo=await loadImage('sample-abstract.svg');$('content-label').textContent='Demo portrait · or choose your own';redrawPhoto();invalidate()}catch(e){status(e.message,true)}finally{setBusy(false)}});
content.addEventListener('click',e=>{const rect=content.getBoundingClientRect();$('pixel-x').value=Math.min(content.width-1,Math.floor((e.clientX-rect.left)/rect.width*content.width));$('pixel-y').value=Math.min(content.height-1,Math.floor((e.clientY-rect.top)/rect.height*content.height));inspectPixel()});
$('pixel-x').addEventListener('input',inspectPixel);$('pixel-y').addEventListener('input',inspectPixel);
$('apply').addEventListener('click',run);$('export').addEventListener('click',()=>{if(state.hasResult&&!state.busy)result.toBlob(b=>downloadBlob(b,'portrait-remix-tensorflow.png'),'image/png')});$('export-log').addEventListener('click',exportLog);
window.PortraitLab={loadFile:loadLocalFile,getState:()=>({busy:state.busy,ready:state.ready,hasResult:state.hasResult,timing:state.timing,status:$('run-status').textContent,error:$('run-status').classList.contains('error'),demo:$('content-label').textContent.startsWith('Demo')})};
initialize();
