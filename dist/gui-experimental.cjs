"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),le=require("@opencode/plugin/gui"),s=require("solid-js"),t=require("effect"),Va=require("@opencode/plugin/rpc"),La=32*1024*1024;class Ta{tail=new Uint8Array(0);push(i){const n=new Uint8Array(this.tail.length+i.length);n.set(this.tail),n.set(i,this.tail.length);const c=[];let l=0;for(;n.length-l>=4;){const u=new DataView(n.buffer,n.byteOffset+l,4).getUint32(0);if(u>La)throw new Error(`Android frame is too large: ${u} bytes.`);if(n.length-l-4<u)break;c.push(n.slice(l+4,l+4+u)),l+=4+u}return this.tail=n.slice(l),c}}var Da=e.template("<canvas class=oc-sim-stream>");const Ht=[250,500,1e3,2e3,3e3],Ea=3e3;function za(a){let i;const[n,c]=s.createSignal(!1);let l=!1,u=0,$,w,C,z=!1,A,N=!1;function F(M){N!==M&&(N=M,a.onLive(M))}async function U(M){if(z){A=M;return}z=!0;try{const T=new ArrayBuffer(M.byteLength);new Uint8Array(T).set(M);const k=await createImageBitmap(new Blob([T],{type:"image/png"}));if(l){k.close();return}i&&((i.width!==k.width||i.height!==k.height)&&(i.width=k.width,i.height=k.height),i.getContext("2d",{alpha:!1})?.drawImage(k,0,0,i.width,i.height)),k.close(),n()||a.onPainted?.(),c(!0),F(!0),C&&clearTimeout(C),C=setTimeout(()=>{l||F(!1)},Ea)}catch{}finally{if(z=!1,A&&!l){const T=A;A=void 0,U(T)}}}function O(M){u+=1;const T=u;$?.abort(),$=void 0,w&&clearTimeout(w),w=void 0,A=void 0;let k=0;const f=async()=>{if(l||u!==T)return;$=new AbortController;try{const B=await fetch(M,{signal:$.signal,cache:"no-store",credentials:"omit"});if(!B.ok||!B.body)throw new Error(`The Android stream responded with ${B.status}.`);const j=B.body.getReader(),Q=new Ta;for(;!l&&u===T;){const{value:we,done:pe}=await j.read();if(pe)break;if(we)for(const K of Q.push(we))z?A=K:U(K)}}catch{}if(l||u!==T)return;const y=Ht[Math.min(k,Ht.length-1)];k+=1,w=setTimeout(()=>{f()},y)};f()}return s.createEffect(()=>{const M=a.url;!M||typeof createImageBitmap!="function"||O(M)}),s.onCleanup(()=>{l=!0,u+=1,$?.abort(),w&&clearTimeout(w),C&&clearTimeout(C),w=void 0,C=void 0,A=void 0}),(()=>{var M=Da();return e.use(T=>{i=T},M),e.effect(T=>{var k=a.live?"true":"false",f=n()?"true":"false";return k!==T.e&&e.setAttribute(M,"data-live",T.e=k),f!==T.t&&e.setAttribute(M,"data-painted",T.t=f),T},{e:void 0,t:void 0}),M})()}function gt(a,i){return i.find(n=>n.id===a)?.deviceTypes??[]}function Ra(a,i,n){return gt(i,a).find(c=>c.id===n)?.name??"New Simulator"}function Ma(a){const i=a.reduce((c,l)=>l.deviceTypes.length>0&&(c===void 0||l.deviceTypes.length>c.deviceTypes.length)?l:c,void 0),n=i?.deviceTypes[0];if(!(!i||!n))return{runtimeId:i.id,deviceTypeId:n.id,name:n.name}}function Pa(a,i,n){const c=a[0],l=i.find(u=>u.id==="pixel_9"||/^pixel 9$/i.test(u.name.trim()))??i.find(u=>/pixel/i.test(`${u.id} ${u.name}`))??i[0];if(!(!c||!l))return{image:c,deviceId:l.id,name:Jt(l,n)}}function Oa(a,i,n){return gt(i,a).some(c=>c.id===n)}function Na(a,i,n,c){return a.includes(n)&&i.some(l=>l.id===c)}function Ba(a,i,n){return!i||a?"loading":(n==="ios"?i.iosError:i.android.error)?"error":(n==="ios"?i.ios.length:i.android.images.length)===0?"empty":"form"}function Ia(a){const i=a.split(";");if(i[0]!=="system-images"||i.length<4)return a;const[,n,c,l]=i,u=n.replace(/^android-/,""),w={default:"AOSP",google_apis:"Google APIs",google_apis_playstore:"Play Store",google_apis_playstore_ps16k:"Play Store (16 KB)"}[c]??c.replace(/_/g," ");return`Android ${u} · ${w} · ${l}`}function Ua(a){const i=a.trim();return i.length>=1&&i.length<=64}function Fa(a,i,n){const c=a??{ios:[],android:{images:[],devices:[]}},l=n.platform??c.platform;return i==="ios"?{ios:n.ios,android:c.android,...l?{platform:l}:{},...n.iosError?{iosError:n.iosError}:{}}:{ios:c.ios,android:n.android,...c.iosError?{iosError:c.iosError}:{},...l?{platform:l}:{}}}function Jt(a,i){const n=(a?.name??"").trim().replace(/[^A-Za-z0-9._-]+/g,"_").replace(/^_+|_+$/g,""),c=n===""?"Android_AVD":n;if(!i.includes(c))return c;for(let l=2;;l+=1){const u=`${c}_${l}`;if(!i.includes(u))return u}}function Ha(a,i,n){return i<=0?-1:a<0?n?i-1:0:n?(a-1+i)%i:(a+1)%i}function Wa(a,i){if(a==="Escape")return i?"block":"close";if(a==="Tab")return"focus"}var Xa=e.template("<div class=oc-sim-add-backdrop>"),ja=e.template("<div class=oc-sim-add-note>Loading simulator choices…"),lt=e.template("<div class=oc-sim-add-error>"),Wt=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),Ya=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device type</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>iOS version</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),qa=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-add-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-add-title>Add simulator</span><div class=oc-sim-add-tabs><button type=button class=oc-sim-add-tab>iOS</button><button type=button class=oc-sim-add-tab>Android"),Ka=e.template("<div class=oc-sim-add-note>No Android device profiles were found. Reinstall the Android command-line tools, then reopen this dialog."),Za=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>System image</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),Ga=e.template('<div class=oc-sim-add-note>No Android system images installed. Run:<code>sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"</code>Then reopen this dialog.'),Xt=e.template("<div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Close"),Ke=e.template("<option>"),Ja=e.template("<div class=oc-sim-add-note>No available iOS runtime. Install one in Xcode, then reopen this dialog."),Qa=e.template("<button type=button class=oc-sim-add-button data-primary=true>Open Simulator app");function en(a){const[i,n]=s.createSignal(""),[c,l]=s.createSignal(""),[u,$]=s.createSignal(""),[w,C]=s.createSignal(""),[z,A]=s.createSignal(""),[N,F]=s.createSignal(!1);let U,O;s.createEffect(s.on(()=>[a.open,a.platform,a.choices],()=>{if(!a.open)return;const S=a.choices;if(S)if(F(!1),a.platform==="ios"){const _=Ma(S.ios);l(_?.runtimeId??""),$(_?.deviceTypeId??""),n(_?.name??"")}else{const _=Pa(S.android.images,S.android.devices,s.untrack(()=>a.existingNames));C(_?.image??""),A(_?.deviceId??""),n(_?.name??"")}})),s.createEffect(()=>{a.open&&queueMicrotask(()=>(U??O)?.focus())});const M=s.createMemo(()=>a.choices?.ios.find(S=>S.id===c())),T=s.createMemo(()=>M()?.deviceTypes??[]),k=s.createMemo(()=>Ua(i())),f=s.createMemo(()=>k()&&(a.platform==="ios"?Oa(a.choices?.ios??[],c(),u()):Na(a.choices?.android.images??[],a.choices?.android.devices??[],w(),z()))),y=s.createMemo(()=>Ba(a.loading,a.choices,a.platform));s.createEffect(()=>{if(!a.open)return;const S=y();S==="form"||S==="loading"||queueMicrotask(()=>O?.focus())}),s.createEffect(()=>{if(!a.open)return;const S=_=>{const ae=Wa(_.key,a.submitting);ae&&(_.preventDefault(),_.stopPropagation(),_.stopImmediatePropagation(),ae==="close"?a.onClose():ae==="focus"&&K(_))};window.addEventListener("keydown",S,!0),s.onCleanup(()=>window.removeEventListener("keydown",S,!0))});const B=s.createMemo(()=>!a.loading&&a.choices!==void 0&&a.choices.android.devices.length===0);function j(S){l(S);const _=gt(S,a.choices?.ios??[])[0];$(_?.id??""),N()||n(_?.name??Ra(a.choices?.ios??[],S,""))}function Q(S){$(S),N()||n(T().find(_=>_.id===S)?.name??"")}function we(S){if(A(S),!N()){const _=a.choices?.android.devices.find(ae=>ae.id===S);n(_?Jt(_,a.existingNames):"")}}function pe(){return O?Array.from(O.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(S=>S.getClientRects().length>0):[]}function K(S){if(S.key!=="Tab")return;const _=pe();if(_.length===0){S.preventDefault(),O?.focus();return}const ae=document.activeElement,ge=ae instanceof HTMLElement?_.indexOf(ae):-1,fe=Ha(ge,_.length,S.shiftKey);fe<0||(S.preventDefault(),_[fe]?.focus())}function Fe(S){if(S.preventDefault(),!f()||a.loading||a.submitting)return;const _=i().trim();if(a.platform==="ios"){a.onCreate({platform:"ios",name:_,runtimeId:c(),deviceTypeId:u()});return}a.onCreate({platform:"android",name:_,image:w(),deviceId:z()})}return e.createComponent(s.Show,{get when(){return a.open},get children(){return[(()=>{var S=Xa();return S.$$click=()=>{a.submitting||a.onClose()},S})(),(()=>{var S=qa(),_=S.firstChild,ae=_.firstChild,ge=ae.nextSibling,fe=ge.firstChild,ye=fe.nextSibling;S.$$click=V=>V.stopPropagation();var Me=O;return typeof Me=="function"?e.use(Me,S):O=S,fe.$$click=()=>a.onPlatformChange("ios"),ye.$$click=()=>a.onPlatformChange("android"),e.insert(S,e.createComponent(s.Show,{get when(){return a.loading},get children(){return ja()}}),null),e.insert(S,e.createComponent(s.Show,{get when(){return a.error},get children(){var V=lt();return e.insert(V,()=>a.error),V}}),null),e.insert(S,e.createComponent(s.Show,{get when(){return a.platform==="ios"},get fallback(){return[e.createComponent(s.Show,{get when(){return a.choices?.android.error},children:V=>(()=>{var I=lt();return e.insert(I,V),I})()}),e.createComponent(s.Show,{get when(){return y()==="form"||y()==="loading"},get fallback(){return[e.createComponent(s.Show,{get when(){return y()==="empty"},get children(){return Ga()}}),(()=>{var V=Xt(),I=V.firstChild;return e.addEventListener(I,"click",a.onClose,!0),V})()]},get children(){var V=Za(),I=V.firstChild,ne=I.firstChild,Y=ne.nextSibling,re=I.nextSibling,Pe=re.firstChild,ee=Pe.nextSibling,$e=re.nextSibling,oe=$e.firstChild,Z=oe.nextSibling,X=$e.nextSibling,ce=X.firstChild,de=ce.nextSibling;V.addEventListener("submit",Fe),Y.$$input=p=>{n(p.currentTarget.value),F(!0)};var be=U;return typeof be=="function"?e.use(be,Y):U=Y,e.insert(I,e.createComponent(s.Show,{get when(){return e.memo(()=>!k())()&&N()},get children(){return Wt()}}),null),ee.addEventListener("change",p=>we(p.currentTarget.value)),e.insert(ee,e.createComponent(s.For,{get each(){return a.choices?.android.devices??[]},children:p=>(()=>{var D=Ke();return e.insert(D,()=>p.name),e.effect(()=>D.selected=p.id===z()),e.effect(()=>D.value=p.id),D})()})),e.insert(V,e.createComponent(s.Show,{get when(){return B()},get children(){return Ka()}}),$e),Z.addEventListener("change",p=>C(p.currentTarget.value)),e.insert(Z,e.createComponent(s.For,{get each(){return a.choices?.android.images??[]},children:p=>(()=>{var D=Ke();return D.value=p,e.setAttribute(D,"title",p),e.insert(D,()=>Ia(p)),e.effect(()=>D.selected=p===w()),D})()})),e.addEventListener(ce,"click",a.onClose,!0),e.insert(de,()=>a.submitting?"Adding…":"Add"),e.effect(p=>{var D=a.submitting,me=a.submitting||B(),ke=w(),Se=a.submitting,ie=a.submitting,Oe=!f()||a.loading||a.submitting;return D!==p.e&&(Y.disabled=p.e=D),me!==p.t&&(ee.disabled=p.t=me),ke!==p.a&&e.setAttribute(Z,"title",p.a=ke),Se!==p.o&&(Z.disabled=p.o=Se),ie!==p.i&&(ce.disabled=p.i=ie),Oe!==p.n&&(de.disabled=p.n=Oe),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),e.effect(()=>Y.value=i()),e.effect(()=>ee.value=z()),e.effect(()=>Z.value=w()),V}})]},get children(){return[e.createComponent(s.Show,{get when(){return a.choices?.iosError},children:V=>(()=>{var I=lt();return e.insert(I,V),I})()}),e.createComponent(s.Show,{get when(){return y()==="form"||y()==="loading"},get fallback(){return[e.createComponent(s.Show,{get when(){return y()==="empty"},get children(){return Ja()}}),(()=>{var V=Xt(),I=V.firstChild;return e.addEventListener(I,"click",a.onClose,!0),e.insert(V,e.createComponent(s.Show,{get when(){return y()==="empty"},get children(){var ne=Qa();return e.addEventListener(ne,"click",a.onOpenSimulatorApp,!0),ne}}),null),V})()]},get children(){var V=Ya(),I=V.firstChild,ne=I.firstChild,Y=ne.nextSibling,re=I.nextSibling,Pe=re.firstChild,ee=Pe.nextSibling,$e=re.nextSibling,oe=$e.firstChild,Z=oe.nextSibling,X=$e.nextSibling,ce=X.firstChild,de=ce.nextSibling;V.addEventListener("submit",Fe),Y.$$input=p=>{n(p.currentTarget.value),F(!0)};var be=U;return typeof be=="function"?e.use(be,Y):U=Y,e.insert(I,e.createComponent(s.Show,{get when(){return e.memo(()=>!k())()&&N()},get children(){return Wt()}}),null),ee.addEventListener("change",p=>Q(p.currentTarget.value)),e.insert(ee,e.createComponent(s.For,{get each(){return T()},children:p=>(()=>{var D=Ke();return e.insert(D,()=>p.name),e.effect(()=>D.selected=p.id===u()),e.effect(()=>D.value=p.id),D})()})),Z.addEventListener("change",p=>j(p.currentTarget.value)),e.insert(Z,e.createComponent(s.For,{get each(){return a.choices?.ios??[]},children:p=>(()=>{var D=Ke();return e.insert(D,()=>p.name,null),e.insert(D,(()=>{var me=e.memo(()=>!!p.build);return()=>me()?` (${p.build})`:""})(),null),e.effect(()=>D.selected=p.id===c()),e.effect(()=>D.value=p.id),D})()})),e.addEventListener(ce,"click",a.onClose,!0),e.insert(de,()=>a.submitting?"Adding…":"Add"),e.effect(p=>{var D=a.submitting,me=a.submitting||T().length===0,ke=a.submitting,Se=a.submitting,ie=!f()||a.loading||a.submitting;return D!==p.e&&(Y.disabled=p.e=D),me!==p.t&&(ee.disabled=p.t=me),ke!==p.a&&(Z.disabled=p.a=ke),Se!==p.o&&(ce.disabled=p.o=Se),ie!==p.i&&(de.disabled=p.i=ie),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),e.effect(()=>Y.value=i()),e.effect(()=>ee.value=u()),e.effect(()=>Z.value=c()),V}})]}}),null),e.effect(V=>{var I=a.platform==="ios"?"true":"false",ne=a.submitting,Y=a.platform==="android"?"true":"false",re=a.submitting;return I!==V.e&&e.setAttribute(fe,"data-active",V.e=I),ne!==V.t&&(fe.disabled=V.t=ne),Y!==V.a&&e.setAttribute(ye,"data-active",V.a=Y),re!==V.o&&(ye.disabled=V.o=re),V},{e:void 0,t:void 0,a:void 0,o:void 0}),S})()]}})}e.delegateEvents(["click","input"]);function tn(a){let i;if(a[0]===0&&a[1]===0&&a[2]===0&&a[3]===1)i=4;else if(a[0]===0&&a[1]===0&&a[2]===1)i=3;else return;if(a[i]===void 0||(a[i]&31)!==7)return;const n=a[i+1],c=a[i+2],l=a[i+3];if(n===void 0||c===void 0||l===void 0)return;const u=$=>$.toString(16).padStart(2,"0");return`avc1.${u(n)}${u(c)}${u(l)}`}function an(a){if(a.length===1)return a[0];let i=0;for(const l of a)i+=l.length;const n=new Uint8Array(i);let c=0;for(const l of a)n.set(l,c),c+=l.length;return n}function nn(a){const i=[];for(let n=0;n+3<a.length;n++)a[n]!==0||a[n+1]!==0||(a[n+2]===1?(i.push(n),n+=2):a[n+2]===0&&a[n+3]===1&&(i.push(n),n+=3));return i}function rn(a,i){const n=a[i]===0&&a[i+1]===0&&a[i+2]===0&&a[i+3]===1?i+4:a[i]===0&&a[i+1]===0&&a[i+2]===1?i+3:void 0;return n===void 0?void 0:a[n]&31}class dt{tail=new Uint8Array(0);push(i){if(i.length===0)return[];let n;this.tail.length===0?n=i:(n=new Uint8Array(this.tail.length+i.length),n.set(this.tail),n.set(i,this.tail.length));const c=[];let l=0;for(;n.length-l>=4;){const u=new DataView(n.buffer,n.byteOffset+l,4).getUint32(0);if(u===0||u>32*1024*1024)return this.tail=new Uint8Array(0),c;if(n.length-l-4<u)break;c.push(n.slice(l+4,l+4+u)),l+=4+u}return this.tail=l>=n.length?new Uint8Array(0):n.slice(l),c}}class mt{pending=[];codecValue;get codec(){return this.codecValue}frame(i){const n=nn(i);if(n.length===0)return;let c=!1,l=!1;for(let $=0;$<n.length;$++){const w=n[$],C=n[$+1]??i.length,z=rn(i,w);if(z===7){const A=tn(i.subarray(w,C));A&&(this.codecValue=A)}z===5&&(c=!0),(z===1||z===5)&&(l=!0)}if(!l){this.pending.push(i);return}const u=this.pending.length>0?an([...this.pending,i]):i;return this.pending=[],{data:u,key:c,...this.codecValue?{codec:this.codecValue}:{}}}}const on=500,cn=16667;function Qt(){return typeof globalThis.VideoDecoder=="function"}class ea{constructor(i,n){this.canvas=i,this.callbacks=n}canvas;parser=new mt;frames=new dt;callbacks;controller;decoder;context;config;timestamp=0;stopped=!1;live=!1;bytes=0;frameCount=0;start(i){this.stop(),this.stopped=!1,this.live=!1,this.bytes=0,this.frameCount=0,this.timestamp=0,this.parser=new mt,this.frames=new dt,this.connect(i)}stop(){this.stopped=!0,this.controller?.abort(),this.controller=void 0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0,this.live=!1}async connect(i){for(;!this.stopped;){this.resetTransport();const n=new AbortController;this.controller=n;try{const c=await fetch(i,{signal:n.signal,cache:"no-store",credentials:"omit"});if(!c.ok||!c.body)throw new Error(`The simulator stream responded with ${c.status}.`);const l=c.body.getReader();for(;!this.stopped;){const{value:u,done:$}=await l.read();if($)break;this.bytes+=u.length;for(const w of this.frames.push(u)){const C=this.parser.frame(w);C&&(this.frameCount+=1,this.decode(C),this.callbacks.onFrame?.(this.frameCount,this.bytes))}}}catch(c){if(this.stopped||n.signal.aborted)return;this.live||this.callbacks.onError(c)}if(this.stopped)return;await new Promise(c=>setTimeout(c,on))}}resetTransport(){this.frames=new dt,this.parser=new mt,this.timestamp=0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0}decode(i){const n=i.codec??this.parser.codec;if(!n)return;let c=this.decoder;try{(!c||this.config!==n)&&(c?.close(),c=new VideoDecoder({output:l=>this.present(l),error:l=>{this.stopped||this.callbacks.onError(l)}}),c.configure({codec:n,optimizeForLatency:!0,hardwareAcceleration:"prefer-hardware",avc:{format:"annexb"}}),this.decoder=c,this.config=n),c.decode(new EncodedVideoChunk({type:i.key?"key":"delta",timestamp:this.timestamp,data:i.data})),this.timestamp+=cn}catch(l){try{c?.close()}catch{}this.decoder===c&&(this.decoder=void 0,this.config=void 0),this.stopped||this.callbacks.onError(l)}}present(i){if(this.stopped){i.close();return}let n=!1;try{this.paint(i),this.callbacks.onPaint?.(i.displayWidth,i.displayHeight),n=!0}catch(c){this.callbacks.onError(c)}finally{i.close()}n&&!this.live&&(this.live=!0,this.callbacks.onLive())}paint(i){(this.canvas.width!==i.displayWidth||this.canvas.height!==i.displayHeight)&&(this.canvas.width=i.displayWidth,this.canvas.height=i.displayHeight),this.context??=this.canvas.getContext("2d",{alpha:!1})??void 0,this.context?.drawImage(i,0,0,this.canvas.width,this.canvas.height)}}function sn(a,i){return a===i}function ln(a){return Math.min(a.width,a.height)>=600}function dn(a){return a?520:360}function mn(a,i){const n=i?Math.max(6,Math.min(10,a*.012)):7,c=i?Math.max(6,Math.min(18,a*.022)):Math.max(20,Math.min(37,a*.115));return{padding:n,screenRadius:c,bezelRadius:c+(i?5:7)}}function un(a){return!a.hasFrame&&!a.live&&!a.painted}function jt(a){return a==="scrcpy"||a==="screenrecord"}function hn(a){return a>=3}const ta=1e4;function pn(a,i){return!i&&a>=ta}function gn(a,i){return a==="ios"||a==="android"}function fn(a,i){return{menu:a.menu===i?void 0:i,pickerOpen:!1}}function bn(a){return{menu:void 0,pickerOpen:!a.pickerOpen}}function Yt(a,i){const n=a.filter(c=>c.kind===i);return{booted:n.filter(c=>c.booted),available:n.filter(c=>!c.booted)}}var Sn=e.template("<canvas class=oc-sim-stream>");function vn(a){let i,n,c,l,u=!1,$=0,w=!1,C=0,z=!1;const[A,N]=s.createSignal(!1);function F(){c&&clearTimeout(c),c=void 0}function U(){l&&clearTimeout(l),l=void 0}function O(){U(),$=Date.now(),l=setTimeout(()=>{l=void 0,!(w||u)&&pn(Date.now()-$,u)&&a.onFailed()},ta)}function M(T){if(w||!i)return;if(!Qt()){z||(z=!0,a.onUnavailable());return}n?.stop(),u=!1,O();const k=new ea(i,{onLive:()=>{C=0,a.onLive(!0)},onPaint:()=>{u=!0,U(),A()||N(!0),a.onPainted()},onError:()=>{if(!w){if(C+=1,U(),k.stop(),n===k&&(n=void 0),hn(C)){a.onFailed();return}F(),c=setTimeout(()=>M(a.url),300)}}});n=k,k.start(T)}return s.createEffect(()=>{const T=a.url;T&&(C=0,F(),M(T))}),s.onCleanup(()=>{w=!0,F(),U(),n?.stop(),n=void 0}),(()=>{var T=Sn();return e.use(k=>{i=k},T),e.effect(k=>{var f=a.live?"true":"false",y=A()?"true":"false";return f!==k.e&&e.setAttribute(T,"data-live",k.e=f),y!==k.t&&e.setAttribute(T,"data-painted",k.t=y),k},{e:void 0,t:void 0}),T})()}const xn=["message","detail","defect","error","cause"];function J(a,i=0){if(a instanceof Error)return a.message;if(typeof a=="string")return a;if(a&&typeof a=="object"&&i<4){const n=a;for(const c of xn){const l=n[c];if(typeof l=="string"&&l.trim())return l;if(l instanceof Error)return l.message;if(l&&typeof l=="object"){const u=J(l,i+1);if(u&&u!=="[object Object]")return u}}try{const c=JSON.stringify(a);if(c&&c!=="{}")return c}catch{}}return String(a)}const Re=t.Schema.Union([t.Schema.Literal("ios"),t.Schema.Literal("android")]),aa=t.Schema.Struct({id:t.Schema.String,kind:Re,udid:t.Schema.optional(t.Schema.String),serial:t.Schema.optional(t.Schema.String),name:t.Schema.String,runtime:t.Schema.String,state:t.Schema.String,booted:t.Schema.Boolean,deviceTypeIdentifier:t.Schema.optional(t.Schema.String)}),wn=t.Schema.Union([t.Schema.Literal("scrcpy"),t.Schema.Literal("screenrecord"),t.Schema.Literal("png")]),yn=t.Schema.Union([t.Schema.Literal("light"),t.Schema.Literal("dark")]),na=t.Schema.Union([t.Schema.Literal("live"),t.Schema.Literal("9:41"),t.Schema.Literal("9:41-full"),t.Schema.Literal("custom")]),$n=t.Schema.Struct({appearance:t.Schema.Union([t.Schema.Literal("light"),t.Schema.Literal("dark"),t.Schema.Literal("unknown")]),statusBar:na,slowAnimations:t.Schema.Boolean}),kn=t.Schema.Struct({text:t.Schema.optional(t.Schema.String)}),Cn=t.Schema.Struct({adb:t.Schema.Boolean,emulator:t.Schema.Boolean,gRPC:t.Schema.Boolean,video:t.Schema.optional(wn),phase:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),ut=t.Schema.Struct({kind:t.Schema.optional(Re),id:t.Schema.optional(t.Schema.String),udid:t.Schema.optional(t.Schema.String)}),_n=t.Schema.Struct({width:t.Schema.Number,height:t.Schema.Number,scale:t.Schema.Number,orientation:t.Schema.String}),An=t.Schema.Struct({scale:t.Schema.Number,bitrate:t.Schema.Number,androidWidth:t.Schema.Number,macClipboard:t.Schema.Boolean}),Vn=t.Schema.Struct({scale:t.Schema.optional(t.Schema.Number),bitrate:t.Schema.optional(t.Schema.Number),androidWidth:t.Schema.optional(t.Schema.Number),macClipboard:t.Schema.optional(t.Schema.Boolean)}),Ln=t.Schema.Struct({installed:t.Schema.Boolean,version:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),P=t.Schema.Struct({kind:t.Schema.optional(Re),attached:t.Schema.optional(aa),display:t.Schema.optional(_n),axe:t.Schema.optional(Ln),android:t.Schema.optional(Cn),busy:t.Schema.Boolean,recording:t.Schema.Boolean,liveTouch:t.Schema.Boolean,settings:An,streamUrl:t.Schema.optional(t.Schema.String),streamFallbackUrl:t.Schema.optional(t.Schema.String),actor:t.Schema.optional(t.Schema.Union([t.Schema.Literal("agent"),t.Schema.Literal("human")])),action:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),Tn=t.Schema.Struct({png:t.Schema.String,pixelWidth:t.Schema.Number,pixelHeight:t.Schema.Number,width:t.Schema.Number,height:t.Schema.Number,scale:t.Schema.Number}),Dn=t.Schema.Struct({text:t.Schema.String}),qt=t.Schema.Struct({path:t.Schema.String}),Ce=t.Schema.Struct({ok:t.Schema.Boolean}),En=t.Schema.Struct({id:t.Schema.String,name:t.Schema.String}),zn=t.Schema.Struct({id:t.Schema.String,name:t.Schema.String,version:t.Schema.String,build:t.Schema.String,deviceTypes:t.Schema.Array(En)}),Rn=t.Schema.Struct({images:t.Schema.Array(t.Schema.String),devices:t.Schema.Array(t.Schema.Struct({id:t.Schema.String,name:t.Schema.String})),error:t.Schema.optional(t.Schema.String)}),Mn=t.Schema.Struct({ios:t.Schema.Array(zn),android:Rn,iosError:t.Schema.optional(t.Schema.String),platform:t.Schema.optional(Re)}),Pn=t.Schema.Struct({platform:t.Schema.optional(Re)}),On=t.Schema.Union([t.Schema.Struct({platform:t.Schema.Literal("ios"),name:t.Schema.String,runtimeId:t.Schema.String,deviceTypeId:t.Schema.String}),t.Schema.Struct({platform:t.Schema.Literal("android"),name:t.Schema.String,image:t.Schema.String,deviceId:t.Schema.String})]),xe=t.Schema.Struct({}),ft=Va.Rpc.define({id:"ios-simulator",methods:{state:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(P)},setSettings:{input:t.Schema.toStandardSchemaV1(Vn),output:t.Schema.toStandardSchemaV1(P)},setVideo:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({kind:t.Schema.Literal("png")})),output:t.Schema.toStandardSchemaV1(P)},devices:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(t.Schema.Array(aa))},deviceCreationOptions:{input:t.Schema.toStandardSchemaV1(Pn),output:t.Schema.toStandardSchemaV1(Mn)},createDevice:{input:t.Schema.toStandardSchemaV1(On),output:t.Schema.toStandardSchemaV1(P)},attach:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({kind:t.Schema.optional(Re),id:t.Schema.optional(t.Schema.String),udid:t.Schema.optional(t.Schema.String),boot:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(P)},detach:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(P)},cancelBoot:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(P)},boot:{input:t.Schema.toStandardSchemaV1(ut),output:t.Schema.toStandardSchemaV1(P)},shutdown:{input:t.Schema.toStandardSchemaV1(ut),output:t.Schema.toStandardSchemaV1(P)},restart:{input:t.Schema.toStandardSchemaV1(ut),output:t.Schema.toStandardSchemaV1(P)},rename:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String),name:t.Schema.String})),output:t.Schema.toStandardSchemaV1(P)},erase:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(P)},deleteDevice:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(P)},deleteAvd:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({name:t.Schema.String})),output:t.Schema.toStandardSchemaV1(P)},screenshot:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(Tn)},saveScreenshot:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({open:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(qt)},startRecording:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(P)},stopRecording:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(qt)},addSimulator:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1(P)},touchDown:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Ce)},touchMove:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Ce)},touchUp:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.optional(t.Schema.Number),y:t.Schema.optional(t.Schema.Number),unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Ce)},tap:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")])),hold:t.Schema.optional(t.Schema.Number)})),output:t.Schema.toStandardSchemaV1(P)},swipe:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({startX:t.Schema.Number,startY:t.Schema.Number,endX:t.Schema.Number,endY:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")])),duration:t.Schema.optional(t.Schema.Number)})),output:t.Schema.toStandardSchemaV1(P)},type:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({text:t.Schema.String})),output:t.Schema.toStandardSchemaV1(P)},button:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({button:t.Schema.Union([t.Schema.Literal("home"),t.Schema.Literal("lock"),t.Schema.Literal("siri"),t.Schema.Literal("side-button"),t.Schema.Literal("apple-pay"),t.Schema.Literal("volume-up"),t.Schema.Literal("volume-down"),t.Schema.Literal("back"),t.Schema.Literal("recents")])})),output:t.Schema.toStandardSchemaV1(P)},key:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({keycode:t.Schema.Number})),output:t.Schema.toStandardSchemaV1(P)},rotate:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({direction:t.Schema.optional(t.Schema.Union([t.Schema.Literal("left"),t.Schema.Literal("right")]))})),output:t.Schema.toStandardSchemaV1(P)},openUrl:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({url:t.Schema.String})),output:t.Schema.toStandardSchemaV1(P)},launch:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({bundleID:t.Schema.String,terminate:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(P)},install:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({path:t.Schema.String})),output:t.Schema.toStandardSchemaV1(P)},describe:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({mode:t.Schema.optional(t.Schema.Union([t.Schema.Literal("agent"),t.Schema.Literal("tree")]))})),output:t.Schema.toStandardSchemaV1(Dn)},deviceOptions:{input:t.Schema.toStandardSchemaV1(xe),output:t.Schema.toStandardSchemaV1($n)},setAppearance:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({appearance:yn})),output:t.Schema.toStandardSchemaV1(P)},setStatusBar:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({mode:na})),output:t.Schema.toStandardSchemaV1(P)},setSlowAnimations:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({enabled:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Ce)},setHardwareKeyboard:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({enabled:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Ce)},addMedia:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({paths:t.Schema.Array(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(Ce)},keyCombo:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({modifiers:t.Schema.Array(t.Schema.Number),keycode:t.Schema.Number})),output:t.Schema.toStandardSchemaV1(Ce)},clipboard:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({action:t.Schema.Union([t.Schema.Literal("get"),t.Schema.Literal("send")])})),output:t.Schema.toStandardSchemaV1(kn)},paste:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({fromMac:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Ce)}},events:{changed:{schema:t.Schema.toStandardSchemaV1(t.Schema.Struct({state:P}))},activity:{schema:t.Schema.toStandardSchemaV1(t.Schema.Struct({sessionID:t.Schema.String,active:t.Schema.Boolean,action:t.Schema.String}))}}});var Nn=e.template('<svg><path d="M3.5 9.5 10 4l6.5 5.5V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z">'),Bn=e.template('<svg><path d="M15.5 10H5"></path><path d="m9 5.5-4.5 4.5L9 14.5">'),In=e.template("<svg><rect x=4 y=4 width=12 height=12 rx=1.6>"),Un=e.template('<svg><path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7"></path><path d="M15.5 3.8v3.4h-3.4">'),Fn=e.template('<svg><path d="M3.5 7.5h2.2l1-1.8h6.6l1 1.8h2.2v7.7h-13z"></path><circle cx=10 cy=11.2 r=2.7>'),Hn=e.template('<svg><rect x=3.5 y=6 width=9 height=8 rx=1.5></rect><path d="m12.5 8.4 4-2.1v7.4l-4-2.1z">'),Wn=e.template('<svg><path d="m4 16 1-3.6 8.4-8.4a1.3 1.3 0 0 1 1.8 0l.8.8a1.3 1.3 0 0 1 0 1.8L7.6 15z"></path><path d="m12.6 4.8 2.6 2.6">'),Xn=e.template("<button type=button>"),jn=e.template("<canvas class=oc-sim-stream>"),Yn=e.template("<video class=oc-sim-stream autoplay muted playsinline>"),qn=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name></span><span class=oc-sim-picker-runtime></span><span class=oc-sim-picker-check>"),Kn=e.template('<button type=button class=oc-sim-zoom-fit aria-label="Zoom to fit">%'),Zn=e.template("<span class=oc-sim-device-meta>"),Gn=e.template("<div class=oc-sim-picker-heading>Booted"),Jn=e.template("<div class=oc-sim-picker-heading>Available (will boot)"),Qn=e.template("<div class=oc-sim-picker-heading>Android — running"),ei=e.template("<div class=oc-sim-picker-heading>Android — stopped"),ti=e.template("<div class=oc-sim-picker-empty>No simulators found. Create an AVD in Android Studio or a simulator in Xcode."),ai=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Detach simulator"),ni=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Shut down "),ii=e.template("<div class=oc-sim-picker><div class=oc-sim-picker-footer><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Add simulator…</span></button><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Refresh devices"),ri=e.template("<div class=oc-sim-menu-backdrop>"),oi=e.template("<button type=button class=oc-sim-menu-item><span>Undo</span><span class=oc-sim-menu-shortcut>⌘Z"),ci=e.template("<button type=button class=oc-sim-menu-item><span>Redo</span><span class=oc-sim-menu-shortcut>⇧⌘Z"),Ae=e.template("<div class=oc-sim-menu-divider>"),si=e.template("<button type=button class=oc-sim-menu-item><span>Cut</span><span class=oc-sim-menu-shortcut>⌘X"),li=e.template("<button type=button class=oc-sim-menu-item><span>Copy</span><span class=oc-sim-menu-shortcut>⌘C"),di=e.template("<button type=button class=oc-sim-menu-item><span>Paste</span><span class=oc-sim-menu-shortcut>⌘V"),mi=e.template("<button type=button class=oc-sim-menu-item><span>Delete</span><span class=oc-sim-menu-shortcut>⌫"),ui=e.template("<button type=button class=oc-sim-menu-item><span>Select all</span><span class=oc-sim-menu-shortcut>⌘A"),Ve=e.template("<span class=oc-sim-menu-check>✓"),hi=e.template("<button type=button class=oc-sim-menu-item><span>Use Mac clipboard when pasting"),pi=e.template("<button type=button class=oc-sim-menu-item><span>Get clipboard"),gi=e.template("<button type=button class=oc-sim-menu-item><span>Send clipboard"),fi=e.template("<button type=button class=oc-sim-menu-item><span>Save screenshot"),bi=e.template("<button type=button class=oc-sim-menu-item><span>Annotate screenshot"),Kt=e.template("<button type=button class=oc-sim-menu-item><span>"),Si=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Light</span></button><button type=button class=oc-sim-menu-item><span>Dark"),vi=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Appearance</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),xi=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Show on-screen keyboard</span></button><button type=button class=oc-sim-menu-item><span>Use hardware keyboard"),wi=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Keyboard</span><span class=oc-sim-menu-arrow>›"),yi=e.template("<button type=button class=oc-sim-menu-item><span>Add photos, videos, or files…"),$i=e.template("<button type=button class=oc-sim-menu-item><span>Slow animations"),ki=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Live</span></button><button type=button class=oc-sim-menu-item><span>9:41</span></button><button type=button class=oc-sim-menu-item><span>9:41, full signal and battery"),Ci=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Status bar</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),_i=e.template("<button type=button class=oc-sim-menu-item><span>Home"),Ai=e.template("<button type=button class=oc-sim-menu-item><span>Back"),Vi=e.template("<button type=button class=oc-sim-menu-item><span>Recents"),Li=e.template("<button type=button class=oc-sim-menu-item><span>Restart"),Ti=e.template("<button type=button class=oc-sim-menu-item><span>Shut down"),Di=e.template("<button type=button class=oc-sim-menu-item><span>Launch emulator…"),Ei=e.template("<button type=button class=oc-sim-menu-item><span>Refresh devices"),zi=e.template("<button type=button class=oc-sim-menu-item>Zoom in"),Ri=e.template("<button type=button class=oc-sim-menu-item>Zoom out"),Mi=e.template("<button type=button class=oc-sim-menu-item>Zoom to fit"),Pi=e.template("<button type=button class=oc-sim-menu-item>Simulator settings…"),Oi=e.template("<div class=oc-sim-menu-pop>"),Ni=e.template("<div class=oc-sim-notice><strong>AXe is needed for taps, typing, and live control.</strong><span>The screen still updates through simctl.</span><code>brew install cameroncooke/axe/axe</code><button type=button>Check again"),Bi=e.template("<div class=oc-sim-notice><strong>Android SDK or adb is missing.</strong><span></span><a href=https://developer.android.com/studio target=_blank rel=noreferrer>Open Android Studio setup"),Ii=e.template('<div class=oc-sim-hardware><button type=button class="oc-sim-hardware-button oc-sim-volume-down"title="Volume down"aria-label="Volume down"></button><button type=button class="oc-sim-hardware-button oc-sim-volume-up"title="Volume up"aria-label="Volume up"></button><button type=button class="oc-sim-hardware-button oc-sim-power"title=Power aria-label=Power>'),Ui=e.template("<div class=oc-sim-screen-empty>"),Fi=e.template("<img class=oc-sim-shot>"),Hi=e.template("<span class=oc-sim-ripple>"),Wi=e.template("<button type=button class=oc-sim-busy-cancel>Cancel"),Xi=e.template("<div class=oc-sim-busy><span class=oc-sim-spinner></span><span class=oc-sim-busy-text>"),ji=e.template("<div class=oc-sim-bezel><div class=oc-sim-screen>"),Yi=e.template("<div class=oc-sim-error>"),qi=e.template("<div class=oc-sim><div class=oc-sim-menurow><button type=button class=oc-sim-menu>Edit <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>Device <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>View <span class=oc-sim-menu-chevron>⌄</span></button><div class=oc-sim-zoom></div></div><div class=oc-sim-device-row><button type=button class=oc-sim-device><span class=oc-sim-device-text><span class=oc-sim-device-name></span></span><span class=oc-sim-chevron>⌄</span></button></div><div class=oc-sim-divider></div><div class=oc-sim-stage></div><div class=oc-sim-dockrow><div class=oc-sim-dock>"),Ki=e.template("<button type=button class=oc-sim-menu-item><span>Lock"),Zi=e.template("<button type=button class=oc-sim-menu-item><span>Rotate device"),Gi=e.template("<button type=button class=oc-sim-menu-item><span>Add simulator…"),Ji=e.template("<button type=button class=oc-sim-primary>Cancel"),Qi=e.template('<div class=oc-sim-empty><span class="oc-sim-spinner oc-sim-spinner-lg"></span><strong></strong><span>This can take a few seconds on the first boot.'),er=e.template("<span class=oc-sim-check>✓ Xcode and Simulator installed"),tr=e.template("<span class=oc-sim-check>✓ Android SDK and adb installed"),ar=e.template("<div class=oc-sim-empty><strong>Attach a simulator so OpenCode can see your app</strong><span>OpenCode will control this simulator and take screenshots of its entire screen.</span><span>Shut-down devices boot automatically.</span><button type=button class=oc-sim-primary>Attach simulator");const nr={width:402,height:874,scale:3,orientation:"portrait"};function ht(a){return!!a&&typeof a=="object"&&"busy"in a&&("axe"in a||"android"in a||"settings"in a)}function pt(a,i,n){return Math.min(n,Math.max(i,a))}function ir(a){const i={width:20,height:20,viewBox:"0 0 20 20",fill:"none",stroke:"currentColor","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"};switch(a.name){case"home":return(()=>{var n=Nn();return e.spread(n,i,!0,!0),n})();case"back":return(()=>{var n=Bn();return e.spread(n,i,!0,!0),n})();case"recents":return(()=>{var n=In();return e.spread(n,i,!0,!0),n})();case"rotate":return(()=>{var n=Un();return e.spread(n,i,!0,!0),n})();case"screenshot":return(()=>{var n=Fn();return e.spread(n,i,!0,!0),n})();case"record":return(()=>{var n=Hn();return e.spread(n,i,!0,!0),n})();case"annotate":return(()=>{var n=Wn();return e.spread(n,i,!0,!0),n})()}}function he(a){const i=le.usePlugin();return e.createComponent(i.ui.Tooltip,{get value(){return a.label},get children(){var n=Xn();return e.addEventListener(n,"click",a.onClick,!0),e.insert(n,e.createComponent(ir,{get name(){return a.glyph}})),e.effect(c=>{var l=`oc-sim-dockbtn ${a.class??""}`,u=a.label,$=a.pressed,w=a.disabled;return l!==c.e&&e.className(n,c.e=l),u!==c.t&&e.setAttribute(n,"aria-label",c.t=u),$!==c.a&&e.setAttribute(n,"aria-pressed",c.a=$),w!==c.o&&(n.disabled=c.o=w),c},{e:void 0,t:void 0,a:void 0,o:void 0}),n}})}function Zt(a){const i=le.usePlugin();return e.createComponent(i.ui.Tooltip,{get value(){return a.label},get children(){return e.createComponent(i.ui.IconButton,{get icon(){return a.icon},get label(){return a.label},get onClick(){return a.onClick},get disabled(){return a.disabled},get pressed(){return a.pressed},get variant(){return a.variant??"ghost-muted"},get size(){return a.size??"normal"},get class(){return a.class}})}})}function rr(a){const[i,n]=s.createSignal(Qt()?"canvas":"video");let c,l;const[u,$]=s.createSignal(!1);return s.onMount(()=>{if(i()!=="canvas"||!c)return;const w=new ea(c,{onLive:()=>a.onLive(!0),onError:()=>{a.onLive(!1),w.stop(),l===w&&(l=void 0),n("video")}});l=w,$(!0)}),s.createEffect(()=>{const w=a.url;!u()||i()!=="canvas"||!l||l.start(w)}),s.onCleanup(()=>{l?.stop(),l=void 0}),e.createComponent(s.Show,{get when(){return i()==="canvas"},get fallback(){return e.createComponent(s.Show,{get when(){return a.fallbackUrl},children:w=>(()=>{var C=Yn();return C.addEventListener("error",()=>a.onLive(!1)),C.addEventListener("loadeddata",z=>{a.onLive(!0),z.currentTarget.play().catch(()=>{})}),e.effect(z=>{var A=a.live?"true":"false",N=w();return A!==z.e&&e.setAttribute(C,"data-live",z.e=A),N!==z.t&&e.setAttribute(C,"src",z.t=N),z},{e:void 0,t:void 0}),C})()})},get children(){var w=jn();return e.use(C=>{c=C},w),e.effect(()=>e.setAttribute(w,"data-live",a.live?"true":"false")),w}})}function or(a){const i=le.usePlugin(),n=()=>i.client.rpc(ft),[c,l]=s.createSignal(),[u,$]=s.createSignal(),[w,C]=s.createSignal([]),[z,A]=s.createSignal(),[N,F]=s.createSignal(!1),[U,O]=s.createSignal(!1),[M,T]=s.createSignal(),[k,f]=s.createSignal({width:0,height:0}),[y,B]=s.createSignal(1),[j,Q]=s.createSignal(),[we,pe]=s.createSignal(),[K,Fe]=s.createSignal(),[S,_]=s.createSignal(!1),[ae,ge]=s.createSignal(!1),[fe,ye]=s.createSignal(!1),[Me,V]=s.createSignal("ios"),[I,ne]=s.createSignal(),[Y,re]=s.createSignal(!1),[Pe,ee]=s.createSignal(!1),[$e,oe]=s.createSignal();let Z,X=!1,ce=!1,de=0,be,p,D,me,ke,Se,ie,Oe=0;const g=()=>c()?.attached,Ge=()=>c()?.streamUrl,Le=()=>c()?.display??nr,Ne=()=>{const o=Le(),d=g()?.kind==="android"?o.scale:1;return ln({width:o.width/d,height:o.height/d})},v=()=>!!(c()?.busy||N()),ue=()=>g()?.kind==="android"||c()?.kind==="android"||!!c()?.android?.phase,St=()=>c()?.android?.video??"png",oa=()=>{const o=c()?.android;return!!o&&(!o.adb||!o.emulator)},ca=()=>!ue()&&c()?.axe?.installed===!1,vt=()=>z()??c()?.error,sa=()=>Le().width/Le().height,Je=()=>gn(g()?.kind,g()?.name),Be=()=>c()?.recording===!0,Qe=()=>c()?.settings.macClipboard??!0,la=()=>{const o=K()?.appearance;return o==="light"?"Light":o==="dark"?"Dark":"…"},da=()=>{const o=K()?.statusBar;return o==="live"?"Live":o==="9:41-full"||o==="9:41"?"9:41":"Custom"};let xt,wt=!1;s.createEffect(()=>{const o=jt(St());o!==wt&&(wt=o,ge(!1),_(!1))}),s.createEffect(()=>{const o=g()?.id;sn(xt,o)||(xt=o,$(void 0),_(!1),ge(!1)),Ge()||(_(!1),ge(!1))});function H(o){Q(void 0),pe(void 0),o()}async function yt(){if(!(!g()||g().kind!=="ios"))try{Fe(await n().deviceOptions({}))}catch{}}function et(o){pe(d=>d===o?void 0:o)}function Ie(o){pe(void 0),W(async()=>(await o(),await yt(),n().state({})),{frameDelay:200,after:()=>Q(void 0)})}function $t(o){Ie(()=>n().setAppearance({appearance:o}))}function tt(o){Ie(()=>n().setStatusBar({mode:o}))}function ma(){Ie(()=>n().setSlowAnimations({enabled:!K()?.slowAnimations}))}function kt(o){Ie(()=>n().setHardwareKeyboard({enabled:o}))}async function ua(){const o=i.desktop;if(!o){A("Picking files needs the desktop app.");return}try{const d=await o.pick({multiple:!0,title:"Add photos, videos, or files"});if(d.length===0)return;Ie(async()=>{await n().addMedia({paths:[...d]}),i.toast.show({title:"Added to simulator",description:`${d.length} file${d.length===1?"":"s"}`})})}catch(d){A(J(d))}}function Te(o,d){W(async()=>(await n().keyCombo({modifiers:o,keycode:d}),n().state({})),{frameDelay:200,after:()=>Q(void 0)})}function ha(){W(async()=>(await n().paste({fromMac:Qe()}),n().state({})),{frameDelay:200,after:()=>Q(void 0)})}function pa(){W(()=>n().setSettings({macClipboard:!Qe()}))}function Ct(o){W(async()=>{const d=await n().clipboard({action:o});return i.toast.show({title:o==="get"?"Copied from simulator":"Sent to simulator",description:o==="get"?d.text?d.text.slice(0,80):"The simulator clipboard is empty.":"The Mac clipboard is now on the simulator."}),n().state({})},{after:()=>Q(void 0)})}function at(o){const d=fn({menu:j(),pickerOpen:U()},o);Q(d.menu),pe(void 0),O(d.pickerOpen)}const _t=s.createMemo(()=>{const o=k();if(!o.width||!o.height)return(Ne()?480:320)*y();const d=Math.min(o.width-20,(o.height-20)*sa()-14,dn(Ne()));return Math.max(170,d)*y()}),nt=s.createMemo(()=>mn(_t(),Ne()));function He(o){B(d=>pt(d+o,.5,2))}async function _e(){try{const o=await n().state({});X||l(o)}catch(o){!X&&!c()&&A(J(o))}}async function te(){try{const o=await n().devices({});X||C(o)}catch(o){X||A(J(o))}}async function We(){if(!(X||ce)&&!S()&&!(!g()||c()?.busy)&&!(typeof document<"u"&&document.hidden)){ce=!0;try{const o=await n().screenshot({});X||($(o),A(void 0))}catch(o){!X&&!S()&&A(J(o))}finally{ce=!1}}}function it(o=40){p&&clearTimeout(p),p=setTimeout(()=>{p=void 0,We()},o)}async function W(o,d={}){if(!N()){F(!0),A(void 0);try{const b=await o();ht(b)&&l(b),d.after?.(),it(d.frameDelay)}catch(b){A(J(b))}finally{F(!1)}}}function At(o="ios",d){O(!1),W(()=>n().attach({kind:o,id:d}),{frameDelay:350,after:()=>{te()}})}function Vt(){W(()=>n().detach({}),{after:()=>{$(void 0),te()}})}function se(o){W(()=>n().button({button:o}),{frameDelay:60})}let rt=!1;function Lt(){rt||(rt=!0,n().setVideo({kind:"png"}).then(o=>{ht(o)&&l(o)}).catch(o=>A(J(o))).finally(()=>{rt=!1}))}function Tt(){n().cancelBoot({}).then(o=>{ht(o)&&l(o)}).catch(o=>A(J(o)))}function Dt(){W(()=>n().rotate({direction:"right"}),{frameDelay:250,after:()=>{_e()}})}function ga(){W(async()=>{await _e(),await te(),await We()},{frameDelay:300})}function Et(){!g()||v()||W(()=>n().shutdown({}),{after:()=>{$(void 0),te()}})}function fa(){!g()||v()||W(()=>n().restart({}),{after:()=>{$(void 0),te(),_e()}})}function De(o){!g()||v()||W(async()=>{const d=await n().saveScreenshot({open:o});i.toast.show({title:o?"Screenshot opened in Preview":"Screenshot saved",description:d.path})})}function zt(){if(!(!g()||v())){if(Be()){W(async()=>{const o=await n().stopRecording({});i.toast.show({title:"Recording saved",description:o.path}),await _e()});return}W(()=>n().startRecording({}))}}function ba(){O(!1),W(async()=>{await n().addSimulator({}),i.toast.show({title:"Simulator app opened",description:"Use File > New Simulator to add a device."})})}async function Rt(o=Me()){const d=++de;re(!0),oe(void 0);try{const b=await n().deviceCreationOptions({platform:o});if(X||d!==de)return;ne(q=>Fa(q,o,b))}catch(b){!X&&d===de&&oe(J(b))}finally{!X&&d===de&&re(!1)}}function Mt(){O(!1),Q(void 0);const o=ue()?"android":"ios";V(o),ne(void 0),oe(void 0),ye(!0),Rt(o)}function Sa(o){ee(!0),A(void 0),oe(void 0),n().createDevice(o).then(async()=>{ye(!1),ee(!1),i.toast.show({title:o.platform==="ios"?"Simulator created":"Emulator created",description:`Booting and attaching ${o.name}…`}),await te(),await _e()}).catch(d=>{oe(J(d)),te()}).finally(()=>ee(!1))}function Xe(o){const b=o.currentTarget.getBoundingClientRect();return{x:pt((o.clientX-b.left)/b.width,0,1),y:pt((o.clientY-b.top)/b.height,0,1)}}function Pt(o){T({x:o.x*100,y:o.y*100,id:Date.now()}),D&&clearTimeout(D),D=setTimeout(()=>T(void 0),520)}function Ot(o){Pt(o),W(()=>n().tap({x:o.x,y:o.y,unit:"percent"}),{frameDelay:40})}function ot(o,d){(o==="down"?n().touchDown({x:d.x,y:d.y,unit:"percent"}):o==="move"?n().touchMove({x:d.x,y:d.y,unit:"percent"}):n().touchUp({x:d.x,y:d.y,unit:"percent"})).catch(q=>A(J(q)))}function va(o,d,b){W(()=>n().swipe({startX:o.startX,startY:o.startY,endX:d,endY:b,unit:"percent",duration:.25}),{frameDelay:60})}function xa(o){if(v()||!g()||o.button>0)return;const d=o.currentTarget;try{d.setPointerCapture(o.pointerId)}catch{}const b=Xe(o),q=c()?.liveTouch===!0;ie={startX:b.x,startY:b.y,x:b.x,y:b.y,moved:!1,live:q,sentX:b.x,sentY:b.y},Pt(b),q&&ot("down",b)}function wa(o){const d=ie;if(!d)return;const b=Xe(o);d.x=b.x,d.y=b.y,Math.hypot(b.x-d.startX,b.y-d.startY)>=.006&&(d.moved=!0),d.live&&(b.x===d.sentX&&b.y===d.sentY||(d.sentX=b.x,d.sentY=b.y,ot("move",b)))}function ya(o){const d=ie;if(ie=void 0,!d)return;const b=Xe(o),q=Math.hypot(b.x-d.startX,b.y-d.startY)>=.014;if(Oe=Date.now()+400,d.live){ot("up",b),it(30);return}if(q){va(d,b.x,b.y);return}Ot(b)}function $a(o){Date.now()<Oe||v()||!g()||Ot(Xe(o))}function ka(){const o=ie;ie=void 0,o?.live&&(n().touchUp({}).catch(d=>A(J(d))),it(30))}s.createEffect(()=>{j()==="device"&&g()?.kind==="ios"?yt():pe(void 0)}),s.onMount(()=>{(async()=>(await _e(),await te(),await We()))(),be=setInterval(()=>{We()},120),me=n().events.on("changed",o=>{X||l(o.data.state)}),ke=n().events.on("activity",o=>{!X&&o.data.active&&_e()}),Se=new ResizeObserver(o=>{const d=o[0]?.contentRect;d&&f({width:d.width,height:d.height})}),Z&&Se.observe(Z)}),s.onCleanup(()=>{X=!0,be&&clearInterval(be),p&&clearTimeout(p),D&&clearTimeout(D),me?.(),ke?.(),Se?.disconnect()});const je=()=>Yt(w(),"ios"),Ye=()=>Yt(w(),"android"),qe=o=>{const d=o.id===g()?.id;return(()=>{var b=qn(),q=b.firstChild,Ee=q.nextSibling,Ue=Ee.nextSibling;return b.$$click=()=>At(o.kind,o.id),e.setAttribute(b,"data-current",d?"true":"false"),e.insert(q,()=>o.name),e.insert(Ee,()=>o.runtime),e.insert(Ue,d?"✓":""),b})()};return(()=>{var o=qi(),d=o.firstChild,b=d.firstChild,q=b.nextSibling,Ee=q.nextSibling,Ue=Ee.nextSibling,ct=d.nextSibling,st=ct.firstChild,Nt=st.firstChild,Ca=Nt.firstChild,_a=ct.nextSibling,ve=_a.nextSibling,Bt=ve.nextSibling,Aa=Bt.firstChild;return b.$$click=()=>at("edit"),q.$$click=()=>at("device"),Ee.$$click=()=>at("view"),e.insert(Ue,e.createComponent(Zt,{icon:"outline-magnifier-minus",label:"Zoom out",get disabled(){return y()<=.5},onClick:()=>He(-.15)}),null),e.insert(Ue,e.createComponent(i.ui.Tooltip,{value:"Zoom to fit",get children(){var m=Kn(),r=m.firstChild;return m.$$click=()=>B(1),e.insert(m,()=>Math.round(y()*100),r),m}}),null),e.insert(Ue,e.createComponent(Zt,{icon:"outline-magnifier-plus",label:"Zoom in",get disabled(){return y()>=2},onClick:()=>He(.15)}),null),st.$$click=()=>{const m=!U(),r=bn({menu:j(),pickerOpen:U()});Q(r.menu),O(r.pickerOpen),m&&te()},e.insert(Ca,()=>g()?.name??"Choose simulator"),e.insert(Nt,e.createComponent(s.Show,{get when(){return g()},get children(){var m=Zn();return e.insert(m,(()=>{var r=e.memo(()=>g().kind==="android");return()=>r()?e.memo(()=>!!(g().runtime&&g().runtime!=="Android"))()?`Android · ${g().runtime}`:"Android":g().runtime})()),m}}),null),e.insert(ct,e.createComponent(s.Show,{get when(){return U()},get children(){var m=ii(),r=m.firstChild,h=r.firstChild,x=h.nextSibling;return e.insert(m,e.createComponent(s.Show,{get when(){return je().booted.length>0},get children(){return[Gn(),e.createComponent(s.For,{get each(){return je().booted},children:qe})]}}),r),e.insert(m,e.createComponent(s.Show,{get when(){return je().available.length>0},get children(){return[Jn(),e.createComponent(s.For,{get each(){return je().available},children:qe})]}}),r),e.insert(m,e.createComponent(s.Show,{get when(){return Ye().booted.length>0},get children(){return[Qn(),e.createComponent(s.For,{get each(){return Ye().booted},children:qe})]}}),r),e.insert(m,e.createComponent(s.Show,{get when(){return Ye().available.length>0},get children(){return[ei(),e.createComponent(s.For,{get each(){return Ye().available},children:qe})]}}),r),e.insert(m,e.createComponent(s.Show,{get when(){return w().length===0},get children(){return ti()}}),r),h.$$click=Mt,e.insert(r,e.createComponent(s.Show,{get when(){return g()},get children(){return[(()=>{var L=ai();return L.$$click=()=>{O(!1),Vt()},L})(),(()=>{var L=ni(),E=L.firstChild;return E.firstChild,L.$$click=()=>{O(!1),Et()},e.insert(E,()=>g().name,null),L})()]}}),x),x.$$click=()=>{te()},m}}),null),e.insert(o,e.createComponent(s.Show,{get when(){return j()},get children(){return[(()=>{var m=ri();return m.$$click=()=>Q(void 0),m})(),(()=>{var m=Oi();return e.insert(m,e.createComponent(s.Show,{get when(){return j()==="edit"},get children(){return[e.createComponent(s.Show,{get when(){return e.memo(()=>!!g())()&&!ue()},get children(){return[(()=>{var r=oi();return r.$$click=()=>Te([227],29),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=ci();return r.$$click=()=>Te([227,225],29),e.effect(()=>r.disabled=!g()||v()),r})(),Ae(),(()=>{var r=si();return r.$$click=()=>Te([227],27),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=li();return r.$$click=()=>Te([227],6),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=di();return r.$$click=ha,e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=mi();return r.$$click=()=>Te([],42),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=ui();return r.$$click=()=>Te([227],4),e.effect(()=>r.disabled=!g()||v()),r})(),Ae(),(()=>{var r=hi();return r.firstChild,r.$$click=pa,e.insert(r,e.createComponent(s.Show,{get when(){return Qe()},get children(){return Ve()}}),null),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=pi();return r.$$click=()=>Ct("get"),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=gi();return r.$$click=()=>Ct("send"),e.effect(()=>r.disabled=!g()||v()),r})(),Ae()]}}),(()=>{var r=fi();return r.$$click=()=>H(()=>De(!1)),e.effect(()=>r.disabled=!g()||v()),r})(),(()=>{var r=bi();return r.$$click=()=>H(()=>De(!0)),e.effect(()=>r.disabled=!g()||v()),r})(),e.createComponent(s.Show,{get when(){return!ue()},get children(){var r=Kt(),h=r.firstChild;return r.$$click=()=>H(zt),e.insert(h,()=>Be()?"Stop recording":"Record video"),e.effect(()=>r.disabled=!g()||v()),r}})]}}),null),e.insert(m,e.createComponent(s.Show,{get when(){return j()==="device"},get children(){return[(()=>{var r=Kt(),h=r.firstChild;return r.$$click=()=>H(()=>{g()?Vt():(te(),O(!0))}),e.insert(h,()=>g()?"Detach simulator":"Attach simulator"),e.effect(()=>r.disabled=v()),r})(),e.createComponent(s.Show,{get when(){return e.memo(()=>!!g())()&&!ue()},get children(){return[(()=>{var r=vi(),h=r.firstChild,x=h.firstChild,L=x.nextSibling;return h.$$click=()=>et("appearance"),e.insert(L,la),e.insert(r,e.createComponent(s.Show,{get when(){return we()==="appearance"},get children(){var E=Si(),R=E.firstChild;R.firstChild;var G=R.nextSibling;return G.firstChild,R.$$click=()=>$t("light"),e.insert(R,e.createComponent(s.Show,{get when(){return K()?.appearance==="light"},get children(){return Ve()}}),null),G.$$click=()=>$t("dark"),e.insert(G,e.createComponent(s.Show,{get when(){return K()?.appearance==="dark"},get children(){return Ve()}}),null),E}}),null),e.effect(()=>h.disabled=v()),r})(),(()=>{var r=wi(),h=r.firstChild;return h.$$click=()=>et("keyboard"),e.insert(r,e.createComponent(s.Show,{get when(){return we()==="keyboard"},get children(){var x=xi(),L=x.firstChild,E=L.nextSibling;return L.$$click=()=>kt(!1),E.$$click=()=>kt(!0),x}}),null),e.effect(()=>h.disabled=v()),r})(),(()=>{var r=yi();return r.$$click=()=>{ua()},e.effect(()=>r.disabled=v()),r})(),Ae(),(()=>{var r=$i();return r.firstChild,r.$$click=ma,e.insert(r,e.createComponent(s.Show,{get when(){return K()?.slowAnimations},get children(){return Ve()}}),null),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=Ci(),h=r.firstChild,x=h.firstChild,L=x.nextSibling;return h.$$click=()=>et("status"),e.insert(L,da),e.insert(r,e.createComponent(s.Show,{get when(){return we()==="status"},get children(){var E=ki(),R=E.firstChild;R.firstChild;var G=R.nextSibling;G.firstChild;var ze=G.nextSibling;return ze.firstChild,R.$$click=()=>tt("live"),e.insert(R,e.createComponent(s.Show,{get when(){return K()?.statusBar==="live"},get children(){return Ve()}}),null),G.$$click=()=>tt("9:41"),e.insert(G,e.createComponent(s.Show,{get when(){return K()?.statusBar==="9:41"},get children(){return Ve()}}),null),ze.$$click=()=>tt("9:41-full"),e.insert(ze,e.createComponent(s.Show,{get when(){return K()?.statusBar==="9:41-full"},get children(){return Ve()}}),null),E}}),null),e.effect(()=>h.disabled=v()),r})(),Ae()]}}),e.createComponent(s.Show,{get when(){return g()},get children(){return[(()=>{var r=_i();return r.$$click=()=>H(()=>se("home")),e.effect(()=>r.disabled=v()),r})(),e.createComponent(s.Show,{get when(){return ue()},get fallback(){return[(()=>{var r=Ki();return r.$$click=()=>H(()=>se("lock")),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=Zi();return r.$$click=()=>H(Dt),e.effect(()=>r.disabled=!Je()||v()),r})()]},get children(){return[(()=>{var r=Ai();return r.$$click=()=>H(()=>se("back")),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=Vi();return r.$$click=()=>H(()=>se("recents")),e.effect(()=>r.disabled=v()),r})()]}}),(()=>{var r=Li();return r.$$click=()=>H(fa),e.effect(()=>r.disabled=v()),r})(),(()=>{var r=Ti();return r.$$click=()=>H(Et),e.effect(()=>r.disabled=v()),r})(),Ae()]}}),e.createComponent(s.Show,{get when(){return ue()},get fallback(){return(()=>{var r=Gi();return r.$$click=()=>H(Mt),r})()},get children(){var r=Di();return r.$$click=()=>H(()=>{te(),O(!0)}),r}}),(()=>{var r=Ei();return r.$$click=()=>H(ga),e.effect(()=>r.disabled=v()),r})()]}}),null),e.insert(m,e.createComponent(s.Show,{get when(){return j()==="view"},get children(){return[(()=>{var r=zi();return r.$$click=()=>H(()=>He(.15)),e.effect(()=>r.disabled=y()>=2),r})(),(()=>{var r=Ri();return r.$$click=()=>H(()=>He(-.15)),e.effect(()=>r.disabled=y()<=.5),r})(),(()=>{var r=Mi();return r.$$click=()=>H(()=>B(1)),r})(),Ae(),(()=>{var r=Pi();return r.$$click=()=>H(()=>i.layout.settings("ios-simulator")),r})()]}}),null),e.effect(r=>e.setStyleProperty(m,"left",j()==="device"?"36px":j()==="view"?"84px":"0px")),m})()]}}),ve),e.insert(o,e.createComponent(s.Show,{get when(){return ca()},get children(){var m=Ni(),r=m.firstChild,h=r.nextSibling,x=h.nextSibling,L=x.nextSibling;return L.$$click=()=>At("ios"),m}}),ve),e.insert(o,e.createComponent(s.Show,{get when(){return oa()},get children(){var m=Bi(),r=m.firstChild,h=r.nextSibling;return e.insert(h,()=>c()?.android?.error??"Install Android Studio and the Android SDK to use emulators."),m}}),ve),e.use(m=>{Z=m},ve),e.insert(ve,e.createComponent(s.Show,{get when(){return g()},get fallback(){return e.createComponent(s.Show,{get when(){return v()},get fallback(){return(()=>{var m=ar(),r=m.firstChild,h=r.nextSibling,x=h.nextSibling,L=x.nextSibling;return e.insert(m,e.createComponent(s.Show,{get when(){return c()?.axe?.installed},get children(){return er()}}),L),e.insert(m,e.createComponent(s.Show,{get when(){return e.memo(()=>!!c()?.android?.adb)()&&c()?.android?.emulator},get children(){return tr()}}),L),L.$$click=()=>{te(),O(!0)},e.effect(()=>L.disabled=v()),m})()},get children(){var m=Qi(),r=m.firstChild,h=r.nextSibling;return h.nextSibling,e.insert(h,(()=>{var x=e.memo(()=>!!c()?.android?.phase);return()=>x()?"Booting the Android emulator…":c()?.action==="attach"||c()?.action==="boot"?"Booting the simulator…":"Working…"})()),e.insert(m,e.createComponent(s.Show,{get when(){return c()?.android?.phase},get children(){var x=Ji();return x.$$click=Tt,x}}),null),m}})},get children(){var m=ji(),r=m.firstChild;return e.insert(m,e.createComponent(s.Show,{get when(){return e.memo(()=>!!g())()&&!ue()},get children(){var h=Ii(),x=h.firstChild,L=x.nextSibling,E=L.nextSibling;return x.$$click=()=>se("volume-down"),L.$$click=()=>se("volume-up"),E.$$click=()=>se("lock"),e.effect(R=>{var G=Le().orientation,ze=Ne()?"tablet":"phone",It=v(),Ut=v(),Ft=v();return G!==R.e&&e.setAttribute(h,"data-orientation",R.e=G),ze!==R.t&&e.setAttribute(h,"data-kind",R.t=ze),It!==R.a&&(x.disabled=R.a=It),Ut!==R.o&&(L.disabled=R.o=Ut),Ft!==R.i&&(E.disabled=R.i=Ft),R},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),h}}),r),r.$$contextmenu=h=>h.preventDefault(),r.$$click=$a,r.addEventListener("pointercancel",ka),r.$$pointerup=ya,r.$$pointermove=wa,r.$$pointerdown=xa,e.insert(r,e.createComponent(s.Show,{get when(){return un({hasFrame:!!u(),live:S(),painted:ae()})},get children(){var h=Ui();return e.insert(h,e.createComponent(s.Show,{get when(){return N()||c()?.busy},fallback:"Waiting for the screen…",children:"Working…"})),h}}),null),e.insert(r,e.createComponent(s.Show,{get when(){return u()},get children(){var h=Fi();return h.addEventListener("dragstart",x=>x.preventDefault()),e.setAttribute(h,"draggable",!1),e.effect(x=>{var L=`data:image/png;base64,${u().png}`,E=`${g()?.name??"iOS Simulator"} screen`;return L!==x.e&&e.setAttribute(h,"src",x.e=L),E!==x.t&&e.setAttribute(h,"alt",x.t=E),x},{e:void 0,t:void 0}),h}}),null),e.insert(r,e.createComponent(s.Show,{get when(){return g()?.id},keyed:!0,get children(){return e.createComponent(s.Show,{get when(){return ue()},get fallback(){return e.createComponent(s.Show,{get when(){return Ge()},children:h=>e.createComponent(rr,{get url(){return h()},get fallbackUrl(){return c()?.streamFallbackUrl},get live(){return S()},onLive:x=>_(x)})})},get children(){return e.createComponent(s.Show,{get when(){return Ge()},children:h=>e.createComponent(s.Show,{get when(){return jt(St())},get fallback(){return e.createComponent(za,{get url(){return h()},get live(){return S()},onLive:x=>_(x),onPainted:()=>ge(!0)})},get children(){return e.createComponent(vn,{get url(){return h()},get live(){return S()},onLive:x=>_(x),onPainted:()=>ge(!0),onUnavailable:Lt,onFailed:Lt})}})})}})}}),null),e.insert(r,e.createComponent(s.Show,{get when(){return M()},get children(){var h=Hi();return e.effect(x=>{var L=`${M().x}%`,E=`${M().y}%`;return L!==x.e&&e.setStyleProperty(h,"left",x.e=L),E!==x.t&&e.setStyleProperty(h,"top",x.t=E),x},{e:void 0,t:void 0}),h}}),null),e.insert(r,e.createComponent(s.Show,{get when(){return v()},get children(){var h=Xi(),x=h.firstChild,L=x.nextSibling;return h.$$click=E=>E.stopPropagation(),e.insert(L,(()=>{var E=e.memo(()=>c()?.actor==="agent");return()=>E()?"Agent is using this device":e.memo(()=>c()?.action==="boot")()?"Booting the device…":e.memo(()=>c()?.action==="create")()?"Creating the device…":c()?.action??"Working…"})()),e.insert(h,e.createComponent(s.Show,{get when(){return c()?.android?.phase},get children(){var E=Wi();return E.$$click=R=>{R.stopPropagation(),Tt()},E}}),null),h}}),null),e.effect(h=>{var x=Ne()?"tablet":"phone",L=`width: ${_t()}px; padding: ${nt().padding}px; border-radius: ${nt().bezelRadius}px`,E=`aspect-ratio: ${Le().width} / ${Le().height}; border-radius: ${nt().screenRadius}px`,R=v()?"true":"false";return x!==h.e&&e.setAttribute(m,"data-kind",h.e=x),h.t=e.style(m,L,h.t),h.a=e.style(r,E,h.a),R!==h.o&&e.setAttribute(r,"data-busy",h.o=R),h},{e:void 0,t:void 0,a:void 0,o:void 0}),m}})),e.insert(o,e.createComponent(s.Show,{get when(){return vt()},get children(){var m=Yi();return e.insert(m,vt),m}}),Bt),e.insert(Aa,e.createComponent(s.Show,{get when(){return ue()},get fallback(){return[e.createComponent(he,{glyph:"home",label:"Home",get disabled(){return!g()||v()},onClick:()=>se("home")}),e.createComponent(he,{glyph:"rotate",get label(){return Je()?"Rotate the device":"Rotation needs an Android emulator, iPhone Duo, or physical device"},get disabled(){return!Je()||v()},onClick:Dt}),e.createComponent(he,{glyph:"screenshot",label:"Screenshot",get disabled(){return!g()||v()},onClick:()=>De(!1)}),e.createComponent(he,{glyph:"record",get label(){return Be()?"Stop recording":"Record video"},get pressed(){return Be()},get class(){return Be()?"oc-sim-recording":void 0},get disabled(){return!g()||v()},onClick:zt}),e.createComponent(he,{glyph:"annotate",label:"Annotate",get disabled(){return!g()||v()},onClick:()=>De(!0)})]},get children(){return[e.createComponent(he,{glyph:"home",label:"Home",get disabled(){return!g()||v()},onClick:()=>se("home")}),e.createComponent(he,{glyph:"back",label:"Back",get disabled(){return!g()||v()},onClick:()=>se("back")}),e.createComponent(he,{glyph:"recents",label:"Recents",get disabled(){return!g()||v()},onClick:()=>se("recents")}),e.createComponent(he,{glyph:"screenshot",label:"Screenshot",get disabled(){return!g()||v()},onClick:()=>De(!1)}),e.createComponent(he,{glyph:"annotate",label:"Annotate",get disabled(){return!g()||v()},onClick:()=>De(!0)})]}})),e.insert(o,e.createComponent(en,{get open(){return fe()},get platform(){return Me()},get choices(){return I()},get existingNames(){return w().map(m=>m.name)},get loading(){return Y()},get submitting(){return Pe()},get error(){return $e()},onClose:()=>{ye(!1),oe(void 0)},onPlatformChange:m=>{V(m),oe(void 0),Rt(m)},onCreate:Sa,onOpenSimulatorApp:()=>{ye(!1),ba()}}),null),e.effect(m=>{var r=j()==="edit"?"true":"false",h=j()==="device"?"true":"false",x=j()==="view"?"true":"false",L=U(),E=y()>1?"auto":"hidden",R=y()>1?"flex-start":"center",G=y()>1?"flex-start":"center";return r!==m.e&&e.setAttribute(b,"data-open",m.e=r),h!==m.t&&e.setAttribute(q,"data-open",m.t=h),x!==m.a&&e.setAttribute(Ee,"data-open",m.a=x),L!==m.o&&e.setAttribute(st,"aria-expanded",m.o=L),E!==m.i&&e.setStyleProperty(ve,"overflow",m.i=E),R!==m.n&&e.setStyleProperty(ve,"align-items",m.n=R),G!==m.s&&e.setStyleProperty(ve,"justify-content",m.s=G),m},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),o})()}e.delegateEvents(["click","pointerdown","pointermove","pointerup","contextmenu"]);const Ze={scale:.5,bitrate:4e6,androidWidth:540,macClipboard:!0},cr=.25,sr=1,lr=2e6,dr=12e6,mr=360,ur=1080,ia=[.25,.35,.5,.75,1],ra=[2e6,4e6,6e6,8e6,12e6],hr=[360,540,720,1080];function bt(a,i,n,c){const l=new Set(a);return Number.isFinite(i)&&i>=n&&i<=c&&l.add(i),[...l].sort((u,$)=>u-$)}function pr(a){return bt(ia,a,cr,sr)}function gr(a){return bt(ra,a,lr,dr)}function fr(a){return bt(hr,a,mr,ur)}var br=e.template("<div class=oc-sim-settings-retry>"),Sr=e.template("<div><div class=oc-sim-settings-note>Changing a value restarts the iOS stream."),Gt=e.template("<div class=oc-sim-settings-error>"),vr=e.template("<div><div class=oc-sim-settings-note>Android mirrors scrcpy H.264 first, then screenrecord H.264, then PNG. Lower widths and bitrates are smoother; higher values are sharper.");function xr(){const a=le.usePlugin(),i=()=>a.client.rpc(ft),[n,c]=s.createSignal(Ze),[l,u]=s.createSignal(!1),[$,w]=s.createSignal(!0),[C,z]=s.createSignal(!1),[A,N]=s.createSignal();let F=0;const U=s.createMemo(()=>pr(n().scale).map(f=>({value:String(f),label:`${Math.round(f*100)}%${ia.some(y=>y===f)?"":" (custom)"}`}))),O=s.createMemo(()=>gr(n().bitrate).map(f=>({value:String(f),label:`${f/1e6} Mbps${ra.some(y=>y===f)?"":" (custom)"}`}))),M=s.createMemo(()=>fr(n().androidWidth).map(f=>({value:String(f),label:`${f}px`})));async function T(){const f=++F;w(!0);try{const y=await i().state({});if(f!==F)return;c(y.settings),z(!0),N(void 0)}catch(y){if(f!==F)return;z(!1),N(J(y))}finally{f===F&&w(!1)}}async function k(f){if(!C()||l())return;const y=n();c({...n(),...f}),u(!0),N(void 0);try{const B=await i().setSettings(f);c(B.settings),N(B.error)}catch(B){c(y),N(J(B))}finally{u(!1)}}return s.onMount(()=>{T();const f=i().events.on("changed",y=>{c(y.data.state.settings)});s.onCleanup(f)}),e.createComponent(a.ui.SettingsLayout,{title:"Simulator",description:"Live screen quality for the iOS and Android simulator pane.",get children(){return[e.createComponent(a.ui.SettingsSection,{title:"iOS streaming",get footer(){return(()=>{var f=Sr();return f.firstChild,e.insert(f,e.createComponent(s.Show,{get when(){return A()},children:y=>(()=>{var B=Gt();return e.insert(B,y),B})()}),null),e.insert(f,e.createComponent(s.Show,{get when(){return e.memo(()=>!C())()&&A()},get children(){var y=br();return e.insert(y,e.createComponent(a.ui.Button,{variant:"neutral",size:"small",get busy(){return $()},get disabled(){return $()},onClick:()=>{T()},children:"Retry"})),y}}),null),f})()},get children(){return[e.createComponent(a.ui.SettingsRow,{id:"stream-resolution",title:"Resolution",description:"Higher values are sharper but use more bandwidth and GPU.",get children(){return e.createComponent(a.ui.Select,{label:"Resolution",get options(){return U()},get value(){return String(n().scale)},onChange:f=>{k({scale:Number(f)})},get disabled(){return!C()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"stream-bitrate",title:"Bitrate",description:"Higher values preserve detail in motion; lower values use less bandwidth.",get children(){return e.createComponent(a.ui.Select,{label:"Bitrate",get options(){return O()},get value(){return String(n().bitrate)},onChange:f=>{k({bitrate:Number(f)})},get disabled(){return!C()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"stream-reset",title:"Reset iOS defaults",description:"Return to 50% resolution and 4 Mbps.",get children(){return e.createComponent(a.ui.Button,{variant:"neutral",size:"small",get disabled(){return!C()||l()},onClick:()=>{k({scale:Ze.scale,bitrate:Ze.bitrate})},children:"Reset"})}})]}}),e.createComponent(a.ui.SettingsSection,{title:"Android streaming",get footer(){return(()=>{var f=vr();return f.firstChild,e.insert(f,e.createComponent(s.Show,{get when(){return A()},children:y=>(()=>{var B=Gt();return e.insert(B,y),B})()}),null),f})()},get children(){return[e.createComponent(a.ui.SettingsRow,{id:"android-width",title:"Mirror width",description:"Width of the H.264/PNG mirror. Height follows the emulator display.",get children(){return e.createComponent(a.ui.Select,{label:"Android mirror width",get options(){return M()},get value(){return String(n().androidWidth)},onChange:f=>{k({androidWidth:Number(f)})},get disabled(){return!C()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"android-bitrate",title:"Video bitrate",description:"Bandwidth for scrcpy and screenrecord. Shared with the iOS stream.",get children(){return e.createComponent(a.ui.Select,{label:"Android video bitrate",get options(){return O()},get value(){return String(n().bitrate)},onChange:f=>{k({bitrate:Number(f)})},get disabled(){return!C()||l()}})}}),e.createComponent(a.ui.SettingsRow,{id:"android-reset",title:"Reset Android defaults",description:"Return to a 540px wide mirror.",get children(){return e.createComponent(a.ui.Button,{variant:"neutral",size:"small",get disabled(){return!C()||l()},onClick:()=>{k({androidWidth:Ze.androidWidth})},children:"Reset"})}})]}})]}})}const wr=`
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
`,yr={id:"simulator",get title(){return"Simulator"},closable:"compact",fallback:!0,tabbable:!0},$r=le.Plugin.define({setup(a){a.add(le.Style,wr),a.add(le.Panel,{id:"simulator",region:"side",width:520,mobile:{title:"Simulator",order:42,kind:"menu",icon:"monitor",cached:!0},list:l=>l.open.includes("simulator")?[yr]:[],render:l=>e.createComponent(or,{get sessionID(){return l.session.id}})}),a.add(le.SettingsPage,{id:"ios-simulator",get title(){return"Simulator"},icon:"monitor",entries:[{id:"stream-resolution",title:"iOS stream resolution",description:"Sharpness of the live iOS simulator stream"},{id:"stream-bitrate",title:"iOS stream bitrate",description:"Bandwidth used by the live iOS simulator stream"},{id:"android-width",title:"Android mirror width",description:"Width of the Android H.264 or PNG mirror"},{id:"android-bitrate",title:"Android video bitrate",description:"Bandwidth for scrcpy or screenrecord H.264"},{id:"android-reset",title:"Android mirror defaults",description:"Reset the Android mirror to 540px"}],render:()=>e.createComponent(xr,{})}),a.add(le.Command,{id:"settings",title:"Simulator Settings",description:"Change iOS stream quality and the Android mirror width",group:"View",keywords:"simulator ios android stream resolution bitrate quality",run:()=>a.layout.settings("ios-simulator")});const i=()=>{const l=a.sessions.current();if(!l){a.toast.show({title:"Open a session",description:"The Simulator pane lives beside a session."});return}a.layout.open(`${a.id}:simulator`,l,{tab:"select",background:!0})};a.add(le.Command,{id:"open",title:"Open Simulator",description:"Show or attach an iOS simulator or Android emulator beside this session",group:"View",keywords:"ios android simulator xcode device iphone ipad emulator avd",bind:"mod+alt+i",run:i}),a.add(le.MenuItem,{menu:"session.panel",id:"simulator",title:"Simulator",description:"Mirror and control an iOS simulator or Android emulator",icon:"monitor",order:30,run:i});const c=a.client.rpc(ft).events.on("activity",l=>{if(!l.data.active)return;const u=a.sessions.list().find($=>$.id===l.data.sessionID);u&&a.layout.open(`${a.id}:simulator`,u,{tab:"select",background:!0})});return()=>c()}});exports.default=$r;
