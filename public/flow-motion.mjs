// Keep semantic nodes and controls alive when their content changes.
// Layout motion is applied only to question/summary transitions, not keystrokes.
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const key=n=>{
 if(n.nodeType!==1)return '';
 const d=n.dataset;
 if(d.flowKey)return 'flow:'+d.flowKey;
 if(n.id)return 'id:'+n.id;
 if(d.bind)return 'bind:'+d.bind;
 if(d.action)return ['action',d.action,d.id,d.path,d.value,d.delta,d.location,d.section,d.op,d.kind,d.index,d.field,d.dir].join(':');
 if(n.classList.contains('editor-line'))return 'editor:'+ (n.querySelector('[data-bind]')?.dataset.bind?.split('.').slice(0,2).join('.')||'');
 if(n.classList.contains('field'))return 'field:'+(n.querySelector('[data-bind]')?.dataset.bind||n.querySelector('input,select,textarea')?.id||'');
 return '';
};
const same=(a,b)=>a.nodeType===b.nodeType&&(a.nodeType!==1||(a.tagName===b.tagName&&(!key(a)&&!key(b)||key(a)===key(b))));
function patch(a,b){
 if(a.nodeType===3||a.nodeType===8){if(a.nodeValue!==b.nodeValue)a.nodeValue=b.nodeValue;return;}
 if(b.hasAttribute('data-external')){for(const attr of [...b.attributes])if(a.getAttribute(attr.name)!==attr.value)a.setAttribute(attr.name,attr.value);return;}
 const preserveOpen=a.tagName==='DETAILS'&&a.open;
 for(const attr of [...a.attributes])if(!b.hasAttribute(attr.name)&&!(attr.name==='open'&&preserveOpen))a.removeAttribute(attr.name);
 for(const attr of [...b.attributes])if(a.getAttribute(attr.name)!==attr.value)a.setAttribute(attr.name,attr.value);
 if(a instanceof HTMLInputElement){
  if(a.type==='checkbox'||a.type==='radio')a.checked=b.checked;
  if(a.value!==b.value&&document.activeElement!==a)a.value=b.value;
  return;
 }
 if(a instanceof HTMLTextAreaElement){if(a.value!==b.value&&document.activeElement!==a)a.value=b.value;return;}
 patchChildren(a,b);
 if(a instanceof HTMLSelectElement&&a.value!==b.value)a.value=b.value;
}
function patchChildren(root,source){
 const previous=[...root.childNodes];const used=new Set();
 let at=root.firstChild;
 for(const n of [...source.childNodes]){
  const k=key(n);
  let old=k?previous.find(x=>!used.has(x)&&same(x,n)):at&&previous.includes(at)&&!used.has(at)&&same(at,n)?at:previous.find(x=>!used.has(x)&&same(x,n));
  if(old){used.add(old);if(old!==at)root.insertBefore(old,at);patch(old,n);at=old.nextSibling;}
  else{const clone=n.cloneNode(true);root.insertBefore(clone,at);at=clone.nextSibling;}
 }
 for(const n of previous)if(!used.has(n))n.remove();
}
export function patchMarkup(root,html){
 const tpl=document.createElement('template');tpl.innerHTML=html;patchChildren(root,tpl.content);
}
const activeAnimations=new Set();
function animate(node,frames,opts){
 if(!node.animate||reduced())return;
 const a=node.animate(frames,{duration:270,easing:'cubic-bezier(.22,.8,.25,1)',...opts});
 activeAnimations.add(a);a.finished.catch(()=>{}).finally(()=>activeAnimations.delete(a));return a;
}
export function cancelFlowMotion(){
 for(const a of activeAnimations)a.cancel();activeAnimations.clear();
 for(const ghost of document.querySelectorAll('.flow-motion-ghost'))ghost.remove();
}
export function captureFlow(root){
 cancelFlowMotion();
 const entries=new Map();
 for(const node of root.querySelectorAll(':scope > [data-flow-key]')){
  const rect=node.getBoundingClientRect();
  const html=node.cloneNode(true);for(const el of html.querySelectorAll('[data-external]'))el.replaceChildren();entries.set(node.dataset.flowKey,{rect,active:node.classList.contains('question-card'),html});
 }
 return entries;
}
export function playFlow(root,before){
 if(reduced()||!before?.size)return;
 const topbar=document.querySelector('.topbar')?.getBoundingClientRect().bottom||0;
 for(const node of root.querySelectorAll(':scope > [data-flow-key]')){
  const old=before.get(node.dataset.flowKey),now=node.getBoundingClientRect(),isActive=node.classList.contains('question-card');
  if(!old){if(isActive)animate(node,[{opacity:0,transform:'translateY(-14px)'},{opacity:1,transform:'translateY(0)'}]);continue;}
  const dy=old.rect.top-now.top,dx=old.rect.left-now.left;
  if(old.active&&!isActive&&old.rect.bottom>topbar&&old.rect.top<innerHeight){
   const ghost=old.html;
   ghost.classList.add('flow-motion-ghost');ghost.setAttribute('aria-hidden','true');ghost.inert=true;
   for(const el of ghost.querySelectorAll('[id]'))el.removeAttribute('id');
   Object.assign(ghost.style,{position:'fixed',left:old.rect.left+'px',top:old.rect.top+'px',width:old.rect.width+'px',height:old.rect.height+'px',margin:'0',overflow:'hidden',zIndex:'8',pointerEvents:'none',transformOrigin:'top left'});
   document.body.append(ghost);
   const shrink=Math.max(.08,now.height/Math.max(1,old.rect.height));
   const a=animate(ghost,[{transform:'translate(0,0) scaleY(1)',opacity:.9},{transform:'translate('+(-dx)+'px,'+(-dy)+'px) scaleY('+shrink+')',opacity:0}],{duration:250});
   if(a)a.finished.catch(()=>{}).finally(()=>ghost.remove());else ghost.remove();
   animate(node,[{transform:'translateY('+Math.max(-100,Math.min(100,dy))+'px)',opacity:.2},{transform:'translateY(0)',opacity:1}]);
  }else if(isActive&&!old.active){
   animate(node,[{opacity:.5,transform:'translateY('+Math.min(40,Math.max(-24,dy))+'px)'},{opacity:1,transform:'translateY(0)'}]);
  }else if(Math.abs(dy)>2&&Math.abs(dy)<innerHeight){
   animate(node,[{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'translate(0,0)'}]);
  }
 }
}
