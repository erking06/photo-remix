'use strict';
// Independent native controls; no third-party commercial UI package.
const tabButtons=[...document.querySelectorAll('[data-panel]')];
function showPanel(id){
 for(const b of tabButtons){const selected=b.dataset.panel===id;b.setAttribute('aria-pressed',String(selected));const panel=document.getElementById(b.dataset.panel);if(panel)panel.hidden=!selected}
 const next=document.getElementById('next-lesson');if(next)next.hidden=id==='creator';
}
tabButtons.forEach(b=>b.addEventListener('click',()=>showPanel(b.dataset.panel)));
showPanel('creator');
