"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),ue=require("@opencode/plugin/gui"),o=require("solid-js"),t=require("effect"),Ba=require("@opencode/plugin/rpc"),Ua=32*1024*1024;class Fa{tail=new Uint8Array(0);push(i){const n=new Uint8Array(this.tail.length+i.length);n.set(this.tail),n.set(i,this.tail.length);const s=[];let l=0;for(;n.length-l>=4;){const m=new DataView(n.buffer,n.byteOffset+l,4).getUint32(0);if(m>Ua)throw new Error(`Android frame is too large: ${m} bytes.`);if(n.length-l-4<m)break;s.push(n.slice(l+4,l+4+m)),l+=4+m}return this.tail=n.slice(l),s}}var Ha=e.template("<canvas class=oc-sim-stream>");const Zt=[250,500,1e3,2e3,3e3],Wa=3e3;function Xa(a){let i;const[n,s]=o.createSignal(!1);let l=!1,m=0,_,S,A,R=!1,L,$=!1;function z(T){$!==T&&($=T,a.onLive(T))}async function O(T){if(R){L=T;return}R=!0;try{const V=new ArrayBuffer(T.byteLength);new Uint8Array(V).set(T);const C=await createImageBitmap(new Blob([V],{type:"image/png"}));if(l){C.close();return}i&&((i.width!==C.width||i.height!==C.height)&&(i.width=C.width,i.height=C.height),i.getContext("2d",{alpha:!1})?.drawImage(C,0,0,i.width,i.height)),C.close(),n()||a.onPainted?.(),s(!0),z(!0),A&&clearTimeout(A),A=setTimeout(()=>{l||z(!1)},Wa)}catch{}finally{if(R=!1,L&&!l){const V=L;L=void 0,O(V)}}}function P(T){m+=1;const V=m;_?.abort(),_=void 0,S&&clearTimeout(S),S=void 0,L=void 0;let C=0;const b=async()=>{if(l||m!==V)return;_=new AbortController;try{const k=await fetch(T,{signal:_.signal,cache:"no-store",credentials:"omit"});if(!k.ok||!k.body)throw new Error(`The Android stream responded with ${k.status}.`);const F=k.body.getReader(),H=new Fa;for(;!l&&m===V;){const{value:Q,done:Z}=await F.read();if(Z)break;if(Q)for(const ee of H.push(Q))R?L=ee:O(ee)}}catch{}if(l||m!==V)return;const y=Zt[Math.min(C,Zt.length-1)];C+=1,S=setTimeout(()=>{b()},y)};b()}return o.createEffect(()=>{const T=a.url;!T||typeof createImageBitmap!="function"||P(T)}),o.onCleanup(()=>{l=!0,m+=1,_?.abort(),S&&clearTimeout(S),A&&clearTimeout(A),S=void 0,A=void 0,L=void 0}),(()=>{var T=Ha();return e.use(V=>{i=V},T),e.effect(V=>{var C=a.live?"true":"false",b=n()?"true":"false";return C!==V.e&&e.setAttribute(T,"data-live",V.e=C),b!==V.t&&e.setAttribute(T,"data-painted",V.t=b),V},{e:void 0,t:void 0}),T})()}function St(a,i){return i.find(n=>n.id===a)?.deviceTypes??[]}function ja(a,i,n){return St(i,a).find(s=>s.id===n)?.name??"New Simulator"}function Ya(a){const i=a.reduce((s,l)=>l.deviceTypes.length>0&&(s===void 0||l.deviceTypes.length>s.deviceTypes.length)?l:s,void 0),n=i?.deviceTypes[0];if(!(!i||!n))return{runtimeId:i.id,deviceTypeId:n.id,name:n.name}}function qa(a,i,n){const s=a[0],l=i.find(m=>m.id==="pixel_9"||/^pixel 9$/i.test(m.name.trim()))??i.find(m=>/pixel/i.test(`${m.id} ${m.name}`))??i[0];if(!(!s||!l))return{image:s,deviceId:l.id,name:oa(l,n)}}function Ka(a,i,n){return St(i,a).some(s=>s.id===n)}function Za(a,i,n,s){return a.includes(n)&&i.some(l=>l.id===s)}function Ga(a,i,n){return!i||a?"loading":(n==="ios"?i.iosError:i.android.error)?"error":(n==="ios"?i.ios.length:i.android.images.length)===0?"empty":"form"}function Ja(a){const i=a.split(";");if(i[0]!=="system-images"||i.length<4)return a;const[,n,s,l]=i,m=n.replace(/^android-/,""),S={default:"AOSP",google_apis:"Google APIs",google_apis_playstore:"Play Store",google_apis_playstore_ps16k:"Play Store (16 KB)"}[s]??s.replace(/_/g," ");return`Android ${m} · ${S} · ${l}`}function ra(a){const i=a.trim();return i.length>=1&&i.length<=64}function Qa(a,i,n){const s=a??{ios:[],android:{images:[],devices:[]}},l=n.platform??s.platform;return i==="ios"?{ios:n.ios,android:s.android,...l?{platform:l}:{},...n.iosError?{iosError:n.iosError}:{}}:{ios:s.ios,android:n.android,...s.iosError?{iosError:s.iosError}:{},...l?{platform:l}:{}}}function oa(a,i){const n=(a?.name??"").trim().replace(/[^A-Za-z0-9._-]+/g,"_").replace(/^_+|_+$/g,""),s=n===""?"Android_AVD":n;if(!i.includes(s))return s;for(let l=2;;l+=1){const m=`${s}_${l}`;if(!i.includes(m))return m}}function ca(a,i,n){return i<=0?-1:a<0?n?i-1:0:n?(a-1+i)%i:(a+1)%i}function sa(a,i){if(a==="Escape")return i?"block":"close";if(a==="Tab")return"focus"}var en=e.template("<div class=oc-sim-add-backdrop>"),tn=e.template("<div class=oc-sim-add-note>Loading simulator choices…"),pt=e.template("<div class=oc-sim-add-error>"),Gt=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),an=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device type</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>iOS version</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),nn=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-add-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-add-title>Add simulator</span><div class=oc-sim-add-tabs><button type=button class=oc-sim-add-tab>iOS</button><button type=button class=oc-sim-add-tab>Android"),rn=e.template("<div class=oc-sim-add-note>No Android device profiles were found. Reinstall the Android command-line tools, then reopen this dialog."),on=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>System image</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),cn=e.template('<div class=oc-sim-add-note>No Android system images installed. Run:<code>sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"</code>Then reopen this dialog.'),Jt=e.template("<div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Close"),Je=e.template("<option>"),sn=e.template("<div class=oc-sim-add-note>No available iOS runtime. Install one in Xcode, then reopen this dialog."),ln=e.template("<button type=button class=oc-sim-add-button data-primary=true>Open Simulator app");function dn(a){const[i,n]=o.createSignal(""),[s,l]=o.createSignal(""),[m,_]=o.createSignal(""),[S,A]=o.createSignal(""),[R,L]=o.createSignal(""),[$,z]=o.createSignal(!1);let O,P;o.createEffect(o.on(()=>[a.open,a.platform,a.choices],()=>{if(!a.open)return;const x=a.choices;if(x)if(z(!1),a.platform==="ios"){const D=Ya(x.ios);l(D?.runtimeId??""),_(D?.deviceTypeId??""),n(D?.name??"")}else{const D=qa(x.android.images,x.android.devices,o.untrack(()=>a.existingNames));A(D?.image??""),L(D?.deviceId??""),n(D?.name??"")}})),o.createEffect(()=>{a.open&&queueMicrotask(()=>(O??P)?.focus())});const T=o.createMemo(()=>a.choices?.ios.find(x=>x.id===s())),V=o.createMemo(()=>T()?.deviceTypes??[]),C=o.createMemo(()=>ra(i())),b=o.createMemo(()=>C()&&(a.platform==="ios"?Ka(a.choices?.ios??[],s(),m()):Za(a.choices?.android.images??[],a.choices?.android.devices??[],S(),R()))),y=o.createMemo(()=>Ga(a.loading,a.choices,a.platform));o.createEffect(()=>{if(!a.open)return;const x=y();x==="form"||x==="loading"||queueMicrotask(()=>P?.focus())}),o.createEffect(()=>{if(!a.open)return;const x=D=>{const ie=sa(D.key,a.submitting);ie&&(D.preventDefault(),D.stopPropagation(),D.stopImmediatePropagation(),ie==="close"?a.onClose():ie==="focus"&&ee(D))};window.addEventListener("keydown",x,!0),o.onCleanup(()=>window.removeEventListener("keydown",x,!0))});const k=o.createMemo(()=>!a.loading&&a.choices!==void 0&&a.choices.android.devices.length===0);function F(x){l(x);const D=St(x,a.choices?.ios??[])[0];_(D?.id??""),$()||n(D?.name??ja(a.choices?.ios??[],x,""))}function H(x){_(x),$()||n(V().find(D=>D.id===x)?.name??"")}function Q(x){if(L(x),!$()){const D=a.choices?.android.devices.find(ie=>ie.id===x);n(D?oa(D,a.existingNames):"")}}function Z(){return P?Array.from(P.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(x=>x.getClientRects().length>0):[]}function ee(x){if(x.key!=="Tab")return;const D=Z();if(D.length===0){x.preventDefault(),P?.focus();return}const ie=document.activeElement,fe=ie instanceof HTMLElement?D.indexOf(ie):-1,be=ca(fe,D.length,x.shiftKey);be<0||(x.preventDefault(),D[be]?.focus())}function We(x){if(x.preventDefault(),!b()||a.loading||a.submitting)return;const D=i().trim();if(a.platform==="ios"){a.onCreate({platform:"ios",name:D,runtimeId:s(),deviceTypeId:m()});return}a.onCreate({platform:"android",name:D,image:S(),deviceId:R()})}return e.createComponent(o.Show,{get when(){return a.open},get children(){return[(()=>{var x=en();return x.$$click=()=>{a.submitting||a.onClose()},x})(),(()=>{var x=nn(),D=x.firstChild,ie=D.firstChild,fe=ie.nextSibling,be=fe.firstChild,ve=be.nextSibling;x.$$click=E=>E.stopPropagation();var Ne=P;return typeof Ne=="function"?e.use(Ne,x):P=x,be.$$click=()=>a.onPlatformChange("ios"),ve.$$click=()=>a.onPlatformChange("android"),e.insert(x,e.createComponent(o.Show,{get when(){return a.loading},get children(){return tn()}}),null),e.insert(x,e.createComponent(o.Show,{get when(){return a.error},get children(){var E=pt();return e.insert(E,()=>a.error),E}}),null),e.insert(x,e.createComponent(o.Show,{get when(){return a.platform==="ios"},get fallback(){return[e.createComponent(o.Show,{get when(){return a.choices?.android.error},children:E=>(()=>{var W=pt();return e.insert(W,E),W})()}),e.createComponent(o.Show,{get when(){return y()==="form"||y()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return y()==="empty"},get children(){return cn()}}),(()=>{var E=Jt(),W=E.firstChild;return e.addEventListener(W,"click",a.onClose,!0),E})()]},get children(){var E=on(),W=E.firstChild,re=W.firstChild,q=re.nextSibling,oe=W.nextSibling,Ie=oe.firstChild,ne=Ie.nextSibling,ke=oe.nextSibling,ce=ke.firstChild,G=ce.nextSibling,_e=ke.nextSibling,se=_e.firstChild,he=se.nextSibling;E.addEventListener("submit",We),q.$$input=p=>{n(p.currentTarget.value),z(!0)};var Le=O;return typeof Le=="function"?e.use(Le,q):O=q,e.insert(W,e.createComponent(o.Show,{get when(){return e.memo(()=>!C())()&&$()},get children(){return Gt()}}),null),ne.addEventListener("change",p=>Q(p.currentTarget.value)),e.insert(ne,e.createComponent(o.For,{get each(){return a.choices?.android.devices??[]},children:p=>(()=>{var N=Je();return e.insert(N,()=>p.name),e.effect(()=>N.selected=p.id===R()),e.effect(()=>N.value=p.id),N})()})),e.insert(E,e.createComponent(o.Show,{get when(){return k()},get children(){return rn()}}),ke),G.addEventListener("change",p=>A(p.currentTarget.value)),e.insert(G,e.createComponent(o.For,{get each(){return a.choices?.android.images??[]},children:p=>(()=>{var N=Je();return N.value=p,e.setAttribute(N,"title",p),e.insert(N,()=>Ja(p)),e.effect(()=>N.selected=p===S()),N})()})),e.addEventListener(se,"click",a.onClose,!0),e.insert(he,()=>a.submitting?"Adding…":"Add"),e.effect(p=>{var N=a.submitting,j=a.submitting||k(),Se=S(),pe=a.submitting,xe=a.submitting,we=!b()||a.loading||a.submitting;return N!==p.e&&(q.disabled=p.e=N),j!==p.t&&(ne.disabled=p.t=j),Se!==p.a&&e.setAttribute(G,"title",p.a=Se),pe!==p.o&&(G.disabled=p.o=pe),xe!==p.i&&(se.disabled=p.i=xe),we!==p.n&&(he.disabled=p.n=we),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),e.effect(()=>q.value=i()),e.effect(()=>ne.value=R()),e.effect(()=>G.value=S()),E}})]},get children(){return[e.createComponent(o.Show,{get when(){return a.choices?.iosError},children:E=>(()=>{var W=pt();return e.insert(W,E),W})()}),e.createComponent(o.Show,{get when(){return y()==="form"||y()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return y()==="empty"},get children(){return sn()}}),(()=>{var E=Jt(),W=E.firstChild;return e.addEventListener(W,"click",a.onClose,!0),e.insert(E,e.createComponent(o.Show,{get when(){return y()==="empty"},get children(){var re=ln();return e.addEventListener(re,"click",a.onOpenSimulatorApp,!0),re}}),null),E})()]},get children(){var E=an(),W=E.firstChild,re=W.firstChild,q=re.nextSibling,oe=W.nextSibling,Ie=oe.firstChild,ne=Ie.nextSibling,ke=oe.nextSibling,ce=ke.firstChild,G=ce.nextSibling,_e=ke.nextSibling,se=_e.firstChild,he=se.nextSibling;E.addEventListener("submit",We),q.$$input=p=>{n(p.currentTarget.value),z(!0)};var Le=O;return typeof Le=="function"?e.use(Le,q):O=q,e.insert(W,e.createComponent(o.Show,{get when(){return e.memo(()=>!C())()&&$()},get children(){return Gt()}}),null),ne.addEventListener("change",p=>H(p.currentTarget.value)),e.insert(ne,e.createComponent(o.For,{get each(){return V()},children:p=>(()=>{var N=Je();return e.insert(N,()=>p.name),e.effect(()=>N.selected=p.id===m()),e.effect(()=>N.value=p.id),N})()})),G.addEventListener("change",p=>F(p.currentTarget.value)),e.insert(G,e.createComponent(o.For,{get each(){return a.choices?.ios??[]},children:p=>(()=>{var N=Je();return e.insert(N,()=>p.name,null),e.insert(N,(()=>{var j=e.memo(()=>!!p.build);return()=>j()?` (${p.build})`:""})(),null),e.effect(()=>N.selected=p.id===s()),e.effect(()=>N.value=p.id),N})()})),e.addEventListener(se,"click",a.onClose,!0),e.insert(he,()=>a.submitting?"Adding…":"Add"),e.effect(p=>{var N=a.submitting,j=a.submitting||V().length===0,Se=a.submitting,pe=a.submitting,xe=!b()||a.loading||a.submitting;return N!==p.e&&(q.disabled=p.e=N),j!==p.t&&(ne.disabled=p.t=j),Se!==p.a&&(G.disabled=p.a=Se),pe!==p.o&&(se.disabled=p.o=pe),xe!==p.i&&(he.disabled=p.i=xe),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),e.effect(()=>q.value=i()),e.effect(()=>ne.value=m()),e.effect(()=>G.value=s()),E}})]}}),null),e.effect(E=>{var W=a.platform==="ios"?"true":"false",re=a.submitting,q=a.platform==="android"?"true":"false",oe=a.submitting;return W!==E.e&&e.setAttribute(be,"data-active",E.e=W),re!==E.t&&(be.disabled=E.t=re),q!==E.a&&e.setAttribute(ve,"data-active",E.a=q),oe!==E.o&&(ve.disabled=E.o=oe),E},{e:void 0,t:void 0,a:void 0,o:void 0}),x})()]}})}e.delegateEvents(["click","input"]);var mn=e.template("<div class=oc-sim-add-backdrop>"),un=e.template("<div class=oc-sim-add-error>"),hn=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),pn=e.template("<label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input>"),gn=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-lifecycle-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-lifecycle-title></span></div><p class=oc-sim-add-description></p><form class=oc-sim-add-form><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button>"),fn=e.template("<div class=oc-sim-add-note>");function bn(a,i){return a==="rename"?{title:"Rename simulator",description:`Choose a new name for ${i}. The UDID stays the same.`,action:"Rename",busy:"Renaming…",destructive:!1}:a==="erase"?{title:"Erase simulator",description:`This deletes every app, file and setting on ${i}.`,warning:"If it is running, it will be shut down first, and afterwards it stays shut down. You can’t undo this.",action:"Erase",busy:"Erasing…",destructive:!0}:a==="delete_avd"?{title:"Delete Android emulator",description:`This removes the AVD ${i} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete AVD",busy:"Deleting…",destructive:!0}:{title:"Delete simulator",description:`This removes ${i} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete",busy:"Deleting…",destructive:!0}}function vn(a){const[i,n]=o.createSignal("");let s,l;const m=o.createMemo(()=>bn(a.mode,a.deviceName)),_=o.createMemo(()=>ra(i())),S=o.createMemo(()=>a.mode!=="rename"||_());o.createEffect(()=>{a.open&&(n(a.mode==="rename"?a.deviceName:""),queueMicrotask(()=>{(a.mode==="rename"?s:l)?.focus()}))}),o.createEffect(()=>{if(!a.open)return;const $=z=>{const O=sa(z.key,a.submitting);O&&(z.preventDefault(),z.stopPropagation(),z.stopImmediatePropagation(),O==="close"?a.onClose():O==="focus"&&R(z))};window.addEventListener("keydown",$,!0),o.onCleanup(()=>window.removeEventListener("keydown",$,!0))});function A(){return l?Array.from(l.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter($=>$.getClientRects().length>0):[]}function R($){if($.key!=="Tab")return;const z=A();if(z.length===0){$.preventDefault(),l?.focus();return}const O=document.activeElement,P=O instanceof HTMLElement?z.indexOf(O):-1,T=ca(P,z.length,$.shiftKey);T<0||($.preventDefault(),z[T]?.focus())}function L($){$.preventDefault(),!(!S()||a.submitting)&&a.onSubmit(a.mode==="rename"?i().trim():void 0)}return e.createComponent(o.Show,{get when(){return a.open},get children(){return[(()=>{var $=mn();return $.$$click=()=>{a.submitting||a.onClose()},$})(),(()=>{var $=gn(),z=$.firstChild,O=z.firstChild,P=z.nextSibling,T=P.nextSibling,V=T.firstChild,C=V.firstChild,b=C.nextSibling;$.$$click=k=>k.stopPropagation();var y=l;return typeof y=="function"?e.use(y,$):l=$,e.insert(O,()=>m().title),e.insert(P,()=>m().description),e.insert($,e.createComponent(o.Show,{get when(){return a.error},get children(){var k=un();return e.insert(k,()=>a.error),k}}),T),T.addEventListener("submit",L),e.insert(T,e.createComponent(o.Show,{get when(){return a.mode==="rename"},get children(){var k=pn(),F=k.firstChild,H=F.nextSibling;H.$$input=Z=>n(Z.currentTarget.value);var Q=s;return typeof Q=="function"?e.use(Q,H):s=H,e.insert(k,e.createComponent(o.Show,{get when(){return e.memo(()=>!_())()&&i().length>0},get children(){return hn()}}),null),e.effect(()=>H.disabled=a.submitting),e.effect(()=>H.value=i()),k}}),V),e.insert(T,e.createComponent(o.Show,{get when(){return m().warning},children:k=>(()=>{var F=fn();return e.insert(F,k),F})()}),V),e.addEventListener(C,"click",a.onClose,!0),e.insert(b,(()=>{var k=e.memo(()=>!!a.submitting);return()=>k()?m().busy:m().action})()),e.effect(k=>{var F=a.submitting,H=m().destructive?void 0:"true",Q=m().destructive?"true":void 0,Z=!S()||a.submitting;return F!==k.e&&(C.disabled=k.e=F),H!==k.t&&e.setAttribute(b,"data-primary",k.t=H),Q!==k.a&&e.setAttribute(b,"data-destructive",k.a=Q),Z!==k.o&&(b.disabled=k.o=Z),k},{e:void 0,t:void 0,a:void 0,o:void 0}),$})()]}})}e.delegateEvents(["click","input"]);function Sn(a){let i;if(a[0]===0&&a[1]===0&&a[2]===0&&a[3]===1)i=4;else if(a[0]===0&&a[1]===0&&a[2]===1)i=3;else return;if(a[i]===void 0||(a[i]&31)!==7)return;const n=a[i+1],s=a[i+2],l=a[i+3];if(n===void 0||s===void 0||l===void 0)return;const m=_=>_.toString(16).padStart(2,"0");return`avc1.${m(n)}${m(s)}${m(l)}`}function xn(a){if(a.length===1)return a[0];let i=0;for(const l of a)i+=l.length;const n=new Uint8Array(i);let s=0;for(const l of a)n.set(l,s),s+=l.length;return n}function wn(a){const i=[];for(let n=0;n+3<a.length;n++)a[n]!==0||a[n+1]!==0||(a[n+2]===1?(i.push(n),n+=2):a[n+2]===0&&a[n+3]===1&&(i.push(n),n+=3));return i}function yn(a,i){const n=a[i]===0&&a[i+1]===0&&a[i+2]===0&&a[i+3]===1?i+4:a[i]===0&&a[i+1]===0&&a[i+2]===1?i+3:void 0;return n===void 0?void 0:a[n]&31}class gt{tail=new Uint8Array(0);push(i){if(i.length===0)return[];let n;this.tail.length===0?n=i:(n=new Uint8Array(this.tail.length+i.length),n.set(this.tail),n.set(i,this.tail.length));const s=[];let l=0;for(;n.length-l>=4;){const m=new DataView(n.buffer,n.byteOffset+l,4).getUint32(0);if(m===0||m>32*1024*1024)return this.tail=new Uint8Array(0),s;if(n.length-l-4<m)break;s.push(n.slice(l+4,l+4+m)),l+=4+m}return this.tail=l>=n.length?new Uint8Array(0):n.slice(l),s}}class ft{pending=[];codecValue;get codec(){return this.codecValue}frame(i){const n=wn(i);if(n.length===0)return;let s=!1,l=!1;for(let _=0;_<n.length;_++){const S=n[_],A=n[_+1]??i.length,R=yn(i,S);if(R===7){const L=Sn(i.subarray(S,A));L&&(this.codecValue=L)}R===5&&(s=!0),(R===1||R===5)&&(l=!0)}if(!l){this.pending.push(i);return}const m=this.pending.length>0?xn([...this.pending,i]):i;return this.pending=[],{data:m,key:s,...this.codecValue?{codec:this.codecValue}:{}}}}const $n=500,kn=16667;function la(){return typeof globalThis.VideoDecoder=="function"}class da{constructor(i,n){this.canvas=i,this.callbacks=n}canvas;parser=new ft;frames=new gt;callbacks;controller;decoder;context;config;timestamp=0;stopped=!1;live=!1;bytes=0;frameCount=0;start(i){this.stop(),this.stopped=!1,this.live=!1,this.bytes=0,this.frameCount=0,this.timestamp=0,this.parser=new ft,this.frames=new gt,this.connect(i)}stop(){this.stopped=!0,this.controller?.abort(),this.controller=void 0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0,this.live=!1}async connect(i){for(;!this.stopped;){this.resetTransport();const n=new AbortController;this.controller=n;try{const s=await fetch(i,{signal:n.signal,cache:"no-store",credentials:"omit"});if(!s.ok||!s.body)throw new Error(`The simulator stream responded with ${s.status}.`);const l=s.body.getReader();for(;!this.stopped;){const{value:m,done:_}=await l.read();if(_)break;this.bytes+=m.length;for(const S of this.frames.push(m)){const A=this.parser.frame(S);A&&(this.frameCount+=1,this.decode(A),this.callbacks.onFrame?.(this.frameCount,this.bytes))}}}catch(s){if(this.stopped||n.signal.aborted)return;this.live||this.callbacks.onError(s)}if(this.stopped)return;await new Promise(s=>setTimeout(s,$n))}}resetTransport(){this.frames=new gt,this.parser=new ft,this.timestamp=0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0}decode(i){const n=i.codec??this.parser.codec;if(!n)return;let s=this.decoder;try{(!s||this.config!==n)&&(s?.close(),s=new VideoDecoder({output:l=>this.present(l),error:l=>{this.stopped||this.callbacks.onError(l)}}),s.configure({codec:n,optimizeForLatency:!0,hardwareAcceleration:"prefer-hardware",avc:{format:"annexb"}}),this.decoder=s,this.config=n),s.decode(new EncodedVideoChunk({type:i.key?"key":"delta",timestamp:this.timestamp,data:i.data})),this.timestamp+=kn}catch(l){try{s?.close()}catch{}this.decoder===s&&(this.decoder=void 0,this.config=void 0),this.stopped||this.callbacks.onError(l)}}present(i){if(this.stopped){i.close();return}let n=!1;try{this.paint(i),this.callbacks.onPaint?.(i.displayWidth,i.displayHeight),n=!0}catch(s){this.callbacks.onError(s)}finally{i.close()}n&&!this.live&&(this.live=!0,this.callbacks.onLive())}paint(i){(this.canvas.width!==i.displayWidth||this.canvas.height!==i.displayHeight)&&(this.canvas.width=i.displayWidth,this.canvas.height=i.displayHeight),this.context??=this.canvas.getContext("2d",{alpha:!1})??void 0,this.context?.drawImage(i,0,0,this.canvas.width,this.canvas.height)}}function _n(a,i){return a===i}function Cn(a){return Math.min(a.width,a.height)>=600}function An(a){return a?520:360}function Vn(a,i){const n=i?Math.max(6,Math.min(10,a*.012)):7,s=i?Math.max(6,Math.min(18,a*.022)):Math.max(20,Math.min(37,a*.115));return{padding:n,screenRadius:s,bezelRadius:s+(i?5:7)}}function Ln(a){return!a.hasFrame&&!a.live&&!a.painted}function Qt(a){return a==="scrcpy"||a==="screenrecord"}function Dn(a){return a>=3}const ma=1e4;function Tn(a,i){return!i&&a>=ma}function En(a,i){return a==="ios"||a==="android"}function Mn(a,i){return{menu:a.menu===i?void 0:i,pickerOpen:!1}}function Rn(a){return{menu:void 0,pickerOpen:!a.pickerOpen}}function ea(a,i){const n=a.filter(s=>s.kind===i);return{booted:n.filter(s=>s.booted),available:n.filter(s=>!s.booted)}}var zn=e.template("<canvas class=oc-sim-stream>");function Pn(a){let i,n,s,l,m=!1,_=0,S=!1,A=0,R=!1;const[L,$]=o.createSignal(!1);function z(){s&&clearTimeout(s),s=void 0}function O(){l&&clearTimeout(l),l=void 0}function P(){O(),_=Date.now(),l=setTimeout(()=>{l=void 0,!(S||m)&&Tn(Date.now()-_,m)&&a.onFailed()},ma)}function T(V){if(S||!i)return;if(!la()){R||(R=!0,a.onUnavailable());return}n?.stop(),m=!1,P();const C=new da(i,{onLive:()=>{A=0,a.onLive(!0)},onPaint:()=>{m=!0,O(),L()||$(!0),a.onPainted()},onError:()=>{if(!S){if(A+=1,O(),C.stop(),n===C&&(n=void 0),Dn(A)){a.onFailed();return}z(),s=setTimeout(()=>T(a.url),300)}}});n=C,C.start(V)}return o.createEffect(()=>{const V=a.url;V&&(A=0,z(),T(V))}),o.onCleanup(()=>{S=!0,z(),O(),n?.stop(),n=void 0}),(()=>{var V=zn();return e.use(C=>{i=C},V),e.effect(C=>{var b=a.live?"true":"false",y=L()?"true":"false";return b!==C.e&&e.setAttribute(V,"data-live",C.e=b),y!==C.t&&e.setAttribute(V,"data-painted",C.t=y),C},{e:void 0,t:void 0}),V})()}const Nn=["message","detail","defect","error","cause"];function J(a,i=0){if(a instanceof Error)return a.message;if(typeof a=="string")return a;if(a&&typeof a=="object"&&i<4){const n=a;for(const s of Nn){const l=n[s];if(typeof l=="string"&&l.trim())return l;if(l instanceof Error)return l.message;if(l&&typeof l=="object"){const m=J(l,i+1);if(m&&m!=="[object Object]")return m}}try{const s=JSON.stringify(a);if(s&&s!=="{}")return s}catch{}}return String(a)}const Pe=t.Schema.Union([t.Schema.Literal("ios"),t.Schema.Literal("android")]),ua=t.Schema.Struct({id:t.Schema.String,kind:Pe,udid:t.Schema.optional(t.Schema.String),serial:t.Schema.optional(t.Schema.String),name:t.Schema.String,runtime:t.Schema.String,state:t.Schema.String,booted:t.Schema.Boolean,deviceTypeIdentifier:t.Schema.optional(t.Schema.String)}),In=t.Schema.Union([t.Schema.Literal("scrcpy"),t.Schema.Literal("screenrecord"),t.Schema.Literal("png")]),On=t.Schema.Union([t.Schema.Literal("light"),t.Schema.Literal("dark")]),ha=t.Schema.Union([t.Schema.Literal("live"),t.Schema.Literal("9:41"),t.Schema.Literal("9:41-full"),t.Schema.Literal("custom")]),Bn=t.Schema.Struct({appearance:t.Schema.Union([t.Schema.Literal("light"),t.Schema.Literal("dark"),t.Schema.Literal("unknown")]),statusBar:ha,slowAnimations:t.Schema.Boolean}),Un=t.Schema.Struct({text:t.Schema.optional(t.Schema.String)}),Fn=t.Schema.Struct({adb:t.Schema.Boolean,emulator:t.Schema.Boolean,gRPC:t.Schema.Boolean,video:t.Schema.optional(In),phase:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),bt=t.Schema.Struct({kind:t.Schema.optional(Pe),id:t.Schema.optional(t.Schema.String),udid:t.Schema.optional(t.Schema.String)}),Hn=t.Schema.Struct({width:t.Schema.Number,height:t.Schema.Number,scale:t.Schema.Number,orientation:t.Schema.String}),Wn=t.Schema.Struct({scale:t.Schema.Number,bitrate:t.Schema.Number,androidWidth:t.Schema.Number,macClipboard:t.Schema.Boolean}),Xn=t.Schema.Struct({scale:t.Schema.optional(t.Schema.Number),bitrate:t.Schema.optional(t.Schema.Number),androidWidth:t.Schema.optional(t.Schema.Number),macClipboard:t.Schema.optional(t.Schema.Boolean)}),jn=t.Schema.Struct({installed:t.Schema.Boolean,version:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),U=t.Schema.Struct({kind:t.Schema.optional(Pe),attached:t.Schema.optional(ua),display:t.Schema.optional(Hn),axe:t.Schema.optional(jn),android:t.Schema.optional(Fn),busy:t.Schema.Boolean,recording:t.Schema.Boolean,liveTouch:t.Schema.Boolean,settings:Wn,streamUrl:t.Schema.optional(t.Schema.String),streamFallbackUrl:t.Schema.optional(t.Schema.String),actor:t.Schema.optional(t.Schema.Union([t.Schema.Literal("agent"),t.Schema.Literal("human")])),action:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),Yn=t.Schema.Struct({png:t.Schema.String,pixelWidth:t.Schema.Number,pixelHeight:t.Schema.Number,width:t.Schema.Number,height:t.Schema.Number,scale:t.Schema.Number}),qn=t.Schema.Struct({text:t.Schema.String}),ta=t.Schema.Struct({path:t.Schema.String}),Ae=t.Schema.Struct({ok:t.Schema.Boolean}),Kn=t.Schema.Struct({id:t.Schema.String,name:t.Schema.String}),Zn=t.Schema.Struct({id:t.Schema.String,name:t.Schema.String,version:t.Schema.String,build:t.Schema.String,deviceTypes:t.Schema.Array(Kn)}),Gn=t.Schema.Struct({images:t.Schema.Array(t.Schema.String),devices:t.Schema.Array(t.Schema.Struct({id:t.Schema.String,name:t.Schema.String})),error:t.Schema.optional(t.Schema.String)}),Jn=t.Schema.Struct({ios:t.Schema.Array(Zn),android:Gn,iosError:t.Schema.optional(t.Schema.String),platform:t.Schema.optional(Pe)}),Qn=t.Schema.Struct({platform:t.Schema.optional(Pe)}),ei=t.Schema.Union([t.Schema.Struct({platform:t.Schema.Literal("ios"),name:t.Schema.String,runtimeId:t.Schema.String,deviceTypeId:t.Schema.String}),t.Schema.Struct({platform:t.Schema.Literal("android"),name:t.Schema.String,image:t.Schema.String,deviceId:t.Schema.String})]),$e=t.Schema.Struct({}),xt=Ba.Rpc.define({id:"ios-simulator",methods:{state:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(U)},setSettings:{input:t.Schema.toStandardSchemaV1(Xn),output:t.Schema.toStandardSchemaV1(U)},setVideo:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({kind:t.Schema.Literal("png")})),output:t.Schema.toStandardSchemaV1(U)},devices:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(t.Schema.Array(ua))},deviceCreationOptions:{input:t.Schema.toStandardSchemaV1(Qn),output:t.Schema.toStandardSchemaV1(Jn)},createDevice:{input:t.Schema.toStandardSchemaV1(ei),output:t.Schema.toStandardSchemaV1(U)},attach:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({kind:t.Schema.optional(Pe),id:t.Schema.optional(t.Schema.String),udid:t.Schema.optional(t.Schema.String),boot:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(U)},detach:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(U)},cancelBoot:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(U)},boot:{input:t.Schema.toStandardSchemaV1(bt),output:t.Schema.toStandardSchemaV1(U)},shutdown:{input:t.Schema.toStandardSchemaV1(bt),output:t.Schema.toStandardSchemaV1(U)},restart:{input:t.Schema.toStandardSchemaV1(bt),output:t.Schema.toStandardSchemaV1(U)},rename:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String),name:t.Schema.String})),output:t.Schema.toStandardSchemaV1(U)},erase:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(U)},deleteDevice:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(U)},deleteAvd:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({name:t.Schema.String})),output:t.Schema.toStandardSchemaV1(U)},screenshot:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(Yn)},saveScreenshot:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({open:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(ta)},startRecording:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(U)},stopRecording:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(ta)},addSimulator:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(U)},touchDown:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Ae)},touchMove:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Ae)},touchUp:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.optional(t.Schema.Number),y:t.Schema.optional(t.Schema.Number),unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Ae)},tap:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")])),hold:t.Schema.optional(t.Schema.Number)})),output:t.Schema.toStandardSchemaV1(U)},swipe:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({startX:t.Schema.Number,startY:t.Schema.Number,endX:t.Schema.Number,endY:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")])),duration:t.Schema.optional(t.Schema.Number)})),output:t.Schema.toStandardSchemaV1(U)},type:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({text:t.Schema.String})),output:t.Schema.toStandardSchemaV1(U)},button:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({button:t.Schema.Union([t.Schema.Literal("home"),t.Schema.Literal("lock"),t.Schema.Literal("siri"),t.Schema.Literal("side-button"),t.Schema.Literal("apple-pay"),t.Schema.Literal("volume-up"),t.Schema.Literal("volume-down"),t.Schema.Literal("back"),t.Schema.Literal("recents")])})),output:t.Schema.toStandardSchemaV1(U)},key:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({keycode:t.Schema.Number})),output:t.Schema.toStandardSchemaV1(U)},rotate:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({direction:t.Schema.optional(t.Schema.Union([t.Schema.Literal("left"),t.Schema.Literal("right")]))})),output:t.Schema.toStandardSchemaV1(U)},openUrl:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({url:t.Schema.String})),output:t.Schema.toStandardSchemaV1(U)},launch:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({bundleID:t.Schema.String,terminate:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(U)},install:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({path:t.Schema.String})),output:t.Schema.toStandardSchemaV1(U)},describe:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({mode:t.Schema.optional(t.Schema.Union([t.Schema.Literal("agent"),t.Schema.Literal("tree")]))})),output:t.Schema.toStandardSchemaV1(qn)},deviceOptions:{input:t.Schema.toStandardSchemaV1($e),output:t.Schema.toStandardSchemaV1(Bn)},setAppearance:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({appearance:On})),output:t.Schema.toStandardSchemaV1(U)},setStatusBar:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({mode:ha})),output:t.Schema.toStandardSchemaV1(U)},setSlowAnimations:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({enabled:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Ae)},setHardwareKeyboard:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({enabled:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Ae)},addMedia:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({paths:t.Schema.Array(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(Ae)},keyCombo:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({modifiers:t.Schema.Array(t.Schema.Number),keycode:t.Schema.Number})),output:t.Schema.toStandardSchemaV1(Ae)},clipboard:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({action:t.Schema.Union([t.Schema.Literal("get"),t.Schema.Literal("send")])})),output:t.Schema.toStandardSchemaV1(Un)},paste:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({fromMac:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Ae)}},events:{changed:{schema:t.Schema.toStandardSchemaV1(t.Schema.Struct({state:U}))},activity:{schema:t.Schema.toStandardSchemaV1(t.Schema.Struct({sessionID:t.Schema.String,active:t.Schema.Boolean,action:t.Schema.String}))}}});var ti=e.template('<svg><path d="M3.5 9.5 10 4l6.5 5.5V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z">'),ai=e.template('<svg><path d="M15.5 10H5"></path><path d="m9 5.5-4.5 4.5L9 14.5">'),ni=e.template("<svg><rect x=4 y=4 width=12 height=12 rx=1.6>"),ii=e.template('<svg><path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7"></path><path d="M15.5 3.8v3.4h-3.4">'),ri=e.template('<svg><path d="M3.5 7.5h2.2l1-1.8h6.6l1 1.8h2.2v7.7h-13z"></path><circle cx=10 cy=11.2 r=2.7>'),oi=e.template('<svg><rect x=3.5 y=6 width=9 height=8 rx=1.5></rect><path d="m12.5 8.4 4-2.1v7.4l-4-2.1z">'),ci=e.template('<svg><path d="m4 16 1-3.6 8.4-8.4a1.3 1.3 0 0 1 1.8 0l.8.8a1.3 1.3 0 0 1 0 1.8L7.6 15z"></path><path d="m12.6 4.8 2.6 2.6">'),si=e.template("<button type=button>"),li=e.template("<canvas class=oc-sim-stream>"),di=e.template("<video class=oc-sim-stream autoplay muted playsinline>"),mi=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name></span><span class=oc-sim-picker-runtime></span><span class=oc-sim-picker-check>"),ui=e.template('<button type=button class=oc-sim-zoom-fit aria-label="Zoom to fit">%'),hi=e.template("<span class=oc-sim-device-meta>"),pi=e.template("<div class=oc-sim-picker-heading>Booted"),gi=e.template("<div class=oc-sim-picker-heading>Available (will boot)"),fi=e.template("<div class=oc-sim-picker-heading>Android — running"),bi=e.template("<div class=oc-sim-picker-heading>Android — stopped"),vi=e.template("<div class=oc-sim-picker-empty>No simulators found. Create an AVD in Android Studio or a simulator in Xcode."),Si=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Detach simulator"),xi=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Shut down "),wi=e.template("<div class=oc-sim-picker><div class=oc-sim-picker-footer><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Add simulator…</span></button><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Refresh devices"),yi=e.template("<div class=oc-sim-menu-backdrop>"),$i=e.template("<button type=button class=oc-sim-menu-item><span>Undo</span><span class=oc-sim-menu-shortcut>⌘Z"),ki=e.template("<button type=button class=oc-sim-menu-item><span>Redo</span><span class=oc-sim-menu-shortcut>⇧⌘Z"),Ve=e.template("<div class=oc-sim-menu-divider>"),_i=e.template("<button type=button class=oc-sim-menu-item><span>Cut</span><span class=oc-sim-menu-shortcut>⌘X"),Ci=e.template("<button type=button class=oc-sim-menu-item><span>Copy</span><span class=oc-sim-menu-shortcut>⌘C"),Ai=e.template("<button type=button class=oc-sim-menu-item><span>Paste</span><span class=oc-sim-menu-shortcut>⌘V"),Vi=e.template("<button type=button class=oc-sim-menu-item><span>Delete</span><span class=oc-sim-menu-shortcut>⌫"),Li=e.template("<button type=button class=oc-sim-menu-item><span>Select all</span><span class=oc-sim-menu-shortcut>⌘A"),De=e.template("<span class=oc-sim-menu-check>✓"),Di=e.template("<button type=button class=oc-sim-menu-item><span>Use Mac clipboard when pasting"),Ti=e.template("<button type=button class=oc-sim-menu-item><span>Get clipboard"),Ei=e.template("<button type=button class=oc-sim-menu-item><span>Send clipboard"),Mi=e.template("<button type=button class=oc-sim-menu-item><span>Save screenshot"),Ri=e.template("<button type=button class=oc-sim-menu-item><span>Annotate screenshot"),aa=e.template("<button type=button class=oc-sim-menu-item><span>"),zi=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Light</span></button><button type=button class=oc-sim-menu-item><span>Dark"),Pi=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Appearance</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),Ni=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Show on-screen keyboard</span></button><button type=button class=oc-sim-menu-item><span>Use hardware keyboard"),Ii=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Keyboard</span><span class=oc-sim-menu-arrow>›"),Oi=e.template("<button type=button class=oc-sim-menu-item><span>Add photos, videos, or files…"),Bi=e.template("<button type=button class=oc-sim-menu-item><span>Slow animations"),Ui=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Live</span></button><button type=button class=oc-sim-menu-item><span>9:41</span></button><button type=button class=oc-sim-menu-item><span>9:41, full signal and battery"),Fi=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Status bar</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),Hi=e.template("<button type=button class=oc-sim-menu-item><span>Home"),Wi=e.template("<button type=button class=oc-sim-menu-item><span>Back"),Xi=e.template("<button type=button class=oc-sim-menu-item><span>Recents"),ji=e.template("<button type=button class=oc-sim-menu-item><span>Restart"),Yi=e.template("<button type=button class=oc-sim-menu-item><span>Shut down"),qi=e.template("<button type=button class=oc-sim-menu-item><span>Delete AVD…"),Ki=e.template("<button type=button class=oc-sim-menu-item><span>Launch emulator…"),Zi=e.template("<button type=button class=oc-sim-menu-item><span>Refresh devices"),Gi=e.template("<button type=button class=oc-sim-menu-item>Zoom in"),Ji=e.template("<button type=button class=oc-sim-menu-item>Zoom out"),Qi=e.template("<button type=button class=oc-sim-menu-item>Zoom to fit"),er=e.template("<button type=button class=oc-sim-menu-item>Simulator settings…"),tr=e.template("<div class=oc-sim-menu-pop>"),ar=e.template("<div class=oc-sim-notice><strong>AXe is needed for taps, typing, and live control.</strong><span>The screen still updates through simctl.</span><code>brew install cameroncooke/axe/axe</code><button type=button>Check again"),nr=e.template("<div class=oc-sim-notice><strong>Android SDK or adb is missing.</strong><span></span><a href=https://developer.android.com/studio target=_blank rel=noreferrer>Open Android Studio setup"),ir=e.template('<div class=oc-sim-hardware><button type=button class="oc-sim-hardware-button oc-sim-volume-down"title="Volume down"aria-label="Volume down"></button><button type=button class="oc-sim-hardware-button oc-sim-volume-up"title="Volume up"aria-label="Volume up"></button><button type=button class="oc-sim-hardware-button oc-sim-power"title=Power aria-label=Power>'),rr=e.template("<div class=oc-sim-screen-empty>"),or=e.template("<img class=oc-sim-shot>"),cr=e.template("<span class=oc-sim-ripple>"),sr=e.template("<button type=button class=oc-sim-busy-cancel>Cancel"),lr=e.template("<div class=oc-sim-busy><span class=oc-sim-spinner></span><span class=oc-sim-busy-text>"),dr=e.template("<div class=oc-sim-bezel><div class=oc-sim-screen>"),mr=e.template("<div class=oc-sim-error>"),ur=e.template("<div class=oc-sim><div class=oc-sim-menurow><button type=button class=oc-sim-menu>Edit <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>Device <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>View <span class=oc-sim-menu-chevron>⌄</span></button><div class=oc-sim-zoom></div></div><div class=oc-sim-device-row><button type=button class=oc-sim-device><span class=oc-sim-device-text><span class=oc-sim-device-name></span></span><span class=oc-sim-chevron>⌄</span></button></div><div class=oc-sim-divider></div><div class=oc-sim-stage></div><div class=oc-sim-dockrow><div class=oc-sim-dock>"),hr=e.template("<button type=button class=oc-sim-menu-item><span>Lock"),pr=e.template("<button type=button class=oc-sim-menu-item><span>Rotate device"),gr=e.template("<button type=button class=oc-sim-menu-item><span>Rename…"),fr=e.template("<button type=button class=oc-sim-menu-item><span>Erase…"),br=e.template("<button type=button class=oc-sim-menu-item><span>Delete…"),vr=e.template("<button type=button class=oc-sim-menu-item><span>Add simulator…"),Sr=e.template("<button type=button class=oc-sim-primary>Cancel"),xr=e.template('<div class=oc-sim-empty><span class="oc-sim-spinner oc-sim-spinner-lg"></span><strong></strong><span>This can take a few seconds on the first boot.'),wr=e.template("<span class=oc-sim-check>✓ Xcode and Simulator installed"),yr=e.template("<span class=oc-sim-check>✓ Android SDK and adb installed"),$r=e.template("<div class=oc-sim-empty><strong>Attach a simulator so OpenCode can see your app</strong><span>OpenCode will control this simulator and take screenshots of its entire screen.</span><span>Shut-down devices boot automatically.</span><button type=button class=oc-sim-primary>Attach simulator");const kr={width:402,height:874,scale:3,orientation:"portrait"};function Qe(a){return!!a&&typeof a=="object"&&"busy"in a&&("axe"in a||"android"in a||"settings"in a)}function vt(a,i,n){return Math.min(n,Math.max(i,a))}function _r(a){const i={width:20,height:20,viewBox:"0 0 20 20",fill:"none",stroke:"currentColor","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"};switch(a.name){case"home":return(()=>{var n=ti();return e.spread(n,i,!0,!0),n})();case"back":return(()=>{var n=ai();return e.spread(n,i,!0,!0),n})();case"recents":return(()=>{var n=ni();return e.spread(n,i,!0,!0),n})();case"rotate":return(()=>{var n=ii();return e.spread(n,i,!0,!0),n})();case"screenshot":return(()=>{var n=ri();return e.spread(n,i,!0,!0),n})();case"record":return(()=>{var n=oi();return e.spread(n,i,!0,!0),n})();case"annotate":return(()=>{var n=ci();return e.spread(n,i,!0,!0),n})()}}function ge(a){const i=ue.usePlugin();return e.createComponent(i.ui.Tooltip,{get value(){return a.label},get children(){var n=si();return e.addEventListener(n,"click",a.onClick,!0),e.insert(n,e.createComponent(_r,{get name(){return a.glyph}})),e.effect(s=>{var l=`oc-sim-dockbtn ${a.class??""}`,m=a.label,_=a.pressed,S=a.disabled;return l!==s.e&&e.className(n,s.e=l),m!==s.t&&e.setAttribute(n,"aria-label",s.t=m),_!==s.a&&e.setAttribute(n,"aria-pressed",s.a=_),S!==s.o&&(n.disabled=s.o=S),s},{e:void 0,t:void 0,a:void 0,o:void 0}),n}})}function na(a){const i=ue.usePlugin();return e.createComponent(i.ui.Tooltip,{get value(){return a.label},get children(){return e.createComponent(i.ui.IconButton,{get icon(){return a.icon},get label(){return a.label},get onClick(){return a.onClick},get disabled(){return a.disabled},get pressed(){return a.pressed},get variant(){return a.variant??"ghost-muted"},get size(){return a.size??"normal"},get class(){return a.class}})}})}function Cr(a){const[i,n]=o.createSignal(la()?"canvas":"video");let s,l;const[m,_]=o.createSignal(!1);return o.onMount(()=>{if(i()!=="canvas"||!s)return;const S=new da(s,{onLive:()=>a.onLive(!0),onError:()=>{a.onLive(!1),S.stop(),l===S&&(l=void 0),n("video")}});l=S,_(!0)}),o.createEffect(()=>{const S=a.url;!m()||i()!=="canvas"||!l||l.start(S)}),o.onCleanup(()=>{l?.stop(),l=void 0}),e.createComponent(o.Show,{get when(){return i()==="canvas"},get fallback(){return e.createComponent(o.Show,{get when(){return a.fallbackUrl},children:S=>(()=>{var A=di();return A.addEventListener("error",()=>a.onLive(!1)),A.addEventListener("loadeddata",R=>{a.onLive(!0),R.currentTarget.play().catch(()=>{})}),e.effect(R=>{var L=a.live?"true":"false",$=S();return L!==R.e&&e.setAttribute(A,"data-live",R.e=L),$!==R.t&&e.setAttribute(A,"src",R.t=$),R},{e:void 0,t:void 0}),A})()})},get children(){var S=li();return e.use(A=>{s=A},S),e.effect(()=>e.setAttribute(S,"data-live",a.live?"true":"false")),S}})}function Ar(a){const i=ue.usePlugin(),n=()=>i.client.rpc(xt),[s,l]=o.createSignal(),[m,_]=o.createSignal(),[S,A]=o.createSignal([]),[R,L]=o.createSignal(),[$,z]=o.createSignal(!1),[O,P]=o.createSignal(!1),[T,V]=o.createSignal(),[C,b]=o.createSignal({width:0,height:0}),[y,k]=o.createSignal(1),[F,H]=o.createSignal(),[Q,Z]=o.createSignal(),[ee,We]=o.createSignal(),[x,D]=o.createSignal(!1),[ie,fe]=o.createSignal(!1),[be,ve]=o.createSignal(!1),[Ne,E]=o.createSignal("ios"),[W,re]=o.createSignal(),[q,oe]=o.createSignal(!1),[Ie,ne]=o.createSignal(!1),[ke,ce]=o.createSignal(),[G,_e]=o.createSignal(),[se,he]=o.createSignal(!1),[Le,p]=o.createSignal();let N,j=!1,Se=!1,pe=0,xe,we,Oe,yt,$t,tt,Te,kt=0;const g=()=>s()?.attached,at=()=>s()?.streamUrl,Ee=()=>s()?.display??kr,Be=()=>{const c=Ee(),d=g()?.kind==="android"?c.scale:1;return Cn({width:c.width/d,height:c.height/d})},v=()=>!!(s()?.busy||$()),le=()=>g()?.kind==="android"||s()?.kind==="android"||!!s()?.android?.phase,_t=()=>s()?.android?.video??"png",fa=()=>{const c=s()?.android;return!!c&&(!c.adb||!c.emulator)},ba=()=>!le()&&s()?.axe?.installed===!1,Ct=()=>R()??s()?.error,va=()=>Ee().width/Ee().height,nt=()=>En(g()?.kind,g()?.name),Ue=()=>s()?.recording===!0,it=()=>s()?.settings.macClipboard??!0,Sa=()=>{const c=ee()?.appearance;return c==="light"?"Light":c==="dark"?"Dark":"…"},xa=()=>{const c=ee()?.statusBar;return c==="live"?"Live":c==="9:41-full"||c==="9:41"?"9:41":"Custom"};let At,Vt=!1;o.createEffect(()=>{const c=Qt(_t());c!==Vt&&(Vt=c,fe(!1),D(!1))}),o.createEffect(()=>{const c=g()?.id;_n(At,c)||(At=c,_(void 0),D(!1),fe(!1)),at()||(D(!1),fe(!1))});function X(c){H(void 0),Z(void 0),c()}async function Lt(){if(!(!g()||g().kind!=="ios"))try{We(await n().deviceOptions({}))}catch{}}function rt(c){Z(d=>d===c?void 0:c)}function Fe(c){Z(void 0),Y(async()=>(await c(),await Lt(),n().state({})),{frameDelay:200,after:()=>H(void 0)})}function Dt(c){Fe(()=>n().setAppearance({appearance:c}))}function ot(c){Fe(()=>n().setStatusBar({mode:c}))}function wa(){Fe(()=>n().setSlowAnimations({enabled:!ee()?.slowAnimations}))}function Tt(c){Fe(()=>n().setHardwareKeyboard({enabled:c}))}async function ya(){const c=i.desktop;if(!c){L("Picking files needs the desktop app.");return}try{const d=await c.pick({multiple:!0,title:"Add photos, videos, or files"});if(d.length===0)return;Fe(async()=>{await n().addMedia({paths:[...d]}),i.toast.show({title:"Added to simulator",description:`${d.length} file${d.length===1?"":"s"}`})})}catch(d){L(J(d))}}function Me(c,d){Y(async()=>(await n().keyCombo({modifiers:c,keycode:d}),n().state({})),{frameDelay:200,after:()=>H(void 0)})}function $a(){Y(async()=>(await n().paste({fromMac:it()}),n().state({})),{frameDelay:200,after:()=>H(void 0)})}function ka(){Y(()=>n().setSettings({macClipboard:!it()}))}function Et(c){Y(async()=>{const d=await n().clipboard({action:c});return i.toast.show({title:c==="get"?"Copied from simulator":"Sent to simulator",description:c==="get"?d.text?d.text.slice(0,80):"The simulator clipboard is empty.":"The Mac clipboard is now on the simulator."}),n().state({})},{after:()=>H(void 0)})}function ct(c){const d=Mn({menu:F(),pickerOpen:O()},c);H(d.menu),Z(void 0),P(d.pickerOpen)}const Mt=o.createMemo(()=>{const c=C();if(!c.width||!c.height)return(Be()?480:320)*y();const d=Math.min(c.width-20,(c.height-20)*va()-14,An(Be()));return Math.max(170,d)*y()}),st=o.createMemo(()=>Vn(Mt(),Be()));function Xe(c){k(d=>vt(d+c,.5,2))}async function Ce(){try{const c=await n().state({});j||l(c)}catch(c){!j&&!s()&&L(J(c))}}async function te(){try{const c=await n().devices({});j||A(c)}catch(c){j||L(J(c))}}async function je(){if(!(j||Se)&&!x()&&!(!g()||s()?.busy)&&!(typeof document<"u"&&document.hidden)){Se=!0;try{const c=await n().screenshot({});j||(_(c),L(void 0))}catch(c){!j&&!x()&&L(J(c))}finally{Se=!1}}}function lt(c=40){we&&clearTimeout(we),we=setTimeout(()=>{we=void 0,je()},c)}async function Y(c,d={}){if(!$()){z(!0),L(void 0);try{const f=await c();Qe(f)&&l(f),d.after?.(),lt(d.frameDelay)}catch(f){L(J(f))}finally{z(!1)}}}function Rt(c="ios",d){P(!1),Y(()=>n().attach({kind:c,id:d}),{frameDelay:350,after:()=>{te()}})}function zt(){Y(()=>n().detach({}),{after:()=>{_(void 0),te()}})}function de(c){Y(()=>n().button({button:c}),{frameDelay:60})}let dt=!1;function Pt(){dt||(dt=!0,n().setVideo({kind:"png"}).then(c=>{Qe(c)&&l(c)}).catch(c=>L(J(c))).finally(()=>{dt=!1}))}function Nt(){n().cancelBoot({}).then(c=>{Qe(c)&&l(c)}).catch(c=>L(J(c)))}function It(){Y(()=>n().rotate({direction:"right"}),{frameDelay:250,after:()=>{Ce()}})}function _a(){Y(async()=>{await Ce(),await te(),await je()},{frameDelay:300})}function Ot(){!g()||v()||Y(()=>n().shutdown({}),{after:()=>{_(void 0),te()}})}function Ca(){!g()||v()||Y(()=>n().restart({}),{after:()=>{_(void 0),te(),Ce()}})}function Ye(c){const d=g();d&&(P(!1),ve(!1),H(void 0),Z(void 0),p(void 0),he(!1),_e({mode:c,deviceName:d.name,...d.udid?{udid:d.udid}:{},id:d.id}))}function Aa(){se()||(_e(void 0),p(void 0))}function Va(c){const d=G();if(!d||se())return;const f=d.udid??g()?.udid;he(!0),p(void 0),(d.mode==="rename"?n().rename({...f?{udid:f}:{},name:c??d.deviceName}):d.mode==="erase"?n().erase({...f?{udid:f}:{}}):d.mode==="delete"?n().deleteDevice({...f?{udid:f}:{}}):n().deleteAvd({name:d.id})).then(async me=>{Qe(me)&&l(me),_e(void 0),he(!1),_(void 0),i.toast.show({title:{rename:"Simulator renamed",erase:"Simulator erased",delete:"Simulator deleted",delete_avd:"Android emulator deleted"}[d.mode],description:d.deviceName}),await te(),await Ce()}).catch(me=>{p(J(me)),he(!1)})}function Re(c){!g()||v()||Y(async()=>{const d=await n().saveScreenshot({open:c});i.toast.show({title:c?"Screenshot opened in Preview":"Screenshot saved",description:d.path})})}function Bt(){if(!(!g()||v())){if(Ue()){Y(async()=>{const c=await n().stopRecording({});i.toast.show({title:"Recording saved",description:c.path}),await Ce()});return}Y(()=>n().startRecording({}))}}function La(){P(!1),Y(async()=>{await n().addSimulator({}),i.toast.show({title:"Simulator app opened",description:"Use File > New Simulator to add a device."})})}async function Ut(c=Ne()){const d=++pe;oe(!0),ce(void 0);try{const f=await n().deviceCreationOptions({platform:c});if(j||d!==pe)return;re(K=>Qa(K,c,f))}catch(f){!j&&d===pe&&ce(J(f))}finally{!j&&d===pe&&oe(!1)}}function Ft(){P(!1),H(void 0),_e(void 0);const c=le()?"android":"ios";E(c),re(void 0),ce(void 0),ve(!0),Ut(c)}function Da(c){ne(!0),L(void 0),ce(void 0),n().createDevice(c).then(async()=>{ve(!1),ne(!1),i.toast.show({title:c.platform==="ios"?"Simulator created":"Emulator created",description:`Booting and attaching ${c.name}…`}),await te(),await Ce()}).catch(d=>{ce(J(d)),te()}).finally(()=>ne(!1))}function qe(c){const f=c.currentTarget.getBoundingClientRect();return{x:vt((c.clientX-f.left)/f.width,0,1),y:vt((c.clientY-f.top)/f.height,0,1)}}function Ht(c){V({x:c.x*100,y:c.y*100,id:Date.now()}),Oe&&clearTimeout(Oe),Oe=setTimeout(()=>V(void 0),520)}function Wt(c){Ht(c),Y(()=>n().tap({x:c.x,y:c.y,unit:"percent"}),{frameDelay:40})}function mt(c,d){(c==="down"?n().touchDown({x:d.x,y:d.y,unit:"percent"}):c==="move"?n().touchMove({x:d.x,y:d.y,unit:"percent"}):n().touchUp({x:d.x,y:d.y,unit:"percent"})).catch(K=>L(J(K)))}function Ta(c,d,f){Y(()=>n().swipe({startX:c.startX,startY:c.startY,endX:d,endY:f,unit:"percent",duration:.25}),{frameDelay:60})}function Ea(c){if(v()||!g()||c.button>0)return;const d=c.currentTarget;try{d.setPointerCapture(c.pointerId)}catch{}const f=qe(c),K=s()?.liveTouch===!0;Te={startX:f.x,startY:f.y,x:f.x,y:f.y,moved:!1,live:K,sentX:f.x,sentY:f.y},Ht(f),K&&mt("down",f)}function Ma(c){const d=Te;if(!d)return;const f=qe(c);d.x=f.x,d.y=f.y,Math.hypot(f.x-d.startX,f.y-d.startY)>=.006&&(d.moved=!0),d.live&&(f.x===d.sentX&&f.y===d.sentY||(d.sentX=f.x,d.sentY=f.y,mt("move",f)))}function Ra(c){const d=Te;if(Te=void 0,!d)return;const f=qe(c),K=Math.hypot(f.x-d.startX,f.y-d.startY)>=.014;if(kt=Date.now()+400,d.live){mt("up",f),lt(30);return}if(K){Ta(d,f.x,f.y);return}Wt(f)}function za(c){Date.now()<kt||v()||!g()||Wt(qe(c))}function Pa(){const c=Te;Te=void 0,c?.live&&(n().touchUp({}).catch(d=>L(J(d))),lt(30))}o.createEffect(()=>{F()==="device"&&g()?.kind==="ios"?Lt():Z(void 0)}),o.onMount(()=>{(async()=>(await Ce(),await te(),await je()))(),xe=setInterval(()=>{je()},120),yt=n().events.on("changed",c=>{j||l(c.data.state)}),$t=n().events.on("activity",c=>{!j&&c.data.active&&Ce()}),tt=new ResizeObserver(c=>{const d=c[0]?.contentRect;d&&b({width:d.width,height:d.height})}),N&&tt.observe(N)}),o.onCleanup(()=>{j=!0,xe&&clearInterval(xe),we&&clearTimeout(we),Oe&&clearTimeout(Oe),yt?.(),$t?.(),tt?.disconnect()});const Ke=()=>ea(S(),"ios"),Ze=()=>ea(S(),"android"),Ge=c=>{const d=c.id===g()?.id;return(()=>{var f=mi(),K=f.firstChild,me=K.nextSibling,He=me.nextSibling;return f.$$click=()=>Rt(c.kind,c.id),e.setAttribute(f,"data-current",d?"true":"false"),e.insert(K,()=>c.name),e.insert(me,()=>c.runtime),e.insert(He,d?"✓":""),f})()};return(()=>{var c=ur(),d=c.firstChild,f=d.firstChild,K=f.nextSibling,me=K.nextSibling,He=me.nextSibling,ut=d.nextSibling,ht=ut.firstChild,Xt=ht.firstChild,Na=Xt.firstChild,Ia=ut.nextSibling,ye=Ia.nextSibling,jt=ye.nextSibling,Oa=jt.firstChild;return f.$$click=()=>ct("edit"),K.$$click=()=>ct("device"),me.$$click=()=>ct("view"),e.insert(He,e.createComponent(na,{icon:"outline-magnifier-minus",label:"Zoom out",get disabled(){return y()<=.5},onClick:()=>Xe(-.15)}),null),e.insert(He,e.createComponent(i.ui.Tooltip,{value:"Zoom to fit",get children(){var u=ui(),r=u.firstChild;return u.$$click=()=>k(1),e.insert(u,()=>Math.round(y()*100),r),u}}),null),e.insert(He,e.createComponent(na,{icon:"outline-magnifier-plus",label:"Zoom in",get disabled(){return y()>=2},onClick:()=>Xe(.15)}),null),ht.$$click=()=>{const u=!O(),r=Rn({menu:F(),pickerOpen:O()});H(r.menu),P(r.pickerOpen),u&&te()},e.insert(Na,()=>g()?.name??"Choose simulator"),e.insert(Xt,e.createComponent(o.Show,{get when(){return g()},get children(){var u=hi();return e.insert(u,(()=>{var r=e.memo(()=>g().kind==="android");return()=>r()?e.memo(()=>!!(g().runtime&&g().runtime!=="Android"))()?`Android · ${g().runtime}`:"Android":g().runtime})()),u}}),null),e.insert(ut,e.createComponent(o.Show,{get when(){return O()},get children(){var u=wi(),r=u.firstChild,h=r.firstChild,w=h.nextSibling;return e.insert(u,e.createComponent(o.Show,{get when(){return Ke().booted.length>0},get children(){return[pi(),e.createComponent(o.For,{get each(){return Ke().booted},children:Ge})]}}),r),e.insert(u,e.createComponent(o.Show,{get when(){return Ke().available.length>0},get children(){return[gi(),e.createComponent(o.For,{get each(){return Ke().available},children:Ge})]}}),r),e.insert(u,e.createComponent(o.Show,{get when(){return Ze().booted.length>0},get children(){return[fi(),e.createComponent(o.For,{get each(){return Ze().booted},children:Ge})]}}),r),e.insert(u,e.createComponent(o.Show,{get when(){return Ze().available.length>0},get children(){return[bi(),e.createComponent(o.For,{get each(){return Ze().available},children:Ge})]}}),r),e.insert(u,e.createComponent(o.Show,{get when(){return S().length===0},get children(){return vi()}}),r),h.$$click=Ft,e.insert(r,e.createComponent(o.Show,{get when(){return g()},get children(){return[(()=>{var M=Si();return M.$$click=()=>{P(!1),zt()},M})(),(()=>{var M=xi(),I=M.firstChild;return I.firstChild,M.$$click=()=>{P(!1),Ot()},e.insert(I,()=>g().name,null),M})()]}}),w),w.$$click=()=>{te()},u}}),null),e.insert(c,e.createComponent(o.Show,{get when(){return F()},get children(){return[(()=>{var u=yi();return u.$$click=()=>H(void 0),u})(),(()=>{var u=tr();return e.insert(u,e.createComponent(o.Show,{get when(){return F()==="edit"},get children(){return[e.createComponent(o.Show,{get when(){return e.memo(()=>!!g())()&&!le()},get children(){return[(()=>{var r=$i();return r.$$click=()=>Me([227],29),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=ki();return r.$$click=()=>Me([227,225],29),e.effect(()=>r.disabled=!g()||v()),r})(),Ve(),(()=>{var r=_i();return r.$$click=()=>Me([227],27),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=Ci();return r.$$click=()=>Me([227],6),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=Ai();return r.$$click=$a,e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=Vi();return r.$$click=()=>Me([],42),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=Li();return r.$$click=()=>Me([227],4),e.effect(()=>r.disabled=!g()||v()),r})(),Ve(),(()=>{var r=Di();return r.firstChild,r.$$click=ka,e.insert(r,e.createComponent(o.Show,{get when(){return it()},get children(){return De()}}),null),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=Ti();return r.$$click=()=>Et("get"),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=Ei();return r.$$click=()=>Et("send"),e.effect(()=>r.disabled=!g()||v()),r})(),Ve()]}}),(()=>{var r=Mi();return r.$$click=()=>X(()=>Re(!1)),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=Ri();return r.$$click=()=>X(()=>Re(!0)),e.effect(()=>r.disabled=!g()||v()),r})(),e.createComponent(o.Show,{get when(){return!le()},get children(){var r=aa(),h=r.firstChild;return r.$$click=()=>X(Bt),e.insert(h,()=>Ue()?"Stop recording":"Record video"),e.effect(()=>r.disabled=!g()||v()),r}})]}}),null),e.insert(u,e.createComponent(o.Show,{get when(){return F()==="device"},get children(){return[(()=>{var r=aa(),h=r.firstChild;return r.$$click=()=>X(()=>{g()?zt():(te(),P(!0))}),e.insert(h,()=>g()?"Detach simulator":"Attach simulator"),e.effect(()=>r.disabled=v()),r})(),e.createComponent(o.Show,{get when(){return e.memo(()=>!!g())()&&!le()},get children(){return[(()=>{var r=Pi(),h=r.firstChild,w=h.firstChild,M=w.nextSibling;return h.$$click=()=>rt("appearance"),e.insert(M,Sa),e.insert(r,e.createComponent(o.Show,{get when(){return Q()==="appearance"},get children(){var I=zi(),B=I.firstChild;B.firstChild;var ae=B.nextSibling;return ae.firstChild,B.$$click=()=>Dt("light"),e.insert(B,e.createComponent(o.Show,{get when(){return ee()?.appearance==="light"},get children(){return De()}}),null),ae.$$click=()=>Dt("dark"),e.insert(ae,e.createComponent(o.Show,{get when(){return ee()?.appearance==="dark"},get children(){return De()}}),null),I}}),null),e.effect(()=>h.disabled=v()),r})(),(()=>{var r=Ii(),h=r.firstChild;return h.$$click=()=>rt("keyboard"),e.insert(r,e.createComponent(o.Show,{get when(){return Q()==="keyboard"},get children(){var w=Ni(),M=w.firstChild,I=M.nextSibling;return M.$$click=()=>Tt(!1),I.$$click=()=>Tt(!0),w}}),null),e.effect(()=>h.disabled=v()),r})(),(()=>{var r=Oi();return r.$$click=()=>{ya()},e.effect(()=>r.disabled=v()),r})(),Ve(),(()=>{var r=Bi();return r.firstChild,r.$$click=wa,e.insert(r,e.createComponent(o.Show,{get when(){return ee()?.slowAnimations},get children(){return De()}}),null),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=Fi(),h=r.firstChild,w=h.firstChild,M=w.nextSibling;return h.$$click=()=>rt("status"),e.insert(M,xa),e.insert(r,e.createComponent(o.Show,{get when(){return Q()==="status"},get children(){var I=Ui(),B=I.firstChild;B.firstChild;var ae=B.nextSibling;ae.firstChild;var ze=ae.nextSibling;return ze.firstChild,B.$$click=()=>ot("live"),e.insert(B,e.createComponent(o.Show,{get when(){return ee()?.statusBar==="live"},get children(){return De()}}),null),ae.$$click=()=>ot("9:41"),e.insert(ae,e.createComponent(o.Show,{get when(){return ee()?.statusBar==="9:41"},get children(){return De()}}),null),ze.$$click=()=>ot("9:41-full"),e.insert(ze,e.createComponent(o.Show,{get when(){return ee()?.statusBar==="9:41-full"},get children(){return De()}}),null),I}}),null),e.effect(()=>h.disabled=v()),r})(),Ve()]}}),e.createComponent(o.Show,{get when(){return g()},get children(){return[(()=>{var r=Hi();return r.$$click=()=>X(()=>de("home")),e.effect(()=>r.disabled=v()),r})(),e.createComponent(o.Show,{get when(){return le()},get fallback(){return[(()=>{var r=hr();return r.$$click=()=>X(()=>de("lock")),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=pr();return r.$$click=()=>X(It),e.effect(()=>r.disabled=!nt()||v()),r})()]},get children(){return[(()=>{var r=Wi();return r.$$click=()=>X(()=>de("back")),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=Xi();return r.$$click=()=>X(()=>de("recents")),e.effect(()=>r.disabled=v()),r})()]}}),(()=>{var r=ji();return r.$$click=()=>X(Ca),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=Yi();return r.$$click=()=>X(Ot),e.effect(()=>r.disabled=v()),r})(),Ve(),e.createComponent(o.Show,{get when(){return le()},get fallback(){return[(()=>{var r=gr();return r.$$click=()=>X(()=>Ye("rename")),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=fr();return r.$$click=()=>X(()=>Ye("erase")),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=br();return r.$$click=()=>X(()=>Ye("delete")),e.effect(()=>r.disabled=v()),r})()]},get children(){var r=qi();return r.$$click=()=>X(()=>Ye("delete_avd")),e.effect(()=>r.disabled=v()),r}}),Ve()]}}),e.createComponent(o.Show,{get when(){return le()},get fallback(){return(()=>{var r=vr();return r.$$click=()=>X(Ft),r})()},get children(){var r=Ki();return r.$$click=()=>X(()=>{te(),P(!0)}),r}}),(()=>{var r=Zi();return r.$$click=()=>X(_a),e.effect(()=>r.disabled=v()),r})()]}}),null),e.insert(u,e.createComponent(o.Show,{get when(){return F()==="view"},get children(){return[(()=>{var r=Gi();return r.$$click=()=>X(()=>Xe(.15)),e.effect(()=>r.disabled=y()>=2),r})(),(()=>{var r=Ji();return r.$$click=()=>X(()=>Xe(-.15)),e.effect(()=>r.disabled=y()<=.5),r})(),(()=>{var r=Qi();return r.$$click=()=>X(()=>k(1)),r})(),Ve(),(()=>{var r=er();return r.$$click=()=>X(()=>i.layout.settings("ios-simulator")),r})()]}}),null),e.effect(r=>e.setStyleProperty(u,"left",F()==="device"?"36px":F()==="view"?"84px":"0px")),u})()]}}),ye),e.insert(c,e.createComponent(o.Show,{get when(){return ba()},get children(){var u=ar(),r=u.firstChild,h=r.nextSibling,w=h.nextSibling,M=w.nextSibling;return M.$$click=()=>Rt("ios"),u}}),ye),e.insert(c,e.createComponent(o.Show,{get when(){return fa()},get children(){var u=nr(),r=u.firstChild,h=r.nextSibling;return e.insert(h,()=>s()?.android?.error??"Install Android Studio and the Android SDK to use emulators."),u}}),ye),e.use(u=>{N=u},ye),e.insert(ye,e.createComponent(o.Show,{get when(){return g()},get fallback(){return e.createComponent(o.Show,{get when(){return v()},get fallback(){return(()=>{var u=$r(),r=u.firstChild,h=r.nextSibling,w=h.nextSibling,M=w.nextSibling;return e.insert(u,e.createComponent(o.Show,{get when(){return s()?.axe?.installed},get children(){return wr()}}),M),e.insert(u,e.createComponent(o.Show,{get when(){return e.memo(()=>!!s()?.android?.adb)()&&s()?.android?.emulator},get children(){return yr()}}),M),M.$$click=()=>{te(),P(!0)},e.effect(()=>M.disabled=v()),u})()},get children(){var u=xr(),r=u.firstChild,h=r.nextSibling;return h.nextSibling,e.insert(h,(()=>{var w=e.memo(()=>!!s()?.android?.phase);return()=>w()?"Booting the Android emulator…":s()?.action==="attach"||s()?.action==="boot"?"Booting the simulator…":"Working…"})()),e.insert(u,e.createComponent(o.Show,{get when(){return s()?.android?.phase},get children(){var w=Sr();return w.$$click=Nt,w}}),null),u}})},get children(){var u=dr(),r=u.firstChild;return e.insert(u,e.createComponent(o.Show,{get when(){return e.memo(()=>!!g())()&&!le()},get children(){var h=ir(),w=h.firstChild,M=w.nextSibling,I=M.nextSibling;return w.$$click=()=>de("volume-down"),M.$$click=()=>de("volume-up"),I.$$click=()=>de("lock"),e.effect(B=>{var ae=Ee().orientation,ze=Be()?"tablet":"phone",Yt=v(),qt=v(),Kt=v();return ae!==B.e&&e.setAttribute(h,"data-orientation",B.e=ae),ze!==B.t&&e.setAttribute(h,"data-kind",B.t=ze),Yt!==B.a&&(w.disabled=B.a=Yt),qt!==B.o&&(M.disabled=B.o=qt),Kt!==B.i&&(I.disabled=B.i=Kt),B},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),h}}),r),r.$$contextmenu=h=>h.preventDefault(),r.$$click=za,r.addEventListener("pointercancel",Pa),r.$$pointerup=Ra,r.$$pointermove=Ma,r.$$pointerdown=Ea,e.insert(r,e.createComponent(o.Show,{get when(){return Ln({hasFrame:!!m(),live:x(),painted:ie()})},get children(){var h=rr();return e.insert(h,e.createComponent(o.Show,{get when(){return $()||s()?.busy},fallback:"Waiting for the screen…",children:"Working…"})),h}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return m()},get children(){var h=or();return h.addEventListener("dragstart",w=>w.preventDefault()),e.setAttribute(h,"draggable",!1),e.effect(w=>{var M=`data:image/png;base64,${m().png}`,I=`${g()?.name??"iOS Simulator"} screen`;return M!==w.e&&e.setAttribute(h,"src",w.e=M),I!==w.t&&e.setAttribute(h,"alt",w.t=I),w},{e:void 0,t:void 0}),h}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return g()?.id},keyed:!0,get children(){return e.createComponent(o.Show,{get when(){return le()},get fallback(){return e.createComponent(o.Show,{get when(){return at()},children:h=>e.createComponent(Cr,{get url(){return h()},get fallbackUrl(){return s()?.streamFallbackUrl},get live(){return x()},onLive:w=>D(w)})})},get children(){return e.createComponent(o.Show,{get when(){return at()},children:h=>e.createComponent(o.Show,{get when(){return Qt(_t())},get fallback(){return e.createComponent(Xa,{get url(){return h()},get live(){return x()},onLive:w=>D(w),onPainted:()=>fe(!0)})},get children(){return e.createComponent(Pn,{get url(){return h()},get live(){return x()},onLive:w=>D(w),onPainted:()=>fe(!0),onUnavailable:Pt,onFailed:Pt})}})})}})}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return T()},get children(){var h=cr();return e.effect(w=>{var M=`${T().x}%`,I=`${T().y}%`;return M!==w.e&&e.setStyleProperty(h,"left",w.e=M),I!==w.t&&e.setStyleProperty(h,"top",w.t=I),w},{e:void 0,t:void 0}),h}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return v()},get children(){var h=lr(),w=h.firstChild,M=w.nextSibling;return h.$$click=I=>I.stopPropagation(),e.insert(M,(()=>{var I=e.memo(()=>s()?.actor==="agent");return()=>I()?"Agent is using this device":e.memo(()=>s()?.action==="boot")()?"Booting the device…":e.memo(()=>s()?.action==="create")()?"Creating the device…":s()?.action??"Working…"})()),e.insert(h,e.createComponent(o.Show,{get when(){return s()?.android?.phase},get children(){var I=sr();return I.$$click=B=>{B.stopPropagation(),Nt()},I}}),null),h}}),null),e.effect(h=>{var w=Be()?"tablet":"phone",M=`width: ${Mt()}px; padding: ${st().padding}px; border-radius: ${st().bezelRadius}px`,I=`aspect-ratio: ${Ee().width} / ${Ee().height}; border-radius: ${st().screenRadius}px`,B=v()?"true":"false";return w!==h.e&&e.setAttribute(u,"data-kind",h.e=w),h.t=e.style(u,M,h.t),h.a=e.style(r,I,h.a),B!==h.o&&e.setAttribute(r,"data-busy",h.o=B),h},{e:void 0,t:void 0,a:void 0,o:void 0}),u}})),e.insert(c,e.createComponent(o.Show,{get when(){return Ct()},get children(){var u=mr();return e.insert(u,Ct),u}}),jt),e.insert(Oa,e.createComponent(o.Show,{get when(){return le()},get fallback(){return[e.createComponent(ge,{glyph:"home",label:"Home",get disabled(){return!g()||v()},onClick:()=>de("home")}),e.createComponent(ge,{glyph:"rotate",get label(){return nt()?"Rotate the device":"Rotation needs an Android emulator, iPhone Duo, or physical device"},get disabled(){return!nt()||v()},onClick:It}),e.createComponent(ge,{glyph:"screenshot",label:"Screenshot",get disabled(){return!g()||v()},onClick:()=>Re(!1)}),e.createComponent(ge,{glyph:"record",get label(){return Ue()?"Stop recording":"Record video"},get pressed(){return Ue()},get class(){return Ue()?"oc-sim-recording":void 0},get disabled(){return!g()||v()},onClick:Bt}),e.createComponent(ge,{glyph:"annotate",label:"Annotate",get disabled(){return!g()||v()},onClick:()=>Re(!0)})]},get children(){return[e.createComponent(ge,{glyph:"home",label:"Home",get disabled(){return!g()||v()},onClick:()=>de("home")}),e.createComponent(ge,{glyph:"back",label:"Back",get disabled(){return!g()||v()},onClick:()=>de("back")}),e.createComponent(ge,{glyph:"recents",label:"Recents",get disabled(){return!g()||v()},onClick:()=>de("recents")}),e.createComponent(ge,{glyph:"screenshot",label:"Screenshot",get disabled(){return!g()||v()},onClick:()=>Re(!1)}),e.createComponent(ge,{glyph:"annotate",label:"Annotate",get disabled(){return!g()||v()},onClick:()=>Re(!0)})]}})),e.insert(c,e.createComponent(dn,{get open(){return be()},get platform(){return Ne()},get choices(){return W()},get existingNames(){return S().map(u=>u.name)},get loading(){return q()},get submitting(){return Ie()},get error(){return ke()},onClose:()=>{ve(!1),ce(void 0)},onPlatformChange:u=>{E(u),ce(void 0),Ut(u)},onCreate:Da,onOpenSimulatorApp:()=>{ve(!1),La()}}),null),e.insert(c,e.createComponent(vn,{get open(){return G()!==void 0},get mode(){return G()?.mode??"rename"},get deviceName(){return G()?.deviceName??""},get submitting(){return se()},get error(){return Le()},onClose:Aa,onSubmit:Va}),null),e.effect(u=>{var r=F()==="edit"?"true":"false",h=F()==="device"?"true":"false",w=F()==="view"?"true":"false",M=O(),I=y()>1?"auto":"hidden",B=y()>1?"flex-start":"center",ae=y()>1?"flex-start":"center";return r!==u.e&&e.setAttribute(f,"data-open",u.e=r),h!==u.t&&e.setAttribute(K,"data-open",u.t=h),w!==u.a&&e.setAttribute(me,"data-open",u.a=w),M!==u.o&&e.setAttribute(ht,"aria-expanded",u.o=M),I!==u.i&&e.setStyleProperty(ye,"overflow",u.i=I),B!==u.n&&e.setStyleProperty(ye,"align-items",u.n=B),ae!==u.s&&e.setStyleProperty(ye,"justify-content",u.s=ae),u},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),c})()}e.delegateEvents(["click","pointerdown","pointermove","pointerup","contextmenu"]);const et={scale:.5,bitrate:4e6,androidWidth:540,macClipboard:!0},Vr=.25,Lr=1,Dr=2e6,Tr=12e6,Er=360,Mr=1080,pa=[.25,.35,.5,.75,1],ga=[2e6,4e6,6e6,8e6,12e6],Rr=[360,540,720,1080];function wt(a,i,n,s){const l=new Set(a);return Number.isFinite(i)&&i>=n&&i<=s&&l.add(i),[...l].sort((m,_)=>m-_)}function zr(a){return wt(pa,a,Vr,Lr)}function Pr(a){return wt(ga,a,Dr,Tr)}function Nr(a){return wt(Rr,a,Er,Mr)}var Ir=e.template("<div class=oc-sim-settings-retry>"),Or=e.template("<div><div class=oc-sim-settings-note>Changing a value restarts the iOS stream."),ia=e.template("<div class=oc-sim-settings-error>"),Br=e.template("<div><div class=oc-sim-settings-note>Android mirrors scrcpy H.264 first, then screenrecord H.264, then PNG. Lower widths and bitrates are smoother; higher values are sharper.");function Ur(){const a=ue.usePlugin(),i=()=>a.client.rpc(xt),[n,s]=o.createSignal(et),[l,m]=o.createSignal(!1),[_,S]=o.createSignal(!0),[A,R]=o.createSignal(!1),[L,$]=o.createSignal();let z=0;const O=o.createMemo(()=>zr(n().scale).map(b=>({value:String(b),label:`${Math.round(b*100)}%${pa.some(y=>y===b)?"":" (custom)"}`}))),P=o.createMemo(()=>Pr(n().bitrate).map(b=>({value:String(b),label:`${b/1e6} Mbps${ga.some(y=>y===b)?"":" (custom)"}`}))),T=o.createMemo(()=>Nr(n().androidWidth).map(b=>({value:String(b),label:`${b}px`})));async function V(){const b=++z;S(!0);try{const y=await i().state({});if(b!==z)return;s(y.settings),R(!0),$(void 0)}catch(y){if(b!==z)return;R(!1),$(J(y))}finally{b===z&&S(!1)}}async function C(b){if(!A()||l())return;const y=n();s({...n(),...b}),m(!0),$(void 0);try{const k=await i().setSettings(b);s(k.settings),$(k.error)}catch(k){s(y),$(J(k))}finally{m(!1)}}return o.onMount(()=>{V();const b=i().events.on("changed",y=>{s(y.data.state.settings)});o.onCleanup(b)}),e.createComponent(a.ui.SettingsLayout,{title:"Simulator",description:"Live screen quality for the iOS and Android simulator pane.",get children(){return[e.createComponent(a.ui.SettingsSection,{title:"iOS streaming",get footer(){return(()=>{var b=Or();return b.firstChild,e.insert(b,e.createComponent(o.Show,{get when(){return L()},children:y=>(()=>{var k=ia();return e.insert(k,y),k})()}),null),e.insert(b,e.createComponent(o.Show,{get when(){return e.memo(()=>!A())()&&L()},get children(){var y=Ir();return e.insert(y,e.createComponent(a.ui.Button,{variant:"neutral",size:"small",get busy(){return _()},get disabled(){return _()},onClick:()=>{V()},children:"Retry"})),y}}),null),b})()},get children(){return[e.createComponent(a.ui.SettingsRow,{id:"stream-resolution",title:"Resolution",description:"Higher values are sharper but use more bandwidth and GPU.",get children(){return e.createComponent(a.ui.Select,{label:"Resolution",get options(){return O()},get value(){return String(n().scale)},onChange:b=>{C({scale:Number(b)})},get disabled(){return!A()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"stream-bitrate",title:"Bitrate",description:"Higher values preserve detail in motion; lower values use less bandwidth.",get children(){return e.createComponent(a.ui.Select,{label:"Bitrate",get options(){return P()},get value(){return String(n().bitrate)},onChange:b=>{C({bitrate:Number(b)})},get disabled(){return!A()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"stream-reset",title:"Reset iOS defaults",description:"Return to 50% resolution and 4 Mbps.",get children(){return e.createComponent(a.ui.Button,{variant:"neutral",size:"small",get disabled(){return!A()||l()},onClick:()=>{C({scale:et.scale,bitrate:et.bitrate})},children:"Reset"})}})]}}),e.createComponent(a.ui.SettingsSection,{title:"Android streaming",get footer(){return(()=>{var b=Br();return b.firstChild,e.insert(b,e.createComponent(o.Show,{get when(){return L()},children:y=>(()=>{var k=ia();return e.insert(k,y),k})()}),null),b})()},get children(){return[e.createComponent(a.ui.SettingsRow,{id:"android-width",title:"Mirror width",description:"Width of the H.264/PNG mirror. Height follows the emulator display.",get children(){return e.createComponent(a.ui.Select,{label:"Android mirror width",get options(){return T()},get value(){return String(n().androidWidth)},onChange:b=>{C({androidWidth:Number(b)})},get disabled(){return!A()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"android-bitrate",title:"Video bitrate",description:"Bandwidth for scrcpy and screenrecord. Shared with the iOS stream.",get children(){return e.createComponent(a.ui.Select,{label:"Android video bitrate",get options(){return P()},get value(){return String(n().bitrate)},onChange:b=>{C({bitrate:Number(b)})},get disabled(){return!A()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"android-reset",title:"Reset Android defaults",description:"Return to a 540px wide mirror.",get children(){return e.createComponent(a.ui.Button,{variant:"neutral",size:"small",get disabled(){return!A()||l()},onClick:()=>{C({androidWidth:et.androidWidth})},children:"Reset"})}})]}})]}})}const Fr=`
.oc-sim {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
  box-sizing: border-box;
  padding: 12px;
  color: var(--v2-text-text-base, #ededed);
  font-size: 12px;
  line-height: 1.4;
}

.oc-sim button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.oc-sim button:disabled {
  opacity: .42;
  cursor: default;
}

.oc-sim-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex: none;
}

.oc-sim-device {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 5px 9px 5px 8px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .22));
  border-radius: 9px;
  background: var(--v2-background-bg-layer-01, rgba(127, 127, 127, .08));
  text-align: left;
}

