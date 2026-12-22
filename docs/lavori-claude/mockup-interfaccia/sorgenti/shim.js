import {h,render,Component as C} from 'preact';
window.DCLogic=class{constructor(p){this.props=p||{}}setState(u,cb){const n=typeof u==='function'?u(this.state,this.props):u;this.state=Object.assign({},this.state,n);window.__draw();cb&&cb()}forceUpdate(){window.__draw()}};
const get=(p,sc)=>{p=p.trim();if(p==='true')return true;if(p==='false')return false;if(/^-?[\d.]+$/.test(p))return +p;let v=sc;for(const k of p.split('.')){v=v==null?undefined:v[k]}if(v===undefined)console.error('HOLE vuoto: '+p);return v};
const val=(s,sc)=>{const m=s.match(/^\s*\{\{([^}]*)\}\}\s*$/);return m?get(m[1],sc):s.replace(/\{\{([^}]*)\}\}/g,(_,p)=>get(p,sc))};
function R(n,sc,key){if(n.nodeType===3)return n.data.includes('{{')?String(val(n.data,sc)):n.data;if(n.nodeType!==1)return null;const t=n.localName;const kids=(s)=>[...n.childNodes].map((c,i)=>R(c,s,i));
 if(t==='sc-for'){const l=val(n.getAttribute('list'),sc)||[],as=n.getAttribute('as');return l.map((x,i)=>[...n.childNodes].map((c,j)=>R(c,Object.assign(Object.create(sc),{[as]:x,$index:i}),i+'-'+j)))}
 if(t==='sc-if')return val(n.getAttribute('value'),sc)?kids(sc):null;
 const a={key};for(const x of n.attributes){let v=val(x.value,sc);let nm=x.name;if(/^on/.test(nm)){nm=nm.toLowerCase()}a[nm]=v}
 return h(n.tagName===n.tagName.toUpperCase()?t:n.tagName,a,kids(sc))}
document.addEventListener('DOMContentLoaded',()=>{const x=document.querySelector('x-dc'),hm=x.querySelector('helmet');document.head.append(...hm.childNodes);hm.remove();const tpl=x.cloneNode(true);x.remove();
const src=document.querySelector('script[data-dc-script]').textContent;const K=new Function(src+'\nreturn Component')();const inst=new K({});const root=document.createElement('div');document.body.prepend(root);
window.__draw=()=>render(h('div',null,[...tpl.childNodes].map((c,i)=>R(c,inst.renderVals(),i))),root);__draw();inst.componentDidMount&&inst.componentDidMount();
});