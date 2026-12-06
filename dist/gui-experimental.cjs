"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),Ae=require("@opencode/plugin/gui"),o=require("solid-js"),t=require("effect"),ni=require("@opencode/plugin/rpc"),ii=32*1024*1024;class ai{tail=new Uint8Array(0);push(a){const i=new Uint8Array(this.tail.length+a.length);i.set(this.tail),i.set(a,this.tail.length);const c=[];let l=0;for(;i.length-l>=4;){const u=new DataView(i.buffer,i.byteOffset+l,4).getUint32(0);if(u>ii)throw new Error(`Android frame is too large: ${u} bytes.`);if(i.length-l-4<u)break;c.push(i.slice(l+4,l+4+u)),l+=4+u}return this.tail=i.slice(l),c}}var ri=e.template("<canvas class=oc-sim-stream>");const dn=[250,500,1e3,2e3,3e3],oi=3e3;function ci(n){let a;const[i,c]=o.createSignal(!1);let l=!1,u=0,$,f,_,z=!1,M,Z=!1;function D(U){Z!==U&&(Z=U,n.onLive(U))}async function N(U){if(z){M=U;return}z=!0;try{const A=new ArrayBuffer(U.byteLength);new Uint8Array(A).set(U);const T=await createImageBitmap(new Blob([A],{type:"image/png"}));if(l){T.close();return}a&&((a.width!==T.width||a.height!==T.height)&&(a.width=T.width,a.height=T.height),a.getContext("2d",{alpha:!1})?.drawImage(T,0,0,a.width,a.height)),T.close(),i()||n.onPainted?.(),c(!0),D(!0),_&&clearTimeout(_),_=setTimeout(()=>{l||D(!1)},oi)}catch{}finally{if(z=!1,M&&!l){const A=M;M=void 0,N(A)}}}function I(U){u+=1;const A=u;$?.abort(),$=void 0,f&&clearTimeout(f),f=void 0,M=void 0;let T=0;const x=async()=>{if(l||u!==A)return;$=new AbortController;try{const W=await fetch(U,{signal:$.signal,cache:"no-store",credentials:"omit"});if(!W.ok||!W.body)throw new Error(`The Android stream responded with ${W.status}.`);const k=W.body.getReader(),X=new ai;for(;!l&&u===A;){const{value:Y,done:Q}=await k.read();if(Q)break;if(Y)for(const te of X.push(Y))z?M=te:N(te)}}catch{}if(l||u!==A)return;const v=dn[Math.min(T,dn.length-1)];T+=1,f=setTimeout(()=>{x()},v)};x()}return o.createEffect(()=>{const U=n.url;!U||typeof createImageBitmap!="function"||I(U)}),o.onCleanup(()=>{l=!0,u+=1,$?.abort(),f&&clearTimeout(f),_&&clearTimeout(_),f=void 0,_=void 0,M=void 0}),(()=>{var U=ri();return e.use(A=>{a=A},U),e.effect(A=>{var T=n.live?"true":"false",x=i()?"true":"false";return T!==A.e&&e.setAttribute(U,"data-live",A.e=T),x!==A.t&&e.setAttribute(U,"data-painted",A.t=x),A},{e:void 0,t:void 0}),U})()}function Mt(n,a){return a.find(i=>i.id===n)?.deviceTypes??[]}function si(n,a,i){return Mt(a,n).find(c=>c.id===i)?.name??"New Simulator"}function li(n){const a=n.reduce((c,l)=>l.deviceTypes.length>0&&(c===void 0||l.deviceTypes.length>c.deviceTypes.length)?l:c,void 0),i=a?.deviceTypes[0];if(!(!a||!i))return{runtimeId:a.id,deviceTypeId:i.id,name:i.name}}function di(n,a,i){const c=n[0],l=a.find(u=>u.id==="pixel_9"||/^pixel 9$/i.test(u.name.trim()))??a.find(u=>/pixel/i.test(`${u.id} ${u.name}`))??a[0];if(!(!c||!l))return{image:c,deviceId:l.id,name:yn(l,i)}}function ui(n,a,i){return Mt(a,n).some(c=>c.id===i)}function mi(n,a,i,c){return n.includes(i)&&a.some(l=>l.id===c)}function hi(n,a,i){return!a||n?"loading":(i==="ios"?a.iosError:a.android.error)?"error":(i==="ios"?a.ios.length:a.android.images.length)===0?"empty":"form"}function pi(n){const a=n.split(";");if(a[0]!=="system-images"||a.length<4)return n;const[,i,c,l]=a,u=i.replace(/^android-/,""),f={default:"AOSP",google_apis:"Google APIs",google_apis_playstore:"Play Store",google_apis_playstore_ps16k:"Play Store (16 KB)"}[c]??c.replace(/_/g," ");return`Android ${u} · ${f} · ${l}`}function wn(n){const a=n.trim();return a.length>=1&&a.length<=64}function gi(n,a,i){const c=n??{ios:[],android:{images:[],devices:[]}},l=i.platform??c.platform;return a==="ios"?{ios:i.ios,android:c.android,...l?{platform:l}:{},...i.iosError?{iosError:i.iosError}:{}}:{ios:c.ios,android:i.android,...c.iosError?{iosError:c.iosError}:{},...l?{platform:l}:{}}}function yn(n,a){const i=(n?.name??"").trim().replace(/[^A-Za-z0-9._-]+/g,"_").replace(/^_+|_+$/g,""),c=i===""?"Android_AVD":i;if(!a.includes(c))return c;for(let l=2;;l+=1){const u=`${c}_${l}`;if(!a.includes(u))return u}}function Rt(n,a,i){return a<=0?-1:n<0?i?a-1:0:i?(n-1+a)%a:(n+1)%a}function zt(n,a){if(n==="Escape")return a?"block":"close";if(n==="Tab")return"focus"}var fi=e.template("<div class=oc-sim-add-backdrop>"),bi=e.template("<div class=oc-sim-add-note>Loading simulator choices…"),At=e.template("<div class=oc-sim-add-error>"),un=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),vi=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device type</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>iOS version</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),Si=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-add-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-add-title>Add simulator</span><div class=oc-sim-add-tabs><button type=button class=oc-sim-add-tab>iOS</button><button type=button class=oc-sim-add-tab>Android"),xi=e.template("<div class=oc-sim-add-note>No Android device profiles were found. Reinstall the Android command-line tools, then reopen this dialog."),wi=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>System image</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),yi=e.template('<div class=oc-sim-add-note>No Android system images installed. Run:<code>sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"</code>Then reopen this dialog.'),mn=e.template("<div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Close"),lt=e.template("<option>"),$i=e.template("<div class=oc-sim-add-note>No available iOS runtime. Install one in Xcode, then reopen this dialog."),ki=e.template("<button type=button class=oc-sim-add-button data-primary=true>Open Simulator app");function Ci(n){const[a,i]=o.createSignal(""),[c,l]=o.createSignal(""),[u,$]=o.createSignal(""),[f,_]=o.createSignal(""),[z,M]=o.createSignal(""),[Z,D]=o.createSignal(!1);let N,I;o.createEffect(o.on(()=>[n.open,n.platform,n.choices],()=>{if(!n.open)return;const C=n.choices;if(C)if(D(!1),n.platform==="ios"){const P=li(C.ios);l(P?.runtimeId??""),$(P?.deviceTypeId??""),i(P?.name??"")}else{const P=di(C.android.images,C.android.devices,o.untrack(()=>n.existingNames));_(P?.image??""),M(P?.deviceId??""),i(P?.name??"")}})),o.createEffect(()=>{n.open&&queueMicrotask(()=>(N??I)?.focus())});const U=o.createMemo(()=>n.choices?.ios.find(C=>C.id===c())),A=o.createMemo(()=>U()?.deviceTypes??[]),T=o.createMemo(()=>wn(a())),x=o.createMemo(()=>T()&&(n.platform==="ios"?ui(n.choices?.ios??[],c(),u()):mi(n.choices?.android.images??[],n.choices?.android.devices??[],f(),z()))),v=o.createMemo(()=>hi(n.loading,n.choices,n.platform));o.createEffect(()=>{if(!n.open)return;const C=v();C==="form"||C==="loading"||queueMicrotask(()=>I?.focus())}),o.createEffect(()=>{if(!n.open)return;const C=P=>{const ue=zt(P.key,n.submitting);ue&&(P.preventDefault(),P.stopPropagation(),P.stopImmediatePropagation(),ue==="close"?n.onClose():ue==="focus"&&te(P))};window.addEventListener("keydown",C,!0),o.onCleanup(()=>window.removeEventListener("keydown",C,!0))});const W=o.createMemo(()=>!n.loading&&n.choices!==void 0&&n.choices.android.devices.length===0);function k(C){l(C);const P=Mt(C,n.choices?.ios??[])[0];$(P?.id??""),Z()||i(P?.name??si(n.choices?.ios??[],C,""))}function X(C){$(C),Z()||i(A().find(P=>P.id===C)?.name??"")}function Y(C){if(M(C),!Z()){const P=n.choices?.android.devices.find(ue=>ue.id===C);i(P?yn(P,n.existingNames):"")}}function Q(){return I?Array.from(I.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(C=>C.getClientRects().length>0):[]}function te(C){if(C.key!=="Tab")return;const P=Q();if(P.length===0){C.preventDefault(),I?.focus();return}const ue=document.activeElement,Se=ue instanceof HTMLElement?P.indexOf(ue):-1,xe=Rt(Se,P.length,C.shiftKey);xe<0||(C.preventDefault(),P[xe]?.focus())}function Ue(C){if(C.preventDefault(),!x()||n.loading||n.submitting)return;const P=a().trim();if(n.platform==="ios"){n.onCreate({platform:"ios",name:P,runtimeId:c(),deviceTypeId:u()});return}n.onCreate({platform:"android",name:P,image:f(),deviceId:z()})}return e.createComponent(o.Show,{get when(){return n.open},get children(){return[(()=>{var C=fi();return C.$$click=()=>{n.submitting||n.onClose()},C})(),(()=>{var C=Si(),P=C.firstChild,ue=P.firstChild,Se=ue.nextSibling,xe=Se.firstChild,be=xe.nextSibling;C.$$click=O=>O.stopPropagation();var ze=I;return typeof ze=="function"?e.use(ze,C):I=C,xe.$$click=()=>n.onPlatformChange("ios"),be.$$click=()=>n.onPlatformChange("android"),e.insert(C,e.createComponent(o.Show,{get when(){return n.loading},get children(){return bi()}}),null),e.insert(C,e.createComponent(o.Show,{get when(){return n.error},get children(){var O=At();return e.insert(O,()=>n.error),O}}),null),e.insert(C,e.createComponent(o.Show,{get when(){return n.platform==="ios"},get fallback(){return[e.createComponent(o.Show,{get when(){return n.choices?.android.error},children:O=>(()=>{var G=At();return e.insert(G,O),G})()}),e.createComponent(o.Show,{get when(){return v()==="form"||v()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return v()==="empty"},get children(){return yi()}}),(()=>{var O=mn(),G=O.firstChild;return e.addEventListener(G,"click",n.onClose,!0),O})()]},get children(){var O=wi(),G=O.firstChild,de=G.firstChild,ie=de.nextSibling,fe=G.nextSibling,m=fe.firstChild,h=m.nextSibling,V=fe.nextSibling,L=V.firstChild,R=L.nextSibling,ee=V.nextSibling,ae=ee.firstChild,me=ae.nextSibling;O.addEventListener("submit",Ue),ie.$$input=b=>{i(b.currentTarget.value),D(!0)};var we=N;return typeof we=="function"?e.use(we,ie):N=ie,e.insert(G,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&Z()},get children(){return un()}}),null),h.addEventListener("change",b=>Y(b.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return n.choices?.android.devices??[]},children:b=>(()=>{var F=lt();return e.insert(F,()=>b.name),e.effect(()=>F.selected=b.id===z()),e.effect(()=>F.value=b.id),F})()})),e.insert(O,e.createComponent(o.Show,{get when(){return W()},get children(){return xi()}}),V),R.addEventListener("change",b=>_(b.currentTarget.value)),e.insert(R,e.createComponent(o.For,{get each(){return n.choices?.android.images??[]},children:b=>(()=>{var F=lt();return F.value=b,e.setAttribute(F,"title",b),e.insert(F,()=>pi(b)),e.effect(()=>F.selected=b===f()),F})()})),e.addEventListener(ae,"click",n.onClose,!0),e.insert(me,()=>n.submitting?"Adding…":"Add"),e.effect(b=>{var F=n.submitting,he=n.submitting||W(),ye=f(),re=n.submitting,$e=n.submitting,ve=!x()||n.loading||n.submitting;return F!==b.e&&(ie.disabled=b.e=F),he!==b.t&&(h.disabled=b.t=he),ye!==b.a&&e.setAttribute(R,"title",b.a=ye),re!==b.o&&(R.disabled=b.o=re),$e!==b.i&&(ae.disabled=b.i=$e),ve!==b.n&&(me.disabled=b.n=ve),b},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),e.effect(()=>ie.value=a()),e.effect(()=>h.value=z()),e.effect(()=>R.value=f()),O}})]},get children(){return[e.createComponent(o.Show,{get when(){return n.choices?.iosError},children:O=>(()=>{var G=At();return e.insert(G,O),G})()}),e.createComponent(o.Show,{get when(){return v()==="form"||v()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return v()==="empty"},get children(){return $i()}}),(()=>{var O=mn(),G=O.firstChild;return e.addEventListener(G,"click",n.onClose,!0),e.insert(O,e.createComponent(o.Show,{get when(){return v()==="empty"},get children(){var de=ki();return e.addEventListener(de,"click",n.onOpenSimulatorApp,!0),de}}),null),O})()]},get children(){var O=vi(),G=O.firstChild,de=G.firstChild,ie=de.nextSibling,fe=G.nextSibling,m=fe.firstChild,h=m.nextSibling,V=fe.nextSibling,L=V.firstChild,R=L.nextSibling,ee=V.nextSibling,ae=ee.firstChild,me=ae.nextSibling;O.addEventListener("submit",Ue),ie.$$input=b=>{i(b.currentTarget.value),D(!0)};var we=N;return typeof we=="function"?e.use(we,ie):N=ie,e.insert(G,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&Z()},get children(){return un()}}),null),h.addEventListener("change",b=>X(b.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return A()},children:b=>(()=>{var F=lt();return e.insert(F,()=>b.name),e.effect(()=>F.selected=b.id===u()),e.effect(()=>F.value=b.id),F})()})),R.addEventListener("change",b=>k(b.currentTarget.value)),e.insert(R,e.createComponent(o.For,{get each(){return n.choices?.ios??[]},children:b=>(()=>{var F=lt();return e.insert(F,()=>b.name,null),e.insert(F,(()=>{var he=e.memo(()=>!!b.build);return()=>he()?` (${b.build})`:""})(),null),e.effect(()=>F.selected=b.id===c()),e.effect(()=>F.value=b.id),F})()})),e.addEventListener(ae,"click",n.onClose,!0),e.insert(me,()=>n.submitting?"Adding…":"Add"),e.effect(b=>{var F=n.submitting,he=n.submitting||A().length===0,ye=n.submitting,re=n.submitting,$e=!x()||n.loading||n.submitting;return F!==b.e&&(ie.disabled=b.e=F),he!==b.t&&(h.disabled=b.t=he),ye!==b.a&&(R.disabled=b.a=ye),re!==b.o&&(ae.disabled=b.o=re),$e!==b.i&&(me.disabled=b.i=$e),b},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),e.effect(()=>ie.value=a()),e.effect(()=>h.value=u()),e.effect(()=>R.value=c()),O}})]}}),null),e.effect(O=>{var G=n.platform==="ios"?"true":"false",de=n.submitting,ie=n.platform==="android"?"true":"false",fe=n.submitting;return G!==O.e&&e.setAttribute(xe,"data-active",O.e=G),de!==O.t&&(xe.disabled=O.t=de),ie!==O.a&&e.setAttribute(be,"data-active",O.a=ie),fe!==O.o&&(be.disabled=O.o=fe),O},{e:void 0,t:void 0,a:void 0,o:void 0}),C})()]}})}e.delegateEvents(["click","input"]);var _i=e.template("<div class=oc-sim-add-backdrop>"),Ai=e.template("<div class=oc-sim-add-error>"),Ei=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),Vi=e.template("<label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input>"),Li=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-lifecycle-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-lifecycle-title></span></div><p class=oc-sim-add-description></p><form class=oc-sim-add-form><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button>"),Di=e.template("<div class=oc-sim-add-note>");function Ti(n,a){return n==="rename"?{title:"Rename simulator",description:`Choose a new name for ${a}. The UDID stays the same.`,action:"Rename",busy:"Renaming…",destructive:!1}:n==="rename_avd"?{title:"Rename Android emulator",description:`Choose a new name for ${a}. The AVD id changes with it.`,action:"Rename",busy:"Renaming…",destructive:!1}:n==="erase"?{title:"Erase simulator",description:`This deletes every app, file and setting on ${a}.`,warning:"If it is running, it will be shut down first, and afterwards it stays shut down. You can’t undo this.",action:"Erase",busy:"Erasing…",destructive:!0}:n==="wipe_avd"?{title:"Wipe Android emulator",description:`This deletes every app, file and setting on ${a}.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Wipe data",busy:"Wiping…",destructive:!0}:n==="delete_avd"?{title:"Delete Android emulator",description:`This removes the AVD ${a} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete AVD",busy:"Deleting…",destructive:!0}:{title:"Delete simulator",description:`This removes ${a} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete",busy:"Deleting…",destructive:!0}}function Mi(n){const[a,i]=o.createSignal("");let c,l;const u=o.createMemo(()=>Ti(n.mode,n.deviceName)),$=o.createMemo(()=>wn(a())),f=()=>n.mode==="rename"||n.mode==="rename_avd",_=o.createMemo(()=>!f()||$());o.createEffect(()=>{n.open&&(i(f()?n.deviceName:""),queueMicrotask(()=>{(f()?c:l)?.focus()}))}),o.createEffect(()=>{if(!n.open)return;const D=N=>{const I=zt(N.key,n.submitting);I&&(N.preventDefault(),N.stopPropagation(),N.stopImmediatePropagation(),I==="close"?n.onClose():I==="focus"&&M(N))};window.addEventListener("keydown",D,!0),o.onCleanup(()=>window.removeEventListener("keydown",D,!0))});function z(){return l?Array.from(l.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(D=>D.getClientRects().length>0):[]}function M(D){if(D.key!=="Tab")return;const N=z();if(N.length===0){D.preventDefault(),l?.focus();return}const I=document.activeElement,U=I instanceof HTMLElement?N.indexOf(I):-1,A=Rt(U,N.length,D.shiftKey);A<0||(D.preventDefault(),N[A]?.focus())}function Z(D){D.preventDefault(),!(!_()||n.submitting)&&n.onSubmit(f()?a().trim():void 0)}return e.createComponent(o.Show,{get when(){return n.open},get children(){return[(()=>{var D=_i();return D.$$click=()=>{n.submitting||n.onClose()},D})(),(()=>{var D=Li(),N=D.firstChild,I=N.firstChild,U=N.nextSibling,A=U.nextSibling,T=A.firstChild,x=T.firstChild,v=x.nextSibling;D.$$click=k=>k.stopPropagation();var W=l;return typeof W=="function"?e.use(W,D):l=D,e.insert(I,()=>u().title),e.insert(U,()=>u().description),e.insert(D,e.createComponent(o.Show,{get when(){return n.error},get children(){var k=Ai();return e.insert(k,()=>n.error),k}}),A),A.addEventListener("submit",Z),e.insert(A,e.createComponent(o.Show,{get when(){return f()},get children(){var k=Vi(),X=k.firstChild,Y=X.nextSibling;Y.$$input=te=>i(te.currentTarget.value);var Q=c;return typeof Q=="function"?e.use(Q,Y):c=Y,e.insert(k,e.createComponent(o.Show,{get when(){return e.memo(()=>!$())()&&a().length>0},get children(){return Ei()}}),null),e.effect(()=>Y.disabled=n.submitting),e.effect(()=>Y.value=a()),k}}),T),e.insert(A,e.createComponent(o.Show,{get when(){return u().warning},children:k=>(()=>{var X=Di();return e.insert(X,k),X})()}),T),e.addEventListener(x,"click",n.onClose,!0),e.insert(v,(()=>{var k=e.memo(()=>!!n.submitting);return()=>k()?u().busy:u().action})()),e.effect(k=>{var X=n.submitting,Y=u().destructive?void 0:"true",Q=u().destructive?"true":void 0,te=!_()||n.submitting;return X!==k.e&&(x.disabled=k.e=X),Y!==k.t&&e.setAttribute(v,"data-primary",k.t=Y),Q!==k.a&&e.setAttribute(v,"data-destructive",k.a=Q),te!==k.o&&(v.disabled=k.o=te),k},{e:void 0,t:void 0,a:void 0,o:void 0}),D})()]}})}e.delegateEvents(["click","input"]);function Be(n,a,i){return Math.min(i,Math.max(a,n))}function Ri(n,a,i){return{x:Be(n.x,0,a),y:Be(n.y,0,i)}}function zi(n,a,i,c,l){return i.width<=0||i.height<=0?{x:0,y:0}:Ri({x:(n-i.left)/i.width*c,y:(a-i.top)/i.height*l},c,l)}function hn(n,a,i,c,l=8){if(i<=0||c<=0)return;const u=Be(Math.min(n.x,a.x),0,i),$=Be(Math.max(n.x,a.x),0,i),f=Be(Math.min(n.y,a.y),0,c),_=Be(Math.max(n.y,a.y),0,c),z={x:Math.round(u),y:Math.round(f),width:Math.round($-u),height:Math.round(_-f)};if(!(z.width<l||z.height<l))return z}function Pi(n){return Be(Math.round(n/180),3,12)}var Ii=e.template("<div class=oc-sim-editor-backdrop>"),Oi=e.template("<button type=button class=oc-sim-editor-tool data-active=true>Apply crop"),Ni=e.template("<div class=oc-sim-editor-loading>Loading screenshot…"),Bi=e.template('<div class=oc-sim-editor role=dialog aria-modal=true aria-labelledby=oc-sim-editor-title tabindex=-1><div class=oc-sim-editor-head><div><span class=oc-sim-editor-title id=oc-sim-editor-title>Screenshot editor</span><span class=oc-sim-editor-device></span></div><button type=button class=oc-sim-add-button>Close</button></div><div class=oc-sim-editor-tools><button type=button class=oc-sim-editor-tool>Pen</button><button type=button class=oc-sim-editor-tool>Crop</button><div class=oc-sim-editor-swatches aria-label="Pen colour"></div><button type=button class=oc-sim-editor-tool>Undo</button><button type=button class=oc-sim-editor-tool>Reset</button></div><div class=oc-sim-editor-stage><canvas class=oc-sim-editor-canvas></canvas></div><div class=oc-sim-editor-foot><span class=oc-sim-editor-size>×</span><span class=oc-sim-editor-copied></span><div class=oc-sim-editor-actions><button type=button class=oc-sim-add-button>Copy</button><button type=button class=oc-sim-add-button data-primary=true>'),Ui=e.template("<button type=button class=oc-sim-editor-swatch>"),Fi=e.template("<div class=oc-sim-add-error>");const pn=["#ff3b30","#ffcc00","#34c759","#4a9eff","#ffffff","#111111"];function Wi(n){return n instanceof Error?n.message:String(n)}function Hi(n,a){const i=a.points;if(i.length!==0){if(n.save(),n.strokeStyle=a.color,n.fillStyle=a.color,n.lineWidth=a.width,n.lineCap="round",n.lineJoin="round",i.length===1){n.beginPath(),n.arc(i[0].x,i[0].y,a.width/2,0,Math.PI*2),n.fill(),n.restore();return}n.beginPath(),n.moveTo(i[0].x,i[0].y);for(const c of i.slice(1))n.lineTo(c.x,c.y);n.stroke(),n.restore()}}function Xi(n,a,i,c){n.save(),n.fillStyle="rgba(0, 0, 0, .45)",n.fillRect(0,0,i,a.y),n.fillRect(0,a.y+a.height,i,c-a.y-a.height),n.fillRect(0,a.y,a.x,a.height),n.fillRect(a.x+a.width,a.y,i-a.x-a.width,a.height),n.strokeStyle="#4a9eff",n.lineWidth=Math.max(2,i/500),n.strokeRect(a.x,a.y,a.width,a.height),n.restore()}function Et(n,a,i,c,l){n.clearRect(0,0,c,l),n.drawImage(a,0,0,c,l);for(const u of i)Hi(n,u)}function ji(n){const[a,i]=o.createSignal("pen"),[c,l]=o.createSignal(pn[0]),[u,$]=o.createSignal([]),[f,_]=o.createSignal(),[z,M]=o.createSignal({width:0,height:0}),[Z,D]=o.createSignal(0),[N,I]=o.createSignal(!1),[U,A]=o.createSignal(),[T,x]=o.createSignal(!1);let v,W,k,X,Y,Q;o.createEffect(()=>{const m=n.open,h=n.png;if(!m||!h){k=void 0,X=void 0,$([]),_(void 0),M({width:0,height:0}),D(R=>R+1);return}let V=!1;const L=new Image;L.onload=()=>{if(V)return;X=L,k=L;const R=v;R&&(R.width=L.naturalWidth,R.height=L.naturalHeight),$([]),_(void 0),M({width:L.naturalWidth,height:L.naturalHeight}),D(ee=>ee+1),A(void 0)},L.onerror=()=>{V||A("Couldn’t load the screenshot.")},L.src=`data:image/png;base64,${h}`,o.onCleanup(()=>{V=!0})}),o.createEffect(()=>{Z(),u(),f();const m=v;if(!m||!k)return;const h=m.getContext("2d");if(!h)return;Et(h,k,u(),m.width,m.height);const V=f();V&&Xi(h,V,m.width,m.height)}),o.createEffect(()=>{n.open&&queueMicrotask(()=>W?.focus())}),o.createEffect(()=>{if(!n.open)return;const m=h=>{const V=zt(h.key,n.saving);V&&(h.preventDefault(),h.stopPropagation(),h.stopImmediatePropagation(),V==="close"?n.onClose():V==="focus"&&Ue(h))};window.addEventListener("keydown",m,!0),o.onCleanup(()=>window.removeEventListener("keydown",m,!0))}),o.onCleanup(()=>{Q&&clearTimeout(Q)});function te(){return W?Array.from(W.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(m=>m.getClientRects().length>0):[]}function Ue(m){if(m.key!=="Tab")return;const h=te();if(h.length===0){m.preventDefault(),W?.focus();return}const V=document.activeElement,L=V instanceof HTMLElement?h.indexOf(V):-1,R=Rt(L,h.length,m.shiftKey);R<0||(m.preventDefault(),h[R]?.focus())}function C(m){const h=v;if(h)return zi(m.clientX,m.clientY,h.getBoundingClientRect(),h.width,h.height)}function P(m){if(n.saving||!k||m.button!==0)return;m.preventDefault(),m.stopPropagation();const h=v,V=C(m);if(!(!h||!V)){try{h.setPointerCapture(m.pointerId)}catch{}if(I(!0),a()==="pen"){Y=void 0,$([...u(),{color:c(),width:Pi(h.width),points:[V]}]);return}Y=V,_(void 0)}}function ue(m){if(!N()||n.saving)return;m.preventDefault();const h=C(m);if(!h)return;const V=v;if(V){if(a()==="pen"){$(L=>{if(L.length===0)return L;const R=L[L.length-1];return[...L.slice(0,-1),{...R,points:[...R.points,h]}]});return}Y&&_(hn(Y,h,V.width,V.height,2)??{x:Math.round(Math.min(Y.x,h.x)),y:Math.round(Math.min(Y.y,h.y)),width:1,height:1})}}function Se(m){if(!N()||(I(!1),a()!=="crop"||!Y))return;const h=C(m)??Y,V=v;V&&_(hn(Y,h,V.width,V.height,8)),Y=void 0}function xe(){I(!1),Y=void 0}function be(m){i(m),_(void 0),Y=void 0}function ze(){if(u().length>0){$(m=>m.slice(0,-1));return}_(void 0)}function O(){const m=f(),h=v;if(!m||!h||!k)return;const V=document.createElement("canvas");V.width=h.width,V.height=h.height;const L=V.getContext("2d");if(!L)return;Et(L,k,u(),h.width,h.height);const R=document.createElement("canvas");R.width=m.width,R.height=m.height;const ee=R.getContext("2d");ee&&(ee.drawImage(V,m.x,m.y,m.width,m.height,0,0,m.width,m.height),k=R,h.width=m.width,h.height=m.height,M({width:m.width,height:m.height}),$([]),_(void 0),D(ae=>ae+1),i("pen"))}function G(){const m=v;!X||!m||(k=X,m.width=X.naturalWidth,m.height=X.naturalHeight,M({width:X.naturalWidth,height:X.naturalHeight}),$([]),_(void 0),D(h=>h+1),i("pen"))}function de(){const m=v;if(!m||!k)return;const h=document.createElement("canvas");h.width=m.width,h.height=m.height;const V=h.getContext("2d");if(!V)return;Et(V,k,u(),m.width,m.height);const L=f();if(!L)return h;const R=document.createElement("canvas");R.width=L.width,R.height=L.height;const ee=R.getContext("2d");if(ee)return ee.drawImage(h,L.x,L.y,L.width,L.height,0,0,L.width,L.height),R}async function ie(){const m=de();if(m){A(void 0);try{const h=await new Promise((L,R)=>{m.toBlob(ee=>{ee?L(ee):R(new Error("Couldn’t encode the screenshot."))},"image/png")}),V=window.ClipboardItem;if(!navigator.clipboard?.write||typeof V!="function")throw new Error("Image clipboard isn’t available here. Use Save instead.");await navigator.clipboard.write([new V({"image/png":h})]),x(!0),Q&&clearTimeout(Q),Q=setTimeout(()=>x(!1),1600)}catch(h){A(Wi(h))}}}function fe(){const m=de();if(!m)return;const h=m.toDataURL("image/png").split(",")[1];if(!h){A("Couldn’t encode the screenshot.");return}A(void 0),n.onSave(h)}return e.createComponent(o.Show,{get when(){return n.open},get children(){return[(()=>{var m=Ii();return m.$$click=()=>{n.saving||n.onClose()},m})(),(()=>{var m=Bi(),h=m.firstChild,V=h.firstChild,L=V.firstChild,R=L.nextSibling,ee=V.nextSibling,ae=h.nextSibling,me=ae.firstChild,we=me.nextSibling,b=we.nextSibling,F=b.nextSibling,he=F.nextSibling,ye=ae.nextSibling,re=ye.firstChild,$e=ye.nextSibling,ve=$e.firstChild,mt=ve.firstChild,Pe=ve.nextSibling,Ke=Pe.nextSibling,oe=Ke.firstChild,Ie=oe.nextSibling;m.$$click=H=>H.stopPropagation();var Oe=W;typeof Oe=="function"?e.use(Oe,m):W=m,e.insert(R,()=>n.deviceName),e.addEventListener(ee,"click",n.onClose,!0),me.$$click=()=>be("pen"),we.$$click=()=>be("crop"),e.insert(b,e.createComponent(o.For,{each:pn,children:H=>(()=>{var ce=Ui();return ce.$$click=()=>l(H),e.setAttribute(ce,"aria-label",`Pen colour ${H}`),e.setStyleProperty(ce,"background",H),e.effect(()=>e.setAttribute(ce,"data-active",c()===H?"true":"false")),ce})()})),F.$$click=ze,he.$$click=G,he.disabled=!k,e.insert(ae,e.createComponent(o.Show,{get when(){return e.memo(()=>a()==="crop")()&&f()!==void 0},get children(){var H=Oi();return H.$$click=O,H}}),null),e.insert(ye,e.createComponent(o.Show,{get when(){return z().width===0},get children(){return Ni()}}),re),re.addEventListener("pointercancel",xe),re.$$pointerup=Se,re.$$pointermove=ue,re.$$pointerdown=P;var Fe=v;return typeof Fe=="function"?e.use(Fe,re):v=re,e.insert(ve,()=>z().width,mt),e.insert(ve,()=>z().height,null),e.insert(Pe,()=>T()?"Copied":""),oe.$$click=()=>{ie()},Ie.$$click=fe,e.insert(Ie,()=>n.saving?"Saving…":"Save"),e.insert(m,e.createComponent(o.Show,{get when(){return n.error??U()},children:H=>(()=>{var ce=Fi();return e.insert(ce,H),ce})()}),null),e.effect(H=>{var ce=n.saving,Ze=a()==="pen"?"true":"false",Ge=a()==="crop"?"true":"false",We=u().length===0&&f()===void 0,Ve=!k||n.saving,Je=!k||n.saving;return ce!==H.e&&(ee.disabled=H.e=ce),Ze!==H.t&&e.setAttribute(me,"data-active",H.t=Ze),Ge!==H.a&&e.setAttribute(we,"data-active",H.a=Ge),We!==H.o&&(F.disabled=H.o=We),Ve!==H.i&&(oe.disabled=H.i=Ve),Je!==H.n&&(Ie.disabled=H.n=Je),H},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),m})()]}})}e.delegateEvents(["click","pointerdown","pointermove","pointerup"]);function Yi(n){let a;if(n[0]===0&&n[1]===0&&n[2]===0&&n[3]===1)a=4;else if(n[0]===0&&n[1]===0&&n[2]===1)a=3;else return;if(n[a]===void 0||(n[a]&31)!==7)return;const i=n[a+1],c=n[a+2],l=n[a+3];if(i===void 0||c===void 0||l===void 0)return;const u=$=>$.toString(16).padStart(2,"0");return`avc1.${u(i)}${u(c)}${u(l)}`}function qi(n){if(n.length===1)return n[0];let a=0;for(const l of n)a+=l.length;const i=new Uint8Array(a);let c=0;for(const l of n)i.set(l,c),c+=l.length;return i}function Ki(n){const a=[];for(let i=0;i+3<n.length;i++)n[i]!==0||n[i+1]!==0||(n[i+2]===1?(a.push(i),i+=2):n[i+2]===0&&n[i+3]===1&&(a.push(i),i+=3));return a}function Zi(n,a){const i=n[a]===0&&n[a+1]===0&&n[a+2]===0&&n[a+3]===1?a+4:n[a]===0&&n[a+1]===0&&n[a+2]===1?a+3:void 0;return i===void 0?void 0:n[i]&31}class Vt{tail=new Uint8Array(0);push(a){if(a.length===0)return[];let i;this.tail.length===0?i=a:(i=new Uint8Array(this.tail.length+a.length),i.set(this.tail),i.set(a,this.tail.length));const c=[];let l=0;for(;i.length-l>=4;){const u=new DataView(i.buffer,i.byteOffset+l,4).getUint32(0);if(u===0||u>32*1024*1024)return this.tail=new Uint8Array(0),c;if(i.length-l-4<u)break;c.push(i.slice(l+4,l+4+u)),l+=4+u}return this.tail=l>=i.length?new Uint8Array(0):i.slice(l),c}}class Lt{pending=[];codecValue;get codec(){return this.codecValue}frame(a){const i=Ki(a);if(i.length===0)return;let c=!1,l=!1;for(let $=0;$<i.length;$++){const f=i[$],_=i[$+1]??a.length,z=Zi(a,f);if(z===7){const M=Yi(a.subarray(f,_));M&&(this.codecValue=M)}z===5&&(c=!0),(z===1||z===5)&&(l=!0)}if(!l){this.pending.push(a);return}const u=this.pending.length>0?qi([...this.pending,a]):a;return this.pending=[],{data:u,key:c,...this.codecValue?{codec:this.codecValue}:{}}}}const Gi=500,Ji=16667;function $n(){return typeof globalThis.VideoDecoder=="function"}class kn{constructor(a,i){this.canvas=a,this.callbacks=i}canvas;parser=new Lt;frames=new Vt;callbacks;controller;decoder;context;config;timestamp=0;stopped=!1;live=!1;bytes=0;frameCount=0;start(a){this.stop(),this.stopped=!1,this.live=!1,this.bytes=0,this.frameCount=0,this.timestamp=0,this.parser=new Lt,this.frames=new Vt,this.connect(a)}stop(){this.stopped=!0,this.controller?.abort(),this.controller=void 0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0,this.live=!1}async connect(a){for(;!this.stopped;){this.resetTransport();const i=new AbortController;this.controller=i;try{const c=await fetch(a,{signal:i.signal,cache:"no-store",credentials:"omit"});if(!c.ok||!c.body)throw new Error(`The simulator stream responded with ${c.status}.`);const l=c.body.getReader();for(;!this.stopped;){const{value:u,done:$}=await l.read();if($)break;this.bytes+=u.length;for(const f of this.frames.push(u)){const _=this.parser.frame(f);_&&(this.frameCount+=1,this.decode(_),this.callbacks.onFrame?.(this.frameCount,this.bytes))}}}catch(c){if(this.stopped||i.signal.aborted)return;this.live||this.callbacks.onError(c)}if(this.stopped)return;await new Promise(c=>setTimeout(c,Gi))}}resetTransport(){this.frames=new Vt,this.parser=new Lt,this.timestamp=0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0}decode(a){const i=a.codec??this.parser.codec;if(!i)return;let c=this.decoder;try{(!c||this.config!==i)&&(c?.close(),c=new VideoDecoder({output:l=>this.present(l),error:l=>{this.stopped||this.callbacks.onError(l)}}),c.configure({codec:i,optimizeForLatency:!0,hardwareAcceleration:"prefer-hardware",avc:{format:"annexb"}}),this.decoder=c,this.config=i),c.decode(new EncodedVideoChunk({type:a.key?"key":"delta",timestamp:this.timestamp,data:a.data})),this.timestamp+=Ji}catch(l){try{c?.close()}catch{}this.decoder===c&&(this.decoder=void 0,this.config=void 0),this.stopped||this.callbacks.onError(l)}}present(a){if(this.stopped){a.close();return}let i=!1;try{this.paint(a),this.callbacks.onPaint?.(a.displayWidth,a.displayHeight),i=!0}catch(c){this.callbacks.onError(c)}finally{a.close()}i&&!this.live&&(this.live=!0,this.callbacks.onLive())}paint(a){(this.canvas.width!==a.displayWidth||this.canvas.height!==a.displayHeight)&&(this.canvas.width=a.displayWidth,this.canvas.height=a.displayHeight),this.context??=this.canvas.getContext("2d",{alpha:!1})??void 0,this.context?.drawImage(a,0,0,this.canvas.width,this.canvas.height)}}function Qi(n,a){return n===a}function ea(n){return Math.min(n.width,n.height)>=600}function ta(n){return n?520:360}function na(n,a){const i=a?Math.max(6,Math.min(10,n*.012)):7,c=a?Math.max(6,Math.min(18,n*.022)):Math.max(20,Math.min(37,n*.115));return{padding:i,screenRadius:c,bezelRadius:c+(a?5:7)}}function ia(n){return!n.hasFrame&&!n.live&&!n.painted}function gn(n){return n==="scrcpy"||n==="screenrecord"}function aa(n){return n>=3}const Cn=1e4;function ra(n,a){return!a&&n>=Cn}function oa(n,a){return n==="ios"||n==="android"}function ca(n,a){return{menu:n.menu===a?void 0:a,pickerOpen:!1}}function sa(n){return{menu:void 0,pickerOpen:!n.pickerOpen}}function fn(n,a){const i=n.filter(c=>c.kind===a);return{booted:i.filter(c=>c.booted),available:i.filter(c=>!c.booted)}}var la=e.template("<canvas class=oc-sim-stream>");function da(n){let a,i,c,l,u=!1,$=0,f=!1,_=0,z=!1;const[M,Z]=o.createSignal(!1);function D(){c&&clearTimeout(c),c=void 0}function N(){l&&clearTimeout(l),l=void 0}function I(){N(),$=Date.now(),l=setTimeout(()=>{l=void 0,!(f||u)&&ra(Date.now()-$,u)&&n.onFailed()},Cn)}function U(A){if(f||!a)return;if(!$n()){z||(z=!0,n.onUnavailable());return}i?.stop(),u=!1,I();const T=new kn(a,{onLive:()=>{_=0,n.onLive(!0)},onPaint:()=>{u=!0,N(),M()||Z(!0),n.onPainted()},onError:()=>{if(!f){if(_+=1,N(),T.stop(),i===T&&(i=void 0),aa(_)){n.onFailed();return}D(),c=setTimeout(()=>U(n.url),300)}}});i=T,T.start(A)}return o.createEffect(()=>{const A=n.url;A&&(_=0,D(),U(A))}),o.onCleanup(()=>{f=!0,D(),N(),i?.stop(),i=void 0}),(()=>{var A=la();return e.use(T=>{a=T},A),e.effect(T=>{var x=n.live?"true":"false",v=M()?"true":"false";return x!==T.e&&e.setAttribute(A,"data-live",T.e=x),v!==T.t&&e.setAttribute(A,"data-painted",T.t=v),T},{e:void 0,t:void 0}),A})()}const ua=["message","detail","defect","error","cause"];function le(n,a=0){if(n instanceof Error)return n.message;if(typeof n=="string")return n;if(n&&typeof n=="object"&&a<4){const i=n;for(const c of ua){const l=i[c];if(typeof l=="string"&&l.trim())return l;if(l instanceof Error)return l.message;if(l&&typeof l=="object"){const u=le(l,a+1);if(u&&u!=="[object Object]")return u}}try{const c=JSON.stringify(n);if(c&&c!=="{}")return c}catch{}}return String(n)}const qe=t.Schema.Union([t.Schema.Literal("ios"),t.Schema.Literal("android")]),_n=t.Schema.Struct({id:t.Schema.String,kind:qe,udid:t.Schema.optional(t.Schema.String),serial:t.Schema.optional(t.Schema.String),name:t.Schema.String,runtime:t.Schema.String,state:t.Schema.String,booted:t.Schema.Boolean,deviceTypeIdentifier:t.Schema.optional(t.Schema.String)}),ma=t.Schema.Union([t.Schema.Literal("scrcpy"),t.Schema.Literal("screenrecord"),t.Schema.Literal("png")]),ha=t.Schema.Union([t.Schema.Literal("light"),t.Schema.Literal("dark")]),An=t.Schema.Union([t.Schema.Literal("live"),t.Schema.Literal("9:41"),t.Schema.Literal("9:41-full"),t.Schema.Literal("custom")]),pa=t.Schema.Struct({appearance:t.Schema.Union([t.Schema.Literal("light"),t.Schema.Literal("dark"),t.Schema.Literal("unknown")]),statusBar:An,slowAnimations:t.Schema.Boolean}),ga=t.Schema.Struct({text:t.Schema.optional(t.Schema.String)}),fa=t.Schema.Struct({adb:t.Schema.Boolean,emulator:t.Schema.Boolean,gRPC:t.Schema.Boolean,video:t.Schema.optional(ma),phase:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),Dt=t.Schema.Struct({kind:t.Schema.optional(qe),id:t.Schema.optional(t.Schema.String),udid:t.Schema.optional(t.Schema.String)}),ba=t.Schema.Struct({width:t.Schema.Number,height:t.Schema.Number,scale:t.Schema.Number,orientation:t.Schema.String}),va=t.Schema.Struct({scale:t.Schema.Number,bitrate:t.Schema.Number,androidWidth:t.Schema.Number,macClipboard:t.Schema.Boolean}),Sa=t.Schema.Struct({scale:t.Schema.optional(t.Schema.Number),bitrate:t.Schema.optional(t.Schema.Number),androidWidth:t.Schema.optional(t.Schema.Number),macClipboard:t.Schema.optional(t.Schema.Boolean)}),xa=t.Schema.Struct({installed:t.Schema.Boolean,version:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),q=t.Schema.Struct({kind:t.Schema.optional(qe),attached:t.Schema.optional(_n),display:t.Schema.optional(ba),axe:t.Schema.optional(xa),android:t.Schema.optional(fa),busy:t.Schema.Boolean,recording:t.Schema.Boolean,liveTouch:t.Schema.Boolean,settings:va,streamUrl:t.Schema.optional(t.Schema.String),streamFallbackUrl:t.Schema.optional(t.Schema.String),actor:t.Schema.optional(t.Schema.Union([t.Schema.Literal("agent"),t.Schema.Literal("human")])),action:t.Schema.optional(t.Schema.String),error:t.Schema.optional(t.Schema.String)}),wa=t.Schema.Struct({png:t.Schema.String,pixelWidth:t.Schema.Number,pixelHeight:t.Schema.Number,width:t.Schema.Number,height:t.Schema.Number,scale:t.Schema.Number}),ya=t.Schema.Struct({text:t.Schema.String}),bn=t.Schema.Struct({path:t.Schema.String}),Me=t.Schema.Struct({ok:t.Schema.Boolean}),$a=t.Schema.Struct({id:t.Schema.String,name:t.Schema.String}),ka=t.Schema.Struct({id:t.Schema.String,name:t.Schema.String,version:t.Schema.String,build:t.Schema.String,deviceTypes:t.Schema.Array($a)}),Ca=t.Schema.Struct({images:t.Schema.Array(t.Schema.String),devices:t.Schema.Array(t.Schema.Struct({id:t.Schema.String,name:t.Schema.String})),error:t.Schema.optional(t.Schema.String)}),_a=t.Schema.Struct({ios:t.Schema.Array(ka),android:Ca,iosError:t.Schema.optional(t.Schema.String),platform:t.Schema.optional(qe)}),Aa=t.Schema.Struct({platform:t.Schema.optional(qe)}),Ea=t.Schema.Union([t.Schema.Struct({platform:t.Schema.Literal("ios"),name:t.Schema.String,runtimeId:t.Schema.String,deviceTypeId:t.Schema.String}),t.Schema.Struct({platform:t.Schema.Literal("android"),name:t.Schema.String,image:t.Schema.String,deviceId:t.Schema.String})]),De=t.Schema.Struct({}),Pt=ni.Rpc.define({id:"ios-simulator",methods:{state:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(q)},setSettings:{input:t.Schema.toStandardSchemaV1(Sa),output:t.Schema.toStandardSchemaV1(q)},setVideo:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({kind:t.Schema.Literal("png")})),output:t.Schema.toStandardSchemaV1(q)},devices:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(t.Schema.Array(_n))},deviceCreationOptions:{input:t.Schema.toStandardSchemaV1(Aa),output:t.Schema.toStandardSchemaV1(_a)},createDevice:{input:t.Schema.toStandardSchemaV1(Ea),output:t.Schema.toStandardSchemaV1(q)},attach:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({kind:t.Schema.optional(qe),id:t.Schema.optional(t.Schema.String),udid:t.Schema.optional(t.Schema.String),boot:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(q)},detach:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(q)},cancelBoot:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(q)},boot:{input:t.Schema.toStandardSchemaV1(Dt),output:t.Schema.toStandardSchemaV1(q)},shutdown:{input:t.Schema.toStandardSchemaV1(Dt),output:t.Schema.toStandardSchemaV1(q)},restart:{input:t.Schema.toStandardSchemaV1(Dt),output:t.Schema.toStandardSchemaV1(q)},rename:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String),name:t.Schema.String})),output:t.Schema.toStandardSchemaV1(q)},erase:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(q)},deleteDevice:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({udid:t.Schema.optional(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(q)},deleteAvd:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({name:t.Schema.String})),output:t.Schema.toStandardSchemaV1(q)},renameAvd:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({id:t.Schema.String,name:t.Schema.String})),output:t.Schema.toStandardSchemaV1(q)},wipeAvd:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({id:t.Schema.String})),output:t.Schema.toStandardSchemaV1(q)},screenshot:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(wa)},saveScreenshot:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({open:t.Schema.optional(t.Schema.Boolean),png:t.Schema.optional(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(bn)},startRecording:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(q)},stopRecording:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(bn)},addSimulator:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(q)},touchDown:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Me)},touchMove:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Me)},touchUp:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.optional(t.Schema.Number),y:t.Schema.optional(t.Schema.Number),unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")]))})),output:t.Schema.toStandardSchemaV1(Me)},tap:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({x:t.Schema.Number,y:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")])),hold:t.Schema.optional(t.Schema.Number)})),output:t.Schema.toStandardSchemaV1(q)},swipe:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({startX:t.Schema.Number,startY:t.Schema.Number,endX:t.Schema.Number,endY:t.Schema.Number,unit:t.Schema.optional(t.Schema.Union([t.Schema.Literal("points"),t.Schema.Literal("percent")])),duration:t.Schema.optional(t.Schema.Number)})),output:t.Schema.toStandardSchemaV1(q)},type:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({text:t.Schema.String})),output:t.Schema.toStandardSchemaV1(q)},button:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({button:t.Schema.Union([t.Schema.Literal("home"),t.Schema.Literal("lock"),t.Schema.Literal("siri"),t.Schema.Literal("side-button"),t.Schema.Literal("apple-pay"),t.Schema.Literal("volume-up"),t.Schema.Literal("volume-down"),t.Schema.Literal("back"),t.Schema.Literal("recents")])})),output:t.Schema.toStandardSchemaV1(q)},key:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({keycode:t.Schema.Number})),output:t.Schema.toStandardSchemaV1(q)},rotate:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({direction:t.Schema.optional(t.Schema.Union([t.Schema.Literal("left"),t.Schema.Literal("right")]))})),output:t.Schema.toStandardSchemaV1(q)},openUrl:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({url:t.Schema.String})),output:t.Schema.toStandardSchemaV1(q)},launch:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({bundleID:t.Schema.String,terminate:t.Schema.optional(t.Schema.Boolean)})),output:t.Schema.toStandardSchemaV1(q)},install:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({path:t.Schema.String})),output:t.Schema.toStandardSchemaV1(q)},describe:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({mode:t.Schema.optional(t.Schema.Union([t.Schema.Literal("agent"),t.Schema.Literal("tree")]))})),output:t.Schema.toStandardSchemaV1(ya)},deviceOptions:{input:t.Schema.toStandardSchemaV1(De),output:t.Schema.toStandardSchemaV1(pa)},setAppearance:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({appearance:ha})),output:t.Schema.toStandardSchemaV1(q)},setStatusBar:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({mode:An})),output:t.Schema.toStandardSchemaV1(q)},setSlowAnimations:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({enabled:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Me)},setHardwareKeyboard:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({enabled:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Me)},addMedia:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({paths:t.Schema.Array(t.Schema.String)})),output:t.Schema.toStandardSchemaV1(Me)},keyCombo:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({modifiers:t.Schema.Array(t.Schema.Number),keycode:t.Schema.Number})),output:t.Schema.toStandardSchemaV1(Me)},clipboard:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({action:t.Schema.Union([t.Schema.Literal("get"),t.Schema.Literal("send")])})),output:t.Schema.toStandardSchemaV1(ga)},paste:{input:t.Schema.toStandardSchemaV1(t.Schema.Struct({fromMac:t.Schema.Boolean})),output:t.Schema.toStandardSchemaV1(Me)}},events:{changed:{schema:t.Schema.toStandardSchemaV1(t.Schema.Struct({state:q}))},activity:{schema:t.Schema.toStandardSchemaV1(t.Schema.Struct({sessionID:t.Schema.String,active:t.Schema.Boolean,action:t.Schema.String}))}}});var Va=e.template('<svg><path d="M3.5 9.5 10 4l6.5 5.5V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z">'),La=e.template('<svg><path d="M15.5 10H5"></path><path d="m9 5.5-4.5 4.5L9 14.5">'),Da=e.template("<svg><rect x=4 y=4 width=12 height=12 rx=1.6>"),Ta=e.template('<svg><path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7"></path><path d="M15.5 3.8v3.4h-3.4">'),Ma=e.template('<svg><path d="M3.5 7.5h2.2l1-1.8h6.6l1 1.8h2.2v7.7h-13z"></path><circle cx=10 cy=11.2 r=2.7>'),Ra=e.template('<svg><rect x=3.5 y=6 width=9 height=8 rx=1.5></rect><path d="m12.5 8.4 4-2.1v7.4l-4-2.1z">'),za=e.template('<svg><path d="m4 16 1-3.6 8.4-8.4a1.3 1.3 0 0 1 1.8 0l.8.8a1.3 1.3 0 0 1 0 1.8L7.6 15z"></path><path d="m12.6 4.8 2.6 2.6">'),Pa=e.template("<button type=button>"),Ia=e.template("<canvas class=oc-sim-stream>"),Oa=e.template("<video class=oc-sim-stream autoplay muted playsinline>"),Na=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name></span><span class=oc-sim-picker-runtime></span><span class=oc-sim-picker-check>"),Ba=e.template('<button type=button class=oc-sim-zoom-fit aria-label="Zoom to fit">%'),Ua=e.template("<span class=oc-sim-device-meta>"),Fa=e.template("<div class=oc-sim-picker-heading>Booted"),Wa=e.template("<div class=oc-sim-picker-heading>Available (will boot)"),Ha=e.template("<div class=oc-sim-picker-heading>Android — running"),Xa=e.template("<div class=oc-sim-picker-heading>Android — stopped"),ja=e.template("<div class=oc-sim-picker-empty>No simulators found. Create an AVD in Android Studio or a simulator in Xcode."),Ya=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Detach simulator"),qa=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Shut down "),Ka=e.template("<div class=oc-sim-picker><div class=oc-sim-picker-footer><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Add simulator…</span></button><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Refresh devices"),Za=e.template("<div class=oc-sim-menu-backdrop>"),Ga=e.template("<button type=button class=oc-sim-menu-item><span>Undo</span><span class=oc-sim-menu-shortcut>⌘Z"),Ja=e.template("<button type=button class=oc-sim-menu-item><span>Redo</span><span class=oc-sim-menu-shortcut>⇧⌘Z"),Re=e.template("<div class=oc-sim-menu-divider>"),Qa=e.template("<button type=button class=oc-sim-menu-item><span>Cut</span><span class=oc-sim-menu-shortcut>⌘X"),er=e.template("<button type=button class=oc-sim-menu-item><span>Copy</span><span class=oc-sim-menu-shortcut>⌘C"),tr=e.template("<button type=button class=oc-sim-menu-item><span>Paste</span><span class=oc-sim-menu-shortcut>⌘V"),nr=e.template("<button type=button class=oc-sim-menu-item><span>Delete</span><span class=oc-sim-menu-shortcut>⌫"),ir=e.template("<button type=button class=oc-sim-menu-item><span>Select all</span><span class=oc-sim-menu-shortcut>⌘A"),Ne=e.template("<span class=oc-sim-menu-check>✓"),ar=e.template("<button type=button class=oc-sim-menu-item><span>Use Mac clipboard when pasting"),rr=e.template("<button type=button class=oc-sim-menu-item><span>Get clipboard"),or=e.template("<button type=button class=oc-sim-menu-item><span>Send clipboard"),cr=e.template("<button type=button class=oc-sim-menu-item><span>Save screenshot"),sr=e.template("<button type=button class=oc-sim-menu-item><span>Annotate screenshot"),vn=e.template("<button type=button class=oc-sim-menu-item><span>"),lr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Light</span></button><button type=button class=oc-sim-menu-item><span>Dark"),dr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Appearance</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),ur=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Show on-screen keyboard</span></button><button type=button class=oc-sim-menu-item><span>Use hardware keyboard"),mr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Keyboard</span><span class=oc-sim-menu-arrow>›"),hr=e.template("<button type=button class=oc-sim-menu-item><span>Add photos, videos, or files…"),pr=e.template("<button type=button class=oc-sim-menu-item><span>Slow animations"),gr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Live</span></button><button type=button class=oc-sim-menu-item><span>9:41</span></button><button type=button class=oc-sim-menu-item><span>9:41, full signal and battery"),fr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Status bar</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),br=e.template("<button type=button class=oc-sim-menu-item><span>Home"),vr=e.template("<button type=button class=oc-sim-menu-item><span>Back"),Sr=e.template("<button type=button class=oc-sim-menu-item><span>Recents"),xr=e.template("<button type=button class=oc-sim-menu-item><span>Restart"),wr=e.template("<button type=button class=oc-sim-menu-item><span>Shut down"),yr=e.template("<button type=button class=oc-sim-menu-item><span>Rename AVD…"),$r=e.template("<button type=button class=oc-sim-menu-item><span>Wipe data…"),kr=e.template("<button type=button class=oc-sim-menu-item><span>Delete AVD…"),Cr=e.template("<button type=button class=oc-sim-menu-item><span>Launch emulator…"),_r=e.template("<button type=button class=oc-sim-menu-item><span>Refresh devices"),Ar=e.template("<button type=button class=oc-sim-menu-item>Zoom in"),Er=e.template("<button type=button class=oc-sim-menu-item>Zoom out"),Vr=e.template("<button type=button class=oc-sim-menu-item>Zoom to fit"),Lr=e.template("<button type=button class=oc-sim-menu-item>Simulator settings…"),Dr=e.template("<div class=oc-sim-menu-pop>"),Tr=e.template("<div class=oc-sim-notice><strong>AXe is needed for taps, typing, and live control.</strong><span>The screen still updates through simctl.</span><code>brew install cameroncooke/axe/axe</code><button type=button>Check again"),Mr=e.template("<div class=oc-sim-notice><strong>Android SDK or adb is missing.</strong><span></span><a href=https://developer.android.com/studio target=_blank rel=noreferrer>Open Android Studio setup"),Rr=e.template('<div class=oc-sim-hardware><button type=button class="oc-sim-hardware-button oc-sim-volume-down"title="Volume down"aria-label="Volume down"></button><button type=button class="oc-sim-hardware-button oc-sim-volume-up"title="Volume up"aria-label="Volume up"></button><button type=button class="oc-sim-hardware-button oc-sim-power"title=Power aria-label=Power>'),zr=e.template("<div class=oc-sim-screen-empty>"),Pr=e.template("<img class=oc-sim-shot>"),Ir=e.template("<span class=oc-sim-ripple>"),Or=e.template("<button type=button class=oc-sim-busy-cancel>Cancel"),Nr=e.template("<div class=oc-sim-busy><span class=oc-sim-spinner></span><span class=oc-sim-busy-text>"),Br=e.template("<div class=oc-sim-bezel><div class=oc-sim-screen>"),Ur=e.template("<div class=oc-sim-error>"),Fr=e.template("<div class=oc-sim><div class=oc-sim-menurow><button type=button class=oc-sim-menu>Edit <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>Device <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>View <span class=oc-sim-menu-chevron>⌄</span></button><div class=oc-sim-zoom></div></div><div class=oc-sim-device-row><button type=button class=oc-sim-device><span class=oc-sim-device-text><span class=oc-sim-device-name></span></span><span class=oc-sim-chevron>⌄</span></button></div><div class=oc-sim-divider></div><div class=oc-sim-stage></div><div class=oc-sim-dockrow><div class=oc-sim-dock>"),Wr=e.template("<button type=button class=oc-sim-menu-item><span>Lock"),Hr=e.template("<button type=button class=oc-sim-menu-item><span>Rotate device"),Xr=e.template("<button type=button class=oc-sim-menu-item><span>Rename…"),jr=e.template("<button type=button class=oc-sim-menu-item><span>Erase…"),Yr=e.template("<button type=button class=oc-sim-menu-item><span>Delete…"),qr=e.template("<button type=button class=oc-sim-menu-item><span>Add simulator…"),Kr=e.template("<button type=button class=oc-sim-primary>Cancel"),Zr=e.template('<div class=oc-sim-empty><span class="oc-sim-spinner oc-sim-spinner-lg"></span><strong></strong><span>This can take a few seconds on the first boot.'),Gr=e.template("<span class=oc-sim-check>✓ Xcode and Simulator installed"),Jr=e.template("<span class=oc-sim-check>✓ Android SDK and adb installed"),Qr=e.template("<div class=oc-sim-empty><strong>Attach a simulator so OpenCode can see your app</strong><span>OpenCode will control this simulator and take screenshots of its entire screen.</span><span>Shut-down devices boot automatically.</span><button type=button class=oc-sim-primary>Attach simulator");const eo={width:402,height:874,scale:3,orientation:"portrait"};function dt(n){return!!n&&typeof n=="object"&&"busy"in n&&("axe"in n||"android"in n||"settings"in n)}function Tt(n,a,i){return Math.min(i,Math.max(a,n))}function to(n){const a={width:20,height:20,viewBox:"0 0 20 20",fill:"none",stroke:"currentColor","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"};switch(n.name){case"home":return(()=>{var i=Va();return e.spread(i,a,!0,!0),i})();case"back":return(()=>{var i=La();return e.spread(i,a,!0,!0),i})();case"recents":return(()=>{var i=Da();return e.spread(i,a,!0,!0),i})();case"rotate":return(()=>{var i=Ta();return e.spread(i,a,!0,!0),i})();case"screenshot":return(()=>{var i=Ma();return e.spread(i,a,!0,!0),i})();case"record":return(()=>{var i=Ra();return e.spread(i,a,!0,!0),i})();case"annotate":return(()=>{var i=za();return e.spread(i,a,!0,!0),i})()}}function Ee(n){const a=Ae.usePlugin();return e.createComponent(a.ui.Tooltip,{get value(){return n.label},get children(){var i=Pa();return e.addEventListener(i,"click",n.onClick,!0),e.insert(i,e.createComponent(to,{get name(){return n.glyph}})),e.effect(c=>{var l=`oc-sim-dockbtn ${n.class??""}`,u=n.label,$=n.pressed,f=n.disabled;return l!==c.e&&e.className(i,c.e=l),u!==c.t&&e.setAttribute(i,"aria-label",c.t=u),$!==c.a&&e.setAttribute(i,"aria-pressed",c.a=$),f!==c.o&&(i.disabled=c.o=f),c},{e:void 0,t:void 0,a:void 0,o:void 0}),i}})}function Sn(n){const a=Ae.usePlugin();return e.createComponent(a.ui.Tooltip,{get value(){return n.label},get children(){return e.createComponent(a.ui.IconButton,{get icon(){return n.icon},get label(){return n.label},get onClick(){return n.onClick},get disabled(){return n.disabled},get pressed(){return n.pressed},get variant(){return n.variant??"ghost-muted"},get size(){return n.size??"normal"},get class(){return n.class}})}})}function no(n){const[a,i]=o.createSignal($n()?"canvas":"video");let c,l;const[u,$]=o.createSignal(!1);return o.onMount(()=>{if(a()!=="canvas"||!c)return;const f=new kn(c,{onLive:()=>n.onLive(!0),onError:()=>{n.onLive(!1),f.stop(),l===f&&(l=void 0),i("video")}});l=f,$(!0)}),o.createEffect(()=>{const f=n.url;!u()||a()!=="canvas"||!l||l.start(f)}),o.onCleanup(()=>{l?.stop(),l=void 0}),e.createComponent(o.Show,{get when(){return a()==="canvas"},get fallback(){return e.createComponent(o.Show,{get when(){return n.fallbackUrl},children:f=>(()=>{var _=Oa();return _.addEventListener("error",()=>n.onLive(!1)),_.addEventListener("loadeddata",z=>{n.onLive(!0),z.currentTarget.play().catch(()=>{})}),e.effect(z=>{var M=n.live?"true":"false",Z=f();return M!==z.e&&e.setAttribute(_,"data-live",z.e=M),Z!==z.t&&e.setAttribute(_,"src",z.t=Z),z},{e:void 0,t:void 0}),_})()})},get children(){var f=Ia();return e.use(_=>{c=_},f),e.effect(()=>e.setAttribute(f,"data-live",n.live?"true":"false")),f}})}function io(n){const a=Ae.usePlugin(),i=()=>a.client.rpc(Pt),[c,l]=o.createSignal(),[u,$]=o.createSignal(),[f,_]=o.createSignal([]),[z,M]=o.createSignal(),[Z,D]=o.createSignal(!1),[N,I]=o.createSignal(!1),[U,A]=o.createSignal(),[T,x]=o.createSignal({width:0,height:0}),[v,W]=o.createSignal(1),[k,X]=o.createSignal(),[Y,Q]=o.createSignal(),[te,Ue]=o.createSignal(),[C,P]=o.createSignal(!1),[ue,Se]=o.createSignal(!1),[xe,be]=o.createSignal(!1),[ze,O]=o.createSignal("ios"),[G,de]=o.createSignal(),[ie,fe]=o.createSignal(!1),[m,h]=o.createSignal(!1),[V,L]=o.createSignal(),[R,ee]=o.createSignal(),[ae,me]=o.createSignal(!1),[we,b]=o.createSignal(),[F,he]=o.createSignal(!1),[ye,re]=o.createSignal(),[$e,ve]=o.createSignal(!1),[mt,Pe]=o.createSignal();let Ke,oe=!1,Ie=!1,Oe=0,Fe,H,ce,Ze,Ge,We,Ve,Je=0;const S=()=>c()?.attached,ht=()=>c()?.streamUrl,He=()=>c()?.display??eo,Qe=()=>{const s=He(),d=S()?.kind==="android"?s.scale:1;return ea({width:s.width/d,height:s.height/d})},y=()=>!!(c()?.busy||Z()),ke=()=>S()?.kind==="android"||c()?.kind==="android"||!!c()?.android?.phase,Ot=()=>c()?.android?.video??"png",Ln=()=>{const s=c()?.android;return!!s&&(!s.adb||!s.emulator)},Dn=()=>!ke()&&c()?.axe?.installed===!1,Nt=()=>z()??c()?.error,Tn=()=>He().width/He().height,pt=()=>oa(S()?.kind,S()?.name),et=()=>c()?.recording===!0,gt=()=>c()?.settings.macClipboard??!0,Mn=()=>{const s=te()?.appearance;return s==="light"?"Light":s==="dark"?"Dark":"…"},Rn=()=>{const s=te()?.statusBar;return s==="live"?"Live":s==="9:41-full"||s==="9:41"?"9:41":"Custom"};let Bt,Ut=!1;o.createEffect(()=>{const s=gn(Ot());s!==Ut&&(Ut=s,Se(!1),P(!1))}),o.createEffect(()=>{const s=S()?.id;Qi(Bt,s)||(Bt=s,$(void 0),P(!1),Se(!1)),ht()||(P(!1),Se(!1))});function J(s){X(void 0),Q(void 0),s()}async function Ft(){if(!(!S()||S().kind!=="ios"))try{Ue(await i().deviceOptions({}))}catch{}}function ft(s){Q(d=>d===s?void 0:s)}function tt(s){Q(void 0),ne(async()=>(await s(),await Ft(),i().state({})),{frameDelay:200,after:()=>X(void 0)})}function Wt(s){tt(()=>i().setAppearance({appearance:s}))}function bt(s){tt(()=>i().setStatusBar({mode:s}))}function zn(){tt(()=>i().setSlowAnimations({enabled:!te()?.slowAnimations}))}function Ht(s){tt(()=>i().setHardwareKeyboard({enabled:s}))}async function Pn(){const s=a.desktop;if(!s){M("Picking files needs the desktop app.");return}try{const d=await s.pick({multiple:!0,title:"Add photos, videos, or files"});if(d.length===0)return;tt(async()=>{await i().addMedia({paths:[...d]}),a.toast.show({title:"Added to simulator",description:`${d.length} file${d.length===1?"":"s"}`})})}catch(d){M(le(d))}}function Xe(s,d){ne(async()=>(await i().keyCombo({modifiers:s,keycode:d}),i().state({})),{frameDelay:200,after:()=>X(void 0)})}function In(){ne(async()=>(await i().paste({fromMac:gt()}),i().state({})),{frameDelay:200,after:()=>X(void 0)})}function On(){ne(()=>i().setSettings({macClipboard:!gt()}))}function Xt(s){ne(async()=>{const d=await i().clipboard({action:s});return a.toast.show({title:s==="get"?"Copied from simulator":"Sent to simulator",description:s==="get"?d.text?d.text.slice(0,80):"The simulator clipboard is empty.":"The Mac clipboard is now on the simulator."}),i().state({})},{after:()=>X(void 0)})}function vt(s){const d=ca({menu:k(),pickerOpen:N()},s);X(d.menu),Q(void 0),I(d.pickerOpen)}const jt=o.createMemo(()=>{const s=T();if(!s.width||!s.height)return(Qe()?480:320)*v();const d=Math.min(s.width-20,(s.height-20)*Tn()-14,ta(Qe()));return Math.max(170,d)*v()}),St=o.createMemo(()=>na(jt(),Qe()));function it(s){W(d=>Tt(d+s,.5,2))}async function Te(){try{const s=await i().state({});oe||l(s)}catch(s){!oe&&!c()&&M(le(s))}}async function pe(){try{const s=await i().devices({});oe||_(s)}catch(s){oe||M(le(s))}}async function at(){if(!(oe||Ie)&&!C()&&!(!S()||c()?.busy)&&!(typeof document<"u"&&document.hidden)){Ie=!0;try{const s=await i().screenshot({});oe||($(s),M(void 0))}catch(s){!oe&&!C()&&M(le(s))}finally{Ie=!1}}}function xt(s=40){H&&clearTimeout(H),H=setTimeout(()=>{H=void 0,at()},s)}async function ne(s,d={}){if(!Z()){D(!0),M(void 0);try{const w=await s();dt(w)&&l(w),d.after?.(),xt(d.frameDelay)}catch(w){M(le(w))}finally{D(!1)}}}function Yt(s="ios",d){I(!1),ne(()=>i().attach({kind:s,id:d}),{frameDelay:350,after:()=>{pe()}})}function qt(){ne(()=>i().detach({}),{after:()=>{$(void 0),pe()}})}function Ce(s){ne(()=>i().button({button:s}),{frameDelay:60})}let wt=!1;function Kt(){wt||(wt=!0,i().setVideo({kind:"png"}).then(s=>{dt(s)&&l(s)}).catch(s=>M(le(s))).finally(()=>{wt=!1}))}function Zt(){i().cancelBoot({}).then(s=>{dt(s)&&l(s)}).catch(s=>M(le(s)))}function Gt(){ne(()=>i().rotate({direction:"right"}),{frameDelay:250,after:()=>{Te()}})}function Nn(){ne(async()=>{await Te(),await pe(),await at()},{frameDelay:300})}function Jt(){!S()||y()||ne(()=>i().shutdown({}),{after:()=>{$(void 0),pe()}})}function Bn(){!S()||y()||ne(()=>i().restart({}),{after:()=>{$(void 0),pe(),Te()}})}function je(s){const d=S();d&&(I(!1),be(!1),X(void 0),Q(void 0),b(void 0),me(!1),ee({mode:s,deviceName:d.name,...d.udid?{udid:d.udid}:{},id:d.id}))}function Un(){ae()||(ee(void 0),b(void 0))}function Fn(s){const d=R();if(!d||ae())return;const w=d.udid??S()?.udid;me(!0),b(void 0),(()=>{switch(d.mode){case"rename":return i().rename({...w?{udid:w}:{},name:s??d.deviceName});case"rename_avd":return i().renameAvd({id:d.id,name:s??d.deviceName});case"erase":return i().erase({...w?{udid:w}:{}});case"delete":return i().deleteDevice({...w?{udid:w}:{}});case"wipe_avd":return i().wipeAvd({id:d.id});case"delete_avd":return i().deleteAvd({name:d.id})}})().then(async _e=>{dt(_e)&&l(_e),ee(void 0),me(!1),$(void 0),a.toast.show({title:{rename:"Simulator renamed",rename_avd:"Android emulator renamed",erase:"Simulator erased",delete:"Simulator deleted",wipe_avd:"Android emulator wiped",delete_avd:"Android emulator deleted"}[d.mode],description:d.deviceName}),await pe(),await Te()}).catch(_e=>{b(le(_e)),me(!1)})}function yt(){!S()||y()||ne(async()=>{const s=await i().saveScreenshot({open:!1});a.toast.show({title:"Screenshot saved",description:s.path})})}function $t(){!S()||y()||ne(async()=>{const s=await i().screenshot({});$(s),re(s.png),Pe(void 0),ve(!1),he(!0)})}function Wn(){$e()||(he(!1),re(void 0),Pe(void 0))}function Hn(s){$e()||(ve(!0),Pe(void 0),i().saveScreenshot({open:!1,png:s}).then(d=>{he(!1),ve(!1),re(void 0),a.toast.show({title:"Screenshot saved",description:d.path})}).catch(d=>{Pe(le(d)),ve(!1)}))}function Qt(){if(!(!S()||y())){if(et()){ne(async()=>{const s=await i().stopRecording({});a.toast.show({title:"Recording saved",description:s.path}),await Te()});return}ne(()=>i().startRecording({}))}}function Xn(){I(!1),ne(async()=>{await i().addSimulator({}),a.toast.show({title:"Simulator app opened",description:"Use File > New Simulator to add a device."})})}async function en(s=ze()){const d=++Oe;fe(!0),L(void 0);try{const w=await i().deviceCreationOptions({platform:s});if(oe||d!==Oe)return;de(se=>gi(se,s,w))}catch(w){!oe&&d===Oe&&L(le(w))}finally{!oe&&d===Oe&&fe(!1)}}function tn(){I(!1),X(void 0),ee(void 0);const s=ke()?"android":"ios";O(s),de(void 0),L(void 0),be(!0),en(s)}function jn(s){h(!0),M(void 0),L(void 0),i().createDevice(s).then(async()=>{be(!1),h(!1),a.toast.show({title:s.platform==="ios"?"Simulator created":"Emulator created",description:`Booting and attaching ${s.name}…`}),await pe(),await Te()}).catch(d=>{L(le(d)),pe()}).finally(()=>h(!1))}function rt(s){const w=s.currentTarget.getBoundingClientRect();return{x:Tt((s.clientX-w.left)/w.width,0,1),y:Tt((s.clientY-w.top)/w.height,0,1)}}function nn(s){A({x:s.x*100,y:s.y*100,id:Date.now()}),ce&&clearTimeout(ce),ce=setTimeout(()=>A(void 0),520)}function an(s){nn(s),ne(()=>i().tap({x:s.x,y:s.y,unit:"percent"}),{frameDelay:40})}function kt(s,d){(s==="down"?i().touchDown({x:d.x,y:d.y,unit:"percent"}):s==="move"?i().touchMove({x:d.x,y:d.y,unit:"percent"}):i().touchUp({x:d.x,y:d.y,unit:"percent"})).catch(se=>M(le(se)))}function Yn(s,d,w){ne(()=>i().swipe({startX:s.startX,startY:s.startY,endX:d,endY:w,unit:"percent",duration:.25}),{frameDelay:60})}function qn(s){if(y()||!S()||s.button>0)return;const d=s.currentTarget;try{d.setPointerCapture(s.pointerId)}catch{}const w=rt(s),se=c()?.liveTouch===!0;Ve={startX:w.x,startY:w.y,x:w.x,y:w.y,moved:!1,live:se,sentX:w.x,sentY:w.y},nn(w),se&&kt("down",w)}function Kn(s){const d=Ve;if(!d)return;const w=rt(s);d.x=w.x,d.y=w.y,Math.hypot(w.x-d.startX,w.y-d.startY)>=.006&&(d.moved=!0),d.live&&(w.x===d.sentX&&w.y===d.sentY||(d.sentX=w.x,d.sentY=w.y,kt("move",w)))}function Zn(s){const d=Ve;if(Ve=void 0,!d)return;const w=rt(s),se=Math.hypot(w.x-d.startX,w.y-d.startY)>=.014;if(Je=Date.now()+400,d.live){kt("up",w),xt(30);return}if(se){Yn(d,w.x,w.y);return}an(w)}function Gn(s){Date.now()<Je||y()||!S()||an(rt(s))}function Jn(){const s=Ve;Ve=void 0,s?.live&&(i().touchUp({}).catch(d=>M(le(d))),xt(30))}o.createEffect(()=>{k()==="device"&&S()?.kind==="ios"?Ft():Q(void 0)}),o.onMount(()=>{(async()=>(await Te(),await pe(),await at()))(),Fe=setInterval(()=>{at()},120),Ze=i().events.on("changed",s=>{oe||l(s.data.state)}),Ge=i().events.on("activity",s=>{!oe&&s.data.active&&Te()}),We=new ResizeObserver(s=>{const d=s[0]?.contentRect;d&&x({width:d.width,height:d.height})}),Ke&&We.observe(Ke)}),o.onCleanup(()=>{oe=!0,Fe&&clearInterval(Fe),H&&clearTimeout(H),ce&&clearTimeout(ce),Ze?.(),Ge?.(),We?.disconnect()});const ot=()=>fn(f(),"ios"),ct=()=>fn(f(),"android"),st=s=>{const d=s.id===S()?.id;return(()=>{var w=Na(),se=w.firstChild,_e=se.nextSibling,nt=_e.nextSibling;return w.$$click=()=>Yt(s.kind,s.id),e.setAttribute(w,"data-current",d?"true":"false"),e.insert(se,()=>s.name),e.insert(_e,()=>s.runtime),e.insert(nt,d?"✓":""),w})()};return(()=>{var s=Fr(),d=s.firstChild,w=d.firstChild,se=w.nextSibling,_e=se.nextSibling,nt=_e.nextSibling,Ct=d.nextSibling,_t=Ct.firstChild,rn=_t.firstChild,Qn=rn.firstChild,ei=Ct.nextSibling,Le=ei.nextSibling,on=Le.nextSibling,ti=on.firstChild;return w.$$click=()=>vt("edit"),se.$$click=()=>vt("device"),_e.$$click=()=>vt("view"),e.insert(nt,e.createComponent(Sn,{icon:"outline-magnifier-minus",label:"Zoom out",get disabled(){return v()<=.5},onClick:()=>it(-.15)}),null),e.insert(nt,e.createComponent(a.ui.Tooltip,{value:"Zoom to fit",get children(){var p=Ba(),r=p.firstChild;return p.$$click=()=>W(1),e.insert(p,()=>Math.round(v()*100),r),p}}),null),e.insert(nt,e.createComponent(Sn,{icon:"outline-magnifier-plus",label:"Zoom in",get disabled(){return v()>=2},onClick:()=>it(.15)}),null),_t.$$click=()=>{const p=!N(),r=sa({menu:k(),pickerOpen:N()});X(r.menu),I(r.pickerOpen),p&&pe()},e.insert(Qn,()=>S()?.name??"Choose simulator"),e.insert(rn,e.createComponent(o.Show,{get when(){return S()},get children(){var p=Ua();return e.insert(p,(()=>{var r=e.memo(()=>S().kind==="android");return()=>r()?e.memo(()=>!!(S().runtime&&S().runtime!=="Android"))()?`Android · ${S().runtime}`:"Android":S().runtime})()),p}}),null),e.insert(Ct,e.createComponent(o.Show,{get when(){return N()},get children(){var p=Ka(),r=p.firstChild,g=r.firstChild,E=g.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return ot().booted.length>0},get children(){return[Fa(),e.createComponent(o.For,{get each(){return ot().booted},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ot().available.length>0},get children(){return[Wa(),e.createComponent(o.For,{get each(){return ot().available},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().booted.length>0},get children(){return[Ha(),e.createComponent(o.For,{get each(){return ct().booted},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().available.length>0},get children(){return[Xa(),e.createComponent(o.For,{get each(){return ct().available},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return f().length===0},get children(){return ja()}}),r),g.$$click=tn,e.insert(r,e.createComponent(o.Show,{get when(){return S()},get children(){return[(()=>{var B=Ya();return B.$$click=()=>{I(!1),qt()},B})(),(()=>{var B=qa(),j=B.firstChild;return j.firstChild,B.$$click=()=>{I(!1),Jt()},e.insert(j,()=>S().name,null),B})()]}}),E),E.$$click=()=>{pe()},p}}),null),e.insert(s,e.createComponent(o.Show,{get when(){return k()},get children(){return[(()=>{var p=Za();return p.$$click=()=>X(void 0),p})(),(()=>{var p=Dr();return e.insert(p,e.createComponent(o.Show,{get when(){return k()==="edit"},get children(){return[e.createComponent(o.Show,{get when(){return e.memo(()=>!!S())()&&!ke()},get children(){return[(()=>{var r=Ga();return r.$$click=()=>Xe([227],29),e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=Ja();return r.$$click=()=>Xe([227,225],29),e.effect(()=>r.disabled=!S()||y()),r})(),Re(),(()=>{var r=Qa();return r.$$click=()=>Xe([227],27),e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=er();return r.$$click=()=>Xe([227],6),e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=tr();return r.$$click=In,e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=nr();return r.$$click=()=>Xe([],42),e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=ir();return r.$$click=()=>Xe([227],4),e.effect(()=>r.disabled=!S()||y()),r})(),Re(),(()=>{var r=ar();return r.firstChild,r.$$click=On,e.insert(r,e.createComponent(o.Show,{get when(){return gt()},get children(){return Ne()}}),null),e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=rr();return r.$$click=()=>Xt("get"),e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=or();return r.$$click=()=>Xt("send"),e.effect(()=>r.disabled=!S()||y()),r})(),Re()]}}),(()=>{var r=cr();return r.$$click=()=>J(()=>yt()),e.effect(()=>r.disabled=!S()||y()),r})(),(()=>{var r=sr();return r.$$click=()=>J(()=>$t()),e.effect(()=>r.disabled=!S()||y()),r})(),e.createComponent(o.Show,{get when(){return!ke()},get children(){var r=vn(),g=r.firstChild;return r.$$click=()=>J(Qt),e.insert(g,()=>et()?"Stop recording":"Record video"),e.effect(()=>r.disabled=!S()||y()),r}})]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return k()==="device"},get children(){return[(()=>{var r=vn(),g=r.firstChild;return r.$$click=()=>J(()=>{S()?qt():(pe(),I(!0))}),e.insert(g,()=>S()?"Detach simulator":"Attach simulator"),e.effect(()=>r.disabled=y()),r})(),e.createComponent(o.Show,{get when(){return e.memo(()=>!!S())()&&!ke()},get children(){return[(()=>{var r=dr(),g=r.firstChild,E=g.firstChild,B=E.nextSibling;return g.$$click=()=>ft("appearance"),e.insert(B,Mn),e.insert(r,e.createComponent(o.Show,{get when(){return Y()==="appearance"},get children(){var j=lr(),K=j.firstChild;K.firstChild;var ge=K.nextSibling;return ge.firstChild,K.$$click=()=>Wt("light"),e.insert(K,e.createComponent(o.Show,{get when(){return te()?.appearance==="light"},get children(){return Ne()}}),null),ge.$$click=()=>Wt("dark"),e.insert(ge,e.createComponent(o.Show,{get when(){return te()?.appearance==="dark"},get children(){return Ne()}}),null),j}}),null),e.effect(()=>g.disabled=y()),r})(),(()=>{var r=mr(),g=r.firstChild;return g.$$click=()=>ft("keyboard"),e.insert(r,e.createComponent(o.Show,{get when(){return Y()==="keyboard"},get children(){var E=ur(),B=E.firstChild,j=B.nextSibling;return B.$$click=()=>Ht(!1),j.$$click=()=>Ht(!0),E}}),null),e.effect(()=>g.disabled=y()),r})(),(()=>{var r=hr();return r.$$click=()=>{Pn()},e.effect(()=>r.disabled=y()),r})(),Re(),(()=>{var r=pr();return r.firstChild,r.$$click=zn,e.insert(r,e.createComponent(o.Show,{get when(){return te()?.slowAnimations},get children(){return Ne()}}),null),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=fr(),g=r.firstChild,E=g.firstChild,B=E.nextSibling;return g.$$click=()=>ft("status"),e.insert(B,Rn),e.insert(r,e.createComponent(o.Show,{get when(){return Y()==="status"},get children(){var j=gr(),K=j.firstChild;K.firstChild;var ge=K.nextSibling;ge.firstChild;var Ye=ge.nextSibling;return Ye.firstChild,K.$$click=()=>bt("live"),e.insert(K,e.createComponent(o.Show,{get when(){return te()?.statusBar==="live"},get children(){return Ne()}}),null),ge.$$click=()=>bt("9:41"),e.insert(ge,e.createComponent(o.Show,{get when(){return te()?.statusBar==="9:41"},get children(){return Ne()}}),null),Ye.$$click=()=>bt("9:41-full"),e.insert(Ye,e.createComponent(o.Show,{get when(){return te()?.statusBar==="9:41-full"},get children(){return Ne()}}),null),j}}),null),e.effect(()=>g.disabled=y()),r})(),Re()]}}),e.createComponent(o.Show,{get when(){return S()},get children(){return[(()=>{var r=br();return r.$$click=()=>J(()=>Ce("home")),e.effect(()=>r.disabled=y()),r})(),e.createComponent(o.Show,{get when(){return ke()},get fallback(){return[(()=>{var r=Wr();return r.$$click=()=>J(()=>Ce("lock")),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=Hr();return r.$$click=()=>J(Gt),e.effect(()=>r.disabled=!pt()||y()),r})()]},get children(){return[(()=>{var r=vr();return r.$$click=()=>J(()=>Ce("back")),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=Sr();return r.$$click=()=>J(()=>Ce("recents")),e.effect(()=>r.disabled=y()),r})()]}}),(()=>{var r=xr();return r.$$click=()=>J(Bn),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=wr();return r.$$click=()=>J(Jt),e.effect(()=>r.disabled=y()),r})(),Re(),e.createComponent(o.Show,{get when(){return ke()},get fallback(){return[(()=>{var r=Xr();return r.$$click=()=>J(()=>je("rename")),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=jr();return r.$$click=()=>J(()=>je("erase")),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=Yr();return r.$$click=()=>J(()=>je("delete")),e.effect(()=>r.disabled=y()),r})()]},get children(){return[(()=>{var r=yr();return r.$$click=()=>J(()=>je("rename_avd")),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=$r();return r.$$click=()=>J(()=>je("wipe_avd")),e.effect(()=>r.disabled=y()),r})(),(()=>{var r=kr();return r.$$click=()=>J(()=>je("delete_avd")),e.effect(()=>r.disabled=y()),r})()]}}),Re()]}}),e.createComponent(o.Show,{get when(){return ke()},get fallback(){return(()=>{var r=qr();return r.$$click=()=>J(tn),r})()},get children(){var r=Cr();return r.$$click=()=>J(()=>{pe(),I(!0)}),r}}),(()=>{var r=_r();return r.$$click=()=>J(Nn),e.effect(()=>r.disabled=y()),r})()]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return k()==="view"},get children(){return[(()=>{var r=Ar();return r.$$click=()=>J(()=>it(.15)),e.effect(()=>r.disabled=v()>=2),r})(),(()=>{var r=Er();return r.$$click=()=>J(()=>it(-.15)),e.effect(()=>r.disabled=v()<=.5),r})(),(()=>{var r=Vr();return r.$$click=()=>J(()=>W(1)),r})(),Re(),(()=>{var r=Lr();return r.$$click=()=>J(()=>a.layout.settings("ios-simulator")),r})()]}}),null),e.effect(r=>e.setStyleProperty(p,"left",k()==="device"?"36px":k()==="view"?"84px":"0px")),p})()]}}),Le),e.insert(s,e.createComponent(o.Show,{get when(){return Dn()},get children(){var p=Tr(),r=p.firstChild,g=r.nextSibling,E=g.nextSibling,B=E.nextSibling;return B.$$click=()=>Yt("ios"),p}}),Le),e.insert(s,e.createComponent(o.Show,{get when(){return Ln()},get children(){var p=Mr(),r=p.firstChild,g=r.nextSibling;return e.insert(g,()=>c()?.android?.error??"Install Android Studio and the Android SDK to use emulators."),p}}),Le),e.use(p=>{Ke=p},Le),e.insert(Le,e.createComponent(o.Show,{get when(){return S()},get fallback(){return e.createComponent(o.Show,{get when(){return y()},get fallback(){return(()=>{var p=Qr(),r=p.firstChild,g=r.nextSibling,E=g.nextSibling,B=E.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return c()?.axe?.installed},get children(){return Gr()}}),B),e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!c()?.android?.adb)()&&c()?.android?.emulator},get children(){return Jr()}}),B),B.$$click=()=>{pe(),I(!0)},e.effect(()=>B.disabled=y()),p})()},get children(){var p=Zr(),r=p.firstChild,g=r.nextSibling;return g.nextSibling,e.insert(g,(()=>{var E=e.memo(()=>!!c()?.android?.phase);return()=>E()?"Booting the Android emulator…":c()?.action==="attach"||c()?.action==="boot"?"Booting the simulator…":"Working…"})()),e.insert(p,e.createComponent(o.Show,{get when(){return c()?.android?.phase},get children(){var E=Kr();return E.$$click=Zt,E}}),null),p}})},get children(){var p=Br(),r=p.firstChild;return e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!S())()&&!ke()},get children(){var g=Rr(),E=g.firstChild,B=E.nextSibling,j=B.nextSibling;return E.$$click=()=>Ce("volume-down"),B.$$click=()=>Ce("volume-up"),j.$$click=()=>Ce("lock"),e.effect(K=>{var ge=He().orientation,Ye=Qe()?"tablet":"phone",cn=y(),sn=y(),ln=y();return ge!==K.e&&e.setAttribute(g,"data-orientation",K.e=ge),Ye!==K.t&&e.setAttribute(g,"data-kind",K.t=Ye),cn!==K.a&&(E.disabled=K.a=cn),sn!==K.o&&(B.disabled=K.o=sn),ln!==K.i&&(j.disabled=K.i=ln),K},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),g}}),r),r.$$contextmenu=g=>g.preventDefault(),r.$$click=Gn,r.addEventListener("pointercancel",Jn),r.$$pointerup=Zn,r.$$pointermove=Kn,r.$$pointerdown=qn,e.insert(r,e.createComponent(o.Show,{get when(){return ia({hasFrame:!!u(),live:C(),painted:ue()})},get children(){var g=zr();return e.insert(g,e.createComponent(o.Show,{get when(){return Z()||c()?.busy},fallback:"Waiting for the screen…",children:"Working…"})),g}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return u()},get children(){var g=Pr();return g.addEventListener("dragstart",E=>E.preventDefault()),e.setAttribute(g,"draggable",!1),e.effect(E=>{var B=`data:image/png;base64,${u().png}`,j=`${S()?.name??"iOS Simulator"} screen`;return B!==E.e&&e.setAttribute(g,"src",E.e=B),j!==E.t&&e.setAttribute(g,"alt",E.t=j),E},{e:void 0,t:void 0}),g}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return S()?.id},keyed:!0,get children(){return e.createComponent(o.Show,{get when(){return ke()},get fallback(){return e.createComponent(o.Show,{get when(){return ht()},children:g=>e.createComponent(no,{get url(){return g()},get fallbackUrl(){return c()?.streamFallbackUrl},get live(){return C()},onLive:E=>P(E)})})},get children(){return e.createComponent(o.Show,{get when(){return ht()},children:g=>e.createComponent(o.Show,{get when(){return gn(Ot())},get fallback(){return e.createComponent(ci,{get url(){return g()},get live(){return C()},onLive:E=>P(E),onPainted:()=>Se(!0)})},get children(){return e.createComponent(da,{get url(){return g()},get live(){return C()},onLive:E=>P(E),onPainted:()=>Se(!0),onUnavailable:Kt,onFailed:Kt})}})})}})}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return U()},get children(){var g=Ir();return e.effect(E=>{var B=`${U().x}%`,j=`${U().y}%`;return B!==E.e&&e.setStyleProperty(g,"left",E.e=B),j!==E.t&&e.setStyleProperty(g,"top",E.t=j),E},{e:void 0,t:void 0}),g}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return y()},get children(){var g=Nr(),E=g.firstChild,B=E.nextSibling;return g.$$click=j=>j.stopPropagation(),e.insert(B,(()=>{var j=e.memo(()=>c()?.actor==="agent");return()=>j()?"Agent is using this device":e.memo(()=>c()?.action==="boot")()?"Booting the device…":e.memo(()=>c()?.action==="create")()?"Creating the device…":c()?.action??"Working…"})()),e.insert(g,e.createComponent(o.Show,{get when(){return c()?.android?.phase},get children(){var j=Or();return j.$$click=K=>{K.stopPropagation(),Zt()},j}}),null),g}}),null),e.effect(g=>{var E=Qe()?"tablet":"phone",B=`width: ${jt()}px; padding: ${St().padding}px; border-radius: ${St().bezelRadius}px`,j=`aspect-ratio: ${He().width} / ${He().height}; border-radius: ${St().screenRadius}px`,K=y()?"true":"false";return E!==g.e&&e.setAttribute(p,"data-kind",g.e=E),g.t=e.style(p,B,g.t),g.a=e.style(r,j,g.a),K!==g.o&&e.setAttribute(r,"data-busy",g.o=K),g},{e:void 0,t:void 0,a:void 0,o:void 0}),p}})),e.insert(s,e.createComponent(o.Show,{get when(){return Nt()},get children(){var p=Ur();return e.insert(p,Nt),p}}),on),e.insert(ti,e.createComponent(o.Show,{get when(){return ke()},get fallback(){return[e.createComponent(Ee,{glyph:"home",label:"Home",get disabled(){return!S()||y()},onClick:()=>Ce("home")}),e.createComponent(Ee,{glyph:"rotate",get label(){return pt()?"Rotate the device":"Rotation needs an Android emulator, iPhone Duo, or physical device"},get disabled(){return!pt()||y()},onClick:Gt}),e.createComponent(Ee,{glyph:"screenshot",label:"Screenshot",get disabled(){return!S()||y()},onClick:()=>yt()}),e.createComponent(Ee,{glyph:"record",get label(){return et()?"Stop recording":"Record video"},get pressed(){return et()},get class(){return et()?"oc-sim-recording":void 0},get disabled(){return!S()||y()},onClick:Qt}),e.createComponent(Ee,{glyph:"annotate",label:"Annotate",get disabled(){return!S()||y()},onClick:()=>$t()})]},get children(){return[e.createComponent(Ee,{glyph:"home",label:"Home",get disabled(){return!S()||y()},onClick:()=>Ce("home")}),e.createComponent(Ee,{glyph:"back",label:"Back",get disabled(){return!S()||y()},onClick:()=>Ce("back")}),e.createComponent(Ee,{glyph:"recents",label:"Recents",get disabled(){return!S()||y()},onClick:()=>Ce("recents")}),e.createComponent(Ee,{glyph:"screenshot",label:"Screenshot",get disabled(){return!S()||y()},onClick:()=>yt()}),e.createComponent(Ee,{glyph:"annotate",label:"Annotate",get disabled(){return!S()||y()},onClick:()=>$t()})]}})),e.insert(s,e.createComponent(Ci,{get open(){return xe()},get platform(){return ze()},get choices(){return G()},get existingNames(){return f().map(p=>p.name)},get loading(){return ie()},get submitting(){return m()},get error(){return V()},onClose:()=>{be(!1),L(void 0)},onPlatformChange:p=>{O(p),L(void 0),en(p)},onCreate:jn,onOpenSimulatorApp:()=>{be(!1),Xn()}}),null),e.insert(s,e.createComponent(Mi,{get open(){return R()!==void 0},get mode(){return R()?.mode??"rename"},get deviceName(){return R()?.deviceName??""},get submitting(){return ae()},get error(){return we()},onClose:Un,onSubmit:Fn}),null),e.insert(s,e.createComponent(ji,{get open(){return F()},get png(){return ye()},get deviceName(){return S()?.name??"Simulator"},get saving(){return $e()},get error(){return mt()},onClose:Wn,onSave:Hn}),null),e.effect(p=>{var r=k()==="edit"?"true":"false",g=k()==="device"?"true":"false",E=k()==="view"?"true":"false",B=N(),j=v()>1?"auto":"hidden",K=v()>1?"flex-start":"center",ge=v()>1?"flex-start":"center";return r!==p.e&&e.setAttribute(w,"data-open",p.e=r),g!==p.t&&e.setAttribute(se,"data-open",p.t=g),E!==p.a&&e.setAttribute(_e,"data-open",p.a=E),B!==p.o&&e.setAttribute(_t,"aria-expanded",p.o=B),j!==p.i&&e.setStyleProperty(Le,"overflow",p.i=j),K!==p.n&&e.setStyleProperty(Le,"align-items",p.n=K),ge!==p.s&&e.setStyleProperty(Le,"justify-content",p.s=ge),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),s})()}e.delegateEvents(["click","pointerdown","pointermove","pointerup","contextmenu"]);const ut={scale:.5,bitrate:4e6,androidWidth:540,macClipboard:!0},ao=.25,ro=1,oo=2e6,co=12e6,so=360,lo=1080,En=[.25,.35,.5,.75,1],Vn=[2e6,4e6,6e6,8e6,12e6],uo=[360,540,720,1080];function It(n,a,i,c){const l=new Set(n);return Number.isFinite(a)&&a>=i&&a<=c&&l.add(a),[...l].sort((u,$)=>u-$)}function mo(n){return It(En,n,ao,ro)}function ho(n){return It(Vn,n,oo,co)}function po(n){return It(uo,n,so,lo)}var go=e.template("<div class=oc-sim-settings-retry>"),fo=e.template("<div><div class=oc-sim-settings-note>Changing a value restarts the iOS stream."),xn=e.template("<div class=oc-sim-settings-error>"),bo=e.template("<div><div class=oc-sim-settings-note>Android mirrors scrcpy H.264 first, then screenrecord H.264, then PNG. Lower widths and bitrates are smoother; higher values are sharper.");function vo(){const n=Ae.usePlugin(),a=()=>n.client.rpc(Pt),[i,c]=o.createSignal(ut),[l,u]=o.createSignal(!1),[$,f]=o.createSignal(!0),[_,z]=o.createSignal(!1),[M,Z]=o.createSignal();let D=0;const N=o.createMemo(()=>mo(i().scale).map(x=>({value:String(x),label:`${Math.round(x*100)}%${En.some(v=>v===x)?"":" (custom)"}`}))),I=o.createMemo(()=>ho(i().bitrate).map(x=>({value:String(x),label:`${x/1e6} Mbps${Vn.some(v=>v===x)?"":" (custom)"}`}))),U=o.createMemo(()=>po(i().androidWidth).map(x=>({value:String(x),label:`${x}px`})));async function A(){const x=++D;f(!0);try{const v=await a().state({});if(x!==D)return;c(v.settings),z(!0),Z(void 0)}catch(v){if(x!==D)return;z(!1),Z(le(v))}finally{x===D&&f(!1)}}async function T(x){if(!_()||l())return;const v=i();c({...i(),...x}),u(!0),Z(void 0);try{const W=await a().setSettings(x);c(W.settings),Z(W.error)}catch(W){c(v),Z(le(W))}finally{u(!1)}}return o.onMount(()=>{A();const x=a().events.on("changed",v=>{c(v.data.state.settings)});o.onCleanup(x)}),e.createComponent(n.ui.SettingsLayout,{title:"Simulator",description:"Live screen quality for the iOS and Android simulator pane.",get children(){return[e.createComponent(n.ui.SettingsSection,{title:"iOS streaming",get footer(){return(()=>{var x=fo();return x.firstChild,e.insert(x,e.createComponent(o.Show,{get when(){return M()},children:v=>(()=>{var W=xn();return e.insert(W,v),W})()}),null),e.insert(x,e.createComponent(o.Show,{get when(){return e.memo(()=>!_())()&&M()},get children(){var v=go();return e.insert(v,e.createComponent(n.ui.Button,{variant:"neutral",size:"small",get busy(){return $()},get disabled(){return $()},onClick:()=>{A()},children:"Retry"})),v}}),null),x})()},get children(){return[e.createComponent(n.ui.SettingsRow,{id:"stream-resolution",title:"Resolution",description:"Higher values are sharper but use more bandwidth and GPU.",get children(){return e.createComponent(n.ui.Select,{label:"Resolution",get options(){return N()},get value(){return String(i().scale)},onChange:x=>{T({scale:Number(x)})},get disabled(){return!_()||l()}})}}),e.createComponent(n.ui.SettingsRow,{id:"stream-bitrate",title:"Bitrate",description:"Higher values preserve detail in motion; lower values use less bandwidth.",get children(){return e.createComponent(n.ui.Select,{label:"Bitrate",get options(){return I()},get value(){return String(i().bitrate)},onChange:x=>{T({bitrate:Number(x)})},get disabled(){return!_()||l()}})}}),e.createComponent(n.ui.SettingsRow,{id:"stream-reset",title:"Reset iOS defaults",description:"Return to 50% resolution and 4 Mbps.",get children(){return e.createComponent(n.ui.Button,{variant:"neutral",size:"small",get disabled(){return!_()||l()},onClick:()=>{T({scale:ut.scale,bitrate:ut.bitrate})},children:"Reset"})}})]}}),e.createComponent(n.ui.SettingsSection,{title:"Android streaming",get footer(){return(()=>{var x=bo();return x.firstChild,e.insert(x,e.createComponent(o.Show,{get when(){return M()},children:v=>(()=>{var W=xn();return e.insert(W,v),W})()}),null),x})()},get children(){return[e.createComponent(n.ui.SettingsRow,{id:"android-width",title:"Mirror width",description:"Width of the H.264/PNG mirror. Height follows the emulator display.",get children(){return e.createComponent(n.ui.Select,{label:"Android mirror width",get options(){return U()},get value(){return String(i().androidWidth)},onChange:x=>{T({androidWidth:Number(x)})},get disabled(){return!_()||l()}})}}),e.createComponent(n.ui.SettingsRow,{id:"android-bitrate",title:"Video bitrate",description:"Bandwidth for scrcpy and screenrecord. Shared with the iOS stream.",get children(){return e.createComponent(n.ui.Select,{label:"Android video bitrate",get options(){return I()},get value(){return String(i().bitrate)},onChange:x=>{T({bitrate:Number(x)})},get disabled(){return!_()||l()}})}}),e.createComponent(n.ui.SettingsRow,{id:"android-reset",title:"Reset Android defaults",description:"Return to a 540px wide mirror.",get children(){return e.createComponent(n.ui.Button,{variant:"neutral",size:"small",get disabled(){return!_()||l()},onClick:()=>{T({androidWidth:ut.androidWidth})},children:"Reset"})}})]}})]}})}const So=`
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
`,xo={id:"simulator",get title(){return"Simulator"},closable:"compact",fallback:!0,tabbable:!0},wo=Ae.Plugin.define({setup(n){n.add(Ae.Style,So),n.add(Ae.Panel,{id:"simulator",region:"side",width:520,mobile:{title:"Simulator",order:42,kind:"menu",icon:"monitor",cached:!0},list:l=>l.open.includes("simulator")?[xo]:[],render:l=>e.createComponent(io,{get sessionID(){return l.session.id}})}),n.add(Ae.SettingsPage,{id:"ios-simulator",get title(){return"Simulator"},icon:"monitor",entries:[{id:"stream-resolution",title:"iOS stream resolution",description:"Sharpness of the live iOS simulator stream"},{id:"stream-bitrate",title:"iOS stream bitrate",description:"Bandwidth used by the live iOS simulator stream"},{id:"android-width",title:"Android mirror width",description:"Width of the Android H.264 or PNG mirror"},{id:"android-bitrate",title:"Android video bitrate",description:"Bandwidth for scrcpy or screenrecord H.264"},{id:"android-reset",title:"Android mirror defaults",description:"Reset the Android mirror to 540px"}],render:()=>e.createComponent(vo,{})}),n.add(Ae.Command,{id:"settings",title:"Simulator Settings",description:"Change iOS stream quality and the Android mirror width",group:"View",keywords:"simulator ios android stream resolution bitrate quality",run:()=>n.layout.settings("ios-simulator")});const a=()=>{const l=n.sessions.current();if(!l){n.toast.show({title:"Open a session",description:"The Simulator pane lives beside a session."});return}n.layout.open(`${n.id}:simulator`,l,{tab:"select",background:!0})};n.add(Ae.Command,{id:"open",title:"Open Simulator",description:"Show or attach an iOS simulator or Android emulator beside this session",group:"View",keywords:"ios android simulator xcode device iphone ipad emulator avd",bind:"mod+alt+i",run:a}),n.add(Ae.MenuItem,{menu:"session.panel",id:"simulator",title:"Simulator",description:"Mirror and control an iOS simulator or Android emulator",icon:"monitor",order:30,run:a});const c=n.client.rpc(Pt).events.on("activity",l=>{if(!l.data.active)return;const u=n.sessions.list().find($=>$.id===l.data.sessionID);u&&n.layout.open(`${n.id}:simulator`,u,{tab:"select",background:!0})});return()=>c()}});exports.default=wo;