.oc-sim-device:hover {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
}

.oc-sim-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--v2-text-text-faint, #7a7a7a);
}

.oc-sim-dot[data-on="true"] {
  background: #43c463;
  box-shadow: 0 0 0 3px rgba(67, 196, 99, .14);
}

.oc-sim-device-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 560;
}

.oc-sim-device-meta {
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 11px;
  white-space: nowrap;
}

.oc-sim-chevron {
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 10px;
}

.oc-sim-head-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: none;
}

.oc-sim-small {
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .22));
  border-radius: 8px;
  background: transparent;
  padding: 4px 8px;
  color: var(--v2-text-text-muted, #a3a3a3);
}

.oc-sim-small:hover:not(:disabled) {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
  color: var(--v2-text-text-base, #ededed);
}

.oc-sim-danger,
.oc-sim-danger svg {
  color: #e5484d !important;
}

.oc-sim-recording,
.oc-sim-recording svg {
  color: #e5484d !important;
}

.oc-sim-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-radius: 16px;
  background:
    radial-gradient(70% 55% at 50% 28%, rgba(255, 255, 255, .085), transparent 70%),
    var(--v2-background-bg-base, #111);
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .16));
}

.oc-sim-bezel {
  position: relative;
  flex: none;
  padding: 7px;
  border-radius: 44px;
  background: #050506;
  border: 1px solid rgba(255, 255, 255, .17);
  box-shadow:
    0 26px 60px rgba(0, 0, 0, .5),
    0 2px 8px rgba(0, 0, 0, .5),
    inset 0 0 0 1px rgba(255, 255, 255, .04);
}

