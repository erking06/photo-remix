(function(){
  let selected='dark';
  try{selected=localStorage.getItem('portrait-remix-theme')||'dark'}catch{}
  if(selected!=='light'&&selected!=='dark')selected='dark';
  document.documentElement.dataset.theme=selected;
  function updateThemeColor(){const meta=document.querySelector('meta[name=theme-color]');if(meta)meta.content=selected==='dark'?'#111111':'#f4f4f4'}
  updateThemeColor();
  const moon='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><path d="M20.8 14.5A8.9 8.9 0 0 1 9.5 3.2 9 9 0 1 0 20.8 14.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  const sun='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4.5" stroke="currentColor" stroke-width="1.7"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  function mount(){
    const nav=document.querySelector('header nav');if(!nav)return;
    const btn=document.createElement('button');btn.type='button';btn.className='theme-toggle'; 
    function apply(){const dark=selected==='dark';document.documentElement.dataset.theme=selected;updateThemeColor();btn.innerHTML=dark?sun:moon;btn.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');btn.title=dark?'Light mode':'Dark mode';btn.setAttribute('aria-pressed',String(dark));}
    btn.addEventListener('click',()=>{selected=selected==='dark'?'light':'dark';try{localStorage.setItem('portrait-remix-theme',selected)}catch{}apply()});nav.append(btn);apply();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
