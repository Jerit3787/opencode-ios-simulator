"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),xe=require("@opencode/plugin/gui"),o=require("solid-js"),i=require("effect"),rn=require("@opencode/plugin/rpc"),on=32*1024*1024;class sn{tail=new Uint8Array(0);push(a){const n=new Uint8Array(this.tail.length+a.length);n.set(this.tail),n.set(a,this.tail.length);const s=[];let l=0;for(;n.length-l>=4;){const u=new DataView(n.buffer,n.byteOffset+l,4).getUint32(0);if(u>on)throw new Error(`Android frame is too large: ${u} bytes.`);if(n.length-l-4<u)break;s.push(n.slice(l+4,l+4+u)),l+=4+u}return this.tail=n.slice(l),s}}var cn=e.template("<canvas class=oc-sim-stream>");const mi=[250,500,1e3,2e3,3e3],ln=3e3;function dn(t){let a;const[n,s]=o.createSignal(!1);let l=!1,u=0,S,g,$,P=!1,D,X=!1;function C(N){X!==N&&(X=N,t.onLive(N))}async function z(N){if(P){D=N;return}P=!0;try{const x=new ArrayBuffer(N.byteLength);new Uint8Array(x).set(N);const T=await createImageBitmap(new Blob([x],{type:"image/png"}));if(l){T.close();return}a&&((a.width!==T.width||a.height!==T.height)&&(a.width=T.width,a.height=T.height),a.getContext("2d",{alpha:!1})?.drawImage(T,0,0,a.width,a.height)),T.close(),n()||t.onPainted?.(),s(!0),C(!0),$&&clearTimeout($),$=setTimeout(()=>{l||C(!1)},ln)}catch{}finally{if(P=!1,D&&!l){const x=D;D=void 0,z(x)}}}function V(N){u+=1;const x=u;S?.abort(),S=void 0,g&&clearTimeout(g),g=void 0,D=void 0;let T=0;const y=async()=>{if(l||u!==x)return;S=new AbortController;try{const I=await fetch(N,{signal:S.signal,cache:"no-store",credentials:"omit"});if(!I.ok||!I.body)throw new Error(`The Android stream responded with ${I.status}.`);const k=I.body.getReader(),Y=new sn;for(;!l&&u===x;){const{value:K,done:ee}=await k.read();if(ee)break;if(K)for(const ie of Y.push(K))P?D=ie:z(ie)}}catch{}if(l||u!==x)return;const w=mi[Math.min(T,mi.length-1)];T+=1,g=setTimeout(()=>{y()},w)};y()}return o.createEffect(()=>{const N=t.url;!N||typeof createImageBitmap!="function"||V(N)}),o.onCleanup(()=>{l=!0,u+=1,S?.abort(),g&&clearTimeout(g),$&&clearTimeout($),g=void 0,$=void 0,D=void 0}),(()=>{var N=cn();return e.use(x=>{a=x},N),e.effect(x=>{var T=t.live?"true":"false",y=n()?"true":"false";return T!==x.e&&e.setAttribute(N,"data-live",x.e=T),y!==x.t&&e.setAttribute(N,"data-painted",x.t=y),x},{e:void 0,t:void 0}),N})()}function Rt(t,a){return a.find(n=>n.id===t)?.deviceTypes??[]}function un(t,a,n){return Rt(a,t).find(s=>s.id===n)?.name??"New Simulator"}function mn(t){const a=t.reduce((s,l)=>l.deviceTypes.length>0&&(s===void 0||l.deviceTypes.length>s.deviceTypes.length)?l:s,void 0),n=a?.deviceTypes[0];if(!(!a||!n))return{runtimeId:a.id,deviceTypeId:n.id,name:n.name}}function hn(t,a,n){const s=t[0],l=a.find(u=>u.id==="pixel_9"||/^pixel 9$/i.test(u.name.trim()))??a.find(u=>/pixel/i.test(`${u.id} ${u.name}`))??a[0];if(!(!s||!l))return{image:s,deviceId:l.id,name:ki(l,n)}}function pn(t,a,n){return Rt(a,t).some(s=>s.id===n)}function gn(t,a,n,s){return t.includes(n)&&a.some(l=>l.id===s)}function fn(t,a,n){return!a||t?"loading":(n==="ios"?a.iosError:a.android.error)?"error":(n==="ios"?a.ios.length:a.android.images.length)===0?"empty":"form"}function vn(t){const a=t.split(";");if(a[0]!=="system-images"||a.length<4)return t;const[,n,s,l]=a,u=n.replace(/^android-/,""),g={default:"AOSP",google_apis:"Google APIs",google_apis_playstore:"Play Store",google_apis_playstore_ps16k:"Play Store (16 KB)"}[s]??s.replace(/_/g," ");return`Android ${u} · ${g} · ${l}`}function $i(t){const a=t.trim();return a.length>=1&&a.length<=64}function bn(t,a,n){const s=t??{ios:[],android:{images:[],devices:[]}},l=n.platform??s.platform;return a==="ios"?{ios:n.ios,android:s.android,...l?{platform:l}:{},...n.iosError?{iosError:n.iosError}:{}}:{ios:s.ios,android:n.android,...s.iosError?{iosError:s.iosError}:{},...l?{platform:l}:{}}}function ki(t,a){const n=(t?.name??"").trim().replace(/[^A-Za-z0-9._-]+/g,"_").replace(/^_+|_+$/g,""),s=n===""?"Android_AVD":n;if(!a.includes(s))return s;for(let l=2;;l+=1){const u=`${s}_${l}`;if(!a.includes(u))return u}}function Pt(t,a,n){return a<=0?-1:t<0?n?a-1:0:n?(t-1+a)%a:(t+1)%a}function It(t,a){if(t==="Escape")return a?"block":"close";if(t==="Tab")return"focus"}var Sn=e.template("<div class=oc-sim-add-backdrop>"),xn=e.template("<div class=oc-sim-add-note>Loading simulator choices…"),Dt=e.template("<div class=oc-sim-add-error>"),hi=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),wn=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device type</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>iOS version</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),yn=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-add-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-add-title>Add simulator</span><div class=oc-sim-add-tabs><button type=button class=oc-sim-add-tab>iOS</button><button type=button class=oc-sim-add-tab>Android"),$n=e.template("<div class=oc-sim-add-note>No Android device profiles were found. Reinstall the Android command-line tools, then reopen this dialog."),kn=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>System image</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),_n=e.template('<div class=oc-sim-add-note>No Android system images installed. Run:<code>sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"</code>Then reopen this dialog.'),pi=e.template("<div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Close"),dt=e.template("<option>"),Cn=e.template("<div class=oc-sim-add-note>No available iOS runtime. Install one in Xcode, then reopen this dialog."),An=e.template("<button type=button class=oc-sim-add-button data-primary=true>Open Simulator app");function En(t){const[a,n]=o.createSignal(""),[s,l]=o.createSignal(""),[u,S]=o.createSignal(""),[g,$]=o.createSignal(""),[P,D]=o.createSignal(""),[X,C]=o.createSignal(!1);let z,V;o.createEffect(o.on(()=>[t.open,t.platform,t.choices],()=>{if(!t.open)return;const E=t.choices;if(E)if(C(!1),t.platform==="ios"){const B=mn(E.ios);l(B?.runtimeId??""),S(B?.deviceTypeId??""),n(B?.name??"")}else{const B=hn(E.android.images,E.android.devices,o.untrack(()=>t.existingNames));$(B?.image??""),D(B?.deviceId??""),n(B?.name??"")}})),o.createEffect(()=>{t.open&&queueMicrotask(()=>(z??V)?.focus())});const N=o.createMemo(()=>t.choices?.ios.find(E=>E.id===s())),x=o.createMemo(()=>N()?.deviceTypes??[]),T=o.createMemo(()=>$i(a())),y=o.createMemo(()=>T()&&(t.platform==="ios"?pn(t.choices?.ios??[],s(),u()):gn(t.choices?.android.images??[],t.choices?.android.devices??[],g(),P()))),w=o.createMemo(()=>fn(t.loading,t.choices,t.platform));o.createEffect(()=>{if(!t.open)return;const E=w();E==="form"||E==="loading"||queueMicrotask(()=>V?.focus())}),o.createEffect(()=>{if(!t.open)return;const E=B=>{const me=It(B.key,t.submitting);me&&(B.preventDefault(),B.stopPropagation(),B.stopImmediatePropagation(),me==="close"?t.onClose():me==="focus"&&ie(B))};window.addEventListener("keydown",E,!0),o.onCleanup(()=>window.removeEventListener("keydown",E,!0))});const I=o.createMemo(()=>!t.loading&&t.choices!==void 0&&t.choices.android.devices.length===0);function k(E){l(E);const B=Rt(E,t.choices?.ios??[])[0];S(B?.id??""),X()||n(B?.name??un(t.choices?.ios??[],E,""))}function Y(E){S(E),X()||n(x().find(B=>B.id===E)?.name??"")}function K(E){if(D(E),!X()){const B=t.choices?.android.devices.find(me=>me.id===E);n(B?ki(B,t.existingNames):"")}}function ee(){return V?Array.from(V.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(E=>E.getClientRects().length>0):[]}function ie(E){if(E.key!=="Tab")return;const B=ee();if(B.length===0){E.preventDefault(),V?.focus();return}const me=document.activeElement,we=me instanceof HTMLElement?B.indexOf(me):-1,ye=Pt(we,B.length,E.shiftKey);ye<0||(E.preventDefault(),B[ye]?.focus())}function Fe(E){if(E.preventDefault(),!y()||t.loading||t.submitting)return;const B=a().trim();if(t.platform==="ios"){t.onCreate({platform:"ios",name:B,runtimeId:s(),deviceTypeId:u()});return}t.onCreate({platform:"android",name:B,image:g(),deviceId:P()})}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var E=Sn();return E.$$click=()=>{t.submitting||t.onClose()},E})(),(()=>{var E=yn(),B=E.firstChild,me=B.firstChild,we=me.nextSibling,ye=we.firstChild,be=ye.nextSibling;E.$$click=U=>U.stopPropagation();var Pe=V;return typeof Pe=="function"?e.use(Pe,E):V=E,ye.$$click=()=>t.onPlatformChange("ios"),be.$$click=()=>t.onPlatformChange("android"),e.insert(E,e.createComponent(o.Show,{get when(){return t.loading},get children(){return xn()}}),null),e.insert(E,e.createComponent(o.Show,{get when(){return t.error},get children(){var U=Dt();return e.insert(U,()=>t.error),U}}),null),e.insert(E,e.createComponent(o.Show,{get when(){return t.platform==="ios"},get fallback(){return[e.createComponent(o.Show,{get when(){return t.choices?.android.error},children:U=>(()=>{var Q=Dt();return e.insert(Q,U),Q})()}),e.createComponent(o.Show,{get when(){return w()==="form"||w()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return w()==="empty"},get children(){return _n()}}),(()=>{var U=pi(),Q=U.firstChild;return e.addEventListener(Q,"click",t.onClose,!0),U})()]},get children(){var U=kn(),Q=U.firstChild,ue=Q.firstChild,ae=ue.nextSibling,ve=Q.nextSibling,m=ve.firstChild,h=m.nextSibling,M=ve.nextSibling,R=M.firstChild,O=R.nextSibling,te=M.nextSibling,re=te.firstChild,he=re.nextSibling;U.addEventListener("submit",Fe),ae.$$input=v=>{n(v.currentTarget.value),C(!0)};var $e=z;return typeof $e=="function"?e.use($e,ae):z=ae,e.insert(Q,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&X()},get children(){return hi()}}),null),h.addEventListener("change",v=>K(v.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return t.choices?.android.devices??[]},children:v=>(()=>{var H=dt();return e.insert(H,()=>v.name),e.effect(()=>H.selected=v.id===P()),e.effect(()=>H.value=v.id),H})()})),e.insert(U,e.createComponent(o.Show,{get when(){return I()},get children(){return $n()}}),M),O.addEventListener("change",v=>$(v.currentTarget.value)),e.insert(O,e.createComponent(o.For,{get each(){return t.choices?.android.images??[]},children:v=>(()=>{var H=dt();return H.value=v,e.setAttribute(H,"title",v),e.insert(H,()=>vn(v)),e.effect(()=>H.selected=v===g()),H})()})),e.addEventListener(re,"click",t.onClose,!0),e.insert(he,()=>t.submitting?"Adding…":"Add"),e.effect(v=>{var H=t.submitting,pe=t.submitting||I(),ke=g(),oe=t.submitting,_e=t.submitting,Se=!y()||t.loading||t.submitting;return H!==v.e&&(ae.disabled=v.e=H),pe!==v.t&&(h.disabled=v.t=pe),ke!==v.a&&e.setAttribute(O,"title",v.a=ke),oe!==v.o&&(O.disabled=v.o=oe),_e!==v.i&&(re.disabled=v.i=_e),Se!==v.n&&(he.disabled=v.n=Se),v},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),e.effect(()=>ae.value=a()),e.effect(()=>h.value=P()),e.effect(()=>O.value=g()),U}})]},get children(){return[e.createComponent(o.Show,{get when(){return t.choices?.iosError},children:U=>(()=>{var Q=Dt();return e.insert(Q,U),Q})()}),e.createComponent(o.Show,{get when(){return w()==="form"||w()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return w()==="empty"},get children(){return Cn()}}),(()=>{var U=pi(),Q=U.firstChild;return e.addEventListener(Q,"click",t.onClose,!0),e.insert(U,e.createComponent(o.Show,{get when(){return w()==="empty"},get children(){var ue=An();return e.addEventListener(ue,"click",t.onOpenSimulatorApp,!0),ue}}),null),U})()]},get children(){var U=wn(),Q=U.firstChild,ue=Q.firstChild,ae=ue.nextSibling,ve=Q.nextSibling,m=ve.firstChild,h=m.nextSibling,M=ve.nextSibling,R=M.firstChild,O=R.nextSibling,te=M.nextSibling,re=te.firstChild,he=re.nextSibling;U.addEventListener("submit",Fe),ae.$$input=v=>{n(v.currentTarget.value),C(!0)};var $e=z;return typeof $e=="function"?e.use($e,ae):z=ae,e.insert(Q,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&X()},get children(){return hi()}}),null),h.addEventListener("change",v=>Y(v.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return x()},children:v=>(()=>{var H=dt();return e.insert(H,()=>v.name),e.effect(()=>H.selected=v.id===u()),e.effect(()=>H.value=v.id),H})()})),O.addEventListener("change",v=>k(v.currentTarget.value)),e.insert(O,e.createComponent(o.For,{get each(){return t.choices?.ios??[]},children:v=>(()=>{var H=dt();return e.insert(H,()=>v.name,null),e.insert(H,(()=>{var pe=e.memo(()=>!!v.build);return()=>pe()?` (${v.build})`:""})(),null),e.effect(()=>H.selected=v.id===s()),e.effect(()=>H.value=v.id),H})()})),e.addEventListener(re,"click",t.onClose,!0),e.insert(he,()=>t.submitting?"Adding…":"Add"),e.effect(v=>{var H=t.submitting,pe=t.submitting||x().length===0,ke=t.submitting,oe=t.submitting,_e=!y()||t.loading||t.submitting;return H!==v.e&&(ae.disabled=v.e=H),pe!==v.t&&(h.disabled=v.t=pe),ke!==v.a&&(O.disabled=v.a=ke),oe!==v.o&&(re.disabled=v.o=oe),_e!==v.i&&(he.disabled=v.i=_e),v},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),e.effect(()=>ae.value=a()),e.effect(()=>h.value=u()),e.effect(()=>O.value=s()),U}})]}}),null),e.effect(U=>{var Q=t.platform==="ios"?"true":"false",ue=t.submitting,ae=t.platform==="android"?"true":"false",ve=t.submitting;return Q!==U.e&&e.setAttribute(ye,"data-active",U.e=Q),ue!==U.t&&(ye.disabled=U.t=ue),ae!==U.a&&e.setAttribute(be,"data-active",U.a=ae),ve!==U.o&&(be.disabled=U.o=ve),U},{e:void 0,t:void 0,a:void 0,o:void 0}),E})()]}})}e.delegateEvents(["click","input"]);var Dn=e.template("<div class=oc-sim-add-backdrop>"),Ln=e.template("<div class=oc-sim-add-error>"),Vn=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),Tn=e.template("<label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input>"),Mn=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-lifecycle-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-lifecycle-title></span></div><p class=oc-sim-add-description></p><form class=oc-sim-add-form><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button>"),zn=e.template("<div class=oc-sim-add-note>");function Rn(t,a){return t==="rename"?{title:"Rename simulator",description:`Choose a new name for ${a}. The UDID stays the same.`,action:"Rename",busy:"Renaming…",destructive:!1}:t==="rename_avd"?{title:"Rename Android emulator",description:`Choose a new name for ${a}. The AVD id changes with it.`,action:"Rename",busy:"Renaming…",destructive:!1}:t==="erase"?{title:"Erase simulator",description:`This deletes every app, file and setting on ${a}.`,warning:"If it is running, it will be shut down first, and afterwards it stays shut down. You can’t undo this.",action:"Erase",busy:"Erasing…",destructive:!0}:t==="wipe_avd"?{title:"Wipe Android emulator",description:`This deletes every app, file and setting on ${a}.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Wipe data",busy:"Wiping…",destructive:!0}:t==="delete_avd"?{title:"Delete Android emulator",description:`This removes the AVD ${a} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete AVD",busy:"Deleting…",destructive:!0}:{title:"Delete simulator",description:`This removes ${a} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete",busy:"Deleting…",destructive:!0}}function Pn(t){const[a,n]=o.createSignal("");let s,l;const u=o.createMemo(()=>Rn(t.mode,t.deviceName)),S=o.createMemo(()=>$i(a())),g=()=>t.mode==="rename"||t.mode==="rename_avd",$=o.createMemo(()=>!g()||S());o.createEffect(()=>{t.open&&(n(g()?t.deviceName:""),queueMicrotask(()=>{(g()?s:l)?.focus()}))}),o.createEffect(()=>{if(!t.open)return;const C=z=>{const V=It(z.key,t.submitting);V&&(z.preventDefault(),z.stopPropagation(),z.stopImmediatePropagation(),V==="close"?t.onClose():V==="focus"&&D(z))};window.addEventListener("keydown",C,!0),o.onCleanup(()=>window.removeEventListener("keydown",C,!0))});function P(){return l?Array.from(l.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(C=>C.getClientRects().length>0):[]}function D(C){if(C.key!=="Tab")return;const z=P();if(z.length===0){C.preventDefault(),l?.focus();return}const V=document.activeElement,N=V instanceof HTMLElement?z.indexOf(V):-1,x=Pt(N,z.length,C.shiftKey);x<0||(C.preventDefault(),z[x]?.focus())}function X(C){C.preventDefault(),!(!$()||t.submitting)&&t.onSubmit(g()?a().trim():void 0)}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var C=Dn();return C.$$click=()=>{t.submitting||t.onClose()},C})(),(()=>{var C=Mn(),z=C.firstChild,V=z.firstChild,N=z.nextSibling,x=N.nextSibling,T=x.firstChild,y=T.firstChild,w=y.nextSibling;C.$$click=k=>k.stopPropagation();var I=l;return typeof I=="function"?e.use(I,C):l=C,e.insert(V,()=>u().title),e.insert(N,()=>u().description),e.insert(C,e.createComponent(o.Show,{get when(){return t.error},get children(){var k=Ln();return e.insert(k,()=>t.error),k}}),x),x.addEventListener("submit",X),e.insert(x,e.createComponent(o.Show,{get when(){return g()},get children(){var k=Tn(),Y=k.firstChild,K=Y.nextSibling;K.$$input=ie=>n(ie.currentTarget.value);var ee=s;return typeof ee=="function"?e.use(ee,K):s=K,e.insert(k,e.createComponent(o.Show,{get when(){return e.memo(()=>!S())()&&a().length>0},get children(){return Vn()}}),null),e.effect(()=>K.disabled=t.submitting),e.effect(()=>K.value=a()),k}}),T),e.insert(x,e.createComponent(o.Show,{get when(){return u().warning},children:k=>(()=>{var Y=zn();return e.insert(Y,k),Y})()}),T),e.addEventListener(y,"click",t.onClose,!0),e.insert(w,(()=>{var k=e.memo(()=>!!t.submitting);return()=>k()?u().busy:u().action})()),e.effect(k=>{var Y=t.submitting,K=u().destructive?void 0:"true",ee=u().destructive?"true":void 0,ie=!$()||t.submitting;return Y!==k.e&&(y.disabled=k.e=Y),K!==k.t&&e.setAttribute(w,"data-primary",k.t=K),ee!==k.a&&e.setAttribute(w,"data-destructive",k.a=ee),ie!==k.o&&(w.disabled=k.o=ie),k},{e:void 0,t:void 0,a:void 0,o:void 0}),C})()]}})}e.delegateEvents(["click","input"]);function Ue(t,a,n){return Math.min(n,Math.max(a,t))}function In(t,a,n){return{x:Ue(t.x,0,a),y:Ue(t.y,0,n)}}function Nn(t,a,n,s,l){return n.width<=0||n.height<=0?{x:0,y:0}:In({x:(t-n.left)/n.width*s,y:(a-n.top)/n.height*l},s,l)}function gi(t,a,n,s,l=8){if(n<=0||s<=0)return;const u=Ue(Math.min(t.x,a.x),0,n),S=Ue(Math.max(t.x,a.x),0,n),g=Ue(Math.min(t.y,a.y),0,s),$=Ue(Math.max(t.y,a.y),0,s),P={x:Math.round(u),y:Math.round(g),width:Math.round(S-u),height:Math.round($-g)};if(!(P.width<l||P.height<l))return P}function On(t){return Ue(Math.round(t/180),3,12)}var Bn=e.template("<div class=oc-sim-editor-backdrop>"),Un=e.template("<button type=button class=oc-sim-editor-tool data-active=true>Apply crop"),Fn=e.template("<div class=oc-sim-editor-loading>Loading screenshot…"),Wn=e.template('<div class=oc-sim-editor role=dialog aria-modal=true aria-labelledby=oc-sim-editor-title tabindex=-1><div class=oc-sim-editor-head><div><span class=oc-sim-editor-title id=oc-sim-editor-title>Screenshot editor</span><span class=oc-sim-editor-device></span></div><button type=button class=oc-sim-add-button>Close</button></div><div class=oc-sim-editor-tools><button type=button class=oc-sim-editor-tool>Pen</button><button type=button class=oc-sim-editor-tool>Crop</button><div class=oc-sim-editor-swatches aria-label="Pen colour"></div><button type=button class=oc-sim-editor-tool>Undo</button><button type=button class=oc-sim-editor-tool>Reset</button></div><div class=oc-sim-editor-stage><canvas class=oc-sim-editor-canvas></canvas></div><div class=oc-sim-editor-foot><span class=oc-sim-editor-size>×</span><span class=oc-sim-editor-copied></span><div class=oc-sim-editor-actions><button type=button class=oc-sim-add-button>Copy</button><button type=button class=oc-sim-add-button data-primary=true>'),Hn=e.template("<button type=button class=oc-sim-editor-swatch>"),jn=e.template("<div class=oc-sim-add-error>");const fi=["#ff3b30","#ffcc00","#34c759","#4a9eff","#ffffff","#111111"];function Xn(t){return t instanceof Error?t.message:String(t)}function Yn(t,a){const n=a.points;if(n.length!==0){if(t.save(),t.strokeStyle=a.color,t.fillStyle=a.color,t.lineWidth=a.width,t.lineCap="round",t.lineJoin="round",n.length===1){t.beginPath(),t.arc(n[0].x,n[0].y,a.width/2,0,Math.PI*2),t.fill(),t.restore();return}t.beginPath(),t.moveTo(n[0].x,n[0].y);for(const s of n.slice(1))t.lineTo(s.x,s.y);t.stroke(),t.restore()}}function qn(t,a,n,s){t.save(),t.fillStyle="rgba(0, 0, 0, .45)",t.fillRect(0,0,n,a.y),t.fillRect(0,a.y+a.height,n,s-a.y-a.height),t.fillRect(0,a.y,a.x,a.height),t.fillRect(a.x+a.width,a.y,n-a.x-a.width,a.height),t.strokeStyle="#4a9eff",t.lineWidth=Math.max(2,n/500),t.strokeRect(a.x,a.y,a.width,a.height),t.restore()}function Lt(t,a,n,s,l){t.clearRect(0,0,s,l),t.drawImage(a,0,0,s,l);for(const u of n)Yn(t,u)}function Kn(t){const[a,n]=o.createSignal("pen"),[s,l]=o.createSignal(fi[0]),[u,S]=o.createSignal([]),[g,$]=o.createSignal(),[P,D]=o.createSignal({width:0,height:0}),[X,C]=o.createSignal(0),[z,V]=o.createSignal(!1),[N,x]=o.createSignal(),[T,y]=o.createSignal(!1);let w,I,k,Y,K,ee;o.createEffect(()=>{const m=t.open,h=t.png;if(!m||!h){k=void 0,Y=void 0,S([]),$(void 0),D({width:0,height:0}),C(O=>O+1);return}let M=!1;const R=new Image;R.onload=()=>{if(M)return;Y=R,k=R;const O=w;O&&(O.width=R.naturalWidth,O.height=R.naturalHeight),S([]),$(void 0),D({width:R.naturalWidth,height:R.naturalHeight}),C(te=>te+1),x(void 0)},R.onerror=()=>{M||x("Couldn’t load the screenshot.")},R.src=`data:image/png;base64,${h}`,o.onCleanup(()=>{M=!0})}),o.createEffect(()=>{X(),u(),g();const m=w;if(!m||!k)return;const h=m.getContext("2d");if(!h)return;Lt(h,k,u(),m.width,m.height);const M=g();M&&qn(h,M,m.width,m.height)}),o.createEffect(()=>{t.open&&queueMicrotask(()=>I?.focus())}),o.createEffect(()=>{if(!t.open)return;const m=h=>{const M=It(h.key,t.saving);M&&(h.preventDefault(),h.stopPropagation(),h.stopImmediatePropagation(),M==="close"?t.onClose():M==="focus"&&Fe(h))};window.addEventListener("keydown",m,!0),o.onCleanup(()=>window.removeEventListener("keydown",m,!0))}),o.onCleanup(()=>{ee&&clearTimeout(ee)});function ie(){return I?Array.from(I.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(m=>m.getClientRects().length>0):[]}function Fe(m){if(m.key!=="Tab")return;const h=ie();if(h.length===0){m.preventDefault(),I?.focus();return}const M=document.activeElement,R=M instanceof HTMLElement?h.indexOf(M):-1,O=Pt(R,h.length,m.shiftKey);O<0||(m.preventDefault(),h[O]?.focus())}function E(m){const h=w;if(h)return Nn(m.clientX,m.clientY,h.getBoundingClientRect(),h.width,h.height)}function B(m){if(t.saving||!k||m.button!==0)return;m.preventDefault(),m.stopPropagation();const h=w,M=E(m);if(!(!h||!M)){try{h.setPointerCapture(m.pointerId)}catch{}if(V(!0),a()==="pen"){K=void 0,S([...u(),{color:s(),width:On(h.width),points:[M]}]);return}K=M,$(void 0)}}function me(m){if(!z()||t.saving)return;m.preventDefault();const h=E(m);if(!h)return;const M=w;if(M){if(a()==="pen"){S(R=>{if(R.length===0)return R;const O=R[R.length-1];return[...R.slice(0,-1),{...O,points:[...O.points,h]}]});return}K&&$(gi(K,h,M.width,M.height,2)??{x:Math.round(Math.min(K.x,h.x)),y:Math.round(Math.min(K.y,h.y)),width:1,height:1})}}function we(m){if(!z()||(V(!1),a()!=="crop"||!K))return;const h=E(m)??K,M=w;M&&$(gi(K,h,M.width,M.height,8)),K=void 0}function ye(){V(!1),K=void 0}function be(m){n(m),$(void 0),K=void 0}function Pe(){if(u().length>0){S(m=>m.slice(0,-1));return}$(void 0)}function U(){const m=g(),h=w;if(!m||!h||!k)return;const M=document.createElement("canvas");M.width=h.width,M.height=h.height;const R=M.getContext("2d");if(!R)return;Lt(R,k,u(),h.width,h.height);const O=document.createElement("canvas");O.width=m.width,O.height=m.height;const te=O.getContext("2d");te&&(te.drawImage(M,m.x,m.y,m.width,m.height,0,0,m.width,m.height),k=O,h.width=m.width,h.height=m.height,D({width:m.width,height:m.height}),S([]),$(void 0),C(re=>re+1),n("pen"))}function Q(){const m=w;!Y||!m||(k=Y,m.width=Y.naturalWidth,m.height=Y.naturalHeight,D({width:Y.naturalWidth,height:Y.naturalHeight}),S([]),$(void 0),C(h=>h+1),n("pen"))}function ue(){const m=w;if(!m||!k)return;const h=document.createElement("canvas");h.width=m.width,h.height=m.height;const M=h.getContext("2d");if(!M)return;Lt(M,k,u(),m.width,m.height);const R=g();if(!R)return h;const O=document.createElement("canvas");O.width=R.width,O.height=R.height;const te=O.getContext("2d");if(te)return te.drawImage(h,R.x,R.y,R.width,R.height,0,0,R.width,R.height),O}async function ae(){const m=ue();if(m){x(void 0);try{const h=await new Promise((R,O)=>{m.toBlob(te=>{te?R(te):O(new Error("Couldn’t encode the screenshot."))},"image/png")}),M=window.ClipboardItem;if(!navigator.clipboard?.write||typeof M!="function")throw new Error("Image clipboard isn’t available here. Use Save instead.");await navigator.clipboard.write([new M({"image/png":h})]),y(!0),ee&&clearTimeout(ee),ee=setTimeout(()=>y(!1),1600)}catch(h){x(Xn(h))}}}function ve(){const m=ue();if(!m)return;const h=m.toDataURL("image/png").split(",")[1];if(!h){x("Couldn’t encode the screenshot.");return}x(void 0),t.onSave(h)}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var m=Bn();return m.$$click=()=>{t.saving||t.onClose()},m})(),(()=>{var m=Wn(),h=m.firstChild,M=h.firstChild,R=M.firstChild,O=R.nextSibling,te=M.nextSibling,re=h.nextSibling,he=re.firstChild,$e=he.nextSibling,v=$e.nextSibling,H=v.nextSibling,pe=H.nextSibling,ke=re.nextSibling,oe=ke.firstChild,_e=ke.nextSibling,Se=_e.firstChild,pt=Se.firstChild,Ie=Se.nextSibling,Ge=Ie.nextSibling,se=Ge.firstChild,Ne=se.nextSibling;m.$$click=j=>j.stopPropagation();var Oe=I;typeof Oe=="function"?e.use(Oe,m):I=m,e.insert(O,()=>t.deviceName),e.addEventListener(te,"click",t.onClose,!0),he.$$click=()=>be("pen"),$e.$$click=()=>be("crop"),e.insert(v,e.createComponent(o.For,{each:fi,children:j=>(()=>{var ce=Hn();return ce.$$click=()=>l(j),e.setAttribute(ce,"aria-label",`Pen colour ${j}`),e.setStyleProperty(ce,"background",j),e.effect(()=>e.setAttribute(ce,"data-active",s()===j?"true":"false")),ce})()})),H.$$click=Pe,pe.$$click=Q,pe.disabled=!k,e.insert(re,e.createComponent(o.Show,{get when(){return e.memo(()=>a()==="crop")()&&g()!==void 0},get children(){var j=Un();return j.$$click=U,j}}),null),e.insert(ke,e.createComponent(o.Show,{get when(){return P().width===0},get children(){return Fn()}}),oe),oe.addEventListener("pointercancel",ye),oe.$$pointerup=we,oe.$$pointermove=me,oe.$$pointerdown=B;var We=w;return typeof We=="function"?e.use(We,oe):w=oe,e.insert(Se,()=>P().width,pt),e.insert(Se,()=>P().height,null),e.insert(Ie,()=>T()?"Copied":""),se.$$click=()=>{ae()},Ne.$$click=ve,e.insert(Ne,()=>t.saving?"Saving…":"Save"),e.insert(m,e.createComponent(o.Show,{get when(){return t.error??N()},children:j=>(()=>{var ce=jn();return e.insert(ce,j),ce})()}),null),e.effect(j=>{var ce=t.saving,Ze=a()==="pen"?"true":"false",Je=a()==="crop"?"true":"false",He=u().length===0&&g()===void 0,Le=!k||t.saving,Qe=!k||t.saving;return ce!==j.e&&(te.disabled=j.e=ce),Ze!==j.t&&e.setAttribute(he,"data-active",j.t=Ze),Je!==j.a&&e.setAttribute($e,"data-active",j.a=Je),He!==j.o&&(H.disabled=j.o=He),Le!==j.i&&(se.disabled=j.i=Le),Qe!==j.n&&(Ne.disabled=j.n=Qe),j},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),m})()]}})}e.delegateEvents(["click","pointerdown","pointermove","pointerup"]);const Ke=i.Schema.Union([i.Schema.Literal("ios"),i.Schema.Literal("android")]),_i=i.Schema.Struct({id:i.Schema.String,kind:Ke,udid:i.Schema.optional(i.Schema.String),serial:i.Schema.optional(i.Schema.String),name:i.Schema.String,runtime:i.Schema.String,state:i.Schema.String,booted:i.Schema.Boolean,deviceTypeIdentifier:i.Schema.optional(i.Schema.String)}),Gn=i.Schema.Union([i.Schema.Literal("scrcpy"),i.Schema.Literal("screenrecord"),i.Schema.Literal("png")]),Zn=i.Schema.Union([i.Schema.Literal("light"),i.Schema.Literal("dark")]),Ci=i.Schema.Union([i.Schema.Literal("live"),i.Schema.Literal("9:41"),i.Schema.Literal("9:41-full"),i.Schema.Literal("custom")]),Jn=i.Schema.Struct({appearance:i.Schema.Union([i.Schema.Literal("light"),i.Schema.Literal("dark"),i.Schema.Literal("unknown")]),statusBar:Ci,slowAnimations:i.Schema.Boolean}),Qn=i.Schema.Struct({text:i.Schema.optional(i.Schema.String)}),ea=i.Schema.Struct({adb:i.Schema.Boolean,emulator:i.Schema.Boolean,gRPC:i.Schema.Boolean,video:i.Schema.optional(Gn),phase:i.Schema.optional(i.Schema.String),error:i.Schema.optional(i.Schema.String)}),W=t=>i.Schema.Struct({sessionID:i.Schema.String,...t}),Vt=W({kind:i.Schema.optional(Ke),id:i.Schema.optional(i.Schema.String),udid:i.Schema.optional(i.Schema.String)}),ta=i.Schema.Struct({width:i.Schema.Number,height:i.Schema.Number,scale:i.Schema.Number,orientation:i.Schema.String}),ia=i.Schema.Struct({scale:i.Schema.Number,bitrate:i.Schema.Number,androidWidth:i.Schema.Number,macClipboard:i.Schema.Boolean}),na=W({scale:i.Schema.optional(i.Schema.Number),bitrate:i.Schema.optional(i.Schema.Number),androidWidth:i.Schema.optional(i.Schema.Number),macClipboard:i.Schema.optional(i.Schema.Boolean)}),aa=i.Schema.Struct({installed:i.Schema.Boolean,version:i.Schema.optional(i.Schema.String),error:i.Schema.optional(i.Schema.String)}),G=i.Schema.Struct({kind:i.Schema.optional(Ke),attached:i.Schema.optional(_i),display:i.Schema.optional(ta),axe:i.Schema.optional(aa),android:i.Schema.optional(ea),busy:i.Schema.Boolean,recording:i.Schema.Boolean,liveTouch:i.Schema.Boolean,settings:ia,streamUrl:i.Schema.optional(i.Schema.String),streamFallbackUrl:i.Schema.optional(i.Schema.String),actor:i.Schema.optional(i.Schema.Union([i.Schema.Literal("agent"),i.Schema.Literal("human")])),action:i.Schema.optional(i.Schema.String),error:i.Schema.optional(i.Schema.String)}),ra=i.Schema.Struct({png:i.Schema.String,pixelWidth:i.Schema.Number,pixelHeight:i.Schema.Number,width:i.Schema.Number,height:i.Schema.Number,scale:i.Schema.Number}),oa=i.Schema.Struct({text:i.Schema.String}),vi=i.Schema.Struct({path:i.Schema.String}),Re=i.Schema.Struct({ok:i.Schema.Boolean}),sa=i.Schema.Struct({id:i.Schema.String,name:i.Schema.String}),ca=i.Schema.Struct({id:i.Schema.String,name:i.Schema.String,version:i.Schema.String,build:i.Schema.String,deviceTypes:i.Schema.Array(sa)}),la=i.Schema.Struct({images:i.Schema.Array(i.Schema.String),devices:i.Schema.Array(i.Schema.Struct({id:i.Schema.String,name:i.Schema.String})),error:i.Schema.optional(i.Schema.String)}),da=i.Schema.Struct({ios:i.Schema.Array(ca),android:la,iosError:i.Schema.optional(i.Schema.String),platform:i.Schema.optional(Ke)}),ua=W({platform:i.Schema.optional(Ke)});i.Schema.Union([i.Schema.Struct({platform:i.Schema.Literal("ios"),name:i.Schema.String,runtimeId:i.Schema.String,deviceTypeId:i.Schema.String}),i.Schema.Struct({platform:i.Schema.Literal("android"),name:i.Schema.String,image:i.Schema.String,deviceId:i.Schema.String})]);const ma=i.Schema.Union([W({platform:i.Schema.Literal("ios"),name:i.Schema.String,runtimeId:i.Schema.String,deviceTypeId:i.Schema.String}),W({platform:i.Schema.Literal("android"),name:i.Schema.String,image:i.Schema.String,deviceId:i.Schema.String})]),Te=W({}),ht=rn.Rpc.define({id:"ios-simulator",methods:{state:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(G)},setSettings:{input:i.Schema.toStandardSchemaV1(na),output:i.Schema.toStandardSchemaV1(G)},setVideo:{input:i.Schema.toStandardSchemaV1(W({kind:i.Schema.Literal("png")})),output:i.Schema.toStandardSchemaV1(G)},devices:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(i.Schema.Array(_i))},deviceCreationOptions:{input:i.Schema.toStandardSchemaV1(ua),output:i.Schema.toStandardSchemaV1(da)},createDevice:{input:i.Schema.toStandardSchemaV1(ma),output:i.Schema.toStandardSchemaV1(G)},attach:{input:i.Schema.toStandardSchemaV1(W({kind:i.Schema.optional(Ke),id:i.Schema.optional(i.Schema.String),udid:i.Schema.optional(i.Schema.String),boot:i.Schema.optional(i.Schema.Boolean)})),output:i.Schema.toStandardSchemaV1(G)},detach:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(G)},cancelBoot:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(G)},boot:{input:i.Schema.toStandardSchemaV1(Vt),output:i.Schema.toStandardSchemaV1(G)},shutdown:{input:i.Schema.toStandardSchemaV1(Vt),output:i.Schema.toStandardSchemaV1(G)},restart:{input:i.Schema.toStandardSchemaV1(Vt),output:i.Schema.toStandardSchemaV1(G)},rename:{input:i.Schema.toStandardSchemaV1(W({udid:i.Schema.optional(i.Schema.String),name:i.Schema.String})),output:i.Schema.toStandardSchemaV1(G)},erase:{input:i.Schema.toStandardSchemaV1(W({udid:i.Schema.optional(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(G)},deleteDevice:{input:i.Schema.toStandardSchemaV1(W({udid:i.Schema.optional(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(G)},deleteAvd:{input:i.Schema.toStandardSchemaV1(W({name:i.Schema.String})),output:i.Schema.toStandardSchemaV1(G)},renameAvd:{input:i.Schema.toStandardSchemaV1(W({id:i.Schema.String,name:i.Schema.String})),output:i.Schema.toStandardSchemaV1(G)},wipeAvd:{input:i.Schema.toStandardSchemaV1(W({id:i.Schema.String})),output:i.Schema.toStandardSchemaV1(G)},screenshot:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(ra)},saveScreenshot:{input:i.Schema.toStandardSchemaV1(W({open:i.Schema.optional(i.Schema.Boolean),png:i.Schema.optional(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(vi)},startRecording:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(G)},stopRecording:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(vi)},addSimulator:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(G)},touchDown:{input:i.Schema.toStandardSchemaV1(W({x:i.Schema.Number,y:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")]))})),output:i.Schema.toStandardSchemaV1(Re)},touchMove:{input:i.Schema.toStandardSchemaV1(W({x:i.Schema.Number,y:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")]))})),output:i.Schema.toStandardSchemaV1(Re)},touchUp:{input:i.Schema.toStandardSchemaV1(W({x:i.Schema.optional(i.Schema.Number),y:i.Schema.optional(i.Schema.Number),unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")]))})),output:i.Schema.toStandardSchemaV1(Re)},tap:{input:i.Schema.toStandardSchemaV1(W({x:i.Schema.Number,y:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")])),hold:i.Schema.optional(i.Schema.Number)})),output:i.Schema.toStandardSchemaV1(G)},swipe:{input:i.Schema.toStandardSchemaV1(W({startX:i.Schema.Number,startY:i.Schema.Number,endX:i.Schema.Number,endY:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")])),duration:i.Schema.optional(i.Schema.Number)})),output:i.Schema.toStandardSchemaV1(G)},type:{input:i.Schema.toStandardSchemaV1(W({text:i.Schema.String})),output:i.Schema.toStandardSchemaV1(G)},button:{input:i.Schema.toStandardSchemaV1(W({button:i.Schema.Union([i.Schema.Literal("home"),i.Schema.Literal("lock"),i.Schema.Literal("siri"),i.Schema.Literal("side-button"),i.Schema.Literal("apple-pay"),i.Schema.Literal("volume-up"),i.Schema.Literal("volume-down"),i.Schema.Literal("back"),i.Schema.Literal("recents")])})),output:i.Schema.toStandardSchemaV1(G)},key:{input:i.Schema.toStandardSchemaV1(W({keycode:i.Schema.Number})),output:i.Schema.toStandardSchemaV1(G)},rotate:{input:i.Schema.toStandardSchemaV1(W({direction:i.Schema.optional(i.Schema.Union([i.Schema.Literal("left"),i.Schema.Literal("right")]))})),output:i.Schema.toStandardSchemaV1(G)},openUrl:{input:i.Schema.toStandardSchemaV1(W({url:i.Schema.String})),output:i.Schema.toStandardSchemaV1(G)},launch:{input:i.Schema.toStandardSchemaV1(W({bundleID:i.Schema.String,terminate:i.Schema.optional(i.Schema.Boolean)})),output:i.Schema.toStandardSchemaV1(G)},install:{input:i.Schema.toStandardSchemaV1(W({path:i.Schema.String})),output:i.Schema.toStandardSchemaV1(G)},describe:{input:i.Schema.toStandardSchemaV1(W({mode:i.Schema.optional(i.Schema.Union([i.Schema.Literal("agent"),i.Schema.Literal("tree")]))})),output:i.Schema.toStandardSchemaV1(oa)},deviceOptions:{input:i.Schema.toStandardSchemaV1(Te),output:i.Schema.toStandardSchemaV1(Jn)},setAppearance:{input:i.Schema.toStandardSchemaV1(W({appearance:Zn})),output:i.Schema.toStandardSchemaV1(G)},setStatusBar:{input:i.Schema.toStandardSchemaV1(W({mode:Ci})),output:i.Schema.toStandardSchemaV1(G)},setSlowAnimations:{input:i.Schema.toStandardSchemaV1(W({enabled:i.Schema.Boolean})),output:i.Schema.toStandardSchemaV1(Re)},setHardwareKeyboard:{input:i.Schema.toStandardSchemaV1(W({enabled:i.Schema.Boolean})),output:i.Schema.toStandardSchemaV1(Re)},addMedia:{input:i.Schema.toStandardSchemaV1(W({paths:i.Schema.Array(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(Re)},keyCombo:{input:i.Schema.toStandardSchemaV1(W({modifiers:i.Schema.Array(i.Schema.Number),keycode:i.Schema.Number})),output:i.Schema.toStandardSchemaV1(Re)},clipboard:{input:i.Schema.toStandardSchemaV1(W({action:i.Schema.Union([i.Schema.Literal("get"),i.Schema.Literal("send")])})),output:i.Schema.toStandardSchemaV1(Qn)},paste:{input:i.Schema.toStandardSchemaV1(W({fromMac:i.Schema.Boolean})),output:i.Schema.toStandardSchemaV1(Re)}},events:{changed:{schema:i.Schema.toStandardSchemaV1(i.Schema.Struct({sessionID:i.Schema.String,state:G}))},activity:{schema:i.Schema.toStandardSchemaV1(i.Schema.Struct({sessionID:i.Schema.String,active:i.Schema.Boolean,action:i.Schema.String}))}}});function Nt(t,a){return new Proxy(t,{get(n,s,l){const u=Reflect.get(n,s,l);return s==="events"||typeof u!="function"?u:S=>u.call(n,{...S??{},sessionID:a})}})}var ha=e.template('<div class=oc-sim-preview><div class=oc-sim-preview-head><div><span class=oc-sim-preview-title>Simulator</span><span class=oc-sim-preview-device></span></div><button type=button class=oc-sim-add-button aria-label="Close preview">Close</button></div><div class=oc-sim-preview-stage></div><div class=oc-sim-preview-foot><span class=oc-sim-preview-size></span><button type=button class=oc-sim-add-button></button><button type=button class=oc-sim-add-button data-primary=true>Open pane'),pa=e.template("<div class=oc-sim-preview-note>"),ga=e.template("<img>"),fa=e.template("<div class=oc-sim-add-error>");function va(t){return(()=>{var a=ha(),n=a.firstChild,s=n.firstChild,l=s.firstChild,u=l.nextSibling,S=s.nextSibling,g=n.nextSibling,$=g.nextSibling,P=$.firstChild,D=P.nextSibling,X=D.nextSibling;return e.insert(u,()=>t.deviceName),e.addEventListener(S,"click",t.onClose,!0),e.insert(g,e.createComponent(o.Show,{get when(){return t.png},get fallback(){return(()=>{var C=pa();return e.insert(C,()=>t.loading?"Loading preview…":"No simulator attached."),C})()},children:C=>(()=>{var z=ga();return e.effect(V=>{var N=`data:image/png;base64,${C()}`,x=`Live preview of ${t.deviceName}`;return N!==V.e&&e.setAttribute(z,"src",V.e=N),x!==V.t&&e.setAttribute(z,"alt",V.t=x),V},{e:void 0,t:void 0}),z})()})),e.insert(a,e.createComponent(o.Show,{get when(){return t.error},children:C=>(()=>{var z=fa();return e.insert(z,C),z})()}),$),e.insert(P,(()=>{var C=e.memo(()=>!!t.size);return()=>C()?`${t.size.width}×${t.size.height}`:""})()),e.addEventListener(D,"click",t.onToggleMode,!0),e.insert(D,()=>t.mode==="mini"?"Pop out":"Mini view"),e.addEventListener(X,"click",t.onOpenPane,!0),e.effect(()=>e.setAttribute(a,"data-mode",t.mode)),a})()}function ba(t){const a=xe.usePlugin(),n=()=>Nt(a.client.rpc(ht),t.sessionID),[s,l]=o.createSignal(t.initialMode),[u,S]=o.createSignal(),[g,$]=o.createSignal("Simulator"),[P,D]=o.createSignal(),[X,C]=o.createSignal(!0),[z,V]=o.createSignal();let N,x=!1,T=!1;async function y(){if(!(x||T)){T=!0;try{const I=await n().state({});if(x)return;if($(I.attached?.name??"Simulator"),!I.attached){S(void 0),V(void 0),C(!1);return}const k=await n().screenshot({});if(x)return;S(k.png),D({width:k.width,height:k.height}),V(void 0)}catch(I){x||V(I instanceof Error?I.message:String(I))}finally{T=!1,x||C(!1)}}}o.onMount(()=>{y(),N=setInterval(()=>{y()},800)}),o.onCleanup(()=>{x=!0,N&&clearInterval(N)});function w(){const I=a.sessions.current();I&&a.layout.open(`${a.id}:simulator`,I,{tab:"select"}),t.dialog.close()}return e.createComponent(va,{get mode(){return s()},get png(){return u()},get deviceName(){return g()},get size(){return P()},get loading(){return X()},get error(){return z()},onToggleMode:()=>l(I=>I==="mini"?"popout":"mini"),onOpenPane:w,onClose:()=>t.dialog.close()})}e.delegateEvents(["click"]);function Sa(t){let a;if(t[0]===0&&t[1]===0&&t[2]===0&&t[3]===1)a=4;else if(t[0]===0&&t[1]===0&&t[2]===1)a=3;else return;if(t[a]===void 0||(t[a]&31)!==7)return;const n=t[a+1],s=t[a+2],l=t[a+3];if(n===void 0||s===void 0||l===void 0)return;const u=S=>S.toString(16).padStart(2,"0");return`avc1.${u(n)}${u(s)}${u(l)}`}function xa(t){if(t.length===1)return t[0];let a=0;for(const l of t)a+=l.length;const n=new Uint8Array(a);let s=0;for(const l of t)n.set(l,s),s+=l.length;return n}function wa(t){const a=[];for(let n=0;n+3<t.length;n++)t[n]!==0||t[n+1]!==0||(t[n+2]===1?(a.push(n),n+=2):t[n+2]===0&&t[n+3]===1&&(a.push(n),n+=3));return a}function ya(t,a){const n=t[a]===0&&t[a+1]===0&&t[a+2]===0&&t[a+3]===1?a+4:t[a]===0&&t[a+1]===0&&t[a+2]===1?a+3:void 0;return n===void 0?void 0:t[n]&31}class Tt{tail=new Uint8Array(0);push(a){if(a.length===0)return[];let n;this.tail.length===0?n=a:(n=new Uint8Array(this.tail.length+a.length),n.set(this.tail),n.set(a,this.tail.length));const s=[];let l=0;for(;n.length-l>=4;){const u=new DataView(n.buffer,n.byteOffset+l,4).getUint32(0);if(u===0||u>32*1024*1024)return this.tail=new Uint8Array(0),s;if(n.length-l-4<u)break;s.push(n.slice(l+4,l+4+u)),l+=4+u}return this.tail=l>=n.length?new Uint8Array(0):n.slice(l),s}}class Mt{pending=[];codecValue;get codec(){return this.codecValue}frame(a){const n=wa(a);if(n.length===0)return;let s=!1,l=!1;for(let S=0;S<n.length;S++){const g=n[S],$=n[S+1]??a.length,P=ya(a,g);if(P===7){const D=Sa(a.subarray(g,$));D&&(this.codecValue=D)}P===5&&(s=!0),(P===1||P===5)&&(l=!0)}if(!l){this.pending.push(a);return}const u=this.pending.length>0?xa([...this.pending,a]):a;return this.pending=[],{data:u,key:s,...this.codecValue?{codec:this.codecValue}:{}}}}const $a=500,ka=16667;function Ai(){return typeof globalThis.VideoDecoder=="function"}class Ei{constructor(a,n){this.canvas=a,this.callbacks=n}canvas;parser=new Mt;frames=new Tt;callbacks;controller;decoder;context;config;timestamp=0;stopped=!1;live=!1;bytes=0;frameCount=0;start(a){this.stop(),this.stopped=!1,this.live=!1,this.bytes=0,this.frameCount=0,this.timestamp=0,this.parser=new Mt,this.frames=new Tt,this.connect(a)}stop(){this.stopped=!0,this.controller?.abort(),this.controller=void 0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0,this.live=!1}async connect(a){for(;!this.stopped;){this.resetTransport();const n=new AbortController;this.controller=n;try{const s=await fetch(a,{signal:n.signal,cache:"no-store",credentials:"omit"});if(!s.ok||!s.body)throw new Error(`The simulator stream responded with ${s.status}.`);const l=s.body.getReader();for(;!this.stopped;){const{value:u,done:S}=await l.read();if(S)break;this.bytes+=u.length;for(const g of this.frames.push(u)){const $=this.parser.frame(g);$&&(this.frameCount+=1,this.decode($),this.callbacks.onFrame?.(this.frameCount,this.bytes))}}}catch(s){if(this.stopped||n.signal.aborted)return;this.live||this.callbacks.onError(s)}if(this.stopped)return;await new Promise(s=>setTimeout(s,$a))}}resetTransport(){this.frames=new Tt,this.parser=new Mt,this.timestamp=0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0}decode(a){const n=a.codec??this.parser.codec;if(!n)return;let s=this.decoder;try{(!s||this.config!==n)&&(s?.close(),s=new VideoDecoder({output:l=>this.present(l),error:l=>{this.stopped||this.callbacks.onError(l)}}),s.configure({codec:n,optimizeForLatency:!0,hardwareAcceleration:"prefer-hardware",avc:{format:"annexb"}}),this.decoder=s,this.config=n),s.decode(new EncodedVideoChunk({type:a.key?"key":"delta",timestamp:this.timestamp,data:a.data})),this.timestamp+=ka}catch(l){try{s?.close()}catch{}this.decoder===s&&(this.decoder=void 0,this.config=void 0),this.stopped||this.callbacks.onError(l)}}present(a){if(this.stopped){a.close();return}let n=!1;try{this.paint(a),this.callbacks.onPaint?.(a.displayWidth,a.displayHeight),n=!0}catch(s){this.callbacks.onError(s)}finally{a.close()}n&&!this.live&&(this.live=!0,this.callbacks.onLive())}paint(a){(this.canvas.width!==a.displayWidth||this.canvas.height!==a.displayHeight)&&(this.canvas.width=a.displayWidth,this.canvas.height=a.displayHeight),this.context??=this.canvas.getContext("2d",{alpha:!1})??void 0,this.context?.drawImage(a,0,0,this.canvas.width,this.canvas.height)}}function _a(t,a){return t===a}function Ca(t){return Math.min(t.width,t.height)>=600}function Aa(t){return t?520:360}function Ea(t,a){const n=a?Math.max(6,Math.min(10,t*.012)):7,s=a?Math.max(6,Math.min(18,t*.022)):Math.max(20,Math.min(37,t*.115));return{padding:n,screenRadius:s,bezelRadius:s+(a?5:7)}}function Da(t){return!t.hasFrame&&!t.live&&!t.painted}function bi(t){return t==="scrcpy"||t==="screenrecord"}function La(t){return t>=3}const Di=1e4;function Va(t,a){return!a&&t>=Di}function Ta(t,a){return t==="ios"||t==="android"}function Ma(t,a){return{menu:t.menu===a?void 0:a,pickerOpen:!1}}function za(t){return{menu:void 0,pickerOpen:!t.pickerOpen}}function Si(t,a){const n=t.filter(s=>s.kind===a);return{booted:n.filter(s=>s.booted),available:n.filter(s=>!s.booted)}}var Ra=e.template("<canvas class=oc-sim-stream>");function Pa(t){let a,n,s,l,u=!1,S=0,g=!1,$=0,P=!1;const[D,X]=o.createSignal(!1);function C(){s&&clearTimeout(s),s=void 0}function z(){l&&clearTimeout(l),l=void 0}function V(){z(),S=Date.now(),l=setTimeout(()=>{l=void 0,!(g||u)&&Va(Date.now()-S,u)&&t.onFailed()},Di)}function N(x){if(g||!a)return;if(!Ai()){P||(P=!0,t.onUnavailable());return}n?.stop(),u=!1,V();const T=new Ei(a,{onLive:()=>{$=0,t.onLive(!0)},onPaint:()=>{u=!0,z(),D()||X(!0),t.onPainted()},onError:()=>{if(!g){if($+=1,z(),T.stop(),n===T&&(n=void 0),La($)){t.onFailed();return}C(),s=setTimeout(()=>N(t.url),300)}}});n=T,T.start(x)}return o.createEffect(()=>{const x=t.url;x&&($=0,C(),N(x))}),o.onCleanup(()=>{g=!0,C(),z(),n?.stop(),n=void 0}),(()=>{var x=Ra();return e.use(T=>{a=T},x),e.effect(T=>{var y=t.live?"true":"false",w=D()?"true":"false";return y!==T.e&&e.setAttribute(x,"data-live",T.e=y),w!==T.t&&e.setAttribute(x,"data-painted",T.t=w),T},{e:void 0,t:void 0}),x})()}const Ia=["message","detail","defect","error","cause"];function de(t,a=0){if(t instanceof Error)return t.message;if(typeof t=="string")return t;if(t&&typeof t=="object"&&a<4){const n=t;for(const s of Ia){const l=n[s];if(typeof l=="string"&&l.trim())return l;if(l instanceof Error)return l.message;if(l&&typeof l=="object"){const u=de(l,a+1);if(u&&u!=="[object Object]")return u}}try{const s=JSON.stringify(t);if(s&&s!=="{}")return s}catch{}}return String(t)}var Na=e.template('<svg><path d="M3.5 9.5 10 4l6.5 5.5V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z">'),Oa=e.template('<svg><path d="M15.5 10H5"></path><path d="m9 5.5-4.5 4.5L9 14.5">'),Ba=e.template("<svg><rect x=4 y=4 width=12 height=12 rx=1.6>"),Ua=e.template('<svg><path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7"></path><path d="M15.5 3.8v3.4h-3.4">'),Fa=e.template('<svg><path d="M3.5 7.5h2.2l1-1.8h6.6l1 1.8h2.2v7.7h-13z"></path><circle cx=10 cy=11.2 r=2.7>'),Wa=e.template('<svg><rect x=3.5 y=6 width=9 height=8 rx=1.5></rect><path d="m12.5 8.4 4-2.1v7.4l-4-2.1z">'),Ha=e.template('<svg><path d="m4 16 1-3.6 8.4-8.4a1.3 1.3 0 0 1 1.8 0l.8.8a1.3 1.3 0 0 1 0 1.8L7.6 15z"></path><path d="m12.6 4.8 2.6 2.6">'),ja=e.template("<button type=button>"),Xa=e.template("<canvas class=oc-sim-stream>"),Ya=e.template("<video class=oc-sim-stream autoplay muted playsinline>"),qa=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name></span><span class=oc-sim-picker-runtime></span><span class=oc-sim-picker-check>"),Ka=e.template('<button type=button class=oc-sim-zoom-fit aria-label="Zoom to fit">%'),Ga=e.template("<span class=oc-sim-device-meta>"),Za=e.template("<div class=oc-sim-picker-heading>Booted"),Ja=e.template("<div class=oc-sim-picker-heading>Available (will boot)"),Qa=e.template("<div class=oc-sim-picker-heading>Android — running"),er=e.template("<div class=oc-sim-picker-heading>Android — stopped"),tr=e.template("<div class=oc-sim-picker-empty>No simulators found. Create an AVD in Android Studio or a simulator in Xcode."),ir=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Detach simulator"),nr=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Shut down "),ar=e.template("<div class=oc-sim-picker><div class=oc-sim-picker-footer><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Add simulator…</span></button><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Refresh devices"),rr=e.template("<div class=oc-sim-menu-backdrop>"),or=e.template("<button type=button class=oc-sim-menu-item><span>Undo</span><span class=oc-sim-menu-shortcut>⌘Z"),sr=e.template("<button type=button class=oc-sim-menu-item><span>Redo</span><span class=oc-sim-menu-shortcut>⇧⌘Z"),Me=e.template("<div class=oc-sim-menu-divider>"),cr=e.template("<button type=button class=oc-sim-menu-item><span>Cut</span><span class=oc-sim-menu-shortcut>⌘X"),lr=e.template("<button type=button class=oc-sim-menu-item><span>Copy</span><span class=oc-sim-menu-shortcut>⌘C"),dr=e.template("<button type=button class=oc-sim-menu-item><span>Paste</span><span class=oc-sim-menu-shortcut>⌘V"),ur=e.template("<button type=button class=oc-sim-menu-item><span>Delete</span><span class=oc-sim-menu-shortcut>⌫"),mr=e.template("<button type=button class=oc-sim-menu-item><span>Select all</span><span class=oc-sim-menu-shortcut>⌘A"),Be=e.template("<span class=oc-sim-menu-check>✓"),hr=e.template("<button type=button class=oc-sim-menu-item><span>Use Mac clipboard when pasting"),pr=e.template("<button type=button class=oc-sim-menu-item><span>Get clipboard"),gr=e.template("<button type=button class=oc-sim-menu-item><span>Send clipboard"),fr=e.template("<button type=button class=oc-sim-menu-item><span>Save screenshot"),vr=e.template("<button type=button class=oc-sim-menu-item><span>Annotate screenshot"),xi=e.template("<button type=button class=oc-sim-menu-item><span>"),br=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Light</span></button><button type=button class=oc-sim-menu-item><span>Dark"),Sr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Appearance</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),xr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Show on-screen keyboard</span></button><button type=button class=oc-sim-menu-item><span>Use hardware keyboard"),wr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Keyboard</span><span class=oc-sim-menu-arrow>›"),yr=e.template("<button type=button class=oc-sim-menu-item><span>Add photos, videos, or files…"),$r=e.template("<button type=button class=oc-sim-menu-item><span>Slow animations"),kr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Live</span></button><button type=button class=oc-sim-menu-item><span>9:41</span></button><button type=button class=oc-sim-menu-item><span>9:41, full signal and battery"),_r=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Status bar</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),Cr=e.template("<button type=button class=oc-sim-menu-item><span>Home"),Ar=e.template("<button type=button class=oc-sim-menu-item><span>Back"),Er=e.template("<button type=button class=oc-sim-menu-item><span>Recents"),Dr=e.template("<button type=button class=oc-sim-menu-item><span>Restart"),Lr=e.template("<button type=button class=oc-sim-menu-item><span>Shut down"),Vr=e.template("<button type=button class=oc-sim-menu-item><span>Rename AVD…"),Tr=e.template("<button type=button class=oc-sim-menu-item><span>Wipe data…"),Mr=e.template("<button type=button class=oc-sim-menu-item><span>Delete AVD…"),zr=e.template("<button type=button class=oc-sim-menu-item><span>Launch emulator…"),Rr=e.template("<button type=button class=oc-sim-menu-item><span>Refresh devices"),Pr=e.template("<button type=button class=oc-sim-menu-item>Zoom in"),Ir=e.template("<button type=button class=oc-sim-menu-item>Zoom out"),Nr=e.template("<button type=button class=oc-sim-menu-item>Zoom to fit"),Or=e.template("<button type=button class=oc-sim-menu-item>Mini view"),Br=e.template("<button type=button class=oc-sim-menu-item>Pop out"),Ur=e.template("<button type=button class=oc-sim-menu-item>Simulator settings…"),Fr=e.template("<div class=oc-sim-menu-pop>"),Wr=e.template("<div class=oc-sim-notice><strong>AXe is needed for taps, typing, and live control.</strong><span>The screen still updates through simctl.</span><code>brew install cameroncooke/axe/axe</code><button type=button>Check again"),Hr=e.template("<div class=oc-sim-notice><strong>Android SDK or adb is missing.</strong><span></span><a href=https://developer.android.com/studio target=_blank rel=noreferrer>Open Android Studio setup"),jr=e.template('<div class=oc-sim-hardware><button type=button class="oc-sim-hardware-button oc-sim-volume-down"title="Volume down"aria-label="Volume down"></button><button type=button class="oc-sim-hardware-button oc-sim-volume-up"title="Volume up"aria-label="Volume up"></button><button type=button class="oc-sim-hardware-button oc-sim-power"title=Power aria-label=Power>'),Xr=e.template("<div class=oc-sim-screen-empty>"),Yr=e.template("<img class=oc-sim-shot>"),qr=e.template("<span class=oc-sim-ripple>"),Kr=e.template("<button type=button class=oc-sim-busy-cancel>Cancel"),Gr=e.template("<div class=oc-sim-busy><span class=oc-sim-spinner></span><span class=oc-sim-busy-text>"),Zr=e.template("<div class=oc-sim-bezel><div class=oc-sim-screen>"),Jr=e.template("<div class=oc-sim-error>"),Qr=e.template("<div class=oc-sim><div class=oc-sim-menurow><button type=button class=oc-sim-menu>Edit <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>Device <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>View <span class=oc-sim-menu-chevron>⌄</span></button><div class=oc-sim-zoom></div></div><div class=oc-sim-device-row><button type=button class=oc-sim-device><span class=oc-sim-device-text><span class=oc-sim-device-name></span></span><span class=oc-sim-chevron>⌄</span></button></div><div class=oc-sim-divider></div><div class=oc-sim-stage></div><div class=oc-sim-dockrow><div class=oc-sim-dock>"),eo=e.template("<button type=button class=oc-sim-menu-item><span>Lock"),to=e.template("<button type=button class=oc-sim-menu-item><span>Rotate device"),io=e.template("<button type=button class=oc-sim-menu-item><span>Rename…"),no=e.template("<button type=button class=oc-sim-menu-item><span>Erase…"),ao=e.template("<button type=button class=oc-sim-menu-item><span>Delete…"),ro=e.template("<button type=button class=oc-sim-menu-item><span>Add simulator…"),oo=e.template("<button type=button class=oc-sim-primary>Cancel"),so=e.template('<div class=oc-sim-empty><span class="oc-sim-spinner oc-sim-spinner-lg"></span><strong></strong><span>This can take a few seconds on the first boot.'),co=e.template("<span class=oc-sim-check>✓ Xcode and Simulator installed"),lo=e.template("<span class=oc-sim-check>✓ Android SDK and adb installed"),uo=e.template("<div class=oc-sim-empty><strong>Attach a simulator so OpenCode can see your app</strong><span>OpenCode will control this simulator and take screenshots of its entire screen.</span><span>Shut-down devices boot automatically.</span><button type=button class=oc-sim-primary>Attach simulator");const mo={width:402,height:874,scale:3,orientation:"portrait"};function ut(t){return!!t&&typeof t=="object"&&"busy"in t&&("axe"in t||"android"in t||"settings"in t)}function zt(t,a,n){return Math.min(n,Math.max(a,t))}function ho(t){const a={width:20,height:20,viewBox:"0 0 20 20",fill:"none",stroke:"currentColor","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"};switch(t.name){case"home":return(()=>{var n=Na();return e.spread(n,a,!0,!0),n})();case"back":return(()=>{var n=Oa();return e.spread(n,a,!0,!0),n})();case"recents":return(()=>{var n=Ba();return e.spread(n,a,!0,!0),n})();case"rotate":return(()=>{var n=Ua();return e.spread(n,a,!0,!0),n})();case"screenshot":return(()=>{var n=Fa();return e.spread(n,a,!0,!0),n})();case"record":return(()=>{var n=Wa();return e.spread(n,a,!0,!0),n})();case"annotate":return(()=>{var n=Ha();return e.spread(n,a,!0,!0),n})()}}function De(t){const a=xe.usePlugin();return e.createComponent(a.ui.Tooltip,{get value(){return t.label},get children(){var n=ja();return e.addEventListener(n,"click",t.onClick,!0),e.insert(n,e.createComponent(ho,{get name(){return t.glyph}})),e.effect(s=>{var l=`oc-sim-dockbtn ${t.class??""}`,u=t.label,S=t.pressed,g=t.disabled;return l!==s.e&&e.className(n,s.e=l),u!==s.t&&e.setAttribute(n,"aria-label",s.t=u),S!==s.a&&e.setAttribute(n,"aria-pressed",s.a=S),g!==s.o&&(n.disabled=s.o=g),s},{e:void 0,t:void 0,a:void 0,o:void 0}),n}})}function wi(t){const a=xe.usePlugin();return e.createComponent(a.ui.Tooltip,{get value(){return t.label},get children(){return e.createComponent(a.ui.IconButton,{get icon(){return t.icon},get label(){return t.label},get onClick(){return t.onClick},get disabled(){return t.disabled},get pressed(){return t.pressed},get variant(){return t.variant??"ghost-muted"},get size(){return t.size??"normal"},get class(){return t.class}})}})}function po(t){const[a,n]=o.createSignal(Ai()?"canvas":"video");let s,l;const[u,S]=o.createSignal(!1);return o.onMount(()=>{if(a()!=="canvas"||!s)return;const g=new Ei(s,{onLive:()=>t.onLive(!0),onError:()=>{t.onLive(!1),g.stop(),l===g&&(l=void 0),n("video")}});l=g,S(!0)}),o.createEffect(()=>{const g=t.url;!u()||a()!=="canvas"||!l||l.start(g)}),o.onCleanup(()=>{l?.stop(),l=void 0}),e.createComponent(o.Show,{get when(){return a()==="canvas"},get fallback(){return e.createComponent(o.Show,{get when(){return t.fallbackUrl},children:g=>(()=>{var $=Ya();return $.addEventListener("error",()=>t.onLive(!1)),$.addEventListener("loadeddata",P=>{t.onLive(!0),P.currentTarget.play().catch(()=>{})}),e.effect(P=>{var D=t.live?"true":"false",X=g();return D!==P.e&&e.setAttribute($,"data-live",P.e=D),X!==P.t&&e.setAttribute($,"src",P.t=X),P},{e:void 0,t:void 0}),$})()})},get children(){var g=Xa();return e.use($=>{s=$},g),e.effect(()=>e.setAttribute(g,"data-live",t.live?"true":"false")),g}})}function go(t){const a=xe.usePlugin(),n=()=>Nt(a.client.rpc(ht),t.sessionID??""),[s,l]=o.createSignal(),[u,S]=o.createSignal(),[g,$]=o.createSignal([]),[P,D]=o.createSignal(),[X,C]=o.createSignal(!1),[z,V]=o.createSignal(!1),[N,x]=o.createSignal(),[T,y]=o.createSignal({width:0,height:0}),[w,I]=o.createSignal(1),[k,Y]=o.createSignal(),[K,ee]=o.createSignal(),[ie,Fe]=o.createSignal(),[E,B]=o.createSignal(!1),[me,we]=o.createSignal(!1),[ye,be]=o.createSignal(!1),[Pe,U]=o.createSignal("ios"),[Q,ue]=o.createSignal(),[ae,ve]=o.createSignal(!1),[m,h]=o.createSignal(!1),[M,R]=o.createSignal(),[O,te]=o.createSignal(),[re,he]=o.createSignal(!1),[$e,v]=o.createSignal(),[H,pe]=o.createSignal(!1),[ke,oe]=o.createSignal(),[_e,Se]=o.createSignal(!1),[pt,Ie]=o.createSignal();let Ge,se=!1,Ne=!1,Oe=0,We,j,ce,Ze,Je,He,Le,Qe=0;const b=()=>s()?.attached,gt=()=>s()?.streamUrl,je=()=>s()?.display??mo,et=()=>{const c=je(),d=b()?.kind==="android"?c.scale:1;return Ca({width:c.width/d,height:c.height/d})},A=()=>!!(s()?.busy||X()),Ce=()=>b()?.kind==="android"||s()?.kind==="android"||!!s()?.android?.phase,Bt=()=>s()?.android?.video??"png",Ti=()=>{const c=s()?.android;return!!c&&(!c.adb||!c.emulator)},Mi=()=>!Ce()&&s()?.axe?.installed===!1,Ut=()=>P()??s()?.error,zi=()=>je().width/je().height,ft=()=>Ta(b()?.kind,b()?.name),tt=()=>s()?.recording===!0,vt=()=>s()?.settings.macClipboard??!0,Ri=()=>{const c=ie()?.appearance;return c==="light"?"Light":c==="dark"?"Dark":"…"},Pi=()=>{const c=ie()?.statusBar;return c==="live"?"Live":c==="9:41-full"||c==="9:41"?"9:41":"Custom"};let Ft,Wt=!1;o.createEffect(()=>{const c=bi(Bt());c!==Wt&&(Wt=c,we(!1),B(!1))}),o.createEffect(()=>{const c=b()?.id;_a(Ft,c)||(Ft=c,S(void 0),B(!1),we(!1)),gt()||(B(!1),we(!1))});function J(c){Y(void 0),ee(void 0),c()}async function Ht(){if(!(!b()||b().kind!=="ios"))try{Fe(await n().deviceOptions({}))}catch{}}function bt(c){ee(d=>d===c?void 0:c)}function it(c){ee(void 0),ne(async()=>(await c(),await Ht(),n().state({})),{frameDelay:200,after:()=>Y(void 0)})}function jt(c){it(()=>n().setAppearance({appearance:c}))}function St(c){it(()=>n().setStatusBar({mode:c}))}function Ii(){it(()=>n().setSlowAnimations({enabled:!ie()?.slowAnimations}))}function Xt(c){it(()=>n().setHardwareKeyboard({enabled:c}))}async function Ni(){const c=a.desktop;if(!c){D("Picking files needs the desktop app.");return}try{const d=await c.pick({multiple:!0,title:"Add photos, videos, or files"});if(d.length===0)return;it(async()=>{await n().addMedia({paths:[...d]}),a.toast.show({title:"Added to simulator",description:`${d.length} file${d.length===1?"":"s"}`})})}catch(d){D(de(d))}}function Xe(c,d){ne(async()=>(await n().keyCombo({modifiers:c,keycode:d}),n().state({})),{frameDelay:200,after:()=>Y(void 0)})}function Oi(){ne(async()=>(await n().paste({fromMac:vt()}),n().state({})),{frameDelay:200,after:()=>Y(void 0)})}function Bi(){ne(()=>n().setSettings({macClipboard:!vt()}))}function Yt(c){ne(async()=>{const d=await n().clipboard({action:c});return a.toast.show({title:c==="get"?"Copied from simulator":"Sent to simulator",description:c==="get"?d.text?d.text.slice(0,80):"The simulator clipboard is empty.":"The Mac clipboard is now on the simulator."}),n().state({})},{after:()=>Y(void 0)})}function xt(c){const d=Ma({menu:k(),pickerOpen:z()},c);Y(d.menu),ee(void 0),V(d.pickerOpen)}const qt=o.createMemo(()=>{const c=T();if(!c.width||!c.height)return(et()?480:320)*w();const d=Math.min(c.width-20,(c.height-20)*zi()-14,Aa(et()));return Math.max(170,d)*w()}),wt=o.createMemo(()=>Ea(qt(),et()));function at(c){I(d=>zt(d+c,.5,2))}function Kt(c){if(!b()){a.toast.show({title:"No simulator attached",description:"Attach a device before opening a preview."});return}a.dialogs.open(d=>e.createComponent(ba,{dialog:d,initialMode:c,get sessionID(){return t.sessionID??""}}))}async function ze(){try{const c=await n().state({});se||l(c)}catch(c){!se&&!s()&&D(de(c))}}async function ge(){try{const c=await n().devices({});se||$(c)}catch(c){se||D(de(c))}}async function rt(){if(!(se||Ne)&&!E()&&!(!b()||s()?.busy)&&!(typeof document<"u"&&document.hidden)){Ne=!0;try{const c=await n().screenshot({});se||(S(c),D(void 0))}catch(c){!se&&!E()&&D(de(c))}finally{Ne=!1}}}function yt(c=40){j&&clearTimeout(j),j=setTimeout(()=>{j=void 0,rt()},c)}async function ne(c,d={}){if(!X()){C(!0),D(void 0);try{const _=await c();ut(_)&&l(_),d.after?.(),yt(d.frameDelay)}catch(_){D(de(_))}finally{C(!1)}}}function Gt(c="ios",d){V(!1),ne(()=>n().attach({kind:c,id:d}),{frameDelay:350,after:()=>{ge()}})}function Zt(){ne(()=>n().detach({}),{after:()=>{S(void 0),ge()}})}function Ae(c){ne(()=>n().button({button:c}),{frameDelay:60})}let $t=!1;function Jt(){$t||($t=!0,n().setVideo({kind:"png"}).then(c=>{ut(c)&&l(c)}).catch(c=>D(de(c))).finally(()=>{$t=!1}))}function Qt(){n().cancelBoot({}).then(c=>{ut(c)&&l(c)}).catch(c=>D(de(c)))}function ei(){ne(()=>n().rotate({direction:"right"}),{frameDelay:250,after:()=>{ze()}})}function Ui(){ne(async()=>{await ze(),await ge(),await rt()},{frameDelay:300})}function ti(){!b()||A()||ne(()=>n().shutdown({}),{after:()=>{S(void 0),ge()}})}function Fi(){!b()||A()||ne(()=>n().restart({}),{after:()=>{S(void 0),ge(),ze()}})}function Ye(c){const d=b();d&&(V(!1),be(!1),Y(void 0),ee(void 0),v(void 0),he(!1),te({mode:c,deviceName:d.name,...d.udid?{udid:d.udid}:{},id:d.id}))}function Wi(){re()||(te(void 0),v(void 0))}function Hi(c){const d=O();if(!d||re())return;const _=d.udid??b()?.udid;he(!0),v(void 0),(()=>{switch(d.mode){case"rename":return n().rename({..._?{udid:_}:{},name:c??d.deviceName});case"rename_avd":return n().renameAvd({id:d.id,name:c??d.deviceName});case"erase":return n().erase({..._?{udid:_}:{}});case"delete":return n().deleteDevice({..._?{udid:_}:{}});case"wipe_avd":return n().wipeAvd({id:d.id});case"delete_avd":return n().deleteAvd({name:d.id})}})().then(async Ee=>{ut(Ee)&&l(Ee),te(void 0),he(!1),S(void 0),a.toast.show({title:{rename:"Simulator renamed",rename_avd:"Android emulator renamed",erase:"Simulator erased",delete:"Simulator deleted",wipe_avd:"Android emulator wiped",delete_avd:"Android emulator deleted"}[d.mode],description:d.deviceName}),await ge(),await ze()}).catch(Ee=>{v(de(Ee)),he(!1)})}function kt(){!b()||A()||ne(async()=>{const c=await n().saveScreenshot({open:!1});a.toast.show({title:"Screenshot saved",description:c.path})})}function _t(){!b()||A()||ne(async()=>{const c=await n().screenshot({});S(c),oe(c.png),Ie(void 0),Se(!1),pe(!0)})}function ji(){_e()||(pe(!1),oe(void 0),Ie(void 0))}function Xi(c){_e()||(Se(!0),Ie(void 0),n().saveScreenshot({open:!1,png:c}).then(d=>{pe(!1),Se(!1),oe(void 0),a.toast.show({title:"Screenshot saved",description:d.path})}).catch(d=>{Ie(de(d)),Se(!1)}))}function ii(){if(!(!b()||A())){if(tt()){ne(async()=>{const c=await n().stopRecording({});a.toast.show({title:"Recording saved",description:c.path}),await ze()});return}ne(()=>n().startRecording({}))}}function Yi(){V(!1),ne(async()=>{await n().addSimulator({}),a.toast.show({title:"Simulator app opened",description:"Use File > New Simulator to add a device."})})}async function ni(c=Pe()){const d=++Oe;ve(!0),R(void 0);try{const _=await n().deviceCreationOptions({platform:c});if(se||d!==Oe)return;ue(le=>bn(le,c,_))}catch(_){!se&&d===Oe&&R(de(_))}finally{!se&&d===Oe&&ve(!1)}}function ai(){V(!1),Y(void 0),te(void 0);const c=Ce()?"android":"ios";U(c),ue(void 0),R(void 0),be(!0),ni(c)}function qi(c){h(!0),D(void 0),R(void 0),n().createDevice(c).then(async()=>{be(!1),h(!1),a.toast.show({title:c.platform==="ios"?"Simulator created":"Emulator created",description:`Booting and attaching ${c.name}…`}),await ge(),await ze()}).catch(d=>{R(de(d)),ge()}).finally(()=>h(!1))}function ot(c){const _=c.currentTarget.getBoundingClientRect();return{x:zt((c.clientX-_.left)/_.width,0,1),y:zt((c.clientY-_.top)/_.height,0,1)}}function ri(c){x({x:c.x*100,y:c.y*100,id:Date.now()}),ce&&clearTimeout(ce),ce=setTimeout(()=>x(void 0),520)}function oi(c){ri(c),ne(()=>n().tap({x:c.x,y:c.y,unit:"percent"}),{frameDelay:40})}function Ct(c,d){(c==="down"?n().touchDown({x:d.x,y:d.y,unit:"percent"}):c==="move"?n().touchMove({x:d.x,y:d.y,unit:"percent"}):n().touchUp({x:d.x,y:d.y,unit:"percent"})).catch(le=>D(de(le)))}function Ki(c,d,_){ne(()=>n().swipe({startX:c.startX,startY:c.startY,endX:d,endY:_,unit:"percent",duration:.25}),{frameDelay:60})}function Gi(c){if(A()||!b()||c.button>0)return;const d=c.currentTarget;try{d.setPointerCapture(c.pointerId)}catch{}const _=ot(c),le=s()?.liveTouch===!0;Le={startX:_.x,startY:_.y,x:_.x,y:_.y,moved:!1,live:le,sentX:_.x,sentY:_.y},ri(_),le&&Ct("down",_)}function Zi(c){const d=Le;if(!d)return;const _=ot(c);d.x=_.x,d.y=_.y,Math.hypot(_.x-d.startX,_.y-d.startY)>=.006&&(d.moved=!0),d.live&&(_.x===d.sentX&&_.y===d.sentY||(d.sentX=_.x,d.sentY=_.y,Ct("move",_)))}function Ji(c){const d=Le;if(Le=void 0,!d)return;const _=ot(c),le=Math.hypot(_.x-d.startX,_.y-d.startY)>=.014;if(Qe=Date.now()+400,d.live){Ct("up",_),yt(30);return}if(le){Ki(d,_.x,_.y);return}oi(_)}function Qi(c){Date.now()<Qe||A()||!b()||oi(ot(c))}function en(){const c=Le;Le=void 0,c?.live&&(n().touchUp({}).catch(d=>D(de(d))),yt(30))}o.createEffect(()=>{k()==="device"&&b()?.kind==="ios"?Ht():ee(void 0)}),o.onMount(()=>{(async()=>(await ze(),await ge(),await rt()))(),We=setInterval(()=>{rt()},120),Ze=n().events.on("changed",c=>{!se&&c.data.sessionID===(t.sessionID??"")&&l(c.data.state)}),Je=n().events.on("activity",c=>{!se&&c.data.sessionID===(t.sessionID??"")&&c.data.active&&ze()}),He=new ResizeObserver(c=>{const d=c[0]?.contentRect;d&&y({width:d.width,height:d.height})}),Ge&&He.observe(Ge)}),o.onCleanup(()=>{se=!0,We&&clearInterval(We),j&&clearTimeout(j),ce&&clearTimeout(ce),Ze?.(),Je?.(),He?.disconnect()});const st=()=>Si(g(),"ios"),ct=()=>Si(g(),"android"),lt=c=>{const d=c.id===b()?.id;return(()=>{var _=qa(),le=_.firstChild,Ee=le.nextSibling,nt=Ee.nextSibling;return _.$$click=()=>Gt(c.kind,c.id),e.setAttribute(_,"data-current",d?"true":"false"),e.insert(le,()=>c.name),e.insert(Ee,()=>c.runtime),e.insert(nt,d?"✓":""),_})()};return(()=>{var c=Qr(),d=c.firstChild,_=d.firstChild,le=_.nextSibling,Ee=le.nextSibling,nt=Ee.nextSibling,At=d.nextSibling,Et=At.firstChild,si=Et.firstChild,tn=si.firstChild,nn=At.nextSibling,Ve=nn.nextSibling,ci=Ve.nextSibling,an=ci.firstChild;return _.$$click=()=>xt("edit"),le.$$click=()=>xt("device"),Ee.$$click=()=>xt("view"),e.insert(nt,e.createComponent(wi,{icon:"outline-magnifier-minus",label:"Zoom out",get disabled(){return w()<=.5},onClick:()=>at(-.15)}),null),e.insert(nt,e.createComponent(a.ui.Tooltip,{value:"Zoom to fit",get children(){var p=Ka(),r=p.firstChild;return p.$$click=()=>I(1),e.insert(p,()=>Math.round(w()*100),r),p}}),null),e.insert(nt,e.createComponent(wi,{icon:"outline-magnifier-plus",label:"Zoom in",get disabled(){return w()>=2},onClick:()=>at(.15)}),null),Et.$$click=()=>{const p=!z(),r=za({menu:k(),pickerOpen:z()});Y(r.menu),V(r.pickerOpen),p&&ge()},e.insert(tn,()=>b()?.name??"Choose simulator"),e.insert(si,e.createComponent(o.Show,{get when(){return b()},get children(){var p=Ga();return e.insert(p,(()=>{var r=e.memo(()=>b().kind==="android");return()=>r()?e.memo(()=>!!(b().runtime&&b().runtime!=="Android"))()?`Android · ${b().runtime}`:"Android":b().runtime})()),p}}),null),e.insert(At,e.createComponent(o.Show,{get when(){return z()},get children(){var p=ar(),r=p.firstChild,f=r.firstChild,L=f.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return st().booted.length>0},get children(){return[Za(),e.createComponent(o.For,{get each(){return st().booted},children:lt})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return st().available.length>0},get children(){return[Ja(),e.createComponent(o.For,{get each(){return st().available},children:lt})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().booted.length>0},get children(){return[Qa(),e.createComponent(o.For,{get each(){return ct().booted},children:lt})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().available.length>0},get children(){return[er(),e.createComponent(o.For,{get each(){return ct().available},children:lt})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return g().length===0},get children(){return tr()}}),r),f.$$click=ai,e.insert(r,e.createComponent(o.Show,{get when(){return b()},get children(){return[(()=>{var F=ir();return F.$$click=()=>{V(!1),Zt()},F})(),(()=>{var F=nr(),q=F.firstChild;return q.firstChild,F.$$click=()=>{V(!1),ti()},e.insert(q,()=>b().name,null),F})()]}}),L),L.$$click=()=>{ge()},p}}),null),e.insert(c,e.createComponent(o.Show,{get when(){return k()},get children(){return[(()=>{var p=rr();return p.$$click=()=>Y(void 0),p})(),(()=>{var p=Fr();return e.insert(p,e.createComponent(o.Show,{get when(){return k()==="edit"},get children(){return[e.createComponent(o.Show,{get when(){return e.memo(()=>!!b())()&&!Ce()},get children(){return[(()=>{var r=or();return r.$$click=()=>Xe([227],29),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=sr();return r.$$click=()=>Xe([227,225],29),e.effect(()=>r.disabled=!b()||A()),r})(),Me(),(()=>{var r=cr();return r.$$click=()=>Xe([227],27),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=lr();return r.$$click=()=>Xe([227],6),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=dr();return r.$$click=Oi,e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=ur();return r.$$click=()=>Xe([],42),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=mr();return r.$$click=()=>Xe([227],4),e.effect(()=>r.disabled=!b()||A()),r})(),Me(),(()=>{var r=hr();return r.firstChild,r.$$click=Bi,e.insert(r,e.createComponent(o.Show,{get when(){return vt()},get children(){return Be()}}),null),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=pr();return r.$$click=()=>Yt("get"),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=gr();return r.$$click=()=>Yt("send"),e.effect(()=>r.disabled=!b()||A()),r})(),Me()]}}),(()=>{var r=fr();return r.$$click=()=>J(()=>kt()),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=vr();return r.$$click=()=>J(()=>_t()),e.effect(()=>r.disabled=!b()||A()),r})(),e.createComponent(o.Show,{get when(){return!Ce()},get children(){var r=xi(),f=r.firstChild;return r.$$click=()=>J(ii),e.insert(f,()=>tt()?"Stop recording":"Record video"),e.effect(()=>r.disabled=!b()||A()),r}})]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return k()==="device"},get children(){return[(()=>{var r=xi(),f=r.firstChild;return r.$$click=()=>J(()=>{b()?Zt():(ge(),V(!0))}),e.insert(f,()=>b()?"Detach simulator":"Attach simulator"),e.effect(()=>r.disabled=A()),r})(),e.createComponent(o.Show,{get when(){return e.memo(()=>!!b())()&&!Ce()},get children(){return[(()=>{var r=Sr(),f=r.firstChild,L=f.firstChild,F=L.nextSibling;return f.$$click=()=>bt("appearance"),e.insert(F,Ri),e.insert(r,e.createComponent(o.Show,{get when(){return K()==="appearance"},get children(){var q=br(),Z=q.firstChild;Z.firstChild;var fe=Z.nextSibling;return fe.firstChild,Z.$$click=()=>jt("light"),e.insert(Z,e.createComponent(o.Show,{get when(){return ie()?.appearance==="light"},get children(){return Be()}}),null),fe.$$click=()=>jt("dark"),e.insert(fe,e.createComponent(o.Show,{get when(){return ie()?.appearance==="dark"},get children(){return Be()}}),null),q}}),null),e.effect(()=>f.disabled=A()),r})(),(()=>{var r=wr(),f=r.firstChild;return f.$$click=()=>bt("keyboard"),e.insert(r,e.createComponent(o.Show,{get when(){return K()==="keyboard"},get children(){var L=xr(),F=L.firstChild,q=F.nextSibling;return F.$$click=()=>Xt(!1),q.$$click=()=>Xt(!0),L}}),null),e.effect(()=>f.disabled=A()),r})(),(()=>{var r=yr();return r.$$click=()=>{Ni()},e.effect(()=>r.disabled=A()),r})(),Me(),(()=>{var r=$r();return r.firstChild,r.$$click=Ii,e.insert(r,e.createComponent(o.Show,{get when(){return ie()?.slowAnimations},get children(){return Be()}}),null),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=_r(),f=r.firstChild,L=f.firstChild,F=L.nextSibling;return f.$$click=()=>bt("status"),e.insert(F,Pi),e.insert(r,e.createComponent(o.Show,{get when(){return K()==="status"},get children(){var q=kr(),Z=q.firstChild;Z.firstChild;var fe=Z.nextSibling;fe.firstChild;var qe=fe.nextSibling;return qe.firstChild,Z.$$click=()=>St("live"),e.insert(Z,e.createComponent(o.Show,{get when(){return ie()?.statusBar==="live"},get children(){return Be()}}),null),fe.$$click=()=>St("9:41"),e.insert(fe,e.createComponent(o.Show,{get when(){return ie()?.statusBar==="9:41"},get children(){return Be()}}),null),qe.$$click=()=>St("9:41-full"),e.insert(qe,e.createComponent(o.Show,{get when(){return ie()?.statusBar==="9:41-full"},get children(){return Be()}}),null),q}}),null),e.effect(()=>f.disabled=A()),r})(),Me()]}}),e.createComponent(o.Show,{get when(){return b()},get children(){return[(()=>{var r=Cr();return r.$$click=()=>J(()=>Ae("home")),e.effect(()=>r.disabled=A()),r})(),e.createComponent(o.Show,{get when(){return Ce()},get fallback(){return[(()=>{var r=eo();return r.$$click=()=>J(()=>Ae("lock")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=to();return r.$$click=()=>J(ei),e.effect(()=>r.disabled=!ft()||A()),r})()]},get children(){return[(()=>{var r=Ar();return r.$$click=()=>J(()=>Ae("back")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Er();return r.$$click=()=>J(()=>Ae("recents")),e.effect(()=>r.disabled=A()),r})()]}}),(()=>{var r=Dr();return r.$$click=()=>J(Fi),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Lr();return r.$$click=()=>J(ti),e.effect(()=>r.disabled=A()),r})(),Me(),e.createComponent(o.Show,{get when(){return Ce()},get fallback(){return[(()=>{var r=io();return r.$$click=()=>J(()=>Ye("rename")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=no();return r.$$click=()=>J(()=>Ye("erase")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=ao();return r.$$click=()=>J(()=>Ye("delete")),e.effect(()=>r.disabled=A()),r})()]},get children(){return[(()=>{var r=Vr();return r.$$click=()=>J(()=>Ye("rename_avd")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Tr();return r.$$click=()=>J(()=>Ye("wipe_avd")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Mr();return r.$$click=()=>J(()=>Ye("delete_avd")),e.effect(()=>r.disabled=A()),r})()]}}),Me()]}}),e.createComponent(o.Show,{get when(){return Ce()},get fallback(){return(()=>{var r=ro();return r.$$click=()=>J(ai),r})()},get children(){var r=zr();return r.$$click=()=>J(()=>{ge(),V(!0)}),r}}),(()=>{var r=Rr();return r.$$click=()=>J(Ui),e.effect(()=>r.disabled=A()),r})()]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return k()==="view"},get children(){return[(()=>{var r=Pr();return r.$$click=()=>J(()=>at(.15)),e.effect(()=>r.disabled=w()>=2),r})(),(()=>{var r=Ir();return r.$$click=()=>J(()=>at(-.15)),e.effect(()=>r.disabled=w()<=.5),r})(),(()=>{var r=Nr();return r.$$click=()=>J(()=>I(1)),r})(),Me(),(()=>{var r=Or();return r.$$click=()=>J(()=>Kt("mini")),e.effect(()=>r.disabled=!b()),r})(),(()=>{var r=Br();return r.$$click=()=>J(()=>Kt("popout")),e.effect(()=>r.disabled=!b()),r})(),Me(),(()=>{var r=Ur();return r.$$click=()=>J(()=>a.layout.settings("ios-simulator")),r})()]}}),null),e.effect(r=>e.setStyleProperty(p,"left",k()==="device"?"36px":k()==="view"?"84px":"0px")),p})()]}}),Ve),e.insert(c,e.createComponent(o.Show,{get when(){return Mi()},get children(){var p=Wr(),r=p.firstChild,f=r.nextSibling,L=f.nextSibling,F=L.nextSibling;return F.$$click=()=>Gt("ios"),p}}),Ve),e.insert(c,e.createComponent(o.Show,{get when(){return Ti()},get children(){var p=Hr(),r=p.firstChild,f=r.nextSibling;return e.insert(f,()=>s()?.android?.error??"Install Android Studio and the Android SDK to use emulators."),p}}),Ve),e.use(p=>{Ge=p},Ve),e.insert(Ve,e.createComponent(o.Show,{get when(){return b()},get fallback(){return e.createComponent(o.Show,{get when(){return A()},get fallback(){return(()=>{var p=uo(),r=p.firstChild,f=r.nextSibling,L=f.nextSibling,F=L.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return s()?.axe?.installed},get children(){return co()}}),F),e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!s()?.android?.adb)()&&s()?.android?.emulator},get children(){return lo()}}),F),F.$$click=()=>{ge(),V(!0)},e.effect(()=>F.disabled=A()),p})()},get children(){var p=so(),r=p.firstChild,f=r.nextSibling;return f.nextSibling,e.insert(f,(()=>{var L=e.memo(()=>!!s()?.android?.phase);return()=>L()?"Booting the Android emulator…":s()?.action==="attach"||s()?.action==="boot"?"Booting the simulator…":"Working…"})()),e.insert(p,e.createComponent(o.Show,{get when(){return s()?.android?.phase},get children(){var L=oo();return L.$$click=Qt,L}}),null),p}})},get children(){var p=Zr(),r=p.firstChild;return e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!b())()&&!Ce()},get children(){var f=jr(),L=f.firstChild,F=L.nextSibling,q=F.nextSibling;return L.$$click=()=>Ae("volume-down"),F.$$click=()=>Ae("volume-up"),q.$$click=()=>Ae("lock"),e.effect(Z=>{var fe=je().orientation,qe=et()?"tablet":"phone",li=A(),di=A(),ui=A();return fe!==Z.e&&e.setAttribute(f,"data-orientation",Z.e=fe),qe!==Z.t&&e.setAttribute(f,"data-kind",Z.t=qe),li!==Z.a&&(L.disabled=Z.a=li),di!==Z.o&&(F.disabled=Z.o=di),ui!==Z.i&&(q.disabled=Z.i=ui),Z},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),f}}),r),r.$$contextmenu=f=>f.preventDefault(),r.$$click=Qi,r.addEventListener("pointercancel",en),r.$$pointerup=Ji,r.$$pointermove=Zi,r.$$pointerdown=Gi,e.insert(r,e.createComponent(o.Show,{get when(){return Da({hasFrame:!!u(),live:E(),painted:me()})},get children(){var f=Xr();return e.insert(f,e.createComponent(o.Show,{get when(){return X()||s()?.busy},fallback:"Waiting for the screen…",children:"Working…"})),f}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return u()},get children(){var f=Yr();return f.addEventListener("dragstart",L=>L.preventDefault()),e.setAttribute(f,"draggable",!1),e.effect(L=>{var F=`data:image/png;base64,${u().png}`,q=`${b()?.name??"iOS Simulator"} screen`;return F!==L.e&&e.setAttribute(f,"src",L.e=F),q!==L.t&&e.setAttribute(f,"alt",L.t=q),L},{e:void 0,t:void 0}),f}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return b()?.id},keyed:!0,get children(){return e.createComponent(o.Show,{get when(){return Ce()},get fallback(){return e.createComponent(o.Show,{get when(){return gt()},children:f=>e.createComponent(po,{get url(){return f()},get fallbackUrl(){return s()?.streamFallbackUrl},get live(){return E()},onLive:L=>B(L)})})},get children(){return e.createComponent(o.Show,{get when(){return gt()},children:f=>e.createComponent(o.Show,{get when(){return bi(Bt())},get fallback(){return e.createComponent(dn,{get url(){return f()},get live(){return E()},onLive:L=>B(L),onPainted:()=>we(!0)})},get children(){return e.createComponent(Pa,{get url(){return f()},get live(){return E()},onLive:L=>B(L),onPainted:()=>we(!0),onUnavailable:Jt,onFailed:Jt})}})})}})}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return N()},get children(){var f=qr();return e.effect(L=>{var F=`${N().x}%`,q=`${N().y}%`;return F!==L.e&&e.setStyleProperty(f,"left",L.e=F),q!==L.t&&e.setStyleProperty(f,"top",L.t=q),L},{e:void 0,t:void 0}),f}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return A()},get children(){var f=Gr(),L=f.firstChild,F=L.nextSibling;return f.$$click=q=>q.stopPropagation(),e.insert(F,(()=>{var q=e.memo(()=>s()?.actor==="agent");return()=>q()?"Agent is using this device":e.memo(()=>s()?.action==="boot")()?"Booting the device…":e.memo(()=>s()?.action==="create")()?"Creating the device…":s()?.action??"Working…"})()),e.insert(f,e.createComponent(o.Show,{get when(){return s()?.android?.phase},get children(){var q=Kr();return q.$$click=Z=>{Z.stopPropagation(),Qt()},q}}),null),f}}),null),e.effect(f=>{var L=et()?"tablet":"phone",F=`width: ${qt()}px; padding: ${wt().padding}px; border-radius: ${wt().bezelRadius}px`,q=`aspect-ratio: ${je().width} / ${je().height}; border-radius: ${wt().screenRadius}px`,Z=A()?"true":"false";return L!==f.e&&e.setAttribute(p,"data-kind",f.e=L),f.t=e.style(p,F,f.t),f.a=e.style(r,q,f.a),Z!==f.o&&e.setAttribute(r,"data-busy",f.o=Z),f},{e:void 0,t:void 0,a:void 0,o:void 0}),p}})),e.insert(c,e.createComponent(o.Show,{get when(){return Ut()},get children(){var p=Jr();return e.insert(p,Ut),p}}),ci),e.insert(an,e.createComponent(o.Show,{get when(){return Ce()},get fallback(){return[e.createComponent(De,{glyph:"home",label:"Home",get disabled(){return!b()||A()},onClick:()=>Ae("home")}),e.createComponent(De,{glyph:"rotate",get label(){return ft()?"Rotate the device":"Rotation needs an Android emulator, iPhone Duo, or physical device"},get disabled(){return!ft()||A()},onClick:ei}),e.createComponent(De,{glyph:"screenshot",label:"Screenshot",get disabled(){return!b()||A()},onClick:()=>kt()}),e.createComponent(De,{glyph:"record",get label(){return tt()?"Stop recording":"Record video"},get pressed(){return tt()},get class(){return tt()?"oc-sim-recording":void 0},get disabled(){return!b()||A()},onClick:ii}),e.createComponent(De,{glyph:"annotate",label:"Annotate",get disabled(){return!b()||A()},onClick:()=>_t()})]},get children(){return[e.createComponent(De,{glyph:"home",label:"Home",get disabled(){return!b()||A()},onClick:()=>Ae("home")}),e.createComponent(De,{glyph:"back",label:"Back",get disabled(){return!b()||A()},onClick:()=>Ae("back")}),e.createComponent(De,{glyph:"recents",label:"Recents",get disabled(){return!b()||A()},onClick:()=>Ae("recents")}),e.createComponent(De,{glyph:"screenshot",label:"Screenshot",get disabled(){return!b()||A()},onClick:()=>kt()}),e.createComponent(De,{glyph:"annotate",label:"Annotate",get disabled(){return!b()||A()},onClick:()=>_t()})]}})),e.insert(c,e.createComponent(En,{get open(){return ye()},get platform(){return Pe()},get choices(){return Q()},get existingNames(){return g().map(p=>p.name)},get loading(){return ae()},get submitting(){return m()},get error(){return M()},onClose:()=>{be(!1),R(void 0)},onPlatformChange:p=>{U(p),R(void 0),ni(p)},onCreate:qi,onOpenSimulatorApp:()=>{be(!1),Yi()}}),null),e.insert(c,e.createComponent(Pn,{get open(){return O()!==void 0},get mode(){return O()?.mode??"rename"},get deviceName(){return O()?.deviceName??""},get submitting(){return re()},get error(){return $e()},onClose:Wi,onSubmit:Hi}),null),e.insert(c,e.createComponent(Kn,{get open(){return H()},get png(){return ke()},get deviceName(){return b()?.name??"Simulator"},get saving(){return _e()},get error(){return pt()},onClose:ji,onSave:Xi}),null),e.effect(p=>{var r=k()==="edit"?"true":"false",f=k()==="device"?"true":"false",L=k()==="view"?"true":"false",F=z(),q=w()>1?"auto":"hidden",Z=w()>1?"flex-start":"center",fe=w()>1?"flex-start":"center";return r!==p.e&&e.setAttribute(_,"data-open",p.e=r),f!==p.t&&e.setAttribute(le,"data-open",p.t=f),L!==p.a&&e.setAttribute(Ee,"data-open",p.a=L),F!==p.o&&e.setAttribute(Et,"aria-expanded",p.o=F),q!==p.i&&e.setStyleProperty(Ve,"overflow",p.i=q),Z!==p.n&&e.setStyleProperty(Ve,"align-items",p.n=Z),fe!==p.s&&e.setStyleProperty(Ve,"justify-content",p.s=fe),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),c})()}e.delegateEvents(["click","pointerdown","pointermove","pointerup","contextmenu"]);const mt={scale:.5,bitrate:4e6,androidWidth:540,macClipboard:!0},fo=.25,vo=1,bo=2e6,So=12e6,xo=360,wo=1080,Li=[.25,.35,.5,.75,1],Vi=[2e6,4e6,6e6,8e6,12e6],yo=[360,540,720,1080];function Ot(t,a,n,s){const l=new Set(t);return Number.isFinite(a)&&a>=n&&a<=s&&l.add(a),[...l].sort((u,S)=>u-S)}function $o(t){return Ot(Li,t,fo,vo)}function ko(t){return Ot(Vi,t,bo,So)}function _o(t){return Ot(yo,t,xo,wo)}var Co=e.template("<div class=oc-sim-settings-retry>"),Ao=e.template("<div><div class=oc-sim-settings-note>Changing a value restarts the iOS stream."),yi=e.template("<div class=oc-sim-settings-error>"),Eo=e.template("<div><div class=oc-sim-settings-note>Android mirrors scrcpy H.264 first, then screenrecord H.264, then PNG. Lower widths and bitrates are smoother; higher values are sharper.");const Do="settings";function Lo(){const t=xe.usePlugin(),a=()=>Nt(t.client.rpc(ht),Do),[n,s]=o.createSignal(mt),[l,u]=o.createSignal(!1),[S,g]=o.createSignal(!0),[$,P]=o.createSignal(!1),[D,X]=o.createSignal();let C=0;const z=o.createMemo(()=>$o(n().scale).map(y=>({value:String(y),label:`${Math.round(y*100)}%${Li.some(w=>w===y)?"":" (custom)"}`}))),V=o.createMemo(()=>ko(n().bitrate).map(y=>({value:String(y),label:`${y/1e6} Mbps${Vi.some(w=>w===y)?"":" (custom)"}`}))),N=o.createMemo(()=>_o(n().androidWidth).map(y=>({value:String(y),label:`${y}px`})));async function x(){const y=++C;g(!0);try{const w=await a().state({});if(y!==C)return;s(w.settings),P(!0),X(void 0)}catch(w){if(y!==C)return;P(!1),X(de(w))}finally{y===C&&g(!1)}}async function T(y){if(!$()||l())return;const w=n();s({...n(),...y}),u(!0),X(void 0);try{const I=await a().setSettings(y);s(I.settings),X(I.error)}catch(I){s(w),X(de(I))}finally{u(!1)}}return o.onMount(()=>{x();const y=a().events.on("changed",w=>{s(w.data.state.settings)});o.onCleanup(y)}),e.createComponent(t.ui.SettingsLayout,{title:"Simulator",description:"Live screen quality for the iOS and Android simulator pane.",get children(){return[e.createComponent(t.ui.SettingsSection,{title:"iOS streaming",get footer(){return(()=>{var y=Ao();return y.firstChild,e.insert(y,e.createComponent(o.Show,{get when(){return D()},children:w=>(()=>{var I=yi();return e.insert(I,w),I})()}),null),e.insert(y,e.createComponent(o.Show,{get when(){return e.memo(()=>!$())()&&D()},get children(){var w=Co();return e.insert(w,e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get busy(){return S()},get disabled(){return S()},onClick:()=>{x()},children:"Retry"})),w}}),null),y})()},get children(){return[e.createComponent(t.ui.SettingsRow,{id:"stream-resolution",title:"Resolution",description:"Higher values are sharper but use more bandwidth and GPU.",get children(){return e.createComponent(t.ui.Select,{label:"Resolution",get options(){return z()},get value(){return String(n().scale)},onChange:y=>{T({scale:Number(y)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"stream-bitrate",title:"Bitrate",description:"Higher values preserve detail in motion; lower values use less bandwidth.",get children(){return e.createComponent(t.ui.Select,{label:"Bitrate",get options(){return V()},get value(){return String(n().bitrate)},onChange:y=>{T({bitrate:Number(y)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"stream-reset",title:"Reset iOS defaults",description:"Return to 50% resolution and 4 Mbps.",get children(){return e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get disabled(){return!$()||l()},onClick:()=>{T({scale:mt.scale,bitrate:mt.bitrate})},children:"Reset"})}})]}}),e.createComponent(t.ui.SettingsSection,{title:"Android streaming",get footer(){return(()=>{var y=Eo();return y.firstChild,e.insert(y,e.createComponent(o.Show,{get when(){return D()},children:w=>(()=>{var I=yi();return e.insert(I,w),I})()}),null),y})()},get children(){return[e.createComponent(t.ui.SettingsRow,{id:"android-width",title:"Mirror width",description:"Width of the H.264/PNG mirror. Height follows the emulator display.",get children(){return e.createComponent(t.ui.Select,{label:"Android mirror width",get options(){return N()},get value(){return String(n().androidWidth)},onChange:y=>{T({androidWidth:Number(y)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"android-bitrate",title:"Video bitrate",description:"Bandwidth for scrcpy and screenrecord. Shared with the iOS stream.",get children(){return e.createComponent(t.ui.Select,{label:"Android video bitrate",get options(){return V()},get value(){return String(n().bitrate)},onChange:y=>{T({bitrate:Number(y)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"android-reset",title:"Reset Android defaults",description:"Return to a 540px wide mirror.",get children(){return e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get disabled(){return!$()||l()},onClick:()=>{T({androidWidth:mt.androidWidth})},children:"Reset"})}})]}})]}})}const Vo=`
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

.oc-sim-preview {
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: 240px;
  max-width: calc(100vw - 32px);
}

.oc-sim-preview[data-mode="popout"] {
  width: 520px;
}

.oc-sim-preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.oc-sim-preview-title {
  font-size: 13px;
  font-weight: 600;
}

.oc-sim-preview-device {
  margin-left: 8px;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
}

.oc-sim-preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 120px;
  max-height: 340px;
  padding: 6px;
  border-radius: 8px;
  background: #000;
  overflow: hidden;
}

