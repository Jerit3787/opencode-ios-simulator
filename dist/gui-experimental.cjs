"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),Ae=require("@opencode/plugin/gui"),o=require("solid-js"),n=require("effect"),ni=require("@opencode/plugin/rpc"),ii=32*1024*1024;class ai{tail=new Uint8Array(0);push(a){const i=new Uint8Array(this.tail.length+a.length);i.set(this.tail),i.set(a,this.tail.length);const c=[];let l=0;for(;i.length-l>=4;){const u=new DataView(i.buffer,i.byteOffset+l,4).getUint32(0);if(u>ii)throw new Error(`Android frame is too large: ${u} bytes.`);if(i.length-l-4<u)break;c.push(i.slice(l+4,l+4+u)),l+=4+u}return this.tail=i.slice(l),c}}var ri=e.template("<canvas class=oc-sim-stream>");const dn=[250,500,1e3,2e3,3e3],oi=3e3;function ci(t){let a;const[i,c]=o.createSignal(!1);let l=!1,u=0,y,b,C,R=!1,M,L=!1;function B(I){L!==I&&(L=I,t.onLive(I))}async function W(I){if(R){M=I;return}R=!0;try{const V=new ArrayBuffer(I.byteLength);new Uint8Array(V).set(I);const T=await createImageBitmap(new Blob([V],{type:"image/png"}));if(l){T.close();return}a&&((a.width!==T.width||a.height!==T.height)&&(a.width=T.width,a.height=T.height),a.getContext("2d",{alpha:!1})?.drawImage(T,0,0,a.width,a.height)),T.close(),i()||t.onPainted?.(),c(!0),B(!0),C&&clearTimeout(C),C=setTimeout(()=>{l||B(!1)},oi)}catch{}finally{if(R=!1,M&&!l){const V=M;M=void 0,W(V)}}}function F(I){u+=1;const V=u;y?.abort(),y=void 0,b&&clearTimeout(b),b=void 0,M=void 0;let T=0;const S=async()=>{if(l||u!==V)return;y=new AbortController;try{const _=await fetch(I,{signal:y.signal,cache:"no-store",credentials:"omit"});if(!_.ok||!_.body)throw new Error(`The Android stream responded with ${_.status}.`);const N=_.body.getReader(),X=new ai;for(;!l&&u===V;){const{value:Z,done:ee}=await N.read();if(ee)break;if(Z)for(const ce of X.push(Z))R?M=ce:W(ce)}}catch{}if(l||u!==V)return;const x=dn[Math.min(T,dn.length-1)];T+=1,b=setTimeout(()=>{S()},x)};S()}return o.createEffect(()=>{const I=t.url;!I||typeof createImageBitmap!="function"||F(I)}),o.onCleanup(()=>{l=!0,u+=1,y?.abort(),b&&clearTimeout(b),C&&clearTimeout(C),b=void 0,C=void 0,M=void 0}),(()=>{var I=ri();return e.use(V=>{a=V},I),e.effect(V=>{var T=t.live?"true":"false",S=i()?"true":"false";return T!==V.e&&e.setAttribute(I,"data-live",V.e=T),S!==V.t&&e.setAttribute(I,"data-painted",V.t=S),V},{e:void 0,t:void 0}),I})()}function Mt(t,a){return a.find(i=>i.id===t)?.deviceTypes??[]}function si(t,a,i){return Mt(a,t).find(c=>c.id===i)?.name??"New Simulator"}function li(t){const a=t.reduce((c,l)=>l.deviceTypes.length>0&&(c===void 0||l.deviceTypes.length>c.deviceTypes.length)?l:c,void 0),i=a?.deviceTypes[0];if(!(!a||!i))return{runtimeId:a.id,deviceTypeId:i.id,name:i.name}}function di(t,a,i){const c=t[0],l=a.find(u=>u.id==="pixel_9"||/^pixel 9$/i.test(u.name.trim()))??a.find(u=>/pixel/i.test(`${u.id} ${u.name}`))??a[0];if(!(!c||!l))return{image:c,deviceId:l.id,name:yn(l,i)}}function ui(t,a,i){return Mt(a,t).some(c=>c.id===i)}function mi(t,a,i,c){return t.includes(i)&&a.some(l=>l.id===c)}function hi(t,a,i){return!a||t?"loading":(i==="ios"?a.iosError:a.android.error)?"error":(i==="ios"?a.ios.length:a.android.images.length)===0?"empty":"form"}function pi(t){const a=t.split(";");if(a[0]!=="system-images"||a.length<4)return t;const[,i,c,l]=a,u=i.replace(/^android-/,""),b={default:"AOSP",google_apis:"Google APIs",google_apis_playstore:"Play Store",google_apis_playstore_ps16k:"Play Store (16 KB)"}[c]??c.replace(/_/g," ");return`Android ${u} · ${b} · ${l}`}function wn(t){const a=t.trim();return a.length>=1&&a.length<=64}function gi(t,a,i){const c=t??{ios:[],android:{images:[],devices:[]}},l=i.platform??c.platform;return a==="ios"?{ios:i.ios,android:c.android,...l?{platform:l}:{},...i.iosError?{iosError:i.iosError}:{}}:{ios:c.ios,android:i.android,...c.iosError?{iosError:c.iosError}:{},...l?{platform:l}:{}}}function yn(t,a){const i=(t?.name??"").trim().replace(/[^A-Za-z0-9._-]+/g,"_").replace(/^_+|_+$/g,""),c=i===""?"Android_AVD":i;if(!a.includes(c))return c;for(let l=2;;l+=1){const u=`${c}_${l}`;if(!a.includes(u))return u}}function zt(t,a,i){return a<=0?-1:t<0?i?a-1:0:i?(t-1+a)%a:(t+1)%a}function Rt(t,a){if(t==="Escape")return a?"block":"close";if(t==="Tab")return"focus"}var fi=e.template("<div class=oc-sim-add-backdrop>"),bi=e.template("<div class=oc-sim-add-note>Loading simulator choices…"),At=e.template("<div class=oc-sim-add-error>"),un=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),vi=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device type</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>iOS version</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),Si=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-add-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-add-title>Add simulator</span><div class=oc-sim-add-tabs><button type=button class=oc-sim-add-tab>iOS</button><button type=button class=oc-sim-add-tab>Android"),xi=e.template("<div class=oc-sim-add-note>No Android device profiles were found. Reinstall the Android command-line tools, then reopen this dialog."),wi=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>System image</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),yi=e.template('<div class=oc-sim-add-note>No Android system images installed. Run:<code>sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"</code>Then reopen this dialog.'),mn=e.template("<div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Close"),lt=e.template("<option>"),$i=e.template("<div class=oc-sim-add-note>No available iOS runtime. Install one in Xcode, then reopen this dialog."),ki=e.template("<button type=button class=oc-sim-add-button data-primary=true>Open Simulator app");function Ci(t){const[a,i]=o.createSignal(""),[c,l]=o.createSignal(""),[u,y]=o.createSignal(""),[b,C]=o.createSignal(""),[R,M]=o.createSignal(""),[L,B]=o.createSignal(!1);let W,F;o.createEffect(o.on(()=>[t.open,t.platform,t.choices],()=>{if(!t.open)return;const k=t.choices;if(k)if(B(!1),t.platform==="ios"){const P=li(k.ios);l(P?.runtimeId??""),y(P?.deviceTypeId??""),i(P?.name??"")}else{const P=di(k.android.images,k.android.devices,o.untrack(()=>t.existingNames));C(P?.image??""),M(P?.deviceId??""),i(P?.name??"")}})),o.createEffect(()=>{t.open&&queueMicrotask(()=>(W??F)?.focus())});const I=o.createMemo(()=>t.choices?.ios.find(k=>k.id===c())),V=o.createMemo(()=>I()?.deviceTypes??[]),T=o.createMemo(()=>wn(a())),S=o.createMemo(()=>T()&&(t.platform==="ios"?ui(t.choices?.ios??[],c(),u()):mi(t.choices?.android.images??[],t.choices?.android.devices??[],b(),R()))),x=o.createMemo(()=>hi(t.loading,t.choices,t.platform));o.createEffect(()=>{if(!t.open)return;const k=x();k==="form"||k==="loading"||queueMicrotask(()=>F?.focus())}),o.createEffect(()=>{if(!t.open)return;const k=P=>{const ue=Rt(P.key,t.submitting);ue&&(P.preventDefault(),P.stopPropagation(),P.stopImmediatePropagation(),ue==="close"?t.onClose():ue==="focus"&&ce(P))};window.addEventListener("keydown",k,!0),o.onCleanup(()=>window.removeEventListener("keydown",k,!0))});const _=o.createMemo(()=>!t.loading&&t.choices!==void 0&&t.choices.android.devices.length===0);function N(k){l(k);const P=Mt(k,t.choices?.ios??[])[0];y(P?.id??""),L()||i(P?.name??si(t.choices?.ios??[],k,""))}function X(k){y(k),L()||i(V().find(P=>P.id===k)?.name??"")}function Z(k){if(M(k),!L()){const P=t.choices?.android.devices.find(ue=>ue.id===k);i(P?yn(P,t.existingNames):"")}}function ee(){return F?Array.from(F.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(k=>k.getClientRects().length>0):[]}function ce(k){if(k.key!=="Tab")return;const P=ee();if(P.length===0){k.preventDefault(),F?.focus();return}const ue=document.activeElement,Se=ue instanceof HTMLElement?P.indexOf(ue):-1,xe=zt(Se,P.length,k.shiftKey);xe<0||(k.preventDefault(),P[xe]?.focus())}function Ue(k){if(k.preventDefault(),!S()||t.loading||t.submitting)return;const P=a().trim();if(t.platform==="ios"){t.onCreate({platform:"ios",name:P,runtimeId:c(),deviceTypeId:u()});return}t.onCreate({platform:"android",name:P,image:b(),deviceId:R()})}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var k=fi();return k.$$click=()=>{t.submitting||t.onClose()},k})(),(()=>{var k=Si(),P=k.firstChild,ue=P.firstChild,Se=ue.nextSibling,xe=Se.firstChild,be=xe.nextSibling;k.$$click=O=>O.stopPropagation();var Re=F;return typeof Re=="function"?e.use(Re,k):F=k,xe.$$click=()=>t.onPlatformChange("ios"),be.$$click=()=>t.onPlatformChange("android"),e.insert(k,e.createComponent(o.Show,{get when(){return t.loading},get children(){return bi()}}),null),e.insert(k,e.createComponent(o.Show,{get when(){return t.error},get children(){var O=At();return e.insert(O,()=>t.error),O}}),null),e.insert(k,e.createComponent(o.Show,{get when(){return t.platform==="ios"},get fallback(){return[e.createComponent(o.Show,{get when(){return t.choices?.android.error},children:O=>(()=>{var G=At();return e.insert(G,O),G})()}),e.createComponent(o.Show,{get when(){return x()==="form"||x()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return x()==="empty"},get children(){return yi()}}),(()=>{var O=mn(),G=O.firstChild;return e.addEventListener(G,"click",t.onClose,!0),O})()]},get children(){var O=wi(),G=O.firstChild,de=G.firstChild,ne=de.nextSibling,fe=G.nextSibling,m=fe.firstChild,h=m.nextSibling,E=fe.nextSibling,D=E.firstChild,z=D.nextSibling,J=E.nextSibling,ie=J.firstChild,me=ie.nextSibling;O.addEventListener("submit",Ue),ne.$$input=f=>{i(f.currentTarget.value),B(!0)};var we=W;return typeof we=="function"?e.use(we,ne):W=ne,e.insert(G,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&L()},get children(){return un()}}),null),h.addEventListener("change",f=>Z(f.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return t.choices?.android.devices??[]},children:f=>(()=>{var H=lt();return e.insert(H,()=>f.name),e.effect(()=>H.selected=f.id===R()),e.effect(()=>H.value=f.id),H})()})),e.insert(O,e.createComponent(o.Show,{get when(){return _()},get children(){return xi()}}),E),z.addEventListener("change",f=>C(f.currentTarget.value)),e.insert(z,e.createComponent(o.For,{get each(){return t.choices?.android.images??[]},children:f=>(()=>{var H=lt();return H.value=f,e.setAttribute(H,"title",f),e.insert(H,()=>pi(f)),e.effect(()=>H.selected=f===b()),H})()})),e.addEventListener(ie,"click",t.onClose,!0),e.insert(me,()=>t.submitting?"Adding…":"Add"),e.effect(f=>{var H=t.submitting,he=t.submitting||_(),ye=b(),ae=t.submitting,$e=t.submitting,ve=!S()||t.loading||t.submitting;return H!==f.e&&(ne.disabled=f.e=H),he!==f.t&&(h.disabled=f.t=he),ye!==f.a&&e.setAttribute(z,"title",f.a=ye),ae!==f.o&&(z.disabled=f.o=ae),$e!==f.i&&(ie.disabled=f.i=$e),ve!==f.n&&(me.disabled=f.n=ve),f},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),e.effect(()=>ne.value=a()),e.effect(()=>h.value=R()),e.effect(()=>z.value=b()),O}})]},get children(){return[e.createComponent(o.Show,{get when(){return t.choices?.iosError},children:O=>(()=>{var G=At();return e.insert(G,O),G})()}),e.createComponent(o.Show,{get when(){return x()==="form"||x()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return x()==="empty"},get children(){return $i()}}),(()=>{var O=mn(),G=O.firstChild;return e.addEventListener(G,"click",t.onClose,!0),e.insert(O,e.createComponent(o.Show,{get when(){return x()==="empty"},get children(){var de=ki();return e.addEventListener(de,"click",t.onOpenSimulatorApp,!0),de}}),null),O})()]},get children(){var O=vi(),G=O.firstChild,de=G.firstChild,ne=de.nextSibling,fe=G.nextSibling,m=fe.firstChild,h=m.nextSibling,E=fe.nextSibling,D=E.firstChild,z=D.nextSibling,J=E.nextSibling,ie=J.firstChild,me=ie.nextSibling;O.addEventListener("submit",Ue),ne.$$input=f=>{i(f.currentTarget.value),B(!0)};var we=W;return typeof we=="function"?e.use(we,ne):W=ne,e.insert(G,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&L()},get children(){return un()}}),null),h.addEventListener("change",f=>X(f.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return V()},children:f=>(()=>{var H=lt();return e.insert(H,()=>f.name),e.effect(()=>H.selected=f.id===u()),e.effect(()=>H.value=f.id),H})()})),z.addEventListener("change",f=>N(f.currentTarget.value)),e.insert(z,e.createComponent(o.For,{get each(){return t.choices?.ios??[]},children:f=>(()=>{var H=lt();return e.insert(H,()=>f.name,null),e.insert(H,(()=>{var he=e.memo(()=>!!f.build);return()=>he()?` (${f.build})`:""})(),null),e.effect(()=>H.selected=f.id===c()),e.effect(()=>H.value=f.id),H})()})),e.addEventListener(ie,"click",t.onClose,!0),e.insert(me,()=>t.submitting?"Adding…":"Add"),e.effect(f=>{var H=t.submitting,he=t.submitting||V().length===0,ye=t.submitting,ae=t.submitting,$e=!S()||t.loading||t.submitting;return H!==f.e&&(ne.disabled=f.e=H),he!==f.t&&(h.disabled=f.t=he),ye!==f.a&&(z.disabled=f.a=ye),ae!==f.o&&(ie.disabled=f.o=ae),$e!==f.i&&(me.disabled=f.i=$e),f},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),e.effect(()=>ne.value=a()),e.effect(()=>h.value=u()),e.effect(()=>z.value=c()),O}})]}}),null),e.effect(O=>{var G=t.platform==="ios"?"true":"false",de=t.submitting,ne=t.platform==="android"?"true":"false",fe=t.submitting;return G!==O.e&&e.setAttribute(xe,"data-active",O.e=G),de!==O.t&&(xe.disabled=O.t=de),ne!==O.a&&e.setAttribute(be,"data-active",O.a=ne),fe!==O.o&&(be.disabled=O.o=fe),O},{e:void 0,t:void 0,a:void 0,o:void 0}),k})()]}})}e.delegateEvents(["click","input"]);var _i=e.template("<div class=oc-sim-add-backdrop>"),Ai=e.template("<div class=oc-sim-add-error>"),Ei=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),Li=e.template("<label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input>"),Vi=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-lifecycle-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-lifecycle-title></span></div><p class=oc-sim-add-description></p><form class=oc-sim-add-form><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button>"),Di=e.template("<div class=oc-sim-add-note>");function Ti(t,a){return t==="rename"?{title:"Rename simulator",description:`Choose a new name for ${a}. The UDID stays the same.`,action:"Rename",busy:"Renaming…",destructive:!1}:t==="erase"?{title:"Erase simulator",description:`This deletes every app, file and setting on ${a}.`,warning:"If it is running, it will be shut down first, and afterwards it stays shut down. You can’t undo this.",action:"Erase",busy:"Erasing…",destructive:!0}:t==="delete_avd"?{title:"Delete Android emulator",description:`This removes the AVD ${a} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete AVD",busy:"Deleting…",destructive:!0}:{title:"Delete simulator",description:`This removes ${a} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete",busy:"Deleting…",destructive:!0}}function Mi(t){const[a,i]=o.createSignal("");let c,l;const u=o.createMemo(()=>Ti(t.mode,t.deviceName)),y=o.createMemo(()=>wn(a())),b=o.createMemo(()=>t.mode!=="rename"||y());o.createEffect(()=>{t.open&&(i(t.mode==="rename"?t.deviceName:""),queueMicrotask(()=>{(t.mode==="rename"?c:l)?.focus()}))}),o.createEffect(()=>{if(!t.open)return;const L=B=>{const W=Rt(B.key,t.submitting);W&&(B.preventDefault(),B.stopPropagation(),B.stopImmediatePropagation(),W==="close"?t.onClose():W==="focus"&&R(B))};window.addEventListener("keydown",L,!0),o.onCleanup(()=>window.removeEventListener("keydown",L,!0))});function C(){return l?Array.from(l.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(L=>L.getClientRects().length>0):[]}function R(L){if(L.key!=="Tab")return;const B=C();if(B.length===0){L.preventDefault(),l?.focus();return}const W=document.activeElement,F=W instanceof HTMLElement?B.indexOf(W):-1,I=zt(F,B.length,L.shiftKey);I<0||(L.preventDefault(),B[I]?.focus())}function M(L){L.preventDefault(),!(!b()||t.submitting)&&t.onSubmit(t.mode==="rename"?a().trim():void 0)}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var L=_i();return L.$$click=()=>{t.submitting||t.onClose()},L})(),(()=>{var L=Vi(),B=L.firstChild,W=B.firstChild,F=B.nextSibling,I=F.nextSibling,V=I.firstChild,T=V.firstChild,S=T.nextSibling;L.$$click=_=>_.stopPropagation();var x=l;return typeof x=="function"?e.use(x,L):l=L,e.insert(W,()=>u().title),e.insert(F,()=>u().description),e.insert(L,e.createComponent(o.Show,{get when(){return t.error},get children(){var _=Ai();return e.insert(_,()=>t.error),_}}),I),I.addEventListener("submit",M),e.insert(I,e.createComponent(o.Show,{get when(){return t.mode==="rename"},get children(){var _=Li(),N=_.firstChild,X=N.nextSibling;X.$$input=ee=>i(ee.currentTarget.value);var Z=c;return typeof Z=="function"?e.use(Z,X):c=X,e.insert(_,e.createComponent(o.Show,{get when(){return e.memo(()=>!y())()&&a().length>0},get children(){return Ei()}}),null),e.effect(()=>X.disabled=t.submitting),e.effect(()=>X.value=a()),_}}),V),e.insert(I,e.createComponent(o.Show,{get when(){return u().warning},children:_=>(()=>{var N=Di();return e.insert(N,_),N})()}),V),e.addEventListener(T,"click",t.onClose,!0),e.insert(S,(()=>{var _=e.memo(()=>!!t.submitting);return()=>_()?u().busy:u().action})()),e.effect(_=>{var N=t.submitting,X=u().destructive?void 0:"true",Z=u().destructive?"true":void 0,ee=!b()||t.submitting;return N!==_.e&&(T.disabled=_.e=N),X!==_.t&&e.setAttribute(S,"data-primary",_.t=X),Z!==_.a&&e.setAttribute(S,"data-destructive",_.a=Z),ee!==_.o&&(S.disabled=_.o=ee),_},{e:void 0,t:void 0,a:void 0,o:void 0}),L})()]}})}e.delegateEvents(["click","input"]);function Be(t,a,i){return Math.min(i,Math.max(a,t))}function zi(t,a,i){return{x:Be(t.x,0,a),y:Be(t.y,0,i)}}function Ri(t,a,i,c,l){return i.width<=0||i.height<=0?{x:0,y:0}:zi({x:(t-i.left)/i.width*c,y:(a-i.top)/i.height*l},c,l)}function hn(t,a,i,c,l=8){if(i<=0||c<=0)return;const u=Be(Math.min(t.x,a.x),0,i),y=Be(Math.max(t.x,a.x),0,i),b=Be(Math.min(t.y,a.y),0,c),C=Be(Math.max(t.y,a.y),0,c),R={x:Math.round(u),y:Math.round(b),width:Math.round(y-u),height:Math.round(C-b)};if(!(R.width<l||R.height<l))return R}function Pi(t){return Be(Math.round(t/180),3,12)}var Ii=e.template("<div class=oc-sim-editor-backdrop>"),Ni=e.template("<button type=button class=oc-sim-editor-tool data-active=true>Apply crop"),Oi=e.template("<div class=oc-sim-editor-loading>Loading screenshot…"),Bi=e.template('<div class=oc-sim-editor role=dialog aria-modal=true aria-labelledby=oc-sim-editor-title tabindex=-1><div class=oc-sim-editor-head><div><span class=oc-sim-editor-title id=oc-sim-editor-title>Screenshot editor</span><span class=oc-sim-editor-device></span></div><button type=button class=oc-sim-add-button>Close</button></div><div class=oc-sim-editor-tools><button type=button class=oc-sim-editor-tool>Pen</button><button type=button class=oc-sim-editor-tool>Crop</button><div class=oc-sim-editor-swatches aria-label="Pen colour"></div><button type=button class=oc-sim-editor-tool>Undo</button><button type=button class=oc-sim-editor-tool>Reset</button></div><div class=oc-sim-editor-stage><canvas class=oc-sim-editor-canvas></canvas></div><div class=oc-sim-editor-foot><span class=oc-sim-editor-size>×</span><span class=oc-sim-editor-copied></span><div class=oc-sim-editor-actions><button type=button class=oc-sim-add-button>Copy</button><button type=button class=oc-sim-add-button data-primary=true>'),Ui=e.template("<button type=button class=oc-sim-editor-swatch>"),Fi=e.template("<div class=oc-sim-add-error>");const pn=["#ff3b30","#ffcc00","#34c759","#4a9eff","#ffffff","#111111"];function Wi(t){return t instanceof Error?t.message:String(t)}function Hi(t,a){const i=a.points;if(i.length!==0){if(t.save(),t.strokeStyle=a.color,t.fillStyle=a.color,t.lineWidth=a.width,t.lineCap="round",t.lineJoin="round",i.length===1){t.beginPath(),t.arc(i[0].x,i[0].y,a.width/2,0,Math.PI*2),t.fill(),t.restore();return}t.beginPath(),t.moveTo(i[0].x,i[0].y);for(const c of i.slice(1))t.lineTo(c.x,c.y);t.stroke(),t.restore()}}function Xi(t,a,i,c){t.save(),t.fillStyle="rgba(0, 0, 0, .45)",t.fillRect(0,0,i,a.y),t.fillRect(0,a.y+a.height,i,c-a.y-a.height),t.fillRect(0,a.y,a.x,a.height),t.fillRect(a.x+a.width,a.y,i-a.x-a.width,a.height),t.strokeStyle="#4a9eff",t.lineWidth=Math.max(2,i/500),t.strokeRect(a.x,a.y,a.width,a.height),t.restore()}function Et(t,a,i,c,l){t.clearRect(0,0,c,l),t.drawImage(a,0,0,c,l);for(const u of i)Hi(t,u)}function ji(t){const[a,i]=o.createSignal("pen"),[c,l]=o.createSignal(pn[0]),[u,y]=o.createSignal([]),[b,C]=o.createSignal(),[R,M]=o.createSignal({width:0,height:0}),[L,B]=o.createSignal(0),[W,F]=o.createSignal(!1),[I,V]=o.createSignal(),[T,S]=o.createSignal(!1);let x,_,N,X,Z,ee;o.createEffect(()=>{const m=t.open,h=t.png;if(!m||!h){N=void 0,X=void 0,y([]),C(void 0),M({width:0,height:0}),B(z=>z+1);return}let E=!1;const D=new Image;D.onload=()=>{if(E)return;X=D,N=D;const z=x;z&&(z.width=D.naturalWidth,z.height=D.naturalHeight),y([]),C(void 0),M({width:D.naturalWidth,height:D.naturalHeight}),B(J=>J+1),V(void 0)},D.onerror=()=>{E||V("Couldn’t load the screenshot.")},D.src=`data:image/png;base64,${h}`,o.onCleanup(()=>{E=!0})}),o.createEffect(()=>{L(),u(),b();const m=x;if(!m||!N)return;const h=m.getContext("2d");if(!h)return;Et(h,N,u(),m.width,m.height);const E=b();E&&Xi(h,E,m.width,m.height)}),o.createEffect(()=>{t.open&&queueMicrotask(()=>_?.focus())}),o.createEffect(()=>{if(!t.open)return;const m=h=>{const E=Rt(h.key,t.saving);E&&(h.preventDefault(),h.stopPropagation(),h.stopImmediatePropagation(),E==="close"?t.onClose():E==="focus"&&Ue(h))};window.addEventListener("keydown",m,!0),o.onCleanup(()=>window.removeEventListener("keydown",m,!0))}),o.onCleanup(()=>{ee&&clearTimeout(ee)});function ce(){return _?Array.from(_.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(m=>m.getClientRects().length>0):[]}function Ue(m){if(m.key!=="Tab")return;const h=ce();if(h.length===0){m.preventDefault(),_?.focus();return}const E=document.activeElement,D=E instanceof HTMLElement?h.indexOf(E):-1,z=zt(D,h.length,m.shiftKey);z<0||(m.preventDefault(),h[z]?.focus())}function k(m){const h=x;if(h)return Ri(m.clientX,m.clientY,h.getBoundingClientRect(),h.width,h.height)}function P(m){if(t.saving||!N||m.button!==0)return;m.preventDefault(),m.stopPropagation();const h=x,E=k(m);if(!(!h||!E)){try{h.setPointerCapture(m.pointerId)}catch{}if(F(!0),a()==="pen"){Z=void 0,y([...u(),{color:c(),width:Pi(h.width),points:[E]}]);return}Z=E,C(void 0)}}function ue(m){if(!W()||t.saving)return;m.preventDefault();const h=k(m);if(!h)return;const E=x;if(E){if(a()==="pen"){y(D=>{if(D.length===0)return D;const z=D[D.length-1];return[...D.slice(0,-1),{...z,points:[...z.points,h]}]});return}Z&&C(hn(Z,h,E.width,E.height,2)??{x:Math.round(Math.min(Z.x,h.x)),y:Math.round(Math.min(Z.y,h.y)),width:1,height:1})}}function Se(m){if(!W()||(F(!1),a()!=="crop"||!Z))return;const h=k(m)??Z,E=x;E&&C(hn(Z,h,E.width,E.height,8)),Z=void 0}function xe(){F(!1),Z=void 0}function be(m){i(m),C(void 0),Z=void 0}function Re(){if(u().length>0){y(m=>m.slice(0,-1));return}C(void 0)}function O(){const m=b(),h=x;if(!m||!h||!N)return;const E=document.createElement("canvas");E.width=h.width,E.height=h.height;const D=E.getContext("2d");if(!D)return;Et(D,N,u(),h.width,h.height);const z=document.createElement("canvas");z.width=m.width,z.height=m.height;const J=z.getContext("2d");J&&(J.drawImage(E,m.x,m.y,m.width,m.height,0,0,m.width,m.height),N=z,h.width=m.width,h.height=m.height,M({width:m.width,height:m.height}),y([]),C(void 0),B(ie=>ie+1),i("pen"))}function G(){const m=x;!X||!m||(N=X,m.width=X.naturalWidth,m.height=X.naturalHeight,M({width:X.naturalWidth,height:X.naturalHeight}),y([]),C(void 0),B(h=>h+1),i("pen"))}function de(){const m=x;if(!m||!N)return;const h=document.createElement("canvas");h.width=m.width,h.height=m.height;const E=h.getContext("2d");if(!E)return;Et(E,N,u(),m.width,m.height);const D=b();if(!D)return h;const z=document.createElement("canvas");z.width=D.width,z.height=D.height;const J=z.getContext("2d");if(J)return J.drawImage(h,D.x,D.y,D.width,D.height,0,0,D.width,D.height),z}async function ne(){const m=de();if(m){V(void 0);try{const h=await new Promise((D,z)=>{m.toBlob(J=>{J?D(J):z(new Error("Couldn’t encode the screenshot."))},"image/png")}),E=window.ClipboardItem;if(!navigator.clipboard?.write||typeof E!="function")throw new Error("Image clipboard isn’t available here. Use Save instead.");await navigator.clipboard.write([new E({"image/png":h})]),S(!0),ee&&clearTimeout(ee),ee=setTimeout(()=>S(!1),1600)}catch(h){V(Wi(h))}}}function fe(){const m=de();if(!m)return;const h=m.toDataURL("image/png").split(",")[1];if(!h){V("Couldn’t encode the screenshot.");return}V(void 0),t.onSave(h)}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var m=Ii();return m.$$click=()=>{t.saving||t.onClose()},m})(),(()=>{var m=Bi(),h=m.firstChild,E=h.firstChild,D=E.firstChild,z=D.nextSibling,J=E.nextSibling,ie=h.nextSibling,me=ie.firstChild,we=me.nextSibling,f=we.nextSibling,H=f.nextSibling,he=H.nextSibling,ye=ie.nextSibling,ae=ye.firstChild,$e=ye.nextSibling,ve=$e.firstChild,mt=ve.firstChild,Pe=ve.nextSibling,Ye=Pe.nextSibling,re=Ye.firstChild,Ie=re.nextSibling;m.$$click=j=>j.stopPropagation();var Ne=_;typeof Ne=="function"?e.use(Ne,m):_=m,e.insert(z,()=>t.deviceName),e.addEventListener(J,"click",t.onClose,!0),me.$$click=()=>be("pen"),we.$$click=()=>be("crop"),e.insert(f,e.createComponent(o.For,{each:pn,children:j=>(()=>{var oe=Ui();return oe.$$click=()=>l(j),e.setAttribute(oe,"aria-label",`Pen colour ${j}`),e.setStyleProperty(oe,"background",j),e.effect(()=>e.setAttribute(oe,"data-active",c()===j?"true":"false")),oe})()})),H.$$click=Re,he.$$click=G,he.disabled=!N,e.insert(ie,e.createComponent(o.Show,{get when(){return e.memo(()=>a()==="crop")()&&b()!==void 0},get children(){var j=Ni();return j.$$click=O,j}}),null),e.insert(ye,e.createComponent(o.Show,{get when(){return R().width===0},get children(){return Oi()}}),ae),ae.addEventListener("pointercancel",xe),ae.$$pointerup=Se,ae.$$pointermove=ue,ae.$$pointerdown=P;var Fe=x;return typeof Fe=="function"?e.use(Fe,ae):x=ae,e.insert(ve,()=>R().width,mt),e.insert(ve,()=>R().height,null),e.insert(Pe,()=>T()?"Copied":""),re.$$click=()=>{ne()},Ie.$$click=fe,e.insert(Ie,()=>t.saving?"Saving…":"Save"),e.insert(m,e.createComponent(o.Show,{get when(){return t.error??I()},children:j=>(()=>{var oe=Fi();return e.insert(oe,j),oe})()}),null),e.effect(j=>{var oe=t.saving,Ke=a()==="pen"?"true":"false",Ze=a()==="crop"?"true":"false",We=u().length===0&&b()===void 0,Le=!N||t.saving,Ge=!N||t.saving;return oe!==j.e&&(J.disabled=j.e=oe),Ke!==j.t&&e.setAttribute(me,"data-active",j.t=Ke),Ze!==j.a&&e.setAttribute(we,"data-active",j.a=Ze),We!==j.o&&(H.disabled=j.o=We),Le!==j.i&&(re.disabled=j.i=Le),Ge!==j.n&&(Ie.disabled=j.n=Ge),j},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),m})()]}})}e.delegateEvents(["click","pointerdown","pointermove","pointerup"]);function qi(t){let a;if(t[0]===0&&t[1]===0&&t[2]===0&&t[3]===1)a=4;else if(t[0]===0&&t[1]===0&&t[2]===1)a=3;else return;if(t[a]===void 0||(t[a]&31)!==7)return;const i=t[a+1],c=t[a+2],l=t[a+3];if(i===void 0||c===void 0||l===void 0)return;const u=y=>y.toString(16).padStart(2,"0");return`avc1.${u(i)}${u(c)}${u(l)}`}function Yi(t){if(t.length===1)return t[0];let a=0;for(const l of t)a+=l.length;const i=new Uint8Array(a);let c=0;for(const l of t)i.set(l,c),c+=l.length;return i}function Ki(t){const a=[];for(let i=0;i+3<t.length;i++)t[i]!==0||t[i+1]!==0||(t[i+2]===1?(a.push(i),i+=2):t[i+2]===0&&t[i+3]===1&&(a.push(i),i+=3));return a}function Zi(t,a){const i=t[a]===0&&t[a+1]===0&&t[a+2]===0&&t[a+3]===1?a+4:t[a]===0&&t[a+1]===0&&t[a+2]===1?a+3:void 0;return i===void 0?void 0:t[i]&31}class Lt{tail=new Uint8Array(0);push(a){if(a.length===0)return[];let i;this.tail.length===0?i=a:(i=new Uint8Array(this.tail.length+a.length),i.set(this.tail),i.set(a,this.tail.length));const c=[];let l=0;for(;i.length-l>=4;){const u=new DataView(i.buffer,i.byteOffset+l,4).getUint32(0);if(u===0||u>32*1024*1024)return this.tail=new Uint8Array(0),c;if(i.length-l-4<u)break;c.push(i.slice(l+4,l+4+u)),l+=4+u}return this.tail=l>=i.length?new Uint8Array(0):i.slice(l),c}}class Vt{pending=[];codecValue;get codec(){return this.codecValue}frame(a){const i=Ki(a);if(i.length===0)return;let c=!1,l=!1;for(let y=0;y<i.length;y++){const b=i[y],C=i[y+1]??a.length,R=Zi(a,b);if(R===7){const M=qi(a.subarray(b,C));M&&(this.codecValue=M)}R===5&&(c=!0),(R===1||R===5)&&(l=!0)}if(!l){this.pending.push(a);return}const u=this.pending.length>0?Yi([...this.pending,a]):a;return this.pending=[],{data:u,key:c,...this.codecValue?{codec:this.codecValue}:{}}}}const Gi=500,Ji=16667;function $n(){return typeof globalThis.VideoDecoder=="function"}class kn{constructor(a,i){this.canvas=a,this.callbacks=i}canvas;parser=new Vt;frames=new Lt;callbacks;controller;decoder;context;config;timestamp=0;stopped=!1;live=!1;bytes=0;frameCount=0;start(a){this.stop(),this.stopped=!1,this.live=!1,this.bytes=0,this.frameCount=0,this.timestamp=0,this.parser=new Vt,this.frames=new Lt,this.connect(a)}stop(){this.stopped=!0,this.controller?.abort(),this.controller=void 0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0,this.live=!1}async connect(a){for(;!this.stopped;){this.resetTransport();const i=new AbortController;this.controller=i;try{const c=await fetch(a,{signal:i.signal,cache:"no-store",credentials:"omit"});if(!c.ok||!c.body)throw new Error(`The simulator stream responded with ${c.status}.`);const l=c.body.getReader();for(;!this.stopped;){const{value:u,done:y}=await l.read();if(y)break;this.bytes+=u.length;for(const b of this.frames.push(u)){const C=this.parser.frame(b);C&&(this.frameCount+=1,this.decode(C),this.callbacks.onFrame?.(this.frameCount,this.bytes))}}}catch(c){if(this.stopped||i.signal.aborted)return;this.live||this.callbacks.onError(c)}if(this.stopped)return;await new Promise(c=>setTimeout(c,Gi))}}resetTransport(){this.frames=new Lt,this.parser=new Vt,this.timestamp=0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0}decode(a){const i=a.codec??this.parser.codec;if(!i)return;let c=this.decoder;try{(!c||this.config!==i)&&(c?.close(),c=new VideoDecoder({output:l=>this.present(l),error:l=>{this.stopped||this.callbacks.onError(l)}}),c.configure({codec:i,optimizeForLatency:!0,hardwareAcceleration:"prefer-hardware",avc:{format:"annexb"}}),this.decoder=c,this.config=i),c.decode(new EncodedVideoChunk({type:a.key?"key":"delta",timestamp:this.timestamp,data:a.data})),this.timestamp+=Ji}catch(l){try{c?.close()}catch{}this.decoder===c&&(this.decoder=void 0,this.config=void 0),this.stopped||this.callbacks.onError(l)}}present(a){if(this.stopped){a.close();return}let i=!1;try{this.paint(a),this.callbacks.onPaint?.(a.displayWidth,a.displayHeight),i=!0}catch(c){this.callbacks.onError(c)}finally{a.close()}i&&!this.live&&(this.live=!0,this.callbacks.onLive())}paint(a){(this.canvas.width!==a.displayWidth||this.canvas.height!==a.displayHeight)&&(this.canvas.width=a.displayWidth,this.canvas.height=a.displayHeight),this.context??=this.canvas.getContext("2d",{alpha:!1})??void 0,this.context?.drawImage(a,0,0,this.canvas.width,this.canvas.height)}}function Qi(t,a){return t===a}function ea(t){return Math.min(t.width,t.height)>=600}function ta(t){return t?520:360}function na(t,a){const i=a?Math.max(6,Math.min(10,t*.012)):7,c=a?Math.max(6,Math.min(18,t*.022)):Math.max(20,Math.min(37,t*.115));return{padding:i,screenRadius:c,bezelRadius:c+(a?5:7)}}function ia(t){return!t.hasFrame&&!t.live&&!t.painted}function gn(t){return t==="scrcpy"||t==="screenrecord"}function aa(t){return t>=3}const Cn=1e4;function ra(t,a){return!a&&t>=Cn}function oa(t,a){return t==="ios"||t==="android"}function ca(t,a){return{menu:t.menu===a?void 0:a,pickerOpen:!1}}function sa(t){return{menu:void 0,pickerOpen:!t.pickerOpen}}function fn(t,a){const i=t.filter(c=>c.kind===a);return{booted:i.filter(c=>c.booted),available:i.filter(c=>!c.booted)}}var la=e.template("<canvas class=oc-sim-stream>");function da(t){let a,i,c,l,u=!1,y=0,b=!1,C=0,R=!1;const[M,L]=o.createSignal(!1);function B(){c&&clearTimeout(c),c=void 0}function W(){l&&clearTimeout(l),l=void 0}function F(){W(),y=Date.now(),l=setTimeout(()=>{l=void 0,!(b||u)&&ra(Date.now()-y,u)&&t.onFailed()},Cn)}function I(V){if(b||!a)return;if(!$n()){R||(R=!0,t.onUnavailable());return}i?.stop(),u=!1,F();const T=new kn(a,{onLive:()=>{C=0,t.onLive(!0)},onPaint:()=>{u=!0,W(),M()||L(!0),t.onPainted()},onError:()=>{if(!b){if(C+=1,W(),T.stop(),i===T&&(i=void 0),aa(C)){t.onFailed();return}B(),c=setTimeout(()=>I(t.url),300)}}});i=T,T.start(V)}return o.createEffect(()=>{const V=t.url;V&&(C=0,B(),I(V))}),o.onCleanup(()=>{b=!0,B(),W(),i?.stop(),i=void 0}),(()=>{var V=la();return e.use(T=>{a=T},V),e.effect(T=>{var S=t.live?"true":"false",x=M()?"true":"false";return S!==T.e&&e.setAttribute(V,"data-live",T.e=S),x!==T.t&&e.setAttribute(V,"data-painted",T.t=x),T},{e:void 0,t:void 0}),V})()}const ua=["message","detail","defect","error","cause"];function le(t,a=0){if(t instanceof Error)return t.message;if(typeof t=="string")return t;if(t&&typeof t=="object"&&a<4){const i=t;for(const c of ua){const l=i[c];if(typeof l=="string"&&l.trim())return l;if(l instanceof Error)return l.message;if(l&&typeof l=="object"){const u=le(l,a+1);if(u&&u!=="[object Object]")return u}}try{const c=JSON.stringify(t);if(c&&c!=="{}")return c}catch{}}return String(t)}const qe=n.Schema.Union([n.Schema.Literal("ios"),n.Schema.Literal("android")]),_n=n.Schema.Struct({id:n.Schema.String,kind:qe,udid:n.Schema.optional(n.Schema.String),serial:n.Schema.optional(n.Schema.String),name:n.Schema.String,runtime:n.Schema.String,state:n.Schema.String,booted:n.Schema.Boolean,deviceTypeIdentifier:n.Schema.optional(n.Schema.String)}),ma=n.Schema.Union([n.Schema.Literal("scrcpy"),n.Schema.Literal("screenrecord"),n.Schema.Literal("png")]),ha=n.Schema.Union([n.Schema.Literal("light"),n.Schema.Literal("dark")]),An=n.Schema.Union([n.Schema.Literal("live"),n.Schema.Literal("9:41"),n.Schema.Literal("9:41-full"),n.Schema.Literal("custom")]),pa=n.Schema.Struct({appearance:n.Schema.Union([n.Schema.Literal("light"),n.Schema.Literal("dark"),n.Schema.Literal("unknown")]),statusBar:An,slowAnimations:n.Schema.Boolean}),ga=n.Schema.Struct({text:n.Schema.optional(n.Schema.String)}),fa=n.Schema.Struct({adb:n.Schema.Boolean,emulator:n.Schema.Boolean,gRPC:n.Schema.Boolean,video:n.Schema.optional(ma),phase:n.Schema.optional(n.Schema.String),error:n.Schema.optional(n.Schema.String)}),Dt=n.Schema.Struct({kind:n.Schema.optional(qe),id:n.Schema.optional(n.Schema.String),udid:n.Schema.optional(n.Schema.String)}),ba=n.Schema.Struct({width:n.Schema.Number,height:n.Schema.Number,scale:n.Schema.Number,orientation:n.Schema.String}),va=n.Schema.Struct({scale:n.Schema.Number,bitrate:n.Schema.Number,androidWidth:n.Schema.Number,macClipboard:n.Schema.Boolean}),Sa=n.Schema.Struct({scale:n.Schema.optional(n.Schema.Number),bitrate:n.Schema.optional(n.Schema.Number),androidWidth:n.Schema.optional(n.Schema.Number),macClipboard:n.Schema.optional(n.Schema.Boolean)}),xa=n.Schema.Struct({installed:n.Schema.Boolean,version:n.Schema.optional(n.Schema.String),error:n.Schema.optional(n.Schema.String)}),K=n.Schema.Struct({kind:n.Schema.optional(qe),attached:n.Schema.optional(_n),display:n.Schema.optional(ba),axe:n.Schema.optional(xa),android:n.Schema.optional(fa),busy:n.Schema.Boolean,recording:n.Schema.Boolean,liveTouch:n.Schema.Boolean,settings:va,streamUrl:n.Schema.optional(n.Schema.String),streamFallbackUrl:n.Schema.optional(n.Schema.String),actor:n.Schema.optional(n.Schema.Union([n.Schema.Literal("agent"),n.Schema.Literal("human")])),action:n.Schema.optional(n.Schema.String),error:n.Schema.optional(n.Schema.String)}),wa=n.Schema.Struct({png:n.Schema.String,pixelWidth:n.Schema.Number,pixelHeight:n.Schema.Number,width:n.Schema.Number,height:n.Schema.Number,scale:n.Schema.Number}),ya=n.Schema.Struct({text:n.Schema.String}),bn=n.Schema.Struct({path:n.Schema.String}),Me=n.Schema.Struct({ok:n.Schema.Boolean}),$a=n.Schema.Struct({id:n.Schema.String,name:n.Schema.String}),ka=n.Schema.Struct({id:n.Schema.String,name:n.Schema.String,version:n.Schema.String,build:n.Schema.String,deviceTypes:n.Schema.Array($a)}),Ca=n.Schema.Struct({images:n.Schema.Array(n.Schema.String),devices:n.Schema.Array(n.Schema.Struct({id:n.Schema.String,name:n.Schema.String})),error:n.Schema.optional(n.Schema.String)}),_a=n.Schema.Struct({ios:n.Schema.Array(ka),android:Ca,iosError:n.Schema.optional(n.Schema.String),platform:n.Schema.optional(qe)}),Aa=n.Schema.Struct({platform:n.Schema.optional(qe)}),Ea=n.Schema.Union([n.Schema.Struct({platform:n.Schema.Literal("ios"),name:n.Schema.String,runtimeId:n.Schema.String,deviceTypeId:n.Schema.String}),n.Schema.Struct({platform:n.Schema.Literal("android"),name:n.Schema.String,image:n.Schema.String,deviceId:n.Schema.String})]),De=n.Schema.Struct({}),Pt=ni.Rpc.define({id:"ios-simulator",methods:{state:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(K)},setSettings:{input:n.Schema.toStandardSchemaV1(Sa),output:n.Schema.toStandardSchemaV1(K)},setVideo:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({kind:n.Schema.Literal("png")})),output:n.Schema.toStandardSchemaV1(K)},devices:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(n.Schema.Array(_n))},deviceCreationOptions:{input:n.Schema.toStandardSchemaV1(Aa),output:n.Schema.toStandardSchemaV1(_a)},createDevice:{input:n.Schema.toStandardSchemaV1(Ea),output:n.Schema.toStandardSchemaV1(K)},attach:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({kind:n.Schema.optional(qe),id:n.Schema.optional(n.Schema.String),udid:n.Schema.optional(n.Schema.String),boot:n.Schema.optional(n.Schema.Boolean)})),output:n.Schema.toStandardSchemaV1(K)},detach:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(K)},cancelBoot:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(K)},boot:{input:n.Schema.toStandardSchemaV1(Dt),output:n.Schema.toStandardSchemaV1(K)},shutdown:{input:n.Schema.toStandardSchemaV1(Dt),output:n.Schema.toStandardSchemaV1(K)},restart:{input:n.Schema.toStandardSchemaV1(Dt),output:n.Schema.toStandardSchemaV1(K)},rename:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({udid:n.Schema.optional(n.Schema.String),name:n.Schema.String})),output:n.Schema.toStandardSchemaV1(K)},erase:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({udid:n.Schema.optional(n.Schema.String)})),output:n.Schema.toStandardSchemaV1(K)},deleteDevice:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({udid:n.Schema.optional(n.Schema.String)})),output:n.Schema.toStandardSchemaV1(K)},deleteAvd:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({name:n.Schema.String})),output:n.Schema.toStandardSchemaV1(K)},screenshot:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(wa)},saveScreenshot:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({open:n.Schema.optional(n.Schema.Boolean),png:n.Schema.optional(n.Schema.String)})),output:n.Schema.toStandardSchemaV1(bn)},startRecording:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(K)},stopRecording:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(bn)},addSimulator:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(K)},touchDown:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({x:n.Schema.Number,y:n.Schema.Number,unit:n.Schema.optional(n.Schema.Union([n.Schema.Literal("points"),n.Schema.Literal("percent")]))})),output:n.Schema.toStandardSchemaV1(Me)},touchMove:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({x:n.Schema.Number,y:n.Schema.Number,unit:n.Schema.optional(n.Schema.Union([n.Schema.Literal("points"),n.Schema.Literal("percent")]))})),output:n.Schema.toStandardSchemaV1(Me)},touchUp:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({x:n.Schema.optional(n.Schema.Number),y:n.Schema.optional(n.Schema.Number),unit:n.Schema.optional(n.Schema.Union([n.Schema.Literal("points"),n.Schema.Literal("percent")]))})),output:n.Schema.toStandardSchemaV1(Me)},tap:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({x:n.Schema.Number,y:n.Schema.Number,unit:n.Schema.optional(n.Schema.Union([n.Schema.Literal("points"),n.Schema.Literal("percent")])),hold:n.Schema.optional(n.Schema.Number)})),output:n.Schema.toStandardSchemaV1(K)},swipe:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({startX:n.Schema.Number,startY:n.Schema.Number,endX:n.Schema.Number,endY:n.Schema.Number,unit:n.Schema.optional(n.Schema.Union([n.Schema.Literal("points"),n.Schema.Literal("percent")])),duration:n.Schema.optional(n.Schema.Number)})),output:n.Schema.toStandardSchemaV1(K)},type:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({text:n.Schema.String})),output:n.Schema.toStandardSchemaV1(K)},button:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({button:n.Schema.Union([n.Schema.Literal("home"),n.Schema.Literal("lock"),n.Schema.Literal("siri"),n.Schema.Literal("side-button"),n.Schema.Literal("apple-pay"),n.Schema.Literal("volume-up"),n.Schema.Literal("volume-down"),n.Schema.Literal("back"),n.Schema.Literal("recents")])})),output:n.Schema.toStandardSchemaV1(K)},key:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({keycode:n.Schema.Number})),output:n.Schema.toStandardSchemaV1(K)},rotate:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({direction:n.Schema.optional(n.Schema.Union([n.Schema.Literal("left"),n.Schema.Literal("right")]))})),output:n.Schema.toStandardSchemaV1(K)},openUrl:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({url:n.Schema.String})),output:n.Schema.toStandardSchemaV1(K)},launch:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({bundleID:n.Schema.String,terminate:n.Schema.optional(n.Schema.Boolean)})),output:n.Schema.toStandardSchemaV1(K)},install:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({path:n.Schema.String})),output:n.Schema.toStandardSchemaV1(K)},describe:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({mode:n.Schema.optional(n.Schema.Union([n.Schema.Literal("agent"),n.Schema.Literal("tree")]))})),output:n.Schema.toStandardSchemaV1(ya)},deviceOptions:{input:n.Schema.toStandardSchemaV1(De),output:n.Schema.toStandardSchemaV1(pa)},setAppearance:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({appearance:ha})),output:n.Schema.toStandardSchemaV1(K)},setStatusBar:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({mode:An})),output:n.Schema.toStandardSchemaV1(K)},setSlowAnimations:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({enabled:n.Schema.Boolean})),output:n.Schema.toStandardSchemaV1(Me)},setHardwareKeyboard:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({enabled:n.Schema.Boolean})),output:n.Schema.toStandardSchemaV1(Me)},addMedia:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({paths:n.Schema.Array(n.Schema.String)})),output:n.Schema.toStandardSchemaV1(Me)},keyCombo:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({modifiers:n.Schema.Array(n.Schema.Number),keycode:n.Schema.Number})),output:n.Schema.toStandardSchemaV1(Me)},clipboard:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({action:n.Schema.Union([n.Schema.Literal("get"),n.Schema.Literal("send")])})),output:n.Schema.toStandardSchemaV1(ga)},paste:{input:n.Schema.toStandardSchemaV1(n.Schema.Struct({fromMac:n.Schema.Boolean})),output:n.Schema.toStandardSchemaV1(Me)}},events:{changed:{schema:n.Schema.toStandardSchemaV1(n.Schema.Struct({state:K}))},activity:{schema:n.Schema.toStandardSchemaV1(n.Schema.Struct({sessionID:n.Schema.String,active:n.Schema.Boolean,action:n.Schema.String}))}}});var La=e.template('<svg><path d="M3.5 9.5 10 4l6.5 5.5V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z">'),Va=e.template('<svg><path d="M15.5 10H5"></path><path d="m9 5.5-4.5 4.5L9 14.5">'),Da=e.template("<svg><rect x=4 y=4 width=12 height=12 rx=1.6>"),Ta=e.template('<svg><path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7"></path><path d="M15.5 3.8v3.4h-3.4">'),Ma=e.template('<svg><path d="M3.5 7.5h2.2l1-1.8h6.6l1 1.8h2.2v7.7h-13z"></path><circle cx=10 cy=11.2 r=2.7>'),za=e.template('<svg><rect x=3.5 y=6 width=9 height=8 rx=1.5></rect><path d="m12.5 8.4 4-2.1v7.4l-4-2.1z">'),Ra=e.template('<svg><path d="m4 16 1-3.6 8.4-8.4a1.3 1.3 0 0 1 1.8 0l.8.8a1.3 1.3 0 0 1 0 1.8L7.6 15z"></path><path d="m12.6 4.8 2.6 2.6">'),Pa=e.template("<button type=button>"),Ia=e.template("<canvas class=oc-sim-stream>"),Na=e.template("<video class=oc-sim-stream autoplay muted playsinline>"),Oa=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name></span><span class=oc-sim-picker-runtime></span><span class=oc-sim-picker-check>"),Ba=e.template('<button type=button class=oc-sim-zoom-fit aria-label="Zoom to fit">%'),Ua=e.template("<span class=oc-sim-device-meta>"),Fa=e.template("<div class=oc-sim-picker-heading>Booted"),Wa=e.template("<div class=oc-sim-picker-heading>Available (will boot)"),Ha=e.template("<div class=oc-sim-picker-heading>Android — running"),Xa=e.template("<div class=oc-sim-picker-heading>Android — stopped"),ja=e.template("<div class=oc-sim-picker-empty>No simulators found. Create an AVD in Android Studio or a simulator in Xcode."),qa=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Detach simulator"),Ya=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Shut down "),Ka=e.template("<div class=oc-sim-picker><div class=oc-sim-picker-footer><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Add simulator…</span></button><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Refresh devices"),Za=e.template("<div class=oc-sim-menu-backdrop>"),Ga=e.template("<button type=button class=oc-sim-menu-item><span>Undo</span><span class=oc-sim-menu-shortcut>⌘Z"),Ja=e.template("<button type=button class=oc-sim-menu-item><span>Redo</span><span class=oc-sim-menu-shortcut>⇧⌘Z"),ze=e.template("<div class=oc-sim-menu-divider>"),Qa=e.template("<button type=button class=oc-sim-menu-item><span>Cut</span><span class=oc-sim-menu-shortcut>⌘X"),er=e.template("<button type=button class=oc-sim-menu-item><span>Copy</span><span class=oc-sim-menu-shortcut>⌘C"),tr=e.template("<button type=button class=oc-sim-menu-item><span>Paste</span><span class=oc-sim-menu-shortcut>⌘V"),nr=e.template("<button type=button class=oc-sim-menu-item><span>Delete</span><span class=oc-sim-menu-shortcut>⌫"),ir=e.template("<button type=button class=oc-sim-menu-item><span>Select all</span><span class=oc-sim-menu-shortcut>⌘A"),Oe=e.template("<span class=oc-sim-menu-check>✓"),ar=e.template("<button type=button class=oc-sim-menu-item><span>Use Mac clipboard when pasting"),rr=e.template("<button type=button class=oc-sim-menu-item><span>Get clipboard"),or=e.template("<button type=button class=oc-sim-menu-item><span>Send clipboard"),cr=e.template("<button type=button class=oc-sim-menu-item><span>Save screenshot"),sr=e.template("<button type=button class=oc-sim-menu-item><span>Annotate screenshot"),vn=e.template("<button type=button class=oc-sim-menu-item><span>"),lr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Light</span></button><button type=button class=oc-sim-menu-item><span>Dark"),dr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Appearance</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),ur=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Show on-screen keyboard</span></button><button type=button class=oc-sim-menu-item><span>Use hardware keyboard"),mr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Keyboard</span><span class=oc-sim-menu-arrow>›"),hr=e.template("<button type=button class=oc-sim-menu-item><span>Add photos, videos, or files…"),pr=e.template("<button type=button class=oc-sim-menu-item><span>Slow animations"),gr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Live</span></button><button type=button class=oc-sim-menu-item><span>9:41</span></button><button type=button class=oc-sim-menu-item><span>9:41, full signal and battery"),fr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Status bar</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),br=e.template("<button type=button class=oc-sim-menu-item><span>Home"),vr=e.template("<button type=button class=oc-sim-menu-item><span>Back"),Sr=e.template("<button type=button class=oc-sim-menu-item><span>Recents"),xr=e.template("<button type=button class=oc-sim-menu-item><span>Restart"),wr=e.template("<button type=button class=oc-sim-menu-item><span>Shut down"),yr=e.template("<button type=button class=oc-sim-menu-item><span>Delete AVD…"),$r=e.template("<button type=button class=oc-sim-menu-item><span>Launch emulator…"),kr=e.template("<button type=button class=oc-sim-menu-item><span>Refresh devices"),Cr=e.template("<button type=button class=oc-sim-menu-item>Zoom in"),_r=e.template("<button type=button class=oc-sim-menu-item>Zoom out"),Ar=e.template("<button type=button class=oc-sim-menu-item>Zoom to fit"),Er=e.template("<button type=button class=oc-sim-menu-item>Simulator settings…"),Lr=e.template("<div class=oc-sim-menu-pop>"),Vr=e.template("<div class=oc-sim-notice><strong>AXe is needed for taps, typing, and live control.</strong><span>The screen still updates through simctl.</span><code>brew install cameroncooke/axe/axe</code><button type=button>Check again"),Dr=e.template("<div class=oc-sim-notice><strong>Android SDK or adb is missing.</strong><span></span><a href=https://developer.android.com/studio target=_blank rel=noreferrer>Open Android Studio setup"),Tr=e.template('<div class=oc-sim-hardware><button type=button class="oc-sim-hardware-button oc-sim-volume-down"title="Volume down"aria-label="Volume down"></button><button type=button class="oc-sim-hardware-button oc-sim-volume-up"title="Volume up"aria-label="Volume up"></button><button type=button class="oc-sim-hardware-button oc-sim-power"title=Power aria-label=Power>'),Mr=e.template("<div class=oc-sim-screen-empty>"),zr=e.template("<img class=oc-sim-shot>"),Rr=e.template("<span class=oc-sim-ripple>"),Pr=e.template("<button type=button class=oc-sim-busy-cancel>Cancel"),Ir=e.template("<div class=oc-sim-busy><span class=oc-sim-spinner></span><span class=oc-sim-busy-text>"),Nr=e.template("<div class=oc-sim-bezel><div class=oc-sim-screen>"),Or=e.template("<div class=oc-sim-error>"),Br=e.template("<div class=oc-sim><div class=oc-sim-menurow><button type=button class=oc-sim-menu>Edit <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>Device <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>View <span class=oc-sim-menu-chevron>⌄</span></button><div class=oc-sim-zoom></div></div><div class=oc-sim-device-row><button type=button class=oc-sim-device><span class=oc-sim-device-text><span class=oc-sim-device-name></span></span><span class=oc-sim-chevron>⌄</span></button></div><div class=oc-sim-divider></div><div class=oc-sim-stage></div><div class=oc-sim-dockrow><div class=oc-sim-dock>"),Ur=e.template("<button type=button class=oc-sim-menu-item><span>Lock"),Fr=e.template("<button type=button class=oc-sim-menu-item><span>Rotate device"),Wr=e.template("<button type=button class=oc-sim-menu-item><span>Rename…"),Hr=e.template("<button type=button class=oc-sim-menu-item><span>Erase…"),Xr=e.template("<button type=button class=oc-sim-menu-item><span>Delete…"),jr=e.template("<button type=button class=oc-sim-menu-item><span>Add simulator…"),qr=e.template("<button type=button class=oc-sim-primary>Cancel"),Yr=e.template('<div class=oc-sim-empty><span class="oc-sim-spinner oc-sim-spinner-lg"></span><strong></strong><span>This can take a few seconds on the first boot.'),Kr=e.template("<span class=oc-sim-check>✓ Xcode and Simulator installed"),Zr=e.template("<span class=oc-sim-check>✓ Android SDK and adb installed"),Gr=e.template("<div class=oc-sim-empty><strong>Attach a simulator so OpenCode can see your app</strong><span>OpenCode will control this simulator and take screenshots of its entire screen.</span><span>Shut-down devices boot automatically.</span><button type=button class=oc-sim-primary>Attach simulator");const Jr={width:402,height:874,scale:3,orientation:"portrait"};function dt(t){return!!t&&typeof t=="object"&&"busy"in t&&("axe"in t||"android"in t||"settings"in t)}function Tt(t,a,i){return Math.min(i,Math.max(a,t))}function Qr(t){const a={width:20,height:20,viewBox:"0 0 20 20",fill:"none",stroke:"currentColor","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"};switch(t.name){case"home":return(()=>{var i=La();return e.spread(i,a,!0,!0),i})();case"back":return(()=>{var i=Va();return e.spread(i,a,!0,!0),i})();case"recents":return(()=>{var i=Da();return e.spread(i,a,!0,!0),i})();case"rotate":return(()=>{var i=Ta();return e.spread(i,a,!0,!0),i})();case"screenshot":return(()=>{var i=Ma();return e.spread(i,a,!0,!0),i})();case"record":return(()=>{var i=za();return e.spread(i,a,!0,!0),i})();case"annotate":return(()=>{var i=Ra();return e.spread(i,a,!0,!0),i})()}}function Ee(t){const a=Ae.usePlugin();return e.createComponent(a.ui.Tooltip,{get value(){return t.label},get children(){var i=Pa();return e.addEventListener(i,"click",t.onClick,!0),e.insert(i,e.createComponent(Qr,{get name(){return t.glyph}})),e.effect(c=>{var l=`oc-sim-dockbtn ${t.class??""}`,u=t.label,y=t.pressed,b=t.disabled;return l!==c.e&&e.className(i,c.e=l),u!==c.t&&e.setAttribute(i,"aria-label",c.t=u),y!==c.a&&e.setAttribute(i,"aria-pressed",c.a=y),b!==c.o&&(i.disabled=c.o=b),c},{e:void 0,t:void 0,a:void 0,o:void 0}),i}})}function Sn(t){const a=Ae.usePlugin();return e.createComponent(a.ui.Tooltip,{get value(){return t.label},get children(){return e.createComponent(a.ui.IconButton,{get icon(){return t.icon},get label(){return t.label},get onClick(){return t.onClick},get disabled(){return t.disabled},get pressed(){return t.pressed},get variant(){return t.variant??"ghost-muted"},get size(){return t.size??"normal"},get class(){return t.class}})}})}function eo(t){const[a,i]=o.createSignal($n()?"canvas":"video");let c,l;const[u,y]=o.createSignal(!1);return o.onMount(()=>{if(a()!=="canvas"||!c)return;const b=new kn(c,{onLive:()=>t.onLive(!0),onError:()=>{t.onLive(!1),b.stop(),l===b&&(l=void 0),i("video")}});l=b,y(!0)}),o.createEffect(()=>{const b=t.url;!u()||a()!=="canvas"||!l||l.start(b)}),o.onCleanup(()=>{l?.stop(),l=void 0}),e.createComponent(o.Show,{get when(){return a()==="canvas"},get fallback(){return e.createComponent(o.Show,{get when(){return t.fallbackUrl},children:b=>(()=>{var C=Na();return C.addEventListener("error",()=>t.onLive(!1)),C.addEventListener("loadeddata",R=>{t.onLive(!0),R.currentTarget.play().catch(()=>{})}),e.effect(R=>{var M=t.live?"true":"false",L=b();return M!==R.e&&e.setAttribute(C,"data-live",R.e=M),L!==R.t&&e.setAttribute(C,"src",R.t=L),R},{e:void 0,t:void 0}),C})()})},get children(){var b=Ia();return e.use(C=>{c=C},b),e.effect(()=>e.setAttribute(b,"data-live",t.live?"true":"false")),b}})}function to(t){const a=Ae.usePlugin(),i=()=>a.client.rpc(Pt),[c,l]=o.createSignal(),[u,y]=o.createSignal(),[b,C]=o.createSignal([]),[R,M]=o.createSignal(),[L,B]=o.createSignal(!1),[W,F]=o.createSignal(!1),[I,V]=o.createSignal(),[T,S]=o.createSignal({width:0,height:0}),[x,_]=o.createSignal(1),[N,X]=o.createSignal(),[Z,ee]=o.createSignal(),[ce,Ue]=o.createSignal(),[k,P]=o.createSignal(!1),[ue,Se]=o.createSignal(!1),[xe,be]=o.createSignal(!1),[Re,O]=o.createSignal("ios"),[G,de]=o.createSignal(),[ne,fe]=o.createSignal(!1),[m,h]=o.createSignal(!1),[E,D]=o.createSignal(),[z,J]=o.createSignal(),[ie,me]=o.createSignal(!1),[we,f]=o.createSignal(),[H,he]=o.createSignal(!1),[ye,ae]=o.createSignal(),[$e,ve]=o.createSignal(!1),[mt,Pe]=o.createSignal();let Ye,re=!1,Ie=!1,Ne=0,Fe,j,oe,Ke,Ze,We,Le,Ge=0;const v=()=>c()?.attached,ht=()=>c()?.streamUrl,He=()=>c()?.display??Jr,Je=()=>{const s=He(),d=v()?.kind==="android"?s.scale:1;return ea({width:s.width/d,height:s.height/d})},$=()=>!!(c()?.busy||L()),ke=()=>v()?.kind==="android"||c()?.kind==="android"||!!c()?.android?.phase,Nt=()=>c()?.android?.video??"png",Vn=()=>{const s=c()?.android;return!!s&&(!s.adb||!s.emulator)},Dn=()=>!ke()&&c()?.axe?.installed===!1,Ot=()=>R()??c()?.error,Tn=()=>He().width/He().height,pt=()=>oa(v()?.kind,v()?.name),Qe=()=>c()?.recording===!0,gt=()=>c()?.settings.macClipboard??!0,Mn=()=>{const s=ce()?.appearance;return s==="light"?"Light":s==="dark"?"Dark":"…"},zn=()=>{const s=ce()?.statusBar;return s==="live"?"Live":s==="9:41-full"||s==="9:41"?"9:41":"Custom"};let Bt,Ut=!1;o.createEffect(()=>{const s=gn(Nt());s!==Ut&&(Ut=s,Se(!1),P(!1))}),o.createEffect(()=>{const s=v()?.id;Qi(Bt,s)||(Bt=s,y(void 0),P(!1),Se(!1)),ht()||(P(!1),Se(!1))});function Q(s){X(void 0),ee(void 0),s()}async function Ft(){if(!(!v()||v().kind!=="ios"))try{Ue(await i().deviceOptions({}))}catch{}}function ft(s){ee(d=>d===s?void 0:s)}function et(s){ee(void 0),te(async()=>(await s(),await Ft(),i().state({})),{frameDelay:200,after:()=>X(void 0)})}function Wt(s){et(()=>i().setAppearance({appearance:s}))}function bt(s){et(()=>i().setStatusBar({mode:s}))}function Rn(){et(()=>i().setSlowAnimations({enabled:!ce()?.slowAnimations}))}function Ht(s){et(()=>i().setHardwareKeyboard({enabled:s}))}async function Pn(){const s=a.desktop;if(!s){M("Picking files needs the desktop app.");return}try{const d=await s.pick({multiple:!0,title:"Add photos, videos, or files"});if(d.length===0)return;et(async()=>{await i().addMedia({paths:[...d]}),a.toast.show({title:"Added to simulator",description:`${d.length} file${d.length===1?"":"s"}`})})}catch(d){M(le(d))}}function Xe(s,d){te(async()=>(await i().keyCombo({modifiers:s,keycode:d}),i().state({})),{frameDelay:200,after:()=>X(void 0)})}function In(){te(async()=>(await i().paste({fromMac:gt()}),i().state({})),{frameDelay:200,after:()=>X(void 0)})}function Nn(){te(()=>i().setSettings({macClipboard:!gt()}))}function Xt(s){te(async()=>{const d=await i().clipboard({action:s});return a.toast.show({title:s==="get"?"Copied from simulator":"Sent to simulator",description:s==="get"?d.text?d.text.slice(0,80):"The simulator clipboard is empty.":"The Mac clipboard is now on the simulator."}),i().state({})},{after:()=>X(void 0)})}function vt(s){const d=ca({menu:N(),pickerOpen:W()},s);X(d.menu),ee(void 0),F(d.pickerOpen)}const jt=o.createMemo(()=>{const s=T();if(!s.width||!s.height)return(Je()?480:320)*x();const d=Math.min(s.width-20,(s.height-20)*Tn()-14,ta(Je()));return Math.max(170,d)*x()}),St=o.createMemo(()=>na(jt(),Je()));function nt(s){_(d=>Tt(d+s,.5,2))}async function Te(){try{const s=await i().state({});re||l(s)}catch(s){!re&&!c()&&M(le(s))}}async function pe(){try{const s=await i().devices({});re||C(s)}catch(s){re||M(le(s))}}async function it(){if(!(re||Ie)&&!k()&&!(!v()||c()?.busy)&&!(typeof document<"u"&&document.hidden)){Ie=!0;try{const s=await i().screenshot({});re||(y(s),M(void 0))}catch(s){!re&&!k()&&M(le(s))}finally{Ie=!1}}}function xt(s=40){j&&clearTimeout(j),j=setTimeout(()=>{j=void 0,it()},s)}async function te(s,d={}){if(!L()){B(!0),M(void 0);try{const w=await s();dt(w)&&l(w),d.after?.(),xt(d.frameDelay)}catch(w){M(le(w))}finally{B(!1)}}}function qt(s="ios",d){F(!1),te(()=>i().attach({kind:s,id:d}),{frameDelay:350,after:()=>{pe()}})}function Yt(){te(()=>i().detach({}),{after:()=>{y(void 0),pe()}})}function Ce(s){te(()=>i().button({button:s}),{frameDelay:60})}let wt=!1;function Kt(){wt||(wt=!0,i().setVideo({kind:"png"}).then(s=>{dt(s)&&l(s)}).catch(s=>M(le(s))).finally(()=>{wt=!1}))}function Zt(){i().cancelBoot({}).then(s=>{dt(s)&&l(s)}).catch(s=>M(le(s)))}function Gt(){te(()=>i().rotate({direction:"right"}),{frameDelay:250,after:()=>{Te()}})}function On(){te(async()=>{await Te(),await pe(),await it()},{frameDelay:300})}function Jt(){!v()||$()||te(()=>i().shutdown({}),{after:()=>{y(void 0),pe()}})}function Bn(){!v()||$()||te(()=>i().restart({}),{after:()=>{y(void 0),pe(),Te()}})}function at(s){const d=v();d&&(F(!1),be(!1),X(void 0),ee(void 0),f(void 0),me(!1),J({mode:s,deviceName:d.name,...d.udid?{udid:d.udid}:{},id:d.id}))}function Un(){ie()||(J(void 0),f(void 0))}function Fn(s){const d=z();if(!d||ie())return;const w=d.udid??v()?.udid;me(!0),f(void 0),(d.mode==="rename"?i().rename({...w?{udid:w}:{},name:s??d.deviceName}):d.mode==="erase"?i().erase({...w?{udid:w}:{}}):d.mode==="delete"?i().deleteDevice({...w?{udid:w}:{}}):i().deleteAvd({name:d.id})).then(async _e=>{dt(_e)&&l(_e),J(void 0),me(!1),y(void 0),a.toast.show({title:{rename:"Simulator renamed",erase:"Simulator erased",delete:"Simulator deleted",delete_avd:"Android emulator deleted"}[d.mode],description:d.deviceName}),await pe(),await Te()}).catch(_e=>{f(le(_e)),me(!1)})}function yt(){!v()||$()||te(async()=>{const s=await i().saveScreenshot({open:!1});a.toast.show({title:"Screenshot saved",description:s.path})})}function $t(){!v()||$()||te(async()=>{const s=await i().screenshot({});y(s),ae(s.png),Pe(void 0),ve(!1),he(!0)})}function Wn(){$e()||(he(!1),ae(void 0),Pe(void 0))}function Hn(s){$e()||(ve(!0),Pe(void 0),i().saveScreenshot({open:!1,png:s}).then(d=>{he(!1),ve(!1),ae(void 0),a.toast.show({title:"Screenshot saved",description:d.path})}).catch(d=>{Pe(le(d)),ve(!1)}))}function Qt(){if(!(!v()||$())){if(Qe()){te(async()=>{const s=await i().stopRecording({});a.toast.show({title:"Recording saved",description:s.path}),await Te()});return}te(()=>i().startRecording({}))}}function Xn(){F(!1),te(async()=>{await i().addSimulator({}),a.toast.show({title:"Simulator app opened",description:"Use File > New Simulator to add a device."})})}async function en(s=Re()){const d=++Ne;fe(!0),D(void 0);try{const w=await i().deviceCreationOptions({platform:s});if(re||d!==Ne)return;de(se=>gi(se,s,w))}catch(w){!re&&d===Ne&&D(le(w))}finally{!re&&d===Ne&&fe(!1)}}function tn(){F(!1),X(void 0),J(void 0);const s=ke()?"android":"ios";O(s),de(void 0),D(void 0),be(!0),en(s)}function jn(s){h(!0),M(void 0),D(void 0),i().createDevice(s).then(async()=>{be(!1),h(!1),a.toast.show({title:s.platform==="ios"?"Simulator created":"Emulator created",description:`Booting and attaching ${s.name}…`}),await pe(),await Te()}).catch(d=>{D(le(d)),pe()}).finally(()=>h(!1))}function rt(s){const w=s.currentTarget.getBoundingClientRect();return{x:Tt((s.clientX-w.left)/w.width,0,1),y:Tt((s.clientY-w.top)/w.height,0,1)}}function nn(s){V({x:s.x*100,y:s.y*100,id:Date.now()}),oe&&clearTimeout(oe),oe=setTimeout(()=>V(void 0),520)}function an(s){nn(s),te(()=>i().tap({x:s.x,y:s.y,unit:"percent"}),{frameDelay:40})}function kt(s,d){(s==="down"?i().touchDown({x:d.x,y:d.y,unit:"percent"}):s==="move"?i().touchMove({x:d.x,y:d.y,unit:"percent"}):i().touchUp({x:d.x,y:d.y,unit:"percent"})).catch(se=>M(le(se)))}function qn(s,d,w){te(()=>i().swipe({startX:s.startX,startY:s.startY,endX:d,endY:w,unit:"percent",duration:.25}),{frameDelay:60})}function Yn(s){if($()||!v()||s.button>0)return;const d=s.currentTarget;try{d.setPointerCapture(s.pointerId)}catch{}const w=rt(s),se=c()?.liveTouch===!0;Le={startX:w.x,startY:w.y,x:w.x,y:w.y,moved:!1,live:se,sentX:w.x,sentY:w.y},nn(w),se&&kt("down",w)}function Kn(s){const d=Le;if(!d)return;const w=rt(s);d.x=w.x,d.y=w.y,Math.hypot(w.x-d.startX,w.y-d.startY)>=.006&&(d.moved=!0),d.live&&(w.x===d.sentX&&w.y===d.sentY||(d.sentX=w.x,d.sentY=w.y,kt("move",w)))}function Zn(s){const d=Le;if(Le=void 0,!d)return;const w=rt(s),se=Math.hypot(w.x-d.startX,w.y-d.startY)>=.014;if(Ge=Date.now()+400,d.live){kt("up",w),xt(30);return}if(se){qn(d,w.x,w.y);return}an(w)}function Gn(s){Date.now()<Ge||$()||!v()||an(rt(s))}function Jn(){const s=Le;Le=void 0,s?.live&&(i().touchUp({}).catch(d=>M(le(d))),xt(30))}o.createEffect(()=>{N()==="device"&&v()?.kind==="ios"?Ft():ee(void 0)}),o.onMount(()=>{(async()=>(await Te(),await pe(),await it()))(),Fe=setInterval(()=>{it()},120),Ke=i().events.on("changed",s=>{re||l(s.data.state)}),Ze=i().events.on("activity",s=>{!re&&s.data.active&&Te()}),We=new ResizeObserver(s=>{const d=s[0]?.contentRect;d&&S({width:d.width,height:d.height})}),Ye&&We.observe(Ye)}),o.onCleanup(()=>{re=!0,Fe&&clearInterval(Fe),j&&clearTimeout(j),oe&&clearTimeout(oe),Ke?.(),Ze?.(),We?.disconnect()});const ot=()=>fn(b(),"ios"),ct=()=>fn(b(),"android"),st=s=>{const d=s.id===v()?.id;return(()=>{var w=Oa(),se=w.firstChild,_e=se.nextSibling,tt=_e.nextSibling;return w.$$click=()=>qt(s.kind,s.id),e.setAttribute(w,"data-current",d?"true":"false"),e.insert(se,()=>s.name),e.insert(_e,()=>s.runtime),e.insert(tt,d?"✓":""),w})()};return(()=>{var s=Br(),d=s.firstChild,w=d.firstChild,se=w.nextSibling,_e=se.nextSibling,tt=_e.nextSibling,Ct=d.nextSibling,_t=Ct.firstChild,rn=_t.firstChild,Qn=rn.firstChild,ei=Ct.nextSibling,Ve=ei.nextSibling,on=Ve.nextSibling,ti=on.firstChild;return w.$$click=()=>vt("edit"),se.$$click=()=>vt("device"),_e.$$click=()=>vt("view"),e.insert(tt,e.createComponent(Sn,{icon:"outline-magnifier-minus",label:"Zoom out",get disabled(){return x()<=.5},onClick:()=>nt(-.15)}),null),e.insert(tt,e.createComponent(a.ui.Tooltip,{value:"Zoom to fit",get children(){var p=Ba(),r=p.firstChild;return p.$$click=()=>_(1),e.insert(p,()=>Math.round(x()*100),r),p}}),null),e.insert(tt,e.createComponent(Sn,{icon:"outline-magnifier-plus",label:"Zoom in",get disabled(){return x()>=2},onClick:()=>nt(.15)}),null),_t.$$click=()=>{const p=!W(),r=sa({menu:N(),pickerOpen:W()});X(r.menu),F(r.pickerOpen),p&&pe()},e.insert(Qn,()=>v()?.name??"Choose simulator"),e.insert(rn,e.createComponent(o.Show,{get when(){return v()},get children(){var p=Ua();return e.insert(p,(()=>{var r=e.memo(()=>v().kind==="android");return()=>r()?e.memo(()=>!!(v().runtime&&v().runtime!=="Android"))()?`Android · ${v().runtime}`:"Android":v().runtime})()),p}}),null),e.insert(Ct,e.createComponent(o.Show,{get when(){return W()},get children(){var p=Ka(),r=p.firstChild,g=r.firstChild,A=g.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return ot().booted.length>0},get children(){return[Fa(),e.createComponent(o.For,{get each(){return ot().booted},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ot().available.length>0},get children(){return[Wa(),e.createComponent(o.For,{get each(){return ot().available},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().booted.length>0},get children(){return[Ha(),e.createComponent(o.For,{get each(){return ct().booted},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().available.length>0},get children(){return[Xa(),e.createComponent(o.For,{get each(){return ct().available},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return b().length===0},get children(){return ja()}}),r),g.$$click=tn,e.insert(r,e.createComponent(o.Show,{get when(){return v()},get children(){return[(()=>{var U=qa();return U.$$click=()=>{F(!1),Yt()},U})(),(()=>{var U=Ya(),q=U.firstChild;return q.firstChild,U.$$click=()=>{F(!1),Jt()},e.insert(q,()=>v().name,null),U})()]}}),A),A.$$click=()=>{pe()},p}}),null),e.insert(s,e.createComponent(o.Show,{get when(){return N()},get children(){return[(()=>{var p=Za();return p.$$click=()=>X(void 0),p})(),(()=>{var p=Lr();return e.insert(p,e.createComponent(o.Show,{get when(){return N()==="edit"},get children(){return[e.createComponent(o.Show,{get when(){return e.memo(()=>!!v())()&&!ke()},get children(){return[(()=>{var r=Ga();return r.$$click=()=>Xe([227],29),e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=Ja();return r.$$click=()=>Xe([227,225],29),e.effect(()=>r.disabled=!v()||$()),r})(),ze(),(()=>{var r=Qa();return r.$$click=()=>Xe([227],27),e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=er();return r.$$click=()=>Xe([227],6),e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=tr();return r.$$click=In,e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=nr();return r.$$click=()=>Xe([],42),e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=ir();return r.$$click=()=>Xe([227],4),e.effect(()=>r.disabled=!v()||$()),r})(),ze(),(()=>{var r=ar();return r.firstChild,r.$$click=Nn,e.insert(r,e.createComponent(o.Show,{get when(){return gt()},get children(){return Oe()}}),null),e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=rr();return r.$$click=()=>Xt("get"),e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=or();return r.$$click=()=>Xt("send"),e.effect(()=>r.disabled=!v()||$()),r})(),ze()]}}),(()=>{var r=cr();return r.$$click=()=>Q(()=>yt()),e.effect(()=>r.disabled=!v()||$()),r})(),(()=>{var r=sr();return r.$$click=()=>Q(()=>$t()),e.effect(()=>r.disabled=!v()||$()),r})(),e.createComponent(o.Show,{get when(){return!ke()},get children(){var r=vn(),g=r.firstChild;return r.$$click=()=>Q(Qt),e.insert(g,()=>Qe()?"Stop recording":"Record video"),e.effect(()=>r.disabled=!v()||$()),r}})]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return N()==="device"},get children(){return[(()=>{var r=vn(),g=r.firstChild;return r.$$click=()=>Q(()=>{v()?Yt():(pe(),F(!0))}),e.insert(g,()=>v()?"Detach simulator":"Attach simulator"),e.effect(()=>r.disabled=$()),r})(),e.createComponent(o.Show,{get when(){return e.memo(()=>!!v())()&&!ke()},get children(){return[(()=>{var r=dr(),g=r.firstChild,A=g.firstChild,U=A.nextSibling;return g.$$click=()=>ft("appearance"),e.insert(U,Mn),e.insert(r,e.createComponent(o.Show,{get when(){return Z()==="appearance"},get children(){var q=lr(),Y=q.firstChild;Y.firstChild;var ge=Y.nextSibling;return ge.firstChild,Y.$$click=()=>Wt("light"),e.insert(Y,e.createComponent(o.Show,{get when(){return ce()?.appearance==="light"},get children(){return Oe()}}),null),ge.$$click=()=>Wt("dark"),e.insert(ge,e.createComponent(o.Show,{get when(){return ce()?.appearance==="dark"},get children(){return Oe()}}),null),q}}),null),e.effect(()=>g.disabled=$()),r})(),(()=>{var r=mr(),g=r.firstChild;return g.$$click=()=>ft("keyboard"),e.insert(r,e.createComponent(o.Show,{get when(){return Z()==="keyboard"},get children(){var A=ur(),U=A.firstChild,q=U.nextSibling;return U.$$click=()=>Ht(!1),q.$$click=()=>Ht(!0),A}}),null),e.effect(()=>g.disabled=$()),r})(),(()=>{var r=hr();return r.$$click=()=>{Pn()},e.effect(()=>r.disabled=$()),r})(),ze(),(()=>{var r=pr();return r.firstChild,r.$$click=Rn,e.insert(r,e.createComponent(o.Show,{get when(){return ce()?.slowAnimations},get children(){return Oe()}}),null),e.effect(()=>r.disabled=$()),r})(),(()=>{var r=fr(),g=r.firstChild,A=g.firstChild,U=A.nextSibling;return g.$$click=()=>ft("status"),e.insert(U,zn),e.insert(r,e.createComponent(o.Show,{get when(){return Z()==="status"},get children(){var q=gr(),Y=q.firstChild;Y.firstChild;var ge=Y.nextSibling;ge.firstChild;var je=ge.nextSibling;return je.firstChild,Y.$$click=()=>bt("live"),e.insert(Y,e.createComponent(o.Show,{get when(){return ce()?.statusBar==="live"},get children(){return Oe()}}),null),ge.$$click=()=>bt("9:41"),e.insert(ge,e.createComponent(o.Show,{get when(){return ce()?.statusBar==="9:41"},get children(){return Oe()}}),null),je.$$click=()=>bt("9:41-full"),e.insert(je,e.createComponent(o.Show,{get when(){return ce()?.statusBar==="9:41-full"},get children(){return Oe()}}),null),q}}),null),e.effect(()=>g.disabled=$()),r})(),ze()]}}),e.createComponent(o.Show,{get when(){return v()},get children(){return[(()=>{var r=br();return r.$$click=()=>Q(()=>Ce("home")),e.effect(()=>r.disabled=$()),r})(),e.createComponent(o.Show,{get when(){return ke()},get fallback(){return[(()=>{var r=Ur();return r.$$click=()=>Q(()=>Ce("lock")),e.effect(()=>r.disabled=$()),r})(),(()=>{var r=Fr();return r.$$click=()=>Q(Gt),e.effect(()=>r.disabled=!pt()||$()),r})()]},get children(){return[(()=>{var r=vr();return r.$$click=()=>Q(()=>Ce("back")),e.effect(()=>r.disabled=$()),r})(),(()=>{var r=Sr();return r.$$click=()=>Q(()=>Ce("recents")),e.effect(()=>r.disabled=$()),r})()]}}),(()=>{var r=xr();return r.$$click=()=>Q(Bn),e.effect(()=>r.disabled=$()),r})(),(()=>{var r=wr();return r.$$click=()=>Q(Jt),e.effect(()=>r.disabled=$()),r})(),ze(),e.createComponent(o.Show,{get when(){return ke()},get fallback(){return[(()=>{var r=Wr();return r.$$click=()=>Q(()=>at("rename")),e.effect(()=>r.disabled=$()),r})(),(()=>{var r=Hr();return r.$$click=()=>Q(()=>at("erase")),e.effect(()=>r.disabled=$()),r})(),(()=>{var r=Xr();return r.$$click=()=>Q(()=>at("delete")),e.effect(()=>r.disabled=$()),r})()]},get children(){var r=yr();return r.$$click=()=>Q(()=>at("delete_avd")),e.effect(()=>r.disabled=$()),r}}),ze()]}}),e.createComponent(o.Show,{get when(){return ke()},get fallback(){return(()=>{var r=jr();return r.$$click=()=>Q(tn),r})()},get children(){var r=$r();return r.$$click=()=>Q(()=>{pe(),F(!0)}),r}}),(()=>{var r=kr();return r.$$click=()=>Q(On),e.effect(()=>r.disabled=$()),r})()]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return N()==="view"},get children(){return[(()=>{var r=Cr();return r.$$click=()=>Q(()=>nt(.15)),e.effect(()=>r.disabled=x()>=2),r})(),(()=>{var r=_r();return r.$$click=()=>Q(()=>nt(-.15)),e.effect(()=>r.disabled=x()<=.5),r})(),(()=>{var r=Ar();return r.$$click=()=>Q(()=>_(1)),r})(),ze(),(()=>{var r=Er();return r.$$click=()=>Q(()=>a.layout.settings("ios-simulator")),r})()]}}),null),e.effect(r=>e.setStyleProperty(p,"left",N()==="device"?"36px":N()==="view"?"84px":"0px")),p})()]}}),Ve),e.insert(s,e.createComponent(o.Show,{get when(){return Dn()},get children(){var p=Vr(),r=p.firstChild,g=r.nextSibling,A=g.nextSibling,U=A.nextSibling;return U.$$click=()=>qt("ios"),p}}),Ve),e.insert(s,e.createComponent(o.Show,{get when(){return Vn()},get children(){var p=Dr(),r=p.firstChild,g=r.nextSibling;return e.insert(g,()=>c()?.android?.error??"Install Android Studio and the Android SDK to use emulators."),p}}),Ve),e.use(p=>{Ye=p},Ve),e.insert(Ve,e.createComponent(o.Show,{get when(){return v()},get fallback(){return e.createComponent(o.Show,{get when(){return $()},get fallback(){return(()=>{var p=Gr(),r=p.firstChild,g=r.nextSibling,A=g.nextSibling,U=A.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return c()?.axe?.installed},get children(){return Kr()}}),U),e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!c()?.android?.adb)()&&c()?.android?.emulator},get children(){return Zr()}}),U),U.$$click=()=>{pe(),F(!0)},e.effect(()=>U.disabled=$()),p})()},get children(){var p=Yr(),r=p.firstChild,g=r.nextSibling;return g.nextSibling,e.insert(g,(()=>{var A=e.memo(()=>!!c()?.android?.phase);return()=>A()?"Booting the Android emulator…":c()?.action==="attach"||c()?.action==="boot"?"Booting the simulator…":"Working…"})()),e.insert(p,e.createComponent(o.Show,{get when(){return c()?.android?.phase},get children(){var A=qr();return A.$$click=Zt,A}}),null),p}})},get children(){var p=Nr(),r=p.firstChild;return e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!v())()&&!ke()},get children(){var g=Tr(),A=g.firstChild,U=A.nextSibling,q=U.nextSibling;return A.$$click=()=>Ce("volume-down"),U.$$click=()=>Ce("volume-up"),q.$$click=()=>Ce("lock"),e.effect(Y=>{var ge=He().orientation,je=Je()?"tablet":"phone",cn=$(),sn=$(),ln=$();return ge!==Y.e&&e.setAttribute(g,"data-orientation",Y.e=ge),je!==Y.t&&e.setAttribute(g,"data-kind",Y.t=je),cn!==Y.a&&(A.disabled=Y.a=cn),sn!==Y.o&&(U.disabled=Y.o=sn),ln!==Y.i&&(q.disabled=Y.i=ln),Y},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),g}}),r),r.$$contextmenu=g=>g.preventDefault(),r.$$click=Gn,r.addEventListener("pointercancel",Jn),r.$$pointerup=Zn,r.$$pointermove=Kn,r.$$pointerdown=Yn,e.insert(r,e.createComponent(o.Show,{get when(){return ia({hasFrame:!!u(),live:k(),painted:ue()})},get children(){var g=Mr();return e.insert(g,e.createComponent(o.Show,{get when(){return L()||c()?.busy},fallback:"Waiting for the screen…",children:"Working…"})),g}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return u()},get children(){var g=zr();return g.addEventListener("dragstart",A=>A.preventDefault()),e.setAttribute(g,"draggable",!1),e.effect(A=>{var U=`data:image/png;base64,${u().png}`,q=`${v()?.name??"iOS Simulator"} screen`;return U!==A.e&&e.setAttribute(g,"src",A.e=U),q!==A.t&&e.setAttribute(g,"alt",A.t=q),A},{e:void 0,t:void 0}),g}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return v()?.id},keyed:!0,get children(){return e.createComponent(o.Show,{get when(){return ke()},get fallback(){return e.createComponent(o.Show,{get when(){return ht()},children:g=>e.createComponent(eo,{get url(){return g()},get fallbackUrl(){return c()?.streamFallbackUrl},get live(){return k()},onLive:A=>P(A)})})},get children(){return e.createComponent(o.Show,{get when(){return ht()},children:g=>e.createComponent(o.Show,{get when(){return gn(Nt())},get fallback(){return e.createComponent(ci,{get url(){return g()},get live(){return k()},onLive:A=>P(A),onPainted:()=>Se(!0)})},get children(){return e.createComponent(da,{get url(){return g()},get live(){return k()},onLive:A=>P(A),onPainted:()=>Se(!0),onUnavailable:Kt,onFailed:Kt})}})})}})}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return I()},get children(){var g=Rr();return e.effect(A=>{var U=`${I().x}%`,q=`${I().y}%`;return U!==A.e&&e.setStyleProperty(g,"left",A.e=U),q!==A.t&&e.setStyleProperty(g,"top",A.t=q),A},{e:void 0,t:void 0}),g}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return $()},get children(){var g=Ir(),A=g.firstChild,U=A.nextSibling;return g.$$click=q=>q.stopPropagation(),e.insert(U,(()=>{var q=e.memo(()=>c()?.actor==="agent");return()=>q()?"Agent is using this device":e.memo(()=>c()?.action==="boot")()?"Booting the device…":e.memo(()=>c()?.action==="create")()?"Creating the device…":c()?.action??"Working…"})()),e.insert(g,e.createComponent(o.Show,{get when(){return c()?.android?.phase},get children(){var q=Pr();return q.$$click=Y=>{Y.stopPropagation(),Zt()},q}}),null),g}}),null),e.effect(g=>{var A=Je()?"tablet":"phone",U=`width: ${jt()}px; padding: ${St().padding}px; border-radius: ${St().bezelRadius}px`,q=`aspect-ratio: ${He().width} / ${He().height}; border-radius: ${St().screenRadius}px`,Y=$()?"true":"false";return A!==g.e&&e.setAttribute(p,"data-kind",g.e=A),g.t=e.style(p,U,g.t),g.a=e.style(r,q,g.a),Y!==g.o&&e.setAttribute(r,"data-busy",g.o=Y),g},{e:void 0,t:void 0,a:void 0,o:void 0}),p}})),e.insert(s,e.createComponent(o.Show,{get when(){return Ot()},get children(){var p=Or();return e.insert(p,Ot),p}}),on),e.insert(ti,e.createComponent(o.Show,{get when(){return ke()},get fallback(){return[e.createComponent(Ee,{glyph:"home",label:"Home",get disabled(){return!v()||$()},onClick:()=>Ce("home")}),e.createComponent(Ee,{glyph:"rotate",get label(){return pt()?"Rotate the device":"Rotation needs an Android emulator, iPhone Duo, or physical device"},get disabled(){return!pt()||$()},onClick:Gt}),e.createComponent(Ee,{glyph:"screenshot",label:"Screenshot",get disabled(){return!v()||$()},onClick:()=>yt()}),e.createComponent(Ee,{glyph:"record",get label(){return Qe()?"Stop recording":"Record video"},get pressed(){return Qe()},get class(){return Qe()?"oc-sim-recording":void 0},get disabled(){return!v()||$()},onClick:Qt}),e.createComponent(Ee,{glyph:"annotate",label:"Annotate",get disabled(){return!v()||$()},onClick:()=>$t()})]},get children(){return[e.createComponent(Ee,{glyph:"home",label:"Home",get disabled(){return!v()||$()},onClick:()=>Ce("home")}),e.createComponent(Ee,{glyph:"back",label:"Back",get disabled(){return!v()||$()},onClick:()=>Ce("back")}),e.createComponent(Ee,{glyph:"recents",label:"Recents",get disabled(){return!v()||$()},onClick:()=>Ce("recents")}),e.createComponent(Ee,{glyph:"screenshot",label:"Screenshot",get disabled(){return!v()||$()},onClick:()=>yt()}),e.createComponent(Ee,{glyph:"annotate",label:"Annotate",get disabled(){return!v()||$()},onClick:()=>$t()})]}})),e.insert(s,e.createComponent(Ci,{get open(){return xe()},get platform(){return Re()},get choices(){return G()},get existingNames(){return b().map(p=>p.name)},get loading(){return ne()},get submitting(){return m()},get error(){return E()},onClose:()=>{be(!1),D(void 0)},onPlatformChange:p=>{O(p),D(void 0),en(p)},onCreate:jn,onOpenSimulatorApp:()=>{be(!1),Xn()}}),null),e.insert(s,e.createComponent(Mi,{get open(){return z()!==void 0},get mode(){return z()?.mode??"rename"},get deviceName(){return z()?.deviceName??""},get submitting(){return ie()},get error(){return we()},onClose:Un,onSubmit:Fn}),null),e.insert(s,e.createComponent(ji,{get open(){return H()},get png(){return ye()},get deviceName(){return v()?.name??"Simulator"},get saving(){return $e()},get error(){return mt()},onClose:Wn,onSave:Hn}),null),e.effect(p=>{var r=N()==="edit"?"true":"false",g=N()==="device"?"true":"false",A=N()==="view"?"true":"false",U=W(),q=x()>1?"auto":"hidden",Y=x()>1?"flex-start":"center",ge=x()>1?"flex-start":"center";return r!==p.e&&e.setAttribute(w,"data-open",p.e=r),g!==p.t&&e.setAttribute(se,"data-open",p.t=g),A!==p.a&&e.setAttribute(_e,"data-open",p.a=A),U!==p.o&&e.setAttribute(_t,"aria-expanded",p.o=U),q!==p.i&&e.setStyleProperty(Ve,"overflow",p.i=q),Y!==p.n&&e.setStyleProperty(Ve,"align-items",p.n=Y),ge!==p.s&&e.setStyleProperty(Ve,"justify-content",p.s=ge),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),s})()}e.delegateEvents(["click","pointerdown","pointermove","pointerup","contextmenu"]);const ut={scale:.5,bitrate:4e6,androidWidth:540,macClipboard:!0},no=.25,io=1,ao=2e6,ro=12e6,oo=360,co=1080,En=[.25,.35,.5,.75,1],Ln=[2e6,4e6,6e6,8e6,12e6],so=[360,540,720,1080];function It(t,a,i,c){const l=new Set(t);return Number.isFinite(a)&&a>=i&&a<=c&&l.add(a),[...l].sort((u,y)=>u-y)}function lo(t){return It(En,t,no,io)}function uo(t){return It(Ln,t,ao,ro)}function mo(t){return It(so,t,oo,co)}var ho=e.template("<div class=oc-sim-settings-retry>"),po=e.template("<div><div class=oc-sim-settings-note>Changing a value restarts the iOS stream."),xn=e.template("<div class=oc-sim-settings-error>"),go=e.template("<div><div class=oc-sim-settings-note>Android mirrors scrcpy H.264 first, then screenrecord H.264, then PNG. Lower widths and bitrates are smoother; higher values are sharper.");function fo(){const t=Ae.usePlugin(),a=()=>t.client.rpc(Pt),[i,c]=o.createSignal(ut),[l,u]=o.createSignal(!1),[y,b]=o.createSignal(!0),[C,R]=o.createSignal(!1),[M,L]=o.createSignal();let B=0;const W=o.createMemo(()=>lo(i().scale).map(S=>({value:String(S),label:`${Math.round(S*100)}%${En.some(x=>x===S)?"":" (custom)"}`}))),F=o.createMemo(()=>uo(i().bitrate).map(S=>({value:String(S),label:`${S/1e6} Mbps${Ln.some(x=>x===S)?"":" (custom)"}`}))),I=o.createMemo(()=>mo(i().androidWidth).map(S=>({value:String(S),label:`${S}px`})));async function V(){const S=++B;b(!0);try{const x=await a().state({});if(S!==B)return;c(x.settings),R(!0),L(void 0)}catch(x){if(S!==B)return;R(!1),L(le(x))}finally{S===B&&b(!1)}}async function T(S){if(!C()||l())return;const x=i();c({...i(),...S}),u(!0),L(void 0);try{const _=await a().setSettings(S);c(_.settings),L(_.error)}catch(_){c(x),L(le(_))}finally{u(!1)}}return o.onMount(()=>{V();const S=a().events.on("changed",x=>{c(x.data.state.settings)});o.onCleanup(S)}),e.createComponent(t.ui.SettingsLayout,{title:"Simulator",description:"Live screen quality for the iOS and Android simulator pane.",get children(){return[e.createComponent(t.ui.SettingsSection,{title:"iOS streaming",get footer(){return(()=>{var S=po();return S.firstChild,e.insert(S,e.createComponent(o.Show,{get when(){return M()},children:x=>(()=>{var _=xn();return e.insert(_,x),_})()}),null),e.insert(S,e.createComponent(o.Show,{get when(){return e.memo(()=>!C())()&&M()},get children(){var x=ho();return e.insert(x,e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get busy(){return y()},get disabled(){return y()},onClick:()=>{V()},children:"Retry"})),x}}),null),S})()},get children(){return[e.createComponent(t.ui.SettingsRow,{id:"stream-resolution",title:"Resolution",description:"Higher values are sharper but use more bandwidth and GPU.",get children(){return e.createComponent(t.ui.Select,{label:"Resolution",get options(){return W()},get value(){return String(i().scale)},onChange:S=>{T({scale:Number(S)})},get disabled(){return!C()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"stream-bitrate",title:"Bitrate",description:"Higher values preserve detail in motion; lower values use less bandwidth.",get children(){return e.createComponent(t.ui.Select,{label:"Bitrate",get options(){return F()},get value(){return String(i().bitrate)},onChange:S=>{T({bitrate:Number(S)})},get disabled(){return!C()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"stream-reset",title:"Reset iOS defaults",description:"Return to 50% resolution and 4 Mbps.",get children(){return e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get disabled(){return!C()||l()},onClick:()=>{T({scale:ut.scale,bitrate:ut.bitrate})},children:"Reset"})}})]}}),e.createComponent(t.ui.SettingsSection,{title:"Android streaming",get footer(){return(()=>{var S=go();return S.firstChild,e.insert(S,e.createComponent(o.Show,{get when(){return M()},children:x=>(()=>{var _=xn();return e.insert(_,x),_})()}),null),S})()},get children(){return[e.createComponent(t.ui.SettingsRow,{id:"android-width",title:"Mirror width",description:"Width of the H.264/PNG mirror. Height follows the emulator display.",get children(){return e.createComponent(t.ui.Select,{label:"Android mirror width",get options(){return I()},get value(){return String(i().androidWidth)},onChange:S=>{T({androidWidth:Number(S)})},get disabled(){return!C()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"android-bitrate",title:"Video bitrate",description:"Bandwidth for scrcpy and screenrecord. Shared with the iOS stream.",get children(){return e.createComponent(t.ui.Select,{label:"Android video bitrate",get options(){return F()},get value(){return String(i().bitrate)},onChange:S=>{T({bitrate:Number(S)})},get disabled(){return!C()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"android-reset",title:"Reset Android defaults",description:"Return to a 540px wide mirror.",get children(){return e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get disabled(){return!C()||l()},onClick:()=>{T({androidWidth:ut.androidWidth})},children:"Reset"})}})]}})]}})}const bo=`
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
`,vo={id:"simulator",get title(){return"Simulator"},closable:"compact",fallback:!0,tabbable:!0},So=Ae.Plugin.define({setup(t){t.add(Ae.Style,bo),t.add(Ae.Panel,{id:"simulator",region:"side",width:520,mobile:{title:"Simulator",order:42,kind:"menu",icon:"monitor",cached:!0},list:l=>l.open.includes("simulator")?[vo]:[],render:l=>e.createComponent(to,{get sessionID(){return l.session.id}})}),t.add(Ae.SettingsPage,{id:"ios-simulator",get title(){return"Simulator"},icon:"monitor",entries:[{id:"stream-resolution",title:"iOS stream resolution",description:"Sharpness of the live iOS simulator stream"},{id:"stream-bitrate",title:"iOS stream bitrate",description:"Bandwidth used by the live iOS simulator stream"},{id:"android-width",title:"Android mirror width",description:"Width of the Android H.264 or PNG mirror"},{id:"android-bitrate",title:"Android video bitrate",description:"Bandwidth for scrcpy or screenrecord H.264"},{id:"android-reset",title:"Android mirror defaults",description:"Reset the Android mirror to 540px"}],render:()=>e.createComponent(fo,{})}),t.add(Ae.Command,{id:"settings",title:"Simulator Settings",description:"Change iOS stream quality and the Android mirror width",group:"View",keywords:"simulator ios android stream resolution bitrate quality",run:()=>t.layout.settings("ios-simulator")});const a=()=>{const l=t.sessions.current();if(!l){t.toast.show({title:"Open a session",description:"The Simulator pane lives beside a session."});return}t.layout.open(`${t.id}:simulator`,l,{tab:"select",background:!0})};t.add(Ae.Command,{id:"open",title:"Open Simulator",description:"Show or attach an iOS simulator or Android emulator beside this session",group:"View",keywords:"ios android simulator xcode device iphone ipad emulator avd",bind:"mod+alt+i",run:a}),t.add(Ae.MenuItem,{menu:"session.panel",id:"simulator",title:"Simulator",description:"Mirror and control an iOS simulator or Android emulator",icon:"monitor",order:30,run:a});const c=t.client.rpc(Pt).events.on("activity",l=>{if(!l.data.active)return;const u=t.sessions.list().find(y=>y.id===l.data.sessionID);u&&t.layout.open(`${t.id}:simulator`,u,{tab:"select",background:!0})});return()=>c()}});exports.default=So;
