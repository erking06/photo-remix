/* Minimal anonymous event capture. No SDK, cookies, replay, DOM capture, or photo data. */
(() => {
  'use strict';
  const config=window.PhotoRemixAnalyticsConfig||{};
  const liveHosts=new Set(['photoremix.co','www.photoremix.co']);
  const looks=new Set(['comic','pixel','mosaic','custom']);
  const events=new Set(['site visited','photo selected','example selected','look rendered','download started','render failed','photo rejected','download failed']);
  const preference='photo-remix-usage-opt-out';
  let id;
  const optedOut=()=>{try{return localStorage.getItem(preference)==='1'}catch{return false}};
  const privacySignal=()=>navigator.globalPrivacyControl===true||navigator.doNotTrack==='1'||window.doNotTrack==='1';
  const enabled=()=>liveHosts.has(location.hostname)&&!privacySignal()&&!optedOut()&&typeof config.token==='string'&&config.token.startsWith('phc_')&&config.host==='https://us.i.posthog.com';
  const page=location.pathname==='/faq.html'?'faq':'tool';
  const test=new URLSearchParams(location.search).get('analytics-test')==='1';
  function source(){
    try{const u=new URL(document.referrer);return liveHosts.has(u.hostname)?'internal':u.hostname}
    catch{return 'direct'}
  }
  function capture(event,props={}){
    try{
      if(!events.has(event)||!enabled())return;
      id ||= crypto.randomUUID();
      const properties={'$process_person_profile':false,'$geoip_disable':true,'$current_url':'https://'+location.hostname+(page==='faq'?'/faq.html':'/'),'$host':location.hostname,'$pathname':page==='faq'?'/faq.html':'/','page':page,'referrer_domain':source(),'is_test':test,'app_version':'20'};
      if(looks.has(props.look))properties.look=props.look;
      if(['photo','example','custom_style'].includes(props.source))properties.source=props.source;
      if(['input','render','export'].includes(props.stage))properties.stage=props.stage;
      // Allowlisted categorical data only. No file names, image bytes, image sizes, errors, or user identifiers.
      fetch(config.host+'/i/v0/e/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({api_key:config.token,distinct_id:id,event,properties}),credentials:'omit',referrerPolicy:'no-referrer',keepalive:true}).catch(()=>{});
    }catch{}
  }
  window.PhotoRemixAnalytics={capture};
  const toggle=document.getElementById('analytics-opt-out');
  if(toggle){
    toggle.checked=optedOut()||privacySignal();
    toggle.disabled=privacySignal();
    toggle.addEventListener('change',()=>{try{localStorage.setItem(preference,toggle.checked?'1':'0')}catch{};if(!toggle.checked)capture('site visited')})
  }
  capture('site visited');
})();
