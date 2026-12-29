'use strict';
const $=id=>document.getElementById(id);
const trainingX=[-1,-.8,-.6,-.4,-.2,0,.2,.4,.6,.8,1],testX=[-.9,-.5,.1,.9],f=x=>2*x+1;
let model=null,busy=false,history=[],losses=[],runNumber=0,params=null;
const chart=$('prediction-chart'),lossChart=$('loss-chart');
function status(msg,error=false){$('training-status').textContent=msg;$('training-status').classList.toggle('error',error)}
function axes(c,xmin,xmax,ymin,ymax,xlabel,ylabel){
 const g=c.getContext('2d'),w=c.width,h=c.height,p={l:56,r:20,t:24,b:44};g.fillStyle='#111713';g.fillRect(0,0,w,h);
 const X=x=>p.l+(x-xmin)/(xmax-xmin)*(w-p.l-p.r),Y=y=>h-p.b-(y-ymin)/(ymax-ymin)*(h-p.t-p.b);
 g.font='12px system-ui';g.textAlign='right';g.fillStyle='#abb3a8';g.strokeStyle='#303a31';g.lineWidth=1;
 for(let i=0;i<=5;i++){const y=ymin+(ymax-ymin)*i/5;g.beginPath();g.moveTo(p.l,Y(y));g.lineTo(w-p.r,Y(y));g.stroke();g.fillText(y.toFixed(1),p.l-8,Y(y)+4)}
 g.textAlign='center';for(let i=0;i<=5;i++){const x=xmin+(xmax-xmin)*i/5;g.beginPath();g.moveTo(X(x),p.t);g.lineTo(X(x),h-p.b);g.stroke();g.fillText(Number(x.toFixed(2)),X(x),h-p.b+17)}
 g.fillStyle='#ccd2c8';g.fillText(xlabel,w/2,h-7);g.textAlign='left';g.fillText(ylabel,p.l,p.t-10);return {g,X,Y}
}
function drawPrediction(){
 const {g,X,Y}=axes(chart,-1.5,1.5,-2.5,4.5,'Input x','Output y');
 for(const [items,color] of [[trainingX,'#eee'],[testX,'#f2a564']]){g.fillStyle=color;for(const x of items){g.beginPath();g.arc(X(x),Y(f(x)),5,0,Math.PI*2);g.fill()}}
 if(params){g.strokeStyle='#d9ff68';g.lineWidth=3;g.beginPath();g.moveTo(X(-1.5),Y(params.w*(-1.5)+params.b));g.lineTo(X(1.5),Y(params.w*1.5+params.b));g.stroke()}
}
function drawLoss(){const max=Math.max(0.25,...losses)*1.06,{g,X,Y}=axes(lossChart,0,Math.max(5,+$('epochs').value),0,max,'Epoch','Mean squared error');if(!losses.length)return;g.strokeStyle='#d9ff68';g.lineWidth=2.5;g.beginPath();losses.forEach((l,i)=>i===0?g.moveTo(X(i+1),Y(l)):g.lineTo(X(i+1),Y(l)));g.stroke();g.fillStyle='#d9ff68';g.beginPath();g.arc(X(losses.length),Y(losses.at(-1)),4,0,Math.PI*2);g.fill()}
async function readWeights(){const [w,b]=model.getWeights();const a=await w.data(),bb=await b.data();return {w:a[0],b:bb[0]}}
function updateMetrics(loss){$('weight').textContent=params.w.toFixed(3);$('bias').textContent=params.b.toFixed(3);$('loss-number').textContent=Number.isFinite(loss)?loss.toFixed(5):'—';const mae=testX.reduce((sum,x)=>sum+Math.abs(f(x)-(params.w*x+params.b)),0)/testX.length;$('holdout').textContent=mae.toFixed(4);return mae}
function predict(){const x=+$('new-x').value;$('new-x-label').textContent=x.toFixed(1);$('true-y').textContent=f(x).toFixed(3);if(!params||!model){$('new-y').textContent='Train first';return}const result=tf.tidy(()=>model.predict(tf.tensor2d([[x]])).dataSync()[0]);$('new-y').textContent=result.toFixed(3)}
function setBusy(v){busy=v;['train-button','reset-button','epochs','learning-rate','new-x'].forEach(id=>$(id).disabled=v)}
function clearDisplay(){params=null;losses=[];for(const id of ['weight','bias','loss-number','holdout'])$(id).textContent='—';drawPrediction();drawLoss();predict()}
function disposeModel(){if(model){model.dispose();model=null}}
function appendRun(row){history.push(row);const tr=document.createElement('tr');for(const v of [++runNumber,row.epochs,row.rate,row.w.toFixed(3),row.b.toFixed(3),row.loss.toFixed(5),row.mae.toFixed(4)]){const td=document.createElement('td');td.textContent=v;tr.append(td)}if(history.length===1)$('train-history').replaceChildren();$('train-history').prepend(tr)}
async function train(){
 if(busy)return;setBusy(true);disposeModel();clearDisplay();let xs=null,ys=null,optimizer=null;
 try{
  status('Initializing TensorFlow.js CPU backend…');await tf.setBackend('cpu');await tf.ready();
  const epochs=+$('epochs').value,rate=+$('learning-rate').value;
  // Real synthetic examples; the y formula is used only to make targets, not to set weights.
  xs=tf.tensor2d(trainingX.map(x=>[x]));ys=tf.tensor2d(trainingX.map(x=>[f(x)]));
  model=tf.sequential();model.add(tf.layers.dense({units:1,inputShape:[1],kernelInitializer:tf.initializers.randomNormal({mean:0,stddev:.15,seed:42}),biasInitializer:'zeros'}));
  optimizer=tf.train.sgd(rate);model.compile({optimizer,loss:'meanSquaredError'});
  params=await readWeights();drawPrediction();updateMetrics(NaN);status('Training from initialized weights…');
  await model.fit(xs,ys,{epochs,batchSize:trainingX.length,shuffle:false,callbacks:{onEpochEnd:async(epoch,logs)=>{const loss=Number(logs.loss);if(!Number.isFinite(loss))throw Error('Training became unstable. Try a smaller learning rate.');losses.push(loss);params=await readWeights();drawPrediction();drawLoss();updateMetrics(loss);status('Epoch '+(epoch+1)+' of '+epochs+' · loss '+loss.toFixed(5));await new Promise(r=>setTimeout(r,24))}}});
  params=await readWeights();const loss=losses.at(-1),mae=updateMetrics(loss);drawPrediction();predict();appendRun({epochs,rate,w:params.w,b:params.b,loss,mae});
  status('Training complete. The model weights were updated using your synthetic examples. Try a new x below.');
 }catch(e){console.error(e);status(e.message||'Training failed.',true);disposeModel();clearDisplay()}
 finally{xs?.dispose();ys?.dispose();setBusy(false)}
}
$('train-button').addEventListener('click',train);$('reset-button').addEventListener('click',()=>{if(busy)return;disposeModel();clearDisplay();status('Model reset. Run history remains for comparison.')});$('new-x').addEventListener('input',()=>{if(!busy)predict()});$('epochs').addEventListener('change',drawLoss);clearDisplay();
