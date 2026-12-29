'use strict';
// Browser-locally load the two provided pretrained style-transfer networks.
let localModels=null, loadingModels=null;
async function loadNeuralModels(report){
 if(localModels)return localModels;
 if(loadingModels)return loadingModels;
 loadingModels=(async()=>{
    report('Loading neural engine (first time only, about 15 MB)…');
    if(!window.tf){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/tf-4.22.0.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('Local TensorFlow library could not load'));document.head.appendChild(s)})}
    if(!tf.wasm){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./vendor/tf-backend-wasm.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('Local WASM backend could not load'));document.head.appendChild(s)})}
    tf.wasm.setWasmPaths('./vendor/');
    if(!(await tf.setBackend('wasm')))throw new Error('WASM backend could not initialize');
    await tf.ready();
    const root='./models/';
    const [styleNet,transformNet]=await Promise.all([
      tf.loadGraphModel(root+'saved_model_style_js/model.json'),
      tf.loadGraphModel(root+'saved_model_transformer_separable_js/model.json')
    ]);
    localModels={styleNet,transformNet};return localModels;
 })();
 try{return await loadingModels}catch(e){loadingModels=null;throw e}
}