.oc-sim-hardware {
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
}

.oc-sim-hardware-button {
  position: absolute;
  padding: 0;
  border: 1px solid rgba(255, 255, 255, .16);
  background: linear-gradient(180deg, #1d1d20, #0d0d0f);
  box-shadow:
    0 3px 8px rgba(0, 0, 0, .5),
    inset 0 0 0 1px rgba(255, 255, 255, .04);
  cursor: pointer;
  pointer-events: auto;
  transition: background .12s ease, transform .12s ease;
}

.oc-sim-hardware-button:hover:not(:disabled) {
  background: linear-gradient(180deg, #2b2b2f, #17171a);
}

.oc-sim-hardware-button:active:not(:disabled) {
  background: #35353a;
  transform: scale(.97);
}

.oc-sim-hardware-button:disabled {
  opacity: .45;
  cursor: default;
}

.oc-sim-hardware[data-orientation="landscape"] .oc-sim-hardware-button {
  top: -4px;
  height: 6px;
  border-radius: 3px;
}

.oc-sim-hardware[data-orientation="landscape"] .oc-sim-volume-down {
  left: 10%;
  width: 30px;
}

.oc-sim-hardware[data-orientation="landscape"] .oc-sim-volume-up {
  left: calc(10% + 38px);
  width: 30px;
}

.oc-sim-hardware[data-orientation="landscape"] .oc-sim-power {
  top: 12%;
  left: -4px;
  width: 6px;
  height: 56px;
  border-radius: 3px;
}

.oc-sim-hardware[data-orientation="portrait"] .oc-sim-hardware-button {
  right: -4px;
  width: 6px;
  border-radius: 3px;
}

.oc-sim-hardware[data-orientation="portrait"] .oc-sim-power {
  top: 17%;
  height: 58px;
}

.oc-sim-hardware[data-orientation="portrait"] .oc-sim-volume-up {
  top: 28%;
  height: 32px;
}

.oc-sim-hardware[data-orientation="portrait"] .oc-sim-volume-down {
  top: calc(28% + 40px);
  height: 32px;
}

.oc-sim-hardware[data-kind="phone"][data-orientation="portrait"] .oc-sim-volume-up,
.oc-sim-hardware[data-kind="phone"][data-orientation="portrait"] .oc-sim-volume-down {
  right: auto;
  left: -4px;
}

.oc-sim-screen {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: 37px;
  background: #000;
  touch-action: none;
  user-select: none;
}

.oc-sim-screen[data-busy="true"] {
  cursor: progress;
}

.oc-sim-screen img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  -webkit-user-drag: none;
}

.oc-sim-screen-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  color: rgba(255, 255, 255, .55);
  background: linear-gradient(160deg, #161618, #09090a);
  font-size: 11px;
}

.oc-sim-busy {
  position: absolute;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 7px;
  max-width: calc(100% - 24px);
  padding: 6px 10px;
  border-radius: 999px;
  background: rgba(10, 10, 12, .82);
  border: 1px solid rgba(255, 255, 255, .14);
  color: #f2f2f2;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  backdrop-filter: blur(10px);
}

.oc-sim-busy-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.oc-sim-busy-cancel {
  flex: none;
  padding: 2px 8px;
  border: 1px solid rgba(255, 255, 255, .24);
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: 10.5px;
}

.oc-sim-busy-cancel:hover {
  background: rgba(255, 255, 255, .12);
}

.oc-sim-spinner {
  width: 10px;
  height: 10px;
  flex: none;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, .28);
  border-top-color: #fff;
  animation: oc-sim-spin .7s linear infinite;
}