.oc-sim-preview[data-mode="popout"] .oc-sim-preview-stage {
  max-height: 70vh;
}

.oc-sim-preview-stage img {
  display: block;
  max-width: 100%;
  max-height: 328px;
  object-fit: contain;
}

.oc-sim-preview[data-mode="popout"] .oc-sim-preview-stage img {
  max-height: calc(70vh - 12px);
}

.oc-sim-preview-note {
  padding: 24px 8px;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
}

.oc-sim-preview-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.oc-sim-preview-size {
  margin-right: auto;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 10px;
}

.oc-sim-editor-backdrop {
  position: absolute;
  inset: 0;
  z-index: 40;
  border-radius: 8px;
  background: rgba(0, 0, 0, .58);
}

.oc-sim-editor {
  position: absolute;
  z-index: 41;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: min(920px, calc(100% - 20px));
  max-height: calc(100% - 20px);
  overflow: auto;
  box-sizing: border-box;
  padding: 13px;
  border-radius: 12px;
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  background: var(--v2-background-bg-layer-01, #191919);
  box-shadow: var(--v2-elevation-overlay, 0 18px 44px rgba(0, 0, 0, .44));
  color: var(--v2-text-text-base, #ededed);
}

.oc-sim-editor:focus {
  outline: none;
}

.oc-sim-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.oc-sim-editor-title {
  font-size: 13px;
  font-weight: 600;
}

.oc-sim-editor-device {
  margin-left: 8px;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
}

.oc-sim-editor-tools {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.oc-sim-editor-tool {
  border: 1px solid var(--v2-border-border-muted, rgba(127, 127, 127, .24));
  border-radius: 7px;
  background: transparent;
  padding: 4px 8px;
  color: inherit;
  font: inherit;
  font-size: 11px;
}

.oc-sim-editor-tool:hover:not(:disabled) {
  background: var(--v2-background-bg-layer-02, rgba(127, 127, 127, .14));
}

.oc-sim-editor-tool[data-active="true"] {
  border-color: transparent;
  background: var(--v2-text-text-accent, #4a9eff);
  color: #fff;
}

.oc-sim-editor-tool:disabled {
  opacity: .45;
}

.oc-sim-editor-swatches {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: 3px;
}

.oc-sim-editor-swatch {
  width: 16px;
  height: 16px;
  padding: 0;
  border-radius: 50%;
  border: 2px solid transparent;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .35);
}

.oc-sim-editor-swatch[data-active="true"] {
  border-color: var(--v2-text-text-base, #ededed);
}

.oc-sim-editor-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 120px;
  max-height: 58vh;
  overflow: hidden;
  padding: 7px;
  border-radius: 8px;
  background: rgba(0, 0, 0, .24);
}

.oc-sim-editor-canvas {
  display: block;
  max-width: 100%;
  max-height: 56vh;
  width: auto;
  height: auto;
  border-radius: 3px;
  cursor: crosshair;
  touch-action: none;
}

.oc-sim-editor-loading {
  position: absolute;
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
}

.oc-sim-editor-foot {
  display: flex;
  align-items: center;
  gap: 10px;
}

.oc-sim-editor-size,
.oc-sim-editor-copied {
  color: var(--v2-text-text-muted, #a3a3a3);
  font-size: 11px;
}

.oc-sim-editor-copied {
  color: #34c759;
}

.oc-sim-editor-actions {
  margin-left: auto;
  display: flex;
  gap: 8px;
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
`,To={id:"simulator",get title(){return"Simulator"},closable:"compact",fallback:!0,tabbable:!0},Mo=xe.Plugin.define({setup(t){t.add(xe.Style,Vo),t.add(xe.Panel,{id:"simulator",region:"side",width:520,mobile:{title:"Simulator",order:42,kind:"menu",icon:"monitor",cached:!0},list:l=>l.open.includes("simulator")?[To]:[],render:l=>e.createComponent(go,{get sessionID(){return l.session.id}})}),t.add(xe.SettingsPage,{id:"ios-simulator",get title(){return"Simulator"},icon:"monitor",entries:[{id:"stream-resolution",title:"iOS stream resolution",description:"Sharpness of the live iOS simulator stream"},{id:"stream-bitrate",title:"iOS stream bitrate",description:"Bandwidth used by the live iOS simulator stream"},{id:"android-width",title:"Android mirror width",description:"Width of the Android H.264 or PNG mirror"},{id:"android-bitrate",title:"Android video bitrate",description:"Bandwidth for scrcpy or screenrecord H.264"},{id:"android-reset",title:"Android mirror defaults",description:"Reset the Android mirror to 540px"}],render:()=>e.createComponent(Lo,{})}),t.add(xe.Command,{id:"settings",title:"Simulator Settings",description:"Change iOS stream quality and the Android mirror width",group:"View",keywords:"simulator ios android stream resolution bitrate quality",run:()=>t.layout.settings("ios-simulator")});const a=()=>{const l=t.sessions.current();if(!l){t.toast.show({title:"Open a session",description:"The Simulator pane lives beside a session."});return}t.layout.open(`${t.id}:simulator`,l,{tab:"select",background:!0})};t.add(xe.Command,{id:"open",title:"Open Simulator",description:"Show or attach an iOS simulator or Android emulator beside this session",group:"View",keywords:"ios android simulator xcode device iphone ipad emulator avd",bind:"mod+alt+i",run:a}),t.add(xe.MenuItem,{menu:"session.panel",id:"simulator",title:"Simulator",description:"Mirror and control an iOS simulator or Android emulator",icon:"monitor",order:30,run:a});const s=t.client.rpc(ht).events.on("activity",l=>{if(!l.data.active)return;const u=t.sessions.list().find(S=>S.id===l.data.sessionID);u&&t.layout.open(`${t.id}:simulator`,u,{tab:"select",background:!0})});return()=>s()}});exports.default=Mo;