.oc-sim-spinner-lg {
  width: 20px;
  height: 20px;
  border-width: 2px;
  border-color: var(--v2-border-border-muted, rgba(127, 127, 127, .25));
  border-top-color: var(--v2-text-text-base, #ededed);
}

.oc-sim-ripple {
  position: absolute;
  z-index: 2;
  width: 20px;
  height: 20px;
  margin: -10px 0 0 -10px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, .9);
  background: rgba(255, 255, 255, .16);
  animation: oc-sim-ripple .48s ease-out forwards;
  pointer-events: none;
}

.oc-sim-tools {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: none;
  flex-wrap: wrap;
}

.oc-sim-zoom {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
}

.oc-sim-zoom-button {
  min-width: 26px;
  padding-left: 5px;
  padding-right: 5px;
  text-align: center;
}

.oc-sim-zoom-value {
  min-width: 34px;
  text-align: right;
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 10.5px;
}

.oc-sim-foot {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: none;
  flex-wrap: wrap;
}

.oc-sim-meta {
  margin-left: auto;
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 10.5px;
  white-space: nowrap;
}

.oc-sim-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  text-align: center;
  color: var(--v2-text-text-muted, #a3a3a3);
  padding: 20px;
}

.oc-sim-empty strong {
  color: var(--v2-text-text-base, #ededed);
  font-weight: 560;
}

.oc-sim-empty button {
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .22));
  border-radius: 9px;
  background: var(--v2-background-bg-layer-01, rgba(127, 127, 127, .08));
  padding: 6px 12px;
}

.oc-sim-empty button:hover {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
}

.oc-sim-picker {
  position: absolute;
  top: calc(100% + 13px);
  left: 0;
  right: 0;
  z-index: 20;
  max-height: 300px;
  overflow: auto;
  padding: 4px;
  border-radius: 12px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  background: var(--v2-background-bg-layer-01, #191919);
  box-shadow: var(--v2-elevation-overlay, 0 18px 44px rgba(0, 0, 0, .44));
}

.oc-sim-picker-heading {
  padding: 8px 9px 3px;
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: .04em;
  text-transform: uppercase;
}

.oc-sim-picker-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 9px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  font-size: 12px;
}

.oc-sim-picker-item:hover {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
}

.oc-sim-picker-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oc-sim-picker-item[data-current="true"] .oc-sim-picker-name {
  font-weight: 600;
}

.oc-sim-picker-runtime {
  margin-left: auto;
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 11px;
  white-space: nowrap;
}

.oc-sim-picker-check {
  flex: none;
  width: 12px;
  color: var(--v2-text-text-accent, #4a9eff);
  text-align: right;
}

.oc-sim-picker-footer {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
}

.oc-sim-picker-empty {
  padding: 10px;
  color: var(--v2-text-text-muted, #a3a3a3);
}

.oc-sim-add-backdrop {
  position: absolute;
  inset: 0;
  z-index: 30;
  border-radius: 8px;
  background: rgba(0, 0, 0, .46);
}

.oc-sim-add {
  position: absolute;
  z-index: 31;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(430px, calc(100% - 24px));
  max-height: calc(100% - 24px);
  overflow: auto;
  box-sizing: border-box;
  padding: 16px;
  border-radius: 12px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  background: var(--v2-background-bg-layer-01, #191919);
  box-shadow: var(--v2-elevation-overlay, 0 18px 44px rgba(0, 0, 0, .44));
  color: var(--v2-text-text-base, #ededed);
}

.oc-sim-add-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.oc-sim-add-title {
  font-size: 13px;
  font-weight: 600;
}

.oc-sim-add-description {
  margin: 0;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 12px;
  line-height: 1.45;
}

.oc-sim-add-tabs {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
}

.oc-sim-add-tab {
  border: 0;
  border-radius: 6px;
  background: transparent;
  padding: 4px 9px;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
}

.oc-sim-add-tab[data-active="true"] {
  background: var(--v2-background-bg-layer-01, #191919);
  color: var(--v2-text-text-base, #ededed);
}

.oc-sim-add-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.oc-sim-add-label {
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
  font-weight: 500;
}

.oc-sim-add-input,
.oc-sim-add-select {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  border-radius: 8px;
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
  padding: 7px 9px;
  color: inherit;
  font: inherit;
  font-size: 12px;
}

.oc-sim-add:focus {
  outline: none;
}

.oc-sim-add-input:focus,
.oc-sim-add-select:focus {
  outline: none;
  border-color: var(--v2-border-border-focus, #4a9eff);
}

.oc-sim-add-hint {
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
}

.oc-sim-add-note {
  padding: 8px 9px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, #e7a700 34%, transparent);
  background: color-mix(in srgb, #e7a700 10%, transparent);
  color: var(--v2-text-text-muted, #c9c9c9);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.oc-sim-add-note code {
  display: block;
  margin-top: 4px;
  padding: 5px 7px;
  border-radius: 6px;
  background: rgba(0, 0, 0, .22);
  font-size: 10.5px;
  overflow-wrap: anywhere;
}

.oc-sim-add-error {
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, #e5484d 38%, transparent);
  background: color-mix(in srgb, #e5484d 11%, transparent);
  color: var(--v2-text-text-base, #ededed);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.oc-sim-add-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 2px;
}

.oc-sim-add-button {
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  border-radius: 8px;
  background: transparent;
  padding: 6px 12px;
  font-size: 12px;
}

.oc-sim-add-button:hover {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
}

.oc-sim-add-button[data-primary="true"] {
  border-color: transparent;
  background: var(--v2-text-text-accent, #4a9eff);
  color: #fff;
}

.oc-sim-add-button[data-primary="true"]:hover {
  filter: brightness(1.06);
}

.oc-sim-add-button[data-destructive="true"] {
  border-color: transparent;
  background: #e5484d;
  color: #fff;
}

.oc-sim-add-button[data-destructive="true"]:hover {
  filter: brightness(1.06);
}

.oc-sim-notice {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, #e7a700 34%, transparent);
  background: color-mix(in srgb, #e7a700 10%, transparent);
  color: var(--v2-text-text-base, #ededed);
  font-size: 11px;
}

.oc-sim-notice code {
  display: block;
  padding: 5px 7px;
  border-radius: 6px;
  background: rgba(0, 0, 0, .22);
  color: var(--v2-text-text-muted, #c9c9c9);
  font-size: 10.5px;
  overflow-wrap: anywhere;
}

.oc-sim-error {
  flex: none;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, #e5484d 38%, transparent);
  background: color-mix(in srgb, #e5484d 11%, transparent);
  color: var(--v2-text-text-base, #ededed);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.oc-sim-notice button {
  align-self: flex-start;
  border: 1px solid color-mix(in srgb, #e7a700 40%, transparent);
  border-radius: 7px;
  background: transparent;
  padding: 3px 8px;
  color: inherit;
  font-size: 11px;
}

.oc-sim-notice a {
  color: var(--v2-text-text-accent, #4a9eff);
  font-size: 11px;
}

@keyframes oc-sim-spin {
  to { transform: rotate(360deg); }
}

@keyframes oc-sim-pulse {
  50% { opacity: .35; }
}

@keyframes oc-sim-ripple {
  from { opacity: .9; transform: scale(.55); }
  to { opacity: 0; transform: scale(1.8); }
}

.oc-sim {
  gap: 0;
  padding: 0 12px 8px;
}

.oc-sim-menurow {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
  height: 34px;
  padding-top: 6px;
}

.oc-sim-menu {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 12px;
}

.oc-sim-menu:hover,
.oc-sim-menu[data-open="true"] {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
  color: var(--v2-text-text-base, #ededed);
}

.oc-sim-menu-chevron {
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 9px;
}

.oc-sim-zoom {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.oc-sim-zoom-fit {
  min-width: 46px;
  padding: 3px 8px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .22));
  border-radius: 999px;
  background: transparent;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.oc-sim-zoom-fit:hover {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
  color: var(--v2-text-text-base, #ededed);
}

.oc-sim-device-row {
  position: relative;
  display: flex;
  flex: none;
}

.oc-sim-device {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  padding: 5px 4px 10px;
  border: 0;
  border-radius: 0;
  background: transparent;
  text-align: left;
}

.oc-sim-chevron {
  margin-left: 4px;
}

.oc-sim-device:hover {
  background: transparent;
}

.oc-sim-device-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.oc-sim-device-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 560;
}

.oc-sim-device-meta {
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 11px;
  white-space: nowrap;
}

.oc-sim-divider {
  flex: none;
  height: 1px;
  background: var(--v2-border-border-muted, rgba(127, 127, 127, .22));
  margin-bottom: 2px;
}

.oc-sim-menu-backdrop {
  position: absolute;
  inset: 0;
  z-index: 20;
}

.oc-sim-menu-pop {
  position: absolute;
  top: 38px;
  left: 0;
  z-index: 21;
  min-width: 180px;
  padding: 4px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  border-radius: 10px;
  background: var(--v2-background-bg-layer-01, #191919);
  box-shadow: var(--v2-elevation-overlay, 0 18px 44px rgba(0, 0, 0, .44));
}

.oc-sim-menu-item {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--v2-text-text-base, #ededed);
  font-size: 12px;
  text-align: left;
}

.oc-sim-menu-item:hover:not(:disabled) {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
}

.oc-sim-menu-item:disabled {
  opacity: .4;
}

.oc-sim-menu-row {
  position: relative;
}

.oc-sim-menu-item > span:first-child {
  flex: 1;
  min-width: 0;
}

.oc-sim-menu-value,
.oc-sim-menu-shortcut {
  margin-left: auto;
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 11px;
  white-space: nowrap;
}

.oc-sim-menu-arrow {
  margin-left: 6px;
  color: var(--v2-text-text-faint, #7a7a7a);
}

.oc-sim-menu-check {
  margin-left: auto;
  color: var(--v2-text-text-accent, #4a9eff);
  font-size: 12px;
}

.oc-sim-submenu {
  position: absolute;
  top: -4px;
  left: calc(100% + 4px);
  z-index: 22;
  min-width: 180px;
  padding: 4px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  border-radius: 10px;
  background: var(--v2-background-bg-layer-01, #191919);
  box-shadow: var(--v2-elevation-overlay, 0 18px 44px rgba(0, 0, 0, .44));
}

.oc-sim-submenu .oc-sim-menu-item {
  font-size: 11.5px;
}

.oc-sim-menu-divider {
  height: 1px;
  margin: 4px 2px;
  background: var(--v2-border-border-muted, rgba(127, 127, 127, .22));
}

.oc-sim-stage {
  background: transparent;
  border: 0;
  border-radius: 0;
}

.oc-sim-screen img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.oc-sim-shot {
  z-index: 0;
}

.oc-sim-stream {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: transparent;
  opacity: 0;
  pointer-events: none;
  transition: opacity .12s ease;
}

.oc-sim-stream[data-live="true"] {
  opacity: 1;
}

.oc-sim-stream[data-painted="true"] {
  opacity: 1;
}

.oc-sim-screen-empty {
  position: absolute;
  inset: 0;
}

.oc-sim-empty {
  max-width: 340px;
  margin: auto;
  padding: 24px 18px;
  gap: 8px;
}

.oc-sim-empty strong {
  font-size: 14px;
}

.oc-sim-empty span {
  font-size: 11.5px;
  line-height: 1.45;
}

.oc-sim-check {
  color: #43c463 !important;
  font-size: 11px !important;
}

.oc-sim-primary {
  margin-top: 4px;
  padding: 7px 16px !important;
  border: 0 !important;
  border-radius: 8px !important;
  background: var(--v2-text-text-base, #ededed) !important;
  color: var(--v2-background-bg-base, #111) !important;
  font-size: 12px !important;
  font-weight: 560;
}

.oc-sim-primary:hover {
  opacity: .9;
}

.oc-sim-dockrow {
  display: flex;
  justify-content: center;
  flex: none;
  padding: 8px 0 2px;
}

.oc-sim-dock {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .22));
  border-radius: 999px;
  background: var(--v2-background-bg-layer-01, rgba(127, 127, 127, .08));
}

.oc-sim-dockbtn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--v2-text-text-muted, #a3a3a3);
}

.oc-sim-dockbtn:hover:not(:disabled) {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
  color: var(--v2-text-text-base, #ededed);
}

.oc-sim-dockbtn:disabled {
  opacity: .4;
}


@media (max-width: 768px) {
  .oc-sim {
    padding: 10px;
  }
  .oc-sim-device-meta {
    display: none;
  }
  .oc-sim-foot {
    gap: 4px;
  }
  .oc-sim-meta {
    width: 100%;
    margin-left: 0;
    order: 10;
  }
}

.oc-sim-settings-note {
  color: var(--v2-text-text-faint, #7a7a7a);
  font-size: 11px;
  line-height: 1.45;
}

.oc-sim-settings-error {
  margin-top: 4px;
  color: #e5484d;
  font-size: 11px;
}

.oc-sim-settings-retry {
  margin-top: 6px;
}
`,Hr={id:"simulator",get title(){return"Simulator"},closable:"compact",fallback:!0,tabbable:!0},Wr=ue.Plugin.define({setup(a){a.add(ue.Style,Fr),a.add(ue.Panel,{id:"simulator",region:"side",width:520,mobile:{title:"Simulator",order:42,kind:"menu",icon:"monitor",cached:!0},list:l=>l.open.includes("simulator")?[Hr]:[],render:l=>e.createComponent(Ar,{get sessionID(){return l.session.id}})}),a.add(ue.SettingsPage,{id:"ios-simulator",get title(){return"Simulator"},icon:"monitor",entries:[{id:"stream-resolution",title:"iOS stream resolution",description:"Sharpness of the live iOS simulator stream"},{id:"stream-bitrate",title:"iOS stream bitrate",description:"Bandwidth used by the live iOS simulator stream"},{id:"android-width",title:"Android mirror width",description:"Width of the Android H.264 or PNG mirror"},{id:"android-bitrate",title:"Android video bitrate",description:"Bandwidth for scrcpy or screenrecord H.264"},{id:"android-reset",title:"Android mirror defaults",description:"Reset the Android mirror to 540px"}],render:()=>e.createComponent(Ur,{})}),a.add(ue.Command,{id:"settings",title:"Simulator Settings",description:"Change iOS stream quality and the Android mirror width",group:"View",keywords:"simulator ios android stream resolution bitrate quality",run:()=>a.layout.settings("ios-simulator")});const i=()=>{const l=a.sessions.current();if(!l){a.toast.show({title:"Open a session",description:"The Simulator pane lives beside a session."});return}a.layout.open(`${a.id}:simulator`,l,{tab:"select",background:!0})};a.add(ue.Command,{id:"open",title:"Open Simulator",description:"Show or attach an iOS simulator or Android emulator beside this session",group:"View",keywords:"ios android simulator xcode device iphone ipad emulator avd",bind:"mod+alt+i",run:i}),a.add(ue.MenuItem,{menu:"session.panel",id:"simulator",title:"Simulator",description:"Mirror and control an iOS simulator or Android emulator",icon:"monitor",order:30,run:i});const s=a.client.rpc(xt).events.on("activity",l=>{if(!l.data.active)return;const m=a.sessions.list().find(_=>_.id===l.data.sessionID);m&&a.layout.open(`${a.id}:simulator`,m,{tab:"select",background:!0})});return()=>s()}});exports.default=Wr;
