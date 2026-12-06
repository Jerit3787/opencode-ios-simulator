"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),Se=require("@opencode/plugin/gui"),o=require("solid-js"),i=require("effect"),nn=require("@opencode/plugin/rpc"),an=32*1024*1024;class rn{tail=new Uint8Array(0);push(n){const a=new Uint8Array(this.tail.length+n.length);a.set(this.tail),a.set(n,this.tail.length);const c=[];let l=0;for(;a.length-l>=4;){const u=new DataView(a.buffer,a.byteOffset+l,4).getUint32(0);if(u>an)throw new Error(`Android frame is too large: ${u} bytes.`);if(a.length-l-4<u)break;c.push(a.slice(l+4,l+4+u)),l+=4+u}return this.tail=a.slice(l),c}}var on=e.template("<canvas class=oc-sim-stream>");const di=[250,500,1e3,2e3,3e3],cn=3e3;function sn(t){let n;const[a,c]=o.createSignal(!1);let l=!1,u=0,y,g,$,R=!1,L,j=!1;function C(N){j!==N&&(j=N,t.onLive(N))}async function z(N){if(R){L=N;return}R=!0;try{const S=new ArrayBuffer(N.byteLength);new Uint8Array(S).set(N);const T=await createImageBitmap(new Blob([S],{type:"image/png"}));if(l){T.close();return}n&&((n.width!==T.width||n.height!==T.height)&&(n.width=T.width,n.height=T.height),n.getContext("2d",{alpha:!1})?.drawImage(T,0,0,n.width,n.height)),T.close(),a()||t.onPainted?.(),c(!0),C(!0),$&&clearTimeout($),$=setTimeout(()=>{l||C(!1)},cn)}catch{}finally{if(R=!1,L&&!l){const S=L;L=void 0,z(S)}}}function D(N){u+=1;const S=u;y?.abort(),y=void 0,g&&clearTimeout(g),g=void 0,L=void 0;let T=0;const w=async()=>{if(l||u!==S)return;y=new AbortController;try{const I=await fetch(N,{signal:y.signal,cache:"no-store",credentials:"omit"});if(!I.ok||!I.body)throw new Error(`The Android stream responded with ${I.status}.`);const k=I.body.getReader(),X=new rn;for(;!l&&u===S;){const{value:q,done:Q}=await k.read();if(Q)break;if(q)for(const te of X.push(q))R?L=te:z(te)}}catch{}if(l||u!==S)return;const x=di[Math.min(T,di.length-1)];T+=1,g=setTimeout(()=>{w()},x)};w()}return o.createEffect(()=>{const N=t.url;!N||typeof createImageBitmap!="function"||D(N)}),o.onCleanup(()=>{l=!0,u+=1,y?.abort(),g&&clearTimeout(g),$&&clearTimeout($),g=void 0,$=void 0,L=void 0}),(()=>{var N=on();return e.use(S=>{n=S},N),e.effect(S=>{var T=t.live?"true":"false",w=a()?"true":"false";return T!==S.e&&e.setAttribute(N,"data-live",S.e=T),w!==S.t&&e.setAttribute(N,"data-painted",S.t=w),S},{e:void 0,t:void 0}),N})()}function zt(t,n){return n.find(a=>a.id===t)?.deviceTypes??[]}function ln(t,n,a){return zt(n,t).find(c=>c.id===a)?.name??"New Simulator"}function dn(t){const n=t.reduce((c,l)=>l.deviceTypes.length>0&&(c===void 0||l.deviceTypes.length>c.deviceTypes.length)?l:c,void 0),a=n?.deviceTypes[0];if(!(!n||!a))return{runtimeId:n.id,deviceTypeId:a.id,name:a.name}}function un(t,n,a){const c=t[0],l=n.find(u=>u.id==="pixel_9"||/^pixel 9$/i.test(u.name.trim()))??n.find(u=>/pixel/i.test(`${u.id} ${u.name}`))??n[0];if(!(!c||!l))return{image:c,deviceId:l.id,name:yi(l,a)}}function mn(t,n,a){return zt(n,t).some(c=>c.id===a)}function hn(t,n,a,c){return t.includes(a)&&n.some(l=>l.id===c)}function pn(t,n,a){return!n||t?"loading":(a==="ios"?n.iosError:n.android.error)?"error":(a==="ios"?n.ios.length:n.android.images.length)===0?"empty":"form"}function gn(t){const n=t.split(";");if(n[0]!=="system-images"||n.length<4)return t;const[,a,c,l]=n,u=a.replace(/^android-/,""),g={default:"AOSP",google_apis:"Google APIs",google_apis_playstore:"Play Store",google_apis_playstore_ps16k:"Play Store (16 KB)"}[c]??c.replace(/_/g," ");return`Android ${u} · ${g} · ${l}`}function wi(t){const n=t.trim();return n.length>=1&&n.length<=64}function fn(t,n,a){const c=t??{ios:[],android:{images:[],devices:[]}},l=a.platform??c.platform;return n==="ios"?{ios:a.ios,android:c.android,...l?{platform:l}:{},...a.iosError?{iosError:a.iosError}:{}}:{ios:c.ios,android:a.android,...c.iosError?{iosError:c.iosError}:{},...l?{platform:l}:{}}}function yi(t,n){const a=(t?.name??"").trim().replace(/[^A-Za-z0-9._-]+/g,"_").replace(/^_+|_+$/g,""),c=a===""?"Android_AVD":a;if(!n.includes(c))return c;for(let l=2;;l+=1){const u=`${c}_${l}`;if(!n.includes(u))return u}}function Pt(t,n,a){return n<=0?-1:t<0?a?n-1:0:a?(t-1+n)%n:(t+1)%n}function Rt(t,n){if(t==="Escape")return n?"block":"close";if(t==="Tab")return"focus"}var vn=e.template("<div class=oc-sim-add-backdrop>"),bn=e.template("<div class=oc-sim-add-note>Loading simulator choices…"),Et=e.template("<div class=oc-sim-add-error>"),ui=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),Sn=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device type</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>iOS version</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),xn=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-add-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-add-title>Add simulator</span><div class=oc-sim-add-tabs><button type=button class=oc-sim-add-tab>iOS</button><button type=button class=oc-sim-add-tab>Android"),wn=e.template("<div class=oc-sim-add-note>No Android device profiles were found. Reinstall the Android command-line tools, then reopen this dialog."),yn=e.template("<form class=oc-sim-add-form><label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input></label><label class=oc-sim-add-field><span class=oc-sim-add-label>Device</span><select class=oc-sim-add-select></select></label><label class=oc-sim-add-field><span class=oc-sim-add-label>System image</span><select class=oc-sim-add-select></select></label><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button data-primary=true>"),$n=e.template('<div class=oc-sim-add-note>No Android system images installed. Run:<code>sdkmanager "system-images;android-37.0;google_apis_playstore;arm64-v8a"</code>Then reopen this dialog.'),mi=e.template("<div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Close"),lt=e.template("<option>"),kn=e.template("<div class=oc-sim-add-note>No available iOS runtime. Install one in Xcode, then reopen this dialog."),_n=e.template("<button type=button class=oc-sim-add-button data-primary=true>Open Simulator app");function Cn(t){const[n,a]=o.createSignal(""),[c,l]=o.createSignal(""),[u,y]=o.createSignal(""),[g,$]=o.createSignal(""),[R,L]=o.createSignal(""),[j,C]=o.createSignal(!1);let z,D;o.createEffect(o.on(()=>[t.open,t.platform,t.choices],()=>{if(!t.open)return;const E=t.choices;if(E)if(C(!1),t.platform==="ios"){const B=dn(E.ios);l(B?.runtimeId??""),y(B?.deviceTypeId??""),a(B?.name??"")}else{const B=un(E.android.images,E.android.devices,o.untrack(()=>t.existingNames));$(B?.image??""),L(B?.deviceId??""),a(B?.name??"")}})),o.createEffect(()=>{t.open&&queueMicrotask(()=>(z??D)?.focus())});const N=o.createMemo(()=>t.choices?.ios.find(E=>E.id===c())),S=o.createMemo(()=>N()?.deviceTypes??[]),T=o.createMemo(()=>wi(n())),w=o.createMemo(()=>T()&&(t.platform==="ios"?mn(t.choices?.ios??[],c(),u()):hn(t.choices?.android.images??[],t.choices?.android.devices??[],g(),R()))),x=o.createMemo(()=>pn(t.loading,t.choices,t.platform));o.createEffect(()=>{if(!t.open)return;const E=x();E==="form"||E==="loading"||queueMicrotask(()=>D?.focus())}),o.createEffect(()=>{if(!t.open)return;const E=B=>{const ue=Rt(B.key,t.submitting);ue&&(B.preventDefault(),B.stopPropagation(),B.stopImmediatePropagation(),ue==="close"?t.onClose():ue==="focus"&&te(B))};window.addEventListener("keydown",E,!0),o.onCleanup(()=>window.removeEventListener("keydown",E,!0))});const I=o.createMemo(()=>!t.loading&&t.choices!==void 0&&t.choices.android.devices.length===0);function k(E){l(E);const B=zt(E,t.choices?.ios??[])[0];y(B?.id??""),j()||a(B?.name??ln(t.choices?.ios??[],E,""))}function X(E){y(E),j()||a(S().find(B=>B.id===E)?.name??"")}function q(E){if(L(E),!j()){const B=t.choices?.android.devices.find(ue=>ue.id===E);a(B?yi(B,t.existingNames):"")}}function Q(){return D?Array.from(D.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(E=>E.getClientRects().length>0):[]}function te(E){if(E.key!=="Tab")return;const B=Q();if(B.length===0){E.preventDefault(),D?.focus();return}const ue=document.activeElement,xe=ue instanceof HTMLElement?B.indexOf(ue):-1,we=Pt(xe,B.length,E.shiftKey);we<0||(E.preventDefault(),B[we]?.focus())}function Ue(E){if(E.preventDefault(),!w()||t.loading||t.submitting)return;const B=n().trim();if(t.platform==="ios"){t.onCreate({platform:"ios",name:B,runtimeId:c(),deviceTypeId:u()});return}t.onCreate({platform:"android",name:B,image:g(),deviceId:R()})}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var E=vn();return E.$$click=()=>{t.submitting||t.onClose()},E})(),(()=>{var E=xn(),B=E.firstChild,ue=B.firstChild,xe=ue.nextSibling,we=xe.firstChild,ve=we.nextSibling;E.$$click=U=>U.stopPropagation();var Pe=D;return typeof Pe=="function"?e.use(Pe,E):D=E,we.$$click=()=>t.onPlatformChange("ios"),ve.$$click=()=>t.onPlatformChange("android"),e.insert(E,e.createComponent(o.Show,{get when(){return t.loading},get children(){return bn()}}),null),e.insert(E,e.createComponent(o.Show,{get when(){return t.error},get children(){var U=Et();return e.insert(U,()=>t.error),U}}),null),e.insert(E,e.createComponent(o.Show,{get when(){return t.platform==="ios"},get fallback(){return[e.createComponent(o.Show,{get when(){return t.choices?.android.error},children:U=>(()=>{var J=Et();return e.insert(J,U),J})()}),e.createComponent(o.Show,{get when(){return x()==="form"||x()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return x()==="empty"},get children(){return $n()}}),(()=>{var U=mi(),J=U.firstChild;return e.addEventListener(J,"click",t.onClose,!0),U})()]},get children(){var U=yn(),J=U.firstChild,de=J.firstChild,ne=de.nextSibling,fe=J.nextSibling,m=fe.firstChild,h=m.nextSibling,M=fe.nextSibling,P=M.firstChild,O=P.nextSibling,ee=M.nextSibling,ae=ee.firstChild,me=ae.nextSibling;U.addEventListener("submit",Ue),ne.$$input=v=>{a(v.currentTarget.value),C(!0)};var ye=z;return typeof ye=="function"?e.use(ye,ne):z=ne,e.insert(J,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&j()},get children(){return ui()}}),null),h.addEventListener("change",v=>q(v.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return t.choices?.android.devices??[]},children:v=>(()=>{var W=lt();return e.insert(W,()=>v.name),e.effect(()=>W.selected=v.id===R()),e.effect(()=>W.value=v.id),W})()})),e.insert(U,e.createComponent(o.Show,{get when(){return I()},get children(){return wn()}}),M),O.addEventListener("change",v=>$(v.currentTarget.value)),e.insert(O,e.createComponent(o.For,{get each(){return t.choices?.android.images??[]},children:v=>(()=>{var W=lt();return W.value=v,e.setAttribute(W,"title",v),e.insert(W,()=>gn(v)),e.effect(()=>W.selected=v===g()),W})()})),e.addEventListener(ae,"click",t.onClose,!0),e.insert(me,()=>t.submitting?"Adding…":"Add"),e.effect(v=>{var W=t.submitting,he=t.submitting||I(),$e=g(),re=t.submitting,ke=t.submitting,be=!w()||t.loading||t.submitting;return W!==v.e&&(ne.disabled=v.e=W),he!==v.t&&(h.disabled=v.t=he),$e!==v.a&&e.setAttribute(O,"title",v.a=$e),re!==v.o&&(O.disabled=v.o=re),ke!==v.i&&(ae.disabled=v.i=ke),be!==v.n&&(me.disabled=v.n=be),v},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),e.effect(()=>ne.value=n()),e.effect(()=>h.value=R()),e.effect(()=>O.value=g()),U}})]},get children(){return[e.createComponent(o.Show,{get when(){return t.choices?.iosError},children:U=>(()=>{var J=Et();return e.insert(J,U),J})()}),e.createComponent(o.Show,{get when(){return x()==="form"||x()==="loading"},get fallback(){return[e.createComponent(o.Show,{get when(){return x()==="empty"},get children(){return kn()}}),(()=>{var U=mi(),J=U.firstChild;return e.addEventListener(J,"click",t.onClose,!0),e.insert(U,e.createComponent(o.Show,{get when(){return x()==="empty"},get children(){var de=_n();return e.addEventListener(de,"click",t.onOpenSimulatorApp,!0),de}}),null),U})()]},get children(){var U=Sn(),J=U.firstChild,de=J.firstChild,ne=de.nextSibling,fe=J.nextSibling,m=fe.firstChild,h=m.nextSibling,M=fe.nextSibling,P=M.firstChild,O=P.nextSibling,ee=M.nextSibling,ae=ee.firstChild,me=ae.nextSibling;U.addEventListener("submit",Ue),ne.$$input=v=>{a(v.currentTarget.value),C(!0)};var ye=z;return typeof ye=="function"?e.use(ye,ne):z=ne,e.insert(J,e.createComponent(o.Show,{get when(){return e.memo(()=>!T())()&&j()},get children(){return ui()}}),null),h.addEventListener("change",v=>X(v.currentTarget.value)),e.insert(h,e.createComponent(o.For,{get each(){return S()},children:v=>(()=>{var W=lt();return e.insert(W,()=>v.name),e.effect(()=>W.selected=v.id===u()),e.effect(()=>W.value=v.id),W})()})),O.addEventListener("change",v=>k(v.currentTarget.value)),e.insert(O,e.createComponent(o.For,{get each(){return t.choices?.ios??[]},children:v=>(()=>{var W=lt();return e.insert(W,()=>v.name,null),e.insert(W,(()=>{var he=e.memo(()=>!!v.build);return()=>he()?` (${v.build})`:""})(),null),e.effect(()=>W.selected=v.id===c()),e.effect(()=>W.value=v.id),W})()})),e.addEventListener(ae,"click",t.onClose,!0),e.insert(me,()=>t.submitting?"Adding…":"Add"),e.effect(v=>{var W=t.submitting,he=t.submitting||S().length===0,$e=t.submitting,re=t.submitting,ke=!w()||t.loading||t.submitting;return W!==v.e&&(ne.disabled=v.e=W),he!==v.t&&(h.disabled=v.t=he),$e!==v.a&&(O.disabled=v.a=$e),re!==v.o&&(ae.disabled=v.o=re),ke!==v.i&&(me.disabled=v.i=ke),v},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),e.effect(()=>ne.value=n()),e.effect(()=>h.value=u()),e.effect(()=>O.value=c()),U}})]}}),null),e.effect(U=>{var J=t.platform==="ios"?"true":"false",de=t.submitting,ne=t.platform==="android"?"true":"false",fe=t.submitting;return J!==U.e&&e.setAttribute(we,"data-active",U.e=J),de!==U.t&&(we.disabled=U.t=de),ne!==U.a&&e.setAttribute(ve,"data-active",U.a=ne),fe!==U.o&&(ve.disabled=U.o=fe),U},{e:void 0,t:void 0,a:void 0,o:void 0}),E})()]}})}e.delegateEvents(["click","input"]);var An=e.template("<div class=oc-sim-add-backdrop>"),En=e.template("<div class=oc-sim-add-error>"),Ln=e.template("<span class=oc-sim-add-hint>Use between 1 and 64 characters."),Vn=e.template("<label class=oc-sim-add-field><span class=oc-sim-add-label>Name</span><input class=oc-sim-add-input>"),Dn=e.template("<div class=oc-sim-add role=dialog aria-modal=true aria-labelledby=oc-sim-lifecycle-title tabindex=-1><div class=oc-sim-add-head><span class=oc-sim-add-title id=oc-sim-lifecycle-title></span></div><p class=oc-sim-add-description></p><form class=oc-sim-add-form><div class=oc-sim-add-actions><button type=button class=oc-sim-add-button>Cancel</button><button type=submit class=oc-sim-add-button>"),Tn=e.template("<div class=oc-sim-add-note>");function Mn(t,n){return t==="rename"?{title:"Rename simulator",description:`Choose a new name for ${n}. The UDID stays the same.`,action:"Rename",busy:"Renaming…",destructive:!1}:t==="rename_avd"?{title:"Rename Android emulator",description:`Choose a new name for ${n}. The AVD id changes with it.`,action:"Rename",busy:"Renaming…",destructive:!1}:t==="erase"?{title:"Erase simulator",description:`This deletes every app, file and setting on ${n}.`,warning:"If it is running, it will be shut down first, and afterwards it stays shut down. You can’t undo this.",action:"Erase",busy:"Erasing…",destructive:!0}:t==="wipe_avd"?{title:"Wipe Android emulator",description:`This deletes every app, file and setting on ${n}.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Wipe data",busy:"Wiping…",destructive:!0}:t==="delete_avd"?{title:"Delete Android emulator",description:`This removes the AVD ${n} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete AVD",busy:"Deleting…",destructive:!0}:{title:"Delete simulator",description:`This removes ${n} and everything on it from this Mac.`,warning:"If it is running, it will be shut down first. You can’t undo this.",action:"Delete",busy:"Deleting…",destructive:!0}}function zn(t){const[n,a]=o.createSignal("");let c,l;const u=o.createMemo(()=>Mn(t.mode,t.deviceName)),y=o.createMemo(()=>wi(n())),g=()=>t.mode==="rename"||t.mode==="rename_avd",$=o.createMemo(()=>!g()||y());o.createEffect(()=>{t.open&&(a(g()?t.deviceName:""),queueMicrotask(()=>{(g()?c:l)?.focus()}))}),o.createEffect(()=>{if(!t.open)return;const C=z=>{const D=Rt(z.key,t.submitting);D&&(z.preventDefault(),z.stopPropagation(),z.stopImmediatePropagation(),D==="close"?t.onClose():D==="focus"&&L(z))};window.addEventListener("keydown",C,!0),o.onCleanup(()=>window.removeEventListener("keydown",C,!0))});function R(){return l?Array.from(l.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(C=>C.getClientRects().length>0):[]}function L(C){if(C.key!=="Tab")return;const z=R();if(z.length===0){C.preventDefault(),l?.focus();return}const D=document.activeElement,N=D instanceof HTMLElement?z.indexOf(D):-1,S=Pt(N,z.length,C.shiftKey);S<0||(C.preventDefault(),z[S]?.focus())}function j(C){C.preventDefault(),!(!$()||t.submitting)&&t.onSubmit(g()?n().trim():void 0)}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var C=An();return C.$$click=()=>{t.submitting||t.onClose()},C})(),(()=>{var C=Dn(),z=C.firstChild,D=z.firstChild,N=z.nextSibling,S=N.nextSibling,T=S.firstChild,w=T.firstChild,x=w.nextSibling;C.$$click=k=>k.stopPropagation();var I=l;return typeof I=="function"?e.use(I,C):l=C,e.insert(D,()=>u().title),e.insert(N,()=>u().description),e.insert(C,e.createComponent(o.Show,{get when(){return t.error},get children(){var k=En();return e.insert(k,()=>t.error),k}}),S),S.addEventListener("submit",j),e.insert(S,e.createComponent(o.Show,{get when(){return g()},get children(){var k=Vn(),X=k.firstChild,q=X.nextSibling;q.$$input=te=>a(te.currentTarget.value);var Q=c;return typeof Q=="function"?e.use(Q,q):c=q,e.insert(k,e.createComponent(o.Show,{get when(){return e.memo(()=>!y())()&&n().length>0},get children(){return Ln()}}),null),e.effect(()=>q.disabled=t.submitting),e.effect(()=>q.value=n()),k}}),T),e.insert(S,e.createComponent(o.Show,{get when(){return u().warning},children:k=>(()=>{var X=Tn();return e.insert(X,k),X})()}),T),e.addEventListener(w,"click",t.onClose,!0),e.insert(x,(()=>{var k=e.memo(()=>!!t.submitting);return()=>k()?u().busy:u().action})()),e.effect(k=>{var X=t.submitting,q=u().destructive?void 0:"true",Q=u().destructive?"true":void 0,te=!$()||t.submitting;return X!==k.e&&(w.disabled=k.e=X),q!==k.t&&e.setAttribute(x,"data-primary",k.t=q),Q!==k.a&&e.setAttribute(x,"data-destructive",k.a=Q),te!==k.o&&(x.disabled=k.o=te),k},{e:void 0,t:void 0,a:void 0,o:void 0}),C})()]}})}e.delegateEvents(["click","input"]);function Be(t,n,a){return Math.min(a,Math.max(n,t))}function Pn(t,n,a){return{x:Be(t.x,0,n),y:Be(t.y,0,a)}}function Rn(t,n,a,c,l){return a.width<=0||a.height<=0?{x:0,y:0}:Pn({x:(t-a.left)/a.width*c,y:(n-a.top)/a.height*l},c,l)}function hi(t,n,a,c,l=8){if(a<=0||c<=0)return;const u=Be(Math.min(t.x,n.x),0,a),y=Be(Math.max(t.x,n.x),0,a),g=Be(Math.min(t.y,n.y),0,c),$=Be(Math.max(t.y,n.y),0,c),R={x:Math.round(u),y:Math.round(g),width:Math.round(y-u),height:Math.round($-g)};if(!(R.width<l||R.height<l))return R}function In(t){return Be(Math.round(t/180),3,12)}var Nn=e.template("<div class=oc-sim-editor-backdrop>"),On=e.template("<button type=button class=oc-sim-editor-tool data-active=true>Apply crop"),Bn=e.template("<div class=oc-sim-editor-loading>Loading screenshot…"),Un=e.template('<div class=oc-sim-editor role=dialog aria-modal=true aria-labelledby=oc-sim-editor-title tabindex=-1><div class=oc-sim-editor-head><div><span class=oc-sim-editor-title id=oc-sim-editor-title>Screenshot editor</span><span class=oc-sim-editor-device></span></div><button type=button class=oc-sim-add-button>Close</button></div><div class=oc-sim-editor-tools><button type=button class=oc-sim-editor-tool>Pen</button><button type=button class=oc-sim-editor-tool>Crop</button><div class=oc-sim-editor-swatches aria-label="Pen colour"></div><button type=button class=oc-sim-editor-tool>Undo</button><button type=button class=oc-sim-editor-tool>Reset</button></div><div class=oc-sim-editor-stage><canvas class=oc-sim-editor-canvas></canvas></div><div class=oc-sim-editor-foot><span class=oc-sim-editor-size>×</span><span class=oc-sim-editor-copied></span><div class=oc-sim-editor-actions><button type=button class=oc-sim-add-button>Copy</button><button type=button class=oc-sim-add-button data-primary=true>'),Fn=e.template("<button type=button class=oc-sim-editor-swatch>"),Wn=e.template("<div class=oc-sim-add-error>");const pi=["#ff3b30","#ffcc00","#34c759","#4a9eff","#ffffff","#111111"];function Hn(t){return t instanceof Error?t.message:String(t)}function jn(t,n){const a=n.points;if(a.length!==0){if(t.save(),t.strokeStyle=n.color,t.fillStyle=n.color,t.lineWidth=n.width,t.lineCap="round",t.lineJoin="round",a.length===1){t.beginPath(),t.arc(a[0].x,a[0].y,n.width/2,0,Math.PI*2),t.fill(),t.restore();return}t.beginPath(),t.moveTo(a[0].x,a[0].y);for(const c of a.slice(1))t.lineTo(c.x,c.y);t.stroke(),t.restore()}}function Xn(t,n,a,c){t.save(),t.fillStyle="rgba(0, 0, 0, .45)",t.fillRect(0,0,a,n.y),t.fillRect(0,n.y+n.height,a,c-n.y-n.height),t.fillRect(0,n.y,n.x,n.height),t.fillRect(n.x+n.width,n.y,a-n.x-n.width,n.height),t.strokeStyle="#4a9eff",t.lineWidth=Math.max(2,a/500),t.strokeRect(n.x,n.y,n.width,n.height),t.restore()}function Lt(t,n,a,c,l){t.clearRect(0,0,c,l),t.drawImage(n,0,0,c,l);for(const u of a)jn(t,u)}function Yn(t){const[n,a]=o.createSignal("pen"),[c,l]=o.createSignal(pi[0]),[u,y]=o.createSignal([]),[g,$]=o.createSignal(),[R,L]=o.createSignal({width:0,height:0}),[j,C]=o.createSignal(0),[z,D]=o.createSignal(!1),[N,S]=o.createSignal(),[T,w]=o.createSignal(!1);let x,I,k,X,q,Q;o.createEffect(()=>{const m=t.open,h=t.png;if(!m||!h){k=void 0,X=void 0,y([]),$(void 0),L({width:0,height:0}),C(O=>O+1);return}let M=!1;const P=new Image;P.onload=()=>{if(M)return;X=P,k=P;const O=x;O&&(O.width=P.naturalWidth,O.height=P.naturalHeight),y([]),$(void 0),L({width:P.naturalWidth,height:P.naturalHeight}),C(ee=>ee+1),S(void 0)},P.onerror=()=>{M||S("Couldn’t load the screenshot.")},P.src=`data:image/png;base64,${h}`,o.onCleanup(()=>{M=!0})}),o.createEffect(()=>{j(),u(),g();const m=x;if(!m||!k)return;const h=m.getContext("2d");if(!h)return;Lt(h,k,u(),m.width,m.height);const M=g();M&&Xn(h,M,m.width,m.height)}),o.createEffect(()=>{t.open&&queueMicrotask(()=>I?.focus())}),o.createEffect(()=>{if(!t.open)return;const m=h=>{const M=Rt(h.key,t.saving);M&&(h.preventDefault(),h.stopPropagation(),h.stopImmediatePropagation(),M==="close"?t.onClose():M==="focus"&&Ue(h))};window.addEventListener("keydown",m,!0),o.onCleanup(()=>window.removeEventListener("keydown",m,!0))}),o.onCleanup(()=>{Q&&clearTimeout(Q)});function te(){return I?Array.from(I.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(m=>m.getClientRects().length>0):[]}function Ue(m){if(m.key!=="Tab")return;const h=te();if(h.length===0){m.preventDefault(),I?.focus();return}const M=document.activeElement,P=M instanceof HTMLElement?h.indexOf(M):-1,O=Pt(P,h.length,m.shiftKey);O<0||(m.preventDefault(),h[O]?.focus())}function E(m){const h=x;if(h)return Rn(m.clientX,m.clientY,h.getBoundingClientRect(),h.width,h.height)}function B(m){if(t.saving||!k||m.button!==0)return;m.preventDefault(),m.stopPropagation();const h=x,M=E(m);if(!(!h||!M)){try{h.setPointerCapture(m.pointerId)}catch{}if(D(!0),n()==="pen"){q=void 0,y([...u(),{color:c(),width:In(h.width),points:[M]}]);return}q=M,$(void 0)}}function ue(m){if(!z()||t.saving)return;m.preventDefault();const h=E(m);if(!h)return;const M=x;if(M){if(n()==="pen"){y(P=>{if(P.length===0)return P;const O=P[P.length-1];return[...P.slice(0,-1),{...O,points:[...O.points,h]}]});return}q&&$(hi(q,h,M.width,M.height,2)??{x:Math.round(Math.min(q.x,h.x)),y:Math.round(Math.min(q.y,h.y)),width:1,height:1})}}function xe(m){if(!z()||(D(!1),n()!=="crop"||!q))return;const h=E(m)??q,M=x;M&&$(hi(q,h,M.width,M.height,8)),q=void 0}function we(){D(!1),q=void 0}function ve(m){a(m),$(void 0),q=void 0}function Pe(){if(u().length>0){y(m=>m.slice(0,-1));return}$(void 0)}function U(){const m=g(),h=x;if(!m||!h||!k)return;const M=document.createElement("canvas");M.width=h.width,M.height=h.height;const P=M.getContext("2d");if(!P)return;Lt(P,k,u(),h.width,h.height);const O=document.createElement("canvas");O.width=m.width,O.height=m.height;const ee=O.getContext("2d");ee&&(ee.drawImage(M,m.x,m.y,m.width,m.height,0,0,m.width,m.height),k=O,h.width=m.width,h.height=m.height,L({width:m.width,height:m.height}),y([]),$(void 0),C(ae=>ae+1),a("pen"))}function J(){const m=x;!X||!m||(k=X,m.width=X.naturalWidth,m.height=X.naturalHeight,L({width:X.naturalWidth,height:X.naturalHeight}),y([]),$(void 0),C(h=>h+1),a("pen"))}function de(){const m=x;if(!m||!k)return;const h=document.createElement("canvas");h.width=m.width,h.height=m.height;const M=h.getContext("2d");if(!M)return;Lt(M,k,u(),m.width,m.height);const P=g();if(!P)return h;const O=document.createElement("canvas");O.width=P.width,O.height=P.height;const ee=O.getContext("2d");if(ee)return ee.drawImage(h,P.x,P.y,P.width,P.height,0,0,P.width,P.height),O}async function ne(){const m=de();if(m){S(void 0);try{const h=await new Promise((P,O)=>{m.toBlob(ee=>{ee?P(ee):O(new Error("Couldn’t encode the screenshot."))},"image/png")}),M=window.ClipboardItem;if(!navigator.clipboard?.write||typeof M!="function")throw new Error("Image clipboard isn’t available here. Use Save instead.");await navigator.clipboard.write([new M({"image/png":h})]),w(!0),Q&&clearTimeout(Q),Q=setTimeout(()=>w(!1),1600)}catch(h){S(Hn(h))}}}function fe(){const m=de();if(!m)return;const h=m.toDataURL("image/png").split(",")[1];if(!h){S("Couldn’t encode the screenshot.");return}S(void 0),t.onSave(h)}return e.createComponent(o.Show,{get when(){return t.open},get children(){return[(()=>{var m=Nn();return m.$$click=()=>{t.saving||t.onClose()},m})(),(()=>{var m=Un(),h=m.firstChild,M=h.firstChild,P=M.firstChild,O=P.nextSibling,ee=M.nextSibling,ae=h.nextSibling,me=ae.firstChild,ye=me.nextSibling,v=ye.nextSibling,W=v.nextSibling,he=W.nextSibling,$e=ae.nextSibling,re=$e.firstChild,ke=$e.nextSibling,be=ke.firstChild,ht=be.firstChild,Re=be.nextSibling,Ke=Re.nextSibling,oe=Ke.firstChild,Ie=oe.nextSibling;m.$$click=H=>H.stopPropagation();var Ne=I;typeof Ne=="function"?e.use(Ne,m):I=m,e.insert(O,()=>t.deviceName),e.addEventListener(ee,"click",t.onClose,!0),me.$$click=()=>ve("pen"),ye.$$click=()=>ve("crop"),e.insert(v,e.createComponent(o.For,{each:pi,children:H=>(()=>{var ce=Fn();return ce.$$click=()=>l(H),e.setAttribute(ce,"aria-label",`Pen colour ${H}`),e.setStyleProperty(ce,"background",H),e.effect(()=>e.setAttribute(ce,"data-active",c()===H?"true":"false")),ce})()})),W.$$click=Pe,he.$$click=J,he.disabled=!k,e.insert(ae,e.createComponent(o.Show,{get when(){return e.memo(()=>n()==="crop")()&&g()!==void 0},get children(){var H=On();return H.$$click=U,H}}),null),e.insert($e,e.createComponent(o.Show,{get when(){return R().width===0},get children(){return Bn()}}),re),re.addEventListener("pointercancel",we),re.$$pointerup=xe,re.$$pointermove=ue,re.$$pointerdown=B;var Fe=x;return typeof Fe=="function"?e.use(Fe,re):x=re,e.insert(be,()=>R().width,ht),e.insert(be,()=>R().height,null),e.insert(Re,()=>T()?"Copied":""),oe.$$click=()=>{ne()},Ie.$$click=fe,e.insert(Ie,()=>t.saving?"Saving…":"Save"),e.insert(m,e.createComponent(o.Show,{get when(){return t.error??N()},children:H=>(()=>{var ce=Wn();return e.insert(ce,H),ce})()}),null),e.effect(H=>{var ce=t.saving,Ze=n()==="pen"?"true":"false",Ge=n()==="crop"?"true":"false",We=u().length===0&&g()===void 0,Le=!k||t.saving,Je=!k||t.saving;return ce!==H.e&&(ee.disabled=H.e=ce),Ze!==H.t&&e.setAttribute(me,"data-active",H.t=Ze),Ge!==H.a&&e.setAttribute(ye,"data-active",H.a=Ge),We!==H.o&&(W.disabled=H.o=We),Le!==H.i&&(oe.disabled=H.i=Le),Je!==H.n&&(Ie.disabled=H.n=Je),H},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),m})()]}})}e.delegateEvents(["click","pointerdown","pointermove","pointerup"]);const qe=i.Schema.Union([i.Schema.Literal("ios"),i.Schema.Literal("android")]),$i=i.Schema.Struct({id:i.Schema.String,kind:qe,udid:i.Schema.optional(i.Schema.String),serial:i.Schema.optional(i.Schema.String),name:i.Schema.String,runtime:i.Schema.String,state:i.Schema.String,booted:i.Schema.Boolean,deviceTypeIdentifier:i.Schema.optional(i.Schema.String)}),qn=i.Schema.Union([i.Schema.Literal("scrcpy"),i.Schema.Literal("screenrecord"),i.Schema.Literal("png")]),Kn=i.Schema.Union([i.Schema.Literal("light"),i.Schema.Literal("dark")]),ki=i.Schema.Union([i.Schema.Literal("live"),i.Schema.Literal("9:41"),i.Schema.Literal("9:41-full"),i.Schema.Literal("custom")]),Zn=i.Schema.Struct({appearance:i.Schema.Union([i.Schema.Literal("light"),i.Schema.Literal("dark"),i.Schema.Literal("unknown")]),statusBar:ki,slowAnimations:i.Schema.Boolean}),Gn=i.Schema.Struct({text:i.Schema.optional(i.Schema.String)}),Jn=i.Schema.Struct({adb:i.Schema.Boolean,emulator:i.Schema.Boolean,gRPC:i.Schema.Boolean,video:i.Schema.optional(qn),phase:i.Schema.optional(i.Schema.String),error:i.Schema.optional(i.Schema.String)}),Vt=i.Schema.Struct({kind:i.Schema.optional(qe),id:i.Schema.optional(i.Schema.String),udid:i.Schema.optional(i.Schema.String)}),Qn=i.Schema.Struct({width:i.Schema.Number,height:i.Schema.Number,scale:i.Schema.Number,orientation:i.Schema.String}),ea=i.Schema.Struct({scale:i.Schema.Number,bitrate:i.Schema.Number,androidWidth:i.Schema.Number,macClipboard:i.Schema.Boolean}),ta=i.Schema.Struct({scale:i.Schema.optional(i.Schema.Number),bitrate:i.Schema.optional(i.Schema.Number),androidWidth:i.Schema.optional(i.Schema.Number),macClipboard:i.Schema.optional(i.Schema.Boolean)}),ia=i.Schema.Struct({installed:i.Schema.Boolean,version:i.Schema.optional(i.Schema.String),error:i.Schema.optional(i.Schema.String)}),K=i.Schema.Struct({kind:i.Schema.optional(qe),attached:i.Schema.optional($i),display:i.Schema.optional(Qn),axe:i.Schema.optional(ia),android:i.Schema.optional(Jn),busy:i.Schema.Boolean,recording:i.Schema.Boolean,liveTouch:i.Schema.Boolean,settings:ea,streamUrl:i.Schema.optional(i.Schema.String),streamFallbackUrl:i.Schema.optional(i.Schema.String),actor:i.Schema.optional(i.Schema.Union([i.Schema.Literal("agent"),i.Schema.Literal("human")])),action:i.Schema.optional(i.Schema.String),error:i.Schema.optional(i.Schema.String)}),na=i.Schema.Struct({png:i.Schema.String,pixelWidth:i.Schema.Number,pixelHeight:i.Schema.Number,width:i.Schema.Number,height:i.Schema.Number,scale:i.Schema.Number}),aa=i.Schema.Struct({text:i.Schema.String}),gi=i.Schema.Struct({path:i.Schema.String}),ze=i.Schema.Struct({ok:i.Schema.Boolean}),ra=i.Schema.Struct({id:i.Schema.String,name:i.Schema.String}),oa=i.Schema.Struct({id:i.Schema.String,name:i.Schema.String,version:i.Schema.String,build:i.Schema.String,deviceTypes:i.Schema.Array(ra)}),ca=i.Schema.Struct({images:i.Schema.Array(i.Schema.String),devices:i.Schema.Array(i.Schema.Struct({id:i.Schema.String,name:i.Schema.String})),error:i.Schema.optional(i.Schema.String)}),sa=i.Schema.Struct({ios:i.Schema.Array(oa),android:ca,iosError:i.Schema.optional(i.Schema.String),platform:i.Schema.optional(qe)}),la=i.Schema.Struct({platform:i.Schema.optional(qe)}),da=i.Schema.Union([i.Schema.Struct({platform:i.Schema.Literal("ios"),name:i.Schema.String,runtimeId:i.Schema.String,deviceTypeId:i.Schema.String}),i.Schema.Struct({platform:i.Schema.Literal("android"),name:i.Schema.String,image:i.Schema.String,deviceId:i.Schema.String})]),De=i.Schema.Struct({}),mt=nn.Rpc.define({id:"ios-simulator",methods:{state:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(K)},setSettings:{input:i.Schema.toStandardSchemaV1(ta),output:i.Schema.toStandardSchemaV1(K)},setVideo:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({kind:i.Schema.Literal("png")})),output:i.Schema.toStandardSchemaV1(K)},devices:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(i.Schema.Array($i))},deviceCreationOptions:{input:i.Schema.toStandardSchemaV1(la),output:i.Schema.toStandardSchemaV1(sa)},createDevice:{input:i.Schema.toStandardSchemaV1(da),output:i.Schema.toStandardSchemaV1(K)},attach:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({kind:i.Schema.optional(qe),id:i.Schema.optional(i.Schema.String),udid:i.Schema.optional(i.Schema.String),boot:i.Schema.optional(i.Schema.Boolean)})),output:i.Schema.toStandardSchemaV1(K)},detach:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(K)},cancelBoot:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(K)},boot:{input:i.Schema.toStandardSchemaV1(Vt),output:i.Schema.toStandardSchemaV1(K)},shutdown:{input:i.Schema.toStandardSchemaV1(Vt),output:i.Schema.toStandardSchemaV1(K)},restart:{input:i.Schema.toStandardSchemaV1(Vt),output:i.Schema.toStandardSchemaV1(K)},rename:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({udid:i.Schema.optional(i.Schema.String),name:i.Schema.String})),output:i.Schema.toStandardSchemaV1(K)},erase:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({udid:i.Schema.optional(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(K)},deleteDevice:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({udid:i.Schema.optional(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(K)},deleteAvd:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({name:i.Schema.String})),output:i.Schema.toStandardSchemaV1(K)},renameAvd:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({id:i.Schema.String,name:i.Schema.String})),output:i.Schema.toStandardSchemaV1(K)},wipeAvd:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({id:i.Schema.String})),output:i.Schema.toStandardSchemaV1(K)},screenshot:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(na)},saveScreenshot:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({open:i.Schema.optional(i.Schema.Boolean),png:i.Schema.optional(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(gi)},startRecording:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(K)},stopRecording:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(gi)},addSimulator:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(K)},touchDown:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({x:i.Schema.Number,y:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")]))})),output:i.Schema.toStandardSchemaV1(ze)},touchMove:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({x:i.Schema.Number,y:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")]))})),output:i.Schema.toStandardSchemaV1(ze)},touchUp:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({x:i.Schema.optional(i.Schema.Number),y:i.Schema.optional(i.Schema.Number),unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")]))})),output:i.Schema.toStandardSchemaV1(ze)},tap:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({x:i.Schema.Number,y:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")])),hold:i.Schema.optional(i.Schema.Number)})),output:i.Schema.toStandardSchemaV1(K)},swipe:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({startX:i.Schema.Number,startY:i.Schema.Number,endX:i.Schema.Number,endY:i.Schema.Number,unit:i.Schema.optional(i.Schema.Union([i.Schema.Literal("points"),i.Schema.Literal("percent")])),duration:i.Schema.optional(i.Schema.Number)})),output:i.Schema.toStandardSchemaV1(K)},type:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({text:i.Schema.String})),output:i.Schema.toStandardSchemaV1(K)},button:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({button:i.Schema.Union([i.Schema.Literal("home"),i.Schema.Literal("lock"),i.Schema.Literal("siri"),i.Schema.Literal("side-button"),i.Schema.Literal("apple-pay"),i.Schema.Literal("volume-up"),i.Schema.Literal("volume-down"),i.Schema.Literal("back"),i.Schema.Literal("recents")])})),output:i.Schema.toStandardSchemaV1(K)},key:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({keycode:i.Schema.Number})),output:i.Schema.toStandardSchemaV1(K)},rotate:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({direction:i.Schema.optional(i.Schema.Union([i.Schema.Literal("left"),i.Schema.Literal("right")]))})),output:i.Schema.toStandardSchemaV1(K)},openUrl:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({url:i.Schema.String})),output:i.Schema.toStandardSchemaV1(K)},launch:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({bundleID:i.Schema.String,terminate:i.Schema.optional(i.Schema.Boolean)})),output:i.Schema.toStandardSchemaV1(K)},install:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({path:i.Schema.String})),output:i.Schema.toStandardSchemaV1(K)},describe:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({mode:i.Schema.optional(i.Schema.Union([i.Schema.Literal("agent"),i.Schema.Literal("tree")]))})),output:i.Schema.toStandardSchemaV1(aa)},deviceOptions:{input:i.Schema.toStandardSchemaV1(De),output:i.Schema.toStandardSchemaV1(Zn)},setAppearance:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({appearance:Kn})),output:i.Schema.toStandardSchemaV1(K)},setStatusBar:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({mode:ki})),output:i.Schema.toStandardSchemaV1(K)},setSlowAnimations:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({enabled:i.Schema.Boolean})),output:i.Schema.toStandardSchemaV1(ze)},setHardwareKeyboard:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({enabled:i.Schema.Boolean})),output:i.Schema.toStandardSchemaV1(ze)},addMedia:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({paths:i.Schema.Array(i.Schema.String)})),output:i.Schema.toStandardSchemaV1(ze)},keyCombo:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({modifiers:i.Schema.Array(i.Schema.Number),keycode:i.Schema.Number})),output:i.Schema.toStandardSchemaV1(ze)},clipboard:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({action:i.Schema.Union([i.Schema.Literal("get"),i.Schema.Literal("send")])})),output:i.Schema.toStandardSchemaV1(Gn)},paste:{input:i.Schema.toStandardSchemaV1(i.Schema.Struct({fromMac:i.Schema.Boolean})),output:i.Schema.toStandardSchemaV1(ze)}},events:{changed:{schema:i.Schema.toStandardSchemaV1(i.Schema.Struct({state:K}))},activity:{schema:i.Schema.toStandardSchemaV1(i.Schema.Struct({sessionID:i.Schema.String,active:i.Schema.Boolean,action:i.Schema.String}))}}});var ua=e.template('<div class=oc-sim-preview><div class=oc-sim-preview-head><div><span class=oc-sim-preview-title>Simulator</span><span class=oc-sim-preview-device></span></div><button type=button class=oc-sim-add-button aria-label="Close preview">Close</button></div><div class=oc-sim-preview-stage></div><div class=oc-sim-preview-foot><span class=oc-sim-preview-size></span><button type=button class=oc-sim-add-button></button><button type=button class=oc-sim-add-button data-primary=true>Open pane'),ma=e.template("<div class=oc-sim-preview-note>"),ha=e.template("<img>"),pa=e.template("<div class=oc-sim-add-error>");function ga(t){return(()=>{var n=ua(),a=n.firstChild,c=a.firstChild,l=c.firstChild,u=l.nextSibling,y=c.nextSibling,g=a.nextSibling,$=g.nextSibling,R=$.firstChild,L=R.nextSibling,j=L.nextSibling;return e.insert(u,()=>t.deviceName),e.addEventListener(y,"click",t.onClose,!0),e.insert(g,e.createComponent(o.Show,{get when(){return t.png},get fallback(){return(()=>{var C=ma();return e.insert(C,()=>t.loading?"Loading preview…":"No simulator attached."),C})()},children:C=>(()=>{var z=ha();return e.effect(D=>{var N=`data:image/png;base64,${C()}`,S=`Live preview of ${t.deviceName}`;return N!==D.e&&e.setAttribute(z,"src",D.e=N),S!==D.t&&e.setAttribute(z,"alt",D.t=S),D},{e:void 0,t:void 0}),z})()})),e.insert(n,e.createComponent(o.Show,{get when(){return t.error},children:C=>(()=>{var z=pa();return e.insert(z,C),z})()}),$),e.insert(R,(()=>{var C=e.memo(()=>!!t.size);return()=>C()?`${t.size.width}×${t.size.height}`:""})()),e.addEventListener(L,"click",t.onToggleMode,!0),e.insert(L,()=>t.mode==="mini"?"Pop out":"Mini view"),e.addEventListener(j,"click",t.onOpenPane,!0),e.effect(()=>e.setAttribute(n,"data-mode",t.mode)),n})()}function fa(t){const n=Se.usePlugin(),a=()=>n.client.rpc(mt),[c,l]=o.createSignal(t.initialMode),[u,y]=o.createSignal(),[g,$]=o.createSignal("Simulator"),[R,L]=o.createSignal(),[j,C]=o.createSignal(!0),[z,D]=o.createSignal();let N,S=!1,T=!1;async function w(){if(!(S||T)){T=!0;try{const I=await a().state({});if(S)return;if($(I.attached?.name??"Simulator"),!I.attached){y(void 0),D(void 0),C(!1);return}const k=await a().screenshot({});if(S)return;y(k.png),L({width:k.width,height:k.height}),D(void 0)}catch(I){S||D(I instanceof Error?I.message:String(I))}finally{T=!1,S||C(!1)}}}o.onMount(()=>{w(),N=setInterval(()=>{w()},800)}),o.onCleanup(()=>{S=!0,N&&clearInterval(N)});function x(){const I=n.sessions.current();I&&n.layout.open(`${n.id}:simulator`,I,{tab:"select"}),t.dialog.close()}return e.createComponent(ga,{get mode(){return c()},get png(){return u()},get deviceName(){return g()},get size(){return R()},get loading(){return j()},get error(){return z()},onToggleMode:()=>l(I=>I==="mini"?"popout":"mini"),onOpenPane:x,onClose:()=>t.dialog.close()})}e.delegateEvents(["click"]);function va(t){let n;if(t[0]===0&&t[1]===0&&t[2]===0&&t[3]===1)n=4;else if(t[0]===0&&t[1]===0&&t[2]===1)n=3;else return;if(t[n]===void 0||(t[n]&31)!==7)return;const a=t[n+1],c=t[n+2],l=t[n+3];if(a===void 0||c===void 0||l===void 0)return;const u=y=>y.toString(16).padStart(2,"0");return`avc1.${u(a)}${u(c)}${u(l)}`}function ba(t){if(t.length===1)return t[0];let n=0;for(const l of t)n+=l.length;const a=new Uint8Array(n);let c=0;for(const l of t)a.set(l,c),c+=l.length;return a}function Sa(t){const n=[];for(let a=0;a+3<t.length;a++)t[a]!==0||t[a+1]!==0||(t[a+2]===1?(n.push(a),a+=2):t[a+2]===0&&t[a+3]===1&&(n.push(a),a+=3));return n}function xa(t,n){const a=t[n]===0&&t[n+1]===0&&t[n+2]===0&&t[n+3]===1?n+4:t[n]===0&&t[n+1]===0&&t[n+2]===1?n+3:void 0;return a===void 0?void 0:t[a]&31}class Dt{tail=new Uint8Array(0);push(n){if(n.length===0)return[];let a;this.tail.length===0?a=n:(a=new Uint8Array(this.tail.length+n.length),a.set(this.tail),a.set(n,this.tail.length));const c=[];let l=0;for(;a.length-l>=4;){const u=new DataView(a.buffer,a.byteOffset+l,4).getUint32(0);if(u===0||u>32*1024*1024)return this.tail=new Uint8Array(0),c;if(a.length-l-4<u)break;c.push(a.slice(l+4,l+4+u)),l+=4+u}return this.tail=l>=a.length?new Uint8Array(0):a.slice(l),c}}class Tt{pending=[];codecValue;get codec(){return this.codecValue}frame(n){const a=Sa(n);if(a.length===0)return;let c=!1,l=!1;for(let y=0;y<a.length;y++){const g=a[y],$=a[y+1]??n.length,R=xa(n,g);if(R===7){const L=va(n.subarray(g,$));L&&(this.codecValue=L)}R===5&&(c=!0),(R===1||R===5)&&(l=!0)}if(!l){this.pending.push(n);return}const u=this.pending.length>0?ba([...this.pending,n]):n;return this.pending=[],{data:u,key:c,...this.codecValue?{codec:this.codecValue}:{}}}}const wa=500,ya=16667;function _i(){return typeof globalThis.VideoDecoder=="function"}class Ci{constructor(n,a){this.canvas=n,this.callbacks=a}canvas;parser=new Tt;frames=new Dt;callbacks;controller;decoder;context;config;timestamp=0;stopped=!1;live=!1;bytes=0;frameCount=0;start(n){this.stop(),this.stopped=!1,this.live=!1,this.bytes=0,this.frameCount=0,this.timestamp=0,this.parser=new Tt,this.frames=new Dt,this.connect(n)}stop(){this.stopped=!0,this.controller?.abort(),this.controller=void 0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0,this.live=!1}async connect(n){for(;!this.stopped;){this.resetTransport();const a=new AbortController;this.controller=a;try{const c=await fetch(n,{signal:a.signal,cache:"no-store",credentials:"omit"});if(!c.ok||!c.body)throw new Error(`The simulator stream responded with ${c.status}.`);const l=c.body.getReader();for(;!this.stopped;){const{value:u,done:y}=await l.read();if(y)break;this.bytes+=u.length;for(const g of this.frames.push(u)){const $=this.parser.frame(g);$&&(this.frameCount+=1,this.decode($),this.callbacks.onFrame?.(this.frameCount,this.bytes))}}}catch(c){if(this.stopped||a.signal.aborted)return;this.live||this.callbacks.onError(c)}if(this.stopped)return;await new Promise(c=>setTimeout(c,wa))}}resetTransport(){this.frames=new Dt,this.parser=new Tt,this.timestamp=0;try{this.decoder?.close()}catch{}this.decoder=void 0,this.config=void 0}decode(n){const a=n.codec??this.parser.codec;if(!a)return;let c=this.decoder;try{(!c||this.config!==a)&&(c?.close(),c=new VideoDecoder({output:l=>this.present(l),error:l=>{this.stopped||this.callbacks.onError(l)}}),c.configure({codec:a,optimizeForLatency:!0,hardwareAcceleration:"prefer-hardware",avc:{format:"annexb"}}),this.decoder=c,this.config=a),c.decode(new EncodedVideoChunk({type:n.key?"key":"delta",timestamp:this.timestamp,data:n.data})),this.timestamp+=ya}catch(l){try{c?.close()}catch{}this.decoder===c&&(this.decoder=void 0,this.config=void 0),this.stopped||this.callbacks.onError(l)}}present(n){if(this.stopped){n.close();return}let a=!1;try{this.paint(n),this.callbacks.onPaint?.(n.displayWidth,n.displayHeight),a=!0}catch(c){this.callbacks.onError(c)}finally{n.close()}a&&!this.live&&(this.live=!0,this.callbacks.onLive())}paint(n){(this.canvas.width!==n.displayWidth||this.canvas.height!==n.displayHeight)&&(this.canvas.width=n.displayWidth,this.canvas.height=n.displayHeight),this.context??=this.canvas.getContext("2d",{alpha:!1})??void 0,this.context?.drawImage(n,0,0,this.canvas.width,this.canvas.height)}}function $a(t,n){return t===n}function ka(t){return Math.min(t.width,t.height)>=600}function _a(t){return t?520:360}function Ca(t,n){const a=n?Math.max(6,Math.min(10,t*.012)):7,c=n?Math.max(6,Math.min(18,t*.022)):Math.max(20,Math.min(37,t*.115));return{padding:a,screenRadius:c,bezelRadius:c+(n?5:7)}}function Aa(t){return!t.hasFrame&&!t.live&&!t.painted}function fi(t){return t==="scrcpy"||t==="screenrecord"}function Ea(t){return t>=3}const Ai=1e4;function La(t,n){return!n&&t>=Ai}function Va(t,n){return t==="ios"||t==="android"}function Da(t,n){return{menu:t.menu===n?void 0:n,pickerOpen:!1}}function Ta(t){return{menu:void 0,pickerOpen:!t.pickerOpen}}function vi(t,n){const a=t.filter(c=>c.kind===n);return{booted:a.filter(c=>c.booted),available:a.filter(c=>!c.booted)}}var Ma=e.template("<canvas class=oc-sim-stream>");function za(t){let n,a,c,l,u=!1,y=0,g=!1,$=0,R=!1;const[L,j]=o.createSignal(!1);function C(){c&&clearTimeout(c),c=void 0}function z(){l&&clearTimeout(l),l=void 0}function D(){z(),y=Date.now(),l=setTimeout(()=>{l=void 0,!(g||u)&&La(Date.now()-y,u)&&t.onFailed()},Ai)}function N(S){if(g||!n)return;if(!_i()){R||(R=!0,t.onUnavailable());return}a?.stop(),u=!1,D();const T=new Ci(n,{onLive:()=>{$=0,t.onLive(!0)},onPaint:()=>{u=!0,z(),L()||j(!0),t.onPainted()},onError:()=>{if(!g){if($+=1,z(),T.stop(),a===T&&(a=void 0),Ea($)){t.onFailed();return}C(),c=setTimeout(()=>N(t.url),300)}}});a=T,T.start(S)}return o.createEffect(()=>{const S=t.url;S&&($=0,C(),N(S))}),o.onCleanup(()=>{g=!0,C(),z(),a?.stop(),a=void 0}),(()=>{var S=Ma();return e.use(T=>{n=T},S),e.effect(T=>{var w=t.live?"true":"false",x=L()?"true":"false";return w!==T.e&&e.setAttribute(S,"data-live",T.e=w),x!==T.t&&e.setAttribute(S,"data-painted",T.t=x),T},{e:void 0,t:void 0}),S})()}const Pa=["message","detail","defect","error","cause"];function le(t,n=0){if(t instanceof Error)return t.message;if(typeof t=="string")return t;if(t&&typeof t=="object"&&n<4){const a=t;for(const c of Pa){const l=a[c];if(typeof l=="string"&&l.trim())return l;if(l instanceof Error)return l.message;if(l&&typeof l=="object"){const u=le(l,n+1);if(u&&u!=="[object Object]")return u}}try{const c=JSON.stringify(t);if(c&&c!=="{}")return c}catch{}}return String(t)}var Ra=e.template('<svg><path d="M3.5 9.5 10 4l6.5 5.5V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5z">'),Ia=e.template('<svg><path d="M15.5 10H5"></path><path d="m9 5.5-4.5 4.5L9 14.5">'),Na=e.template("<svg><rect x=4 y=4 width=12 height=12 rx=1.6>"),Oa=e.template('<svg><path d="M15.5 10a5.5 5.5 0 1 1-1.4-3.7"></path><path d="M15.5 3.8v3.4h-3.4">'),Ba=e.template('<svg><path d="M3.5 7.5h2.2l1-1.8h6.6l1 1.8h2.2v7.7h-13z"></path><circle cx=10 cy=11.2 r=2.7>'),Ua=e.template('<svg><rect x=3.5 y=6 width=9 height=8 rx=1.5></rect><path d="m12.5 8.4 4-2.1v7.4l-4-2.1z">'),Fa=e.template('<svg><path d="m4 16 1-3.6 8.4-8.4a1.3 1.3 0 0 1 1.8 0l.8.8a1.3 1.3 0 0 1 0 1.8L7.6 15z"></path><path d="m12.6 4.8 2.6 2.6">'),Wa=e.template("<button type=button>"),Ha=e.template("<canvas class=oc-sim-stream>"),ja=e.template("<video class=oc-sim-stream autoplay muted playsinline>"),Xa=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name></span><span class=oc-sim-picker-runtime></span><span class=oc-sim-picker-check>"),Ya=e.template('<button type=button class=oc-sim-zoom-fit aria-label="Zoom to fit">%'),qa=e.template("<span class=oc-sim-device-meta>"),Ka=e.template("<div class=oc-sim-picker-heading>Booted"),Za=e.template("<div class=oc-sim-picker-heading>Available (will boot)"),Ga=e.template("<div class=oc-sim-picker-heading>Android — running"),Ja=e.template("<div class=oc-sim-picker-heading>Android — stopped"),Qa=e.template("<div class=oc-sim-picker-empty>No simulators found. Create an AVD in Android Studio or a simulator in Xcode."),er=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Detach simulator"),tr=e.template("<button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Shut down "),ir=e.template("<div class=oc-sim-picker><div class=oc-sim-picker-footer><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Add simulator…</span></button><button type=button class=oc-sim-picker-item><span class=oc-sim-picker-name>Refresh devices"),nr=e.template("<div class=oc-sim-menu-backdrop>"),ar=e.template("<button type=button class=oc-sim-menu-item><span>Undo</span><span class=oc-sim-menu-shortcut>⌘Z"),rr=e.template("<button type=button class=oc-sim-menu-item><span>Redo</span><span class=oc-sim-menu-shortcut>⇧⌘Z"),Te=e.template("<div class=oc-sim-menu-divider>"),or=e.template("<button type=button class=oc-sim-menu-item><span>Cut</span><span class=oc-sim-menu-shortcut>⌘X"),cr=e.template("<button type=button class=oc-sim-menu-item><span>Copy</span><span class=oc-sim-menu-shortcut>⌘C"),sr=e.template("<button type=button class=oc-sim-menu-item><span>Paste</span><span class=oc-sim-menu-shortcut>⌘V"),lr=e.template("<button type=button class=oc-sim-menu-item><span>Delete</span><span class=oc-sim-menu-shortcut>⌫"),dr=e.template("<button type=button class=oc-sim-menu-item><span>Select all</span><span class=oc-sim-menu-shortcut>⌘A"),Oe=e.template("<span class=oc-sim-menu-check>✓"),ur=e.template("<button type=button class=oc-sim-menu-item><span>Use Mac clipboard when pasting"),mr=e.template("<button type=button class=oc-sim-menu-item><span>Get clipboard"),hr=e.template("<button type=button class=oc-sim-menu-item><span>Send clipboard"),pr=e.template("<button type=button class=oc-sim-menu-item><span>Save screenshot"),gr=e.template("<button type=button class=oc-sim-menu-item><span>Annotate screenshot"),bi=e.template("<button type=button class=oc-sim-menu-item><span>"),fr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Light</span></button><button type=button class=oc-sim-menu-item><span>Dark"),vr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Appearance</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),br=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Show on-screen keyboard</span></button><button type=button class=oc-sim-menu-item><span>Use hardware keyboard"),Sr=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Keyboard</span><span class=oc-sim-menu-arrow>›"),xr=e.template("<button type=button class=oc-sim-menu-item><span>Add photos, videos, or files…"),wr=e.template("<button type=button class=oc-sim-menu-item><span>Slow animations"),yr=e.template("<div class=oc-sim-submenu><button type=button class=oc-sim-menu-item><span>Live</span></button><button type=button class=oc-sim-menu-item><span>9:41</span></button><button type=button class=oc-sim-menu-item><span>9:41, full signal and battery"),$r=e.template("<div class=oc-sim-menu-row><button type=button class=oc-sim-menu-item><span>Status bar</span><span class=oc-sim-menu-value></span><span class=oc-sim-menu-arrow>›"),kr=e.template("<button type=button class=oc-sim-menu-item><span>Home"),_r=e.template("<button type=button class=oc-sim-menu-item><span>Back"),Cr=e.template("<button type=button class=oc-sim-menu-item><span>Recents"),Ar=e.template("<button type=button class=oc-sim-menu-item><span>Restart"),Er=e.template("<button type=button class=oc-sim-menu-item><span>Shut down"),Lr=e.template("<button type=button class=oc-sim-menu-item><span>Rename AVD…"),Vr=e.template("<button type=button class=oc-sim-menu-item><span>Wipe data…"),Dr=e.template("<button type=button class=oc-sim-menu-item><span>Delete AVD…"),Tr=e.template("<button type=button class=oc-sim-menu-item><span>Launch emulator…"),Mr=e.template("<button type=button class=oc-sim-menu-item><span>Refresh devices"),zr=e.template("<button type=button class=oc-sim-menu-item>Zoom in"),Pr=e.template("<button type=button class=oc-sim-menu-item>Zoom out"),Rr=e.template("<button type=button class=oc-sim-menu-item>Zoom to fit"),Ir=e.template("<button type=button class=oc-sim-menu-item>Mini view"),Nr=e.template("<button type=button class=oc-sim-menu-item>Pop out"),Or=e.template("<button type=button class=oc-sim-menu-item>Simulator settings…"),Br=e.template("<div class=oc-sim-menu-pop>"),Ur=e.template("<div class=oc-sim-notice><strong>AXe is needed for taps, typing, and live control.</strong><span>The screen still updates through simctl.</span><code>brew install cameroncooke/axe/axe</code><button type=button>Check again"),Fr=e.template("<div class=oc-sim-notice><strong>Android SDK or adb is missing.</strong><span></span><a href=https://developer.android.com/studio target=_blank rel=noreferrer>Open Android Studio setup"),Wr=e.template('<div class=oc-sim-hardware><button type=button class="oc-sim-hardware-button oc-sim-volume-down"title="Volume down"aria-label="Volume down"></button><button type=button class="oc-sim-hardware-button oc-sim-volume-up"title="Volume up"aria-label="Volume up"></button><button type=button class="oc-sim-hardware-button oc-sim-power"title=Power aria-label=Power>'),Hr=e.template("<div class=oc-sim-screen-empty>"),jr=e.template("<img class=oc-sim-shot>"),Xr=e.template("<span class=oc-sim-ripple>"),Yr=e.template("<button type=button class=oc-sim-busy-cancel>Cancel"),qr=e.template("<div class=oc-sim-busy><span class=oc-sim-spinner></span><span class=oc-sim-busy-text>"),Kr=e.template("<div class=oc-sim-bezel><div class=oc-sim-screen>"),Zr=e.template("<div class=oc-sim-error>"),Gr=e.template("<div class=oc-sim><div class=oc-sim-menurow><button type=button class=oc-sim-menu>Edit <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>Device <span class=oc-sim-menu-chevron>⌄</span></button><button type=button class=oc-sim-menu>View <span class=oc-sim-menu-chevron>⌄</span></button><div class=oc-sim-zoom></div></div><div class=oc-sim-device-row><button type=button class=oc-sim-device><span class=oc-sim-device-text><span class=oc-sim-device-name></span></span><span class=oc-sim-chevron>⌄</span></button></div><div class=oc-sim-divider></div><div class=oc-sim-stage></div><div class=oc-sim-dockrow><div class=oc-sim-dock>"),Jr=e.template("<button type=button class=oc-sim-menu-item><span>Lock"),Qr=e.template("<button type=button class=oc-sim-menu-item><span>Rotate device"),eo=e.template("<button type=button class=oc-sim-menu-item><span>Rename…"),to=e.template("<button type=button class=oc-sim-menu-item><span>Erase…"),io=e.template("<button type=button class=oc-sim-menu-item><span>Delete…"),no=e.template("<button type=button class=oc-sim-menu-item><span>Add simulator…"),ao=e.template("<button type=button class=oc-sim-primary>Cancel"),ro=e.template('<div class=oc-sim-empty><span class="oc-sim-spinner oc-sim-spinner-lg"></span><strong></strong><span>This can take a few seconds on the first boot.'),oo=e.template("<span class=oc-sim-check>✓ Xcode and Simulator installed"),co=e.template("<span class=oc-sim-check>✓ Android SDK and adb installed"),so=e.template("<div class=oc-sim-empty><strong>Attach a simulator so OpenCode can see your app</strong><span>OpenCode will control this simulator and take screenshots of its entire screen.</span><span>Shut-down devices boot automatically.</span><button type=button class=oc-sim-primary>Attach simulator");const lo={width:402,height:874,scale:3,orientation:"portrait"};function dt(t){return!!t&&typeof t=="object"&&"busy"in t&&("axe"in t||"android"in t||"settings"in t)}function Mt(t,n,a){return Math.min(a,Math.max(n,t))}function uo(t){const n={width:20,height:20,viewBox:"0 0 20 20",fill:"none",stroke:"currentColor","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"};switch(t.name){case"home":return(()=>{var a=Ra();return e.spread(a,n,!0,!0),a})();case"back":return(()=>{var a=Ia();return e.spread(a,n,!0,!0),a})();case"recents":return(()=>{var a=Na();return e.spread(a,n,!0,!0),a})();case"rotate":return(()=>{var a=Oa();return e.spread(a,n,!0,!0),a})();case"screenshot":return(()=>{var a=Ba();return e.spread(a,n,!0,!0),a})();case"record":return(()=>{var a=Ua();return e.spread(a,n,!0,!0),a})();case"annotate":return(()=>{var a=Fa();return e.spread(a,n,!0,!0),a})()}}function Ee(t){const n=Se.usePlugin();return e.createComponent(n.ui.Tooltip,{get value(){return t.label},get children(){var a=Wa();return e.addEventListener(a,"click",t.onClick,!0),e.insert(a,e.createComponent(uo,{get name(){return t.glyph}})),e.effect(c=>{var l=`oc-sim-dockbtn ${t.class??""}`,u=t.label,y=t.pressed,g=t.disabled;return l!==c.e&&e.className(a,c.e=l),u!==c.t&&e.setAttribute(a,"aria-label",c.t=u),y!==c.a&&e.setAttribute(a,"aria-pressed",c.a=y),g!==c.o&&(a.disabled=c.o=g),c},{e:void 0,t:void 0,a:void 0,o:void 0}),a}})}function Si(t){const n=Se.usePlugin();return e.createComponent(n.ui.Tooltip,{get value(){return t.label},get children(){return e.createComponent(n.ui.IconButton,{get icon(){return t.icon},get label(){return t.label},get onClick(){return t.onClick},get disabled(){return t.disabled},get pressed(){return t.pressed},get variant(){return t.variant??"ghost-muted"},get size(){return t.size??"normal"},get class(){return t.class}})}})}function mo(t){const[n,a]=o.createSignal(_i()?"canvas":"video");let c,l;const[u,y]=o.createSignal(!1);return o.onMount(()=>{if(n()!=="canvas"||!c)return;const g=new Ci(c,{onLive:()=>t.onLive(!0),onError:()=>{t.onLive(!1),g.stop(),l===g&&(l=void 0),a("video")}});l=g,y(!0)}),o.createEffect(()=>{const g=t.url;!u()||n()!=="canvas"||!l||l.start(g)}),o.onCleanup(()=>{l?.stop(),l=void 0}),e.createComponent(o.Show,{get when(){return n()==="canvas"},get fallback(){return e.createComponent(o.Show,{get when(){return t.fallbackUrl},children:g=>(()=>{var $=ja();return $.addEventListener("error",()=>t.onLive(!1)),$.addEventListener("loadeddata",R=>{t.onLive(!0),R.currentTarget.play().catch(()=>{})}),e.effect(R=>{var L=t.live?"true":"false",j=g();return L!==R.e&&e.setAttribute($,"data-live",R.e=L),j!==R.t&&e.setAttribute($,"src",R.t=j),R},{e:void 0,t:void 0}),$})()})},get children(){var g=Ha();return e.use($=>{c=$},g),e.effect(()=>e.setAttribute(g,"data-live",t.live?"true":"false")),g}})}function ho(t){const n=Se.usePlugin(),a=()=>n.client.rpc(mt),[c,l]=o.createSignal(),[u,y]=o.createSignal(),[g,$]=o.createSignal([]),[R,L]=o.createSignal(),[j,C]=o.createSignal(!1),[z,D]=o.createSignal(!1),[N,S]=o.createSignal(),[T,w]=o.createSignal({width:0,height:0}),[x,I]=o.createSignal(1),[k,X]=o.createSignal(),[q,Q]=o.createSignal(),[te,Ue]=o.createSignal(),[E,B]=o.createSignal(!1),[ue,xe]=o.createSignal(!1),[we,ve]=o.createSignal(!1),[Pe,U]=o.createSignal("ios"),[J,de]=o.createSignal(),[ne,fe]=o.createSignal(!1),[m,h]=o.createSignal(!1),[M,P]=o.createSignal(),[O,ee]=o.createSignal(),[ae,me]=o.createSignal(!1),[ye,v]=o.createSignal(),[W,he]=o.createSignal(!1),[$e,re]=o.createSignal(),[ke,be]=o.createSignal(!1),[ht,Re]=o.createSignal();let Ke,oe=!1,Ie=!1,Ne=0,Fe,H,ce,Ze,Ge,We,Le,Je=0;const b=()=>c()?.attached,pt=()=>c()?.streamUrl,He=()=>c()?.display??lo,Qe=()=>{const s=He(),d=b()?.kind==="android"?s.scale:1;return ka({width:s.width/d,height:s.height/d})},A=()=>!!(c()?.busy||j()),_e=()=>b()?.kind==="android"||c()?.kind==="android"||!!c()?.android?.phase,Nt=()=>c()?.android?.video??"png",Vi=()=>{const s=c()?.android;return!!s&&(!s.adb||!s.emulator)},Di=()=>!_e()&&c()?.axe?.installed===!1,Ot=()=>R()??c()?.error,Ti=()=>He().width/He().height,gt=()=>Va(b()?.kind,b()?.name),et=()=>c()?.recording===!0,ft=()=>c()?.settings.macClipboard??!0,Mi=()=>{const s=te()?.appearance;return s==="light"?"Light":s==="dark"?"Dark":"…"},zi=()=>{const s=te()?.statusBar;return s==="live"?"Live":s==="9:41-full"||s==="9:41"?"9:41":"Custom"};let Bt,Ut=!1;o.createEffect(()=>{const s=fi(Nt());s!==Ut&&(Ut=s,xe(!1),B(!1))}),o.createEffect(()=>{const s=b()?.id;$a(Bt,s)||(Bt=s,y(void 0),B(!1),xe(!1)),pt()||(B(!1),xe(!1))});function G(s){X(void 0),Q(void 0),s()}async function Ft(){if(!(!b()||b().kind!=="ios"))try{Ue(await a().deviceOptions({}))}catch{}}function vt(s){Q(d=>d===s?void 0:s)}function tt(s){Q(void 0),ie(async()=>(await s(),await Ft(),a().state({})),{frameDelay:200,after:()=>X(void 0)})}function Wt(s){tt(()=>a().setAppearance({appearance:s}))}function bt(s){tt(()=>a().setStatusBar({mode:s}))}function Pi(){tt(()=>a().setSlowAnimations({enabled:!te()?.slowAnimations}))}function Ht(s){tt(()=>a().setHardwareKeyboard({enabled:s}))}async function Ri(){const s=n.desktop;if(!s){L("Picking files needs the desktop app.");return}try{const d=await s.pick({multiple:!0,title:"Add photos, videos, or files"});if(d.length===0)return;tt(async()=>{await a().addMedia({paths:[...d]}),n.toast.show({title:"Added to simulator",description:`${d.length} file${d.length===1?"":"s"}`})})}catch(d){L(le(d))}}function je(s,d){ie(async()=>(await a().keyCombo({modifiers:s,keycode:d}),a().state({})),{frameDelay:200,after:()=>X(void 0)})}function Ii(){ie(async()=>(await a().paste({fromMac:ft()}),a().state({})),{frameDelay:200,after:()=>X(void 0)})}function Ni(){ie(()=>a().setSettings({macClipboard:!ft()}))}function jt(s){ie(async()=>{const d=await a().clipboard({action:s});return n.toast.show({title:s==="get"?"Copied from simulator":"Sent to simulator",description:s==="get"?d.text?d.text.slice(0,80):"The simulator clipboard is empty.":"The Mac clipboard is now on the simulator."}),a().state({})},{after:()=>X(void 0)})}function St(s){const d=Da({menu:k(),pickerOpen:z()},s);X(d.menu),Q(void 0),D(d.pickerOpen)}const Xt=o.createMemo(()=>{const s=T();if(!s.width||!s.height)return(Qe()?480:320)*x();const d=Math.min(s.width-20,(s.height-20)*Ti()-14,_a(Qe()));return Math.max(170,d)*x()}),xt=o.createMemo(()=>Ca(Xt(),Qe()));function nt(s){I(d=>Mt(d+s,.5,2))}function Yt(s){if(!b()){n.toast.show({title:"No simulator attached",description:"Attach a device before opening a preview."});return}n.dialogs.open(d=>e.createComponent(fa,{dialog:d,initialMode:s}))}async function Me(){try{const s=await a().state({});oe||l(s)}catch(s){!oe&&!c()&&L(le(s))}}async function pe(){try{const s=await a().devices({});oe||$(s)}catch(s){oe||L(le(s))}}async function at(){if(!(oe||Ie)&&!E()&&!(!b()||c()?.busy)&&!(typeof document<"u"&&document.hidden)){Ie=!0;try{const s=await a().screenshot({});oe||(y(s),L(void 0))}catch(s){!oe&&!E()&&L(le(s))}finally{Ie=!1}}}function wt(s=40){H&&clearTimeout(H),H=setTimeout(()=>{H=void 0,at()},s)}async function ie(s,d={}){if(!j()){C(!0),L(void 0);try{const _=await s();dt(_)&&l(_),d.after?.(),wt(d.frameDelay)}catch(_){L(le(_))}finally{C(!1)}}}function qt(s="ios",d){D(!1),ie(()=>a().attach({kind:s,id:d}),{frameDelay:350,after:()=>{pe()}})}function Kt(){ie(()=>a().detach({}),{after:()=>{y(void 0),pe()}})}function Ce(s){ie(()=>a().button({button:s}),{frameDelay:60})}let yt=!1;function Zt(){yt||(yt=!0,a().setVideo({kind:"png"}).then(s=>{dt(s)&&l(s)}).catch(s=>L(le(s))).finally(()=>{yt=!1}))}function Gt(){a().cancelBoot({}).then(s=>{dt(s)&&l(s)}).catch(s=>L(le(s)))}function Jt(){ie(()=>a().rotate({direction:"right"}),{frameDelay:250,after:()=>{Me()}})}function Oi(){ie(async()=>{await Me(),await pe(),await at()},{frameDelay:300})}function Qt(){!b()||A()||ie(()=>a().shutdown({}),{after:()=>{y(void 0),pe()}})}function Bi(){!b()||A()||ie(()=>a().restart({}),{after:()=>{y(void 0),pe(),Me()}})}function Xe(s){const d=b();d&&(D(!1),ve(!1),X(void 0),Q(void 0),v(void 0),me(!1),ee({mode:s,deviceName:d.name,...d.udid?{udid:d.udid}:{},id:d.id}))}function Ui(){ae()||(ee(void 0),v(void 0))}function Fi(s){const d=O();if(!d||ae())return;const _=d.udid??b()?.udid;me(!0),v(void 0),(()=>{switch(d.mode){case"rename":return a().rename({..._?{udid:_}:{},name:s??d.deviceName});case"rename_avd":return a().renameAvd({id:d.id,name:s??d.deviceName});case"erase":return a().erase({..._?{udid:_}:{}});case"delete":return a().deleteDevice({..._?{udid:_}:{}});case"wipe_avd":return a().wipeAvd({id:d.id});case"delete_avd":return a().deleteAvd({name:d.id})}})().then(async Ae=>{dt(Ae)&&l(Ae),ee(void 0),me(!1),y(void 0),n.toast.show({title:{rename:"Simulator renamed",rename_avd:"Android emulator renamed",erase:"Simulator erased",delete:"Simulator deleted",wipe_avd:"Android emulator wiped",delete_avd:"Android emulator deleted"}[d.mode],description:d.deviceName}),await pe(),await Me()}).catch(Ae=>{v(le(Ae)),me(!1)})}function $t(){!b()||A()||ie(async()=>{const s=await a().saveScreenshot({open:!1});n.toast.show({title:"Screenshot saved",description:s.path})})}function kt(){!b()||A()||ie(async()=>{const s=await a().screenshot({});y(s),re(s.png),Re(void 0),be(!1),he(!0)})}function Wi(){ke()||(he(!1),re(void 0),Re(void 0))}function Hi(s){ke()||(be(!0),Re(void 0),a().saveScreenshot({open:!1,png:s}).then(d=>{he(!1),be(!1),re(void 0),n.toast.show({title:"Screenshot saved",description:d.path})}).catch(d=>{Re(le(d)),be(!1)}))}function ei(){if(!(!b()||A())){if(et()){ie(async()=>{const s=await a().stopRecording({});n.toast.show({title:"Recording saved",description:s.path}),await Me()});return}ie(()=>a().startRecording({}))}}function ji(){D(!1),ie(async()=>{await a().addSimulator({}),n.toast.show({title:"Simulator app opened",description:"Use File > New Simulator to add a device."})})}async function ti(s=Pe()){const d=++Ne;fe(!0),P(void 0);try{const _=await a().deviceCreationOptions({platform:s});if(oe||d!==Ne)return;de(se=>fn(se,s,_))}catch(_){!oe&&d===Ne&&P(le(_))}finally{!oe&&d===Ne&&fe(!1)}}function ii(){D(!1),X(void 0),ee(void 0);const s=_e()?"android":"ios";U(s),de(void 0),P(void 0),ve(!0),ti(s)}function Xi(s){h(!0),L(void 0),P(void 0),a().createDevice(s).then(async()=>{ve(!1),h(!1),n.toast.show({title:s.platform==="ios"?"Simulator created":"Emulator created",description:`Booting and attaching ${s.name}…`}),await pe(),await Me()}).catch(d=>{P(le(d)),pe()}).finally(()=>h(!1))}function rt(s){const _=s.currentTarget.getBoundingClientRect();return{x:Mt((s.clientX-_.left)/_.width,0,1),y:Mt((s.clientY-_.top)/_.height,0,1)}}function ni(s){S({x:s.x*100,y:s.y*100,id:Date.now()}),ce&&clearTimeout(ce),ce=setTimeout(()=>S(void 0),520)}function ai(s){ni(s),ie(()=>a().tap({x:s.x,y:s.y,unit:"percent"}),{frameDelay:40})}function _t(s,d){(s==="down"?a().touchDown({x:d.x,y:d.y,unit:"percent"}):s==="move"?a().touchMove({x:d.x,y:d.y,unit:"percent"}):a().touchUp({x:d.x,y:d.y,unit:"percent"})).catch(se=>L(le(se)))}function Yi(s,d,_){ie(()=>a().swipe({startX:s.startX,startY:s.startY,endX:d,endY:_,unit:"percent",duration:.25}),{frameDelay:60})}function qi(s){if(A()||!b()||s.button>0)return;const d=s.currentTarget;try{d.setPointerCapture(s.pointerId)}catch{}const _=rt(s),se=c()?.liveTouch===!0;Le={startX:_.x,startY:_.y,x:_.x,y:_.y,moved:!1,live:se,sentX:_.x,sentY:_.y},ni(_),se&&_t("down",_)}function Ki(s){const d=Le;if(!d)return;const _=rt(s);d.x=_.x,d.y=_.y,Math.hypot(_.x-d.startX,_.y-d.startY)>=.006&&(d.moved=!0),d.live&&(_.x===d.sentX&&_.y===d.sentY||(d.sentX=_.x,d.sentY=_.y,_t("move",_)))}function Zi(s){const d=Le;if(Le=void 0,!d)return;const _=rt(s),se=Math.hypot(_.x-d.startX,_.y-d.startY)>=.014;if(Je=Date.now()+400,d.live){_t("up",_),wt(30);return}if(se){Yi(d,_.x,_.y);return}ai(_)}function Gi(s){Date.now()<Je||A()||!b()||ai(rt(s))}function Ji(){const s=Le;Le=void 0,s?.live&&(a().touchUp({}).catch(d=>L(le(d))),wt(30))}o.createEffect(()=>{k()==="device"&&b()?.kind==="ios"?Ft():Q(void 0)}),o.onMount(()=>{(async()=>(await Me(),await pe(),await at()))(),Fe=setInterval(()=>{at()},120),Ze=a().events.on("changed",s=>{oe||l(s.data.state)}),Ge=a().events.on("activity",s=>{!oe&&s.data.active&&Me()}),We=new ResizeObserver(s=>{const d=s[0]?.contentRect;d&&w({width:d.width,height:d.height})}),Ke&&We.observe(Ke)}),o.onCleanup(()=>{oe=!0,Fe&&clearInterval(Fe),H&&clearTimeout(H),ce&&clearTimeout(ce),Ze?.(),Ge?.(),We?.disconnect()});const ot=()=>vi(g(),"ios"),ct=()=>vi(g(),"android"),st=s=>{const d=s.id===b()?.id;return(()=>{var _=Xa(),se=_.firstChild,Ae=se.nextSibling,it=Ae.nextSibling;return _.$$click=()=>qt(s.kind,s.id),e.setAttribute(_,"data-current",d?"true":"false"),e.insert(se,()=>s.name),e.insert(Ae,()=>s.runtime),e.insert(it,d?"✓":""),_})()};return(()=>{var s=Gr(),d=s.firstChild,_=d.firstChild,se=_.nextSibling,Ae=se.nextSibling,it=Ae.nextSibling,Ct=d.nextSibling,At=Ct.firstChild,ri=At.firstChild,Qi=ri.firstChild,en=Ct.nextSibling,Ve=en.nextSibling,oi=Ve.nextSibling,tn=oi.firstChild;return _.$$click=()=>St("edit"),se.$$click=()=>St("device"),Ae.$$click=()=>St("view"),e.insert(it,e.createComponent(Si,{icon:"outline-magnifier-minus",label:"Zoom out",get disabled(){return x()<=.5},onClick:()=>nt(-.15)}),null),e.insert(it,e.createComponent(n.ui.Tooltip,{value:"Zoom to fit",get children(){var p=Ya(),r=p.firstChild;return p.$$click=()=>I(1),e.insert(p,()=>Math.round(x()*100),r),p}}),null),e.insert(it,e.createComponent(Si,{icon:"outline-magnifier-plus",label:"Zoom in",get disabled(){return x()>=2},onClick:()=>nt(.15)}),null),At.$$click=()=>{const p=!z(),r=Ta({menu:k(),pickerOpen:z()});X(r.menu),D(r.pickerOpen),p&&pe()},e.insert(Qi,()=>b()?.name??"Choose simulator"),e.insert(ri,e.createComponent(o.Show,{get when(){return b()},get children(){var p=qa();return e.insert(p,(()=>{var r=e.memo(()=>b().kind==="android");return()=>r()?e.memo(()=>!!(b().runtime&&b().runtime!=="Android"))()?`Android · ${b().runtime}`:"Android":b().runtime})()),p}}),null),e.insert(Ct,e.createComponent(o.Show,{get when(){return z()},get children(){var p=ir(),r=p.firstChild,f=r.firstChild,V=f.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return ot().booted.length>0},get children(){return[Ka(),e.createComponent(o.For,{get each(){return ot().booted},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ot().available.length>0},get children(){return[Za(),e.createComponent(o.For,{get each(){return ot().available},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().booted.length>0},get children(){return[Ga(),e.createComponent(o.For,{get each(){return ct().booted},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return ct().available.length>0},get children(){return[Ja(),e.createComponent(o.For,{get each(){return ct().available},children:st})]}}),r),e.insert(p,e.createComponent(o.Show,{get when(){return g().length===0},get children(){return Qa()}}),r),f.$$click=ii,e.insert(r,e.createComponent(o.Show,{get when(){return b()},get children(){return[(()=>{var F=er();return F.$$click=()=>{D(!1),Kt()},F})(),(()=>{var F=tr(),Y=F.firstChild;return Y.firstChild,F.$$click=()=>{D(!1),Qt()},e.insert(Y,()=>b().name,null),F})()]}}),V),V.$$click=()=>{pe()},p}}),null),e.insert(s,e.createComponent(o.Show,{get when(){return k()},get children(){return[(()=>{var p=nr();return p.$$click=()=>X(void 0),p})(),(()=>{var p=Br();return e.insert(p,e.createComponent(o.Show,{get when(){return k()==="edit"},get children(){return[e.createComponent(o.Show,{get when(){return e.memo(()=>!!b())()&&!_e()},get children(){return[(()=>{var r=ar();return r.$$click=()=>je([227],29),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=rr();return r.$$click=()=>je([227,225],29),e.effect(()=>r.disabled=!b()||A()),r})(),Te(),(()=>{var r=or();return r.$$click=()=>je([227],27),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=cr();return r.$$click=()=>je([227],6),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=sr();return r.$$click=Ii,e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=lr();return r.$$click=()=>je([],42),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=dr();return r.$$click=()=>je([227],4),e.effect(()=>r.disabled=!b()||A()),r})(),Te(),(()=>{var r=ur();return r.firstChild,r.$$click=Ni,e.insert(r,e.createComponent(o.Show,{get when(){return ft()},get children(){return Oe()}}),null),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=mr();return r.$$click=()=>jt("get"),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=hr();return r.$$click=()=>jt("send"),e.effect(()=>r.disabled=!b()||A()),r})(),Te()]}}),(()=>{var r=pr();return r.$$click=()=>G(()=>$t()),e.effect(()=>r.disabled=!b()||A()),r})(),(()=>{var r=gr();return r.$$click=()=>G(()=>kt()),e.effect(()=>r.disabled=!b()||A()),r})(),e.createComponent(o.Show,{get when(){return!_e()},get children(){var r=bi(),f=r.firstChild;return r.$$click=()=>G(ei),e.insert(f,()=>et()?"Stop recording":"Record video"),e.effect(()=>r.disabled=!b()||A()),r}})]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return k()==="device"},get children(){return[(()=>{var r=bi(),f=r.firstChild;return r.$$click=()=>G(()=>{b()?Kt():(pe(),D(!0))}),e.insert(f,()=>b()?"Detach simulator":"Attach simulator"),e.effect(()=>r.disabled=A()),r})(),e.createComponent(o.Show,{get when(){return e.memo(()=>!!b())()&&!_e()},get children(){return[(()=>{var r=vr(),f=r.firstChild,V=f.firstChild,F=V.nextSibling;return f.$$click=()=>vt("appearance"),e.insert(F,Mi),e.insert(r,e.createComponent(o.Show,{get when(){return q()==="appearance"},get children(){var Y=fr(),Z=Y.firstChild;Z.firstChild;var ge=Z.nextSibling;return ge.firstChild,Z.$$click=()=>Wt("light"),e.insert(Z,e.createComponent(o.Show,{get when(){return te()?.appearance==="light"},get children(){return Oe()}}),null),ge.$$click=()=>Wt("dark"),e.insert(ge,e.createComponent(o.Show,{get when(){return te()?.appearance==="dark"},get children(){return Oe()}}),null),Y}}),null),e.effect(()=>f.disabled=A()),r})(),(()=>{var r=Sr(),f=r.firstChild;return f.$$click=()=>vt("keyboard"),e.insert(r,e.createComponent(o.Show,{get when(){return q()==="keyboard"},get children(){var V=br(),F=V.firstChild,Y=F.nextSibling;return F.$$click=()=>Ht(!1),Y.$$click=()=>Ht(!0),V}}),null),e.effect(()=>f.disabled=A()),r})(),(()=>{var r=xr();return r.$$click=()=>{Ri()},e.effect(()=>r.disabled=A()),r})(),Te(),(()=>{var r=wr();return r.firstChild,r.$$click=Pi,e.insert(r,e.createComponent(o.Show,{get when(){return te()?.slowAnimations},get children(){return Oe()}}),null),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=$r(),f=r.firstChild,V=f.firstChild,F=V.nextSibling;return f.$$click=()=>vt("status"),e.insert(F,zi),e.insert(r,e.createComponent(o.Show,{get when(){return q()==="status"},get children(){var Y=yr(),Z=Y.firstChild;Z.firstChild;var ge=Z.nextSibling;ge.firstChild;var Ye=ge.nextSibling;return Ye.firstChild,Z.$$click=()=>bt("live"),e.insert(Z,e.createComponent(o.Show,{get when(){return te()?.statusBar==="live"},get children(){return Oe()}}),null),ge.$$click=()=>bt("9:41"),e.insert(ge,e.createComponent(o.Show,{get when(){return te()?.statusBar==="9:41"},get children(){return Oe()}}),null),Ye.$$click=()=>bt("9:41-full"),e.insert(Ye,e.createComponent(o.Show,{get when(){return te()?.statusBar==="9:41-full"},get children(){return Oe()}}),null),Y}}),null),e.effect(()=>f.disabled=A()),r})(),Te()]}}),e.createComponent(o.Show,{get when(){return b()},get children(){return[(()=>{var r=kr();return r.$$click=()=>G(()=>Ce("home")),e.effect(()=>r.disabled=A()),r})(),e.createComponent(o.Show,{get when(){return _e()},get fallback(){return[(()=>{var r=Jr();return r.$$click=()=>G(()=>Ce("lock")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Qr();return r.$$click=()=>G(Jt),e.effect(()=>r.disabled=!gt()||A()),r})()]},get children(){return[(()=>{var r=_r();return r.$$click=()=>G(()=>Ce("back")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Cr();return r.$$click=()=>G(()=>Ce("recents")),e.effect(()=>r.disabled=A()),r})()]}}),(()=>{var r=Ar();return r.$$click=()=>G(Bi),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Er();return r.$$click=()=>G(Qt),e.effect(()=>r.disabled=A()),r})(),Te(),e.createComponent(o.Show,{get when(){return _e()},get fallback(){return[(()=>{var r=eo();return r.$$click=()=>G(()=>Xe("rename")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=to();return r.$$click=()=>G(()=>Xe("erase")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=io();return r.$$click=()=>G(()=>Xe("delete")),e.effect(()=>r.disabled=A()),r})()]},get children(){return[(()=>{var r=Lr();return r.$$click=()=>G(()=>Xe("rename_avd")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Vr();return r.$$click=()=>G(()=>Xe("wipe_avd")),e.effect(()=>r.disabled=A()),r})(),(()=>{var r=Dr();return r.$$click=()=>G(()=>Xe("delete_avd")),e.effect(()=>r.disabled=A()),r})()]}}),Te()]}}),e.createComponent(o.Show,{get when(){return _e()},get fallback(){return(()=>{var r=no();return r.$$click=()=>G(ii),r})()},get children(){var r=Tr();return r.$$click=()=>G(()=>{pe(),D(!0)}),r}}),(()=>{var r=Mr();return r.$$click=()=>G(Oi),e.effect(()=>r.disabled=A()),r})()]}}),null),e.insert(p,e.createComponent(o.Show,{get when(){return k()==="view"},get children(){return[(()=>{var r=zr();return r.$$click=()=>G(()=>nt(.15)),e.effect(()=>r.disabled=x()>=2),r})(),(()=>{var r=Pr();return r.$$click=()=>G(()=>nt(-.15)),e.effect(()=>r.disabled=x()<=.5),r})(),(()=>{var r=Rr();return r.$$click=()=>G(()=>I(1)),r})(),Te(),(()=>{var r=Ir();return r.$$click=()=>G(()=>Yt("mini")),e.effect(()=>r.disabled=!b()),r})(),(()=>{var r=Nr();return r.$$click=()=>G(()=>Yt("popout")),e.effect(()=>r.disabled=!b()),r})(),Te(),(()=>{var r=Or();return r.$$click=()=>G(()=>n.layout.settings("ios-simulator")),r})()]}}),null),e.effect(r=>e.setStyleProperty(p,"left",k()==="device"?"36px":k()==="view"?"84px":"0px")),p})()]}}),Ve),e.insert(s,e.createComponent(o.Show,{get when(){return Di()},get children(){var p=Ur(),r=p.firstChild,f=r.nextSibling,V=f.nextSibling,F=V.nextSibling;return F.$$click=()=>qt("ios"),p}}),Ve),e.insert(s,e.createComponent(o.Show,{get when(){return Vi()},get children(){var p=Fr(),r=p.firstChild,f=r.nextSibling;return e.insert(f,()=>c()?.android?.error??"Install Android Studio and the Android SDK to use emulators."),p}}),Ve),e.use(p=>{Ke=p},Ve),e.insert(Ve,e.createComponent(o.Show,{get when(){return b()},get fallback(){return e.createComponent(o.Show,{get when(){return A()},get fallback(){return(()=>{var p=so(),r=p.firstChild,f=r.nextSibling,V=f.nextSibling,F=V.nextSibling;return e.insert(p,e.createComponent(o.Show,{get when(){return c()?.axe?.installed},get children(){return oo()}}),F),e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!c()?.android?.adb)()&&c()?.android?.emulator},get children(){return co()}}),F),F.$$click=()=>{pe(),D(!0)},e.effect(()=>F.disabled=A()),p})()},get children(){var p=ro(),r=p.firstChild,f=r.nextSibling;return f.nextSibling,e.insert(f,(()=>{var V=e.memo(()=>!!c()?.android?.phase);return()=>V()?"Booting the Android emulator…":c()?.action==="attach"||c()?.action==="boot"?"Booting the simulator…":"Working…"})()),e.insert(p,e.createComponent(o.Show,{get when(){return c()?.android?.phase},get children(){var V=ao();return V.$$click=Gt,V}}),null),p}})},get children(){var p=Kr(),r=p.firstChild;return e.insert(p,e.createComponent(o.Show,{get when(){return e.memo(()=>!!b())()&&!_e()},get children(){var f=Wr(),V=f.firstChild,F=V.nextSibling,Y=F.nextSibling;return V.$$click=()=>Ce("volume-down"),F.$$click=()=>Ce("volume-up"),Y.$$click=()=>Ce("lock"),e.effect(Z=>{var ge=He().orientation,Ye=Qe()?"tablet":"phone",ci=A(),si=A(),li=A();return ge!==Z.e&&e.setAttribute(f,"data-orientation",Z.e=ge),Ye!==Z.t&&e.setAttribute(f,"data-kind",Z.t=Ye),ci!==Z.a&&(V.disabled=Z.a=ci),si!==Z.o&&(F.disabled=Z.o=si),li!==Z.i&&(Y.disabled=Z.i=li),Z},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0}),f}}),r),r.$$contextmenu=f=>f.preventDefault(),r.$$click=Gi,r.addEventListener("pointercancel",Ji),r.$$pointerup=Zi,r.$$pointermove=Ki,r.$$pointerdown=qi,e.insert(r,e.createComponent(o.Show,{get when(){return Aa({hasFrame:!!u(),live:E(),painted:ue()})},get children(){var f=Hr();return e.insert(f,e.createComponent(o.Show,{get when(){return j()||c()?.busy},fallback:"Waiting for the screen…",children:"Working…"})),f}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return u()},get children(){var f=jr();return f.addEventListener("dragstart",V=>V.preventDefault()),e.setAttribute(f,"draggable",!1),e.effect(V=>{var F=`data:image/png;base64,${u().png}`,Y=`${b()?.name??"iOS Simulator"} screen`;return F!==V.e&&e.setAttribute(f,"src",V.e=F),Y!==V.t&&e.setAttribute(f,"alt",V.t=Y),V},{e:void 0,t:void 0}),f}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return b()?.id},keyed:!0,get children(){return e.createComponent(o.Show,{get when(){return _e()},get fallback(){return e.createComponent(o.Show,{get when(){return pt()},children:f=>e.createComponent(mo,{get url(){return f()},get fallbackUrl(){return c()?.streamFallbackUrl},get live(){return E()},onLive:V=>B(V)})})},get children(){return e.createComponent(o.Show,{get when(){return pt()},children:f=>e.createComponent(o.Show,{get when(){return fi(Nt())},get fallback(){return e.createComponent(sn,{get url(){return f()},get live(){return E()},onLive:V=>B(V),onPainted:()=>xe(!0)})},get children(){return e.createComponent(za,{get url(){return f()},get live(){return E()},onLive:V=>B(V),onPainted:()=>xe(!0),onUnavailable:Zt,onFailed:Zt})}})})}})}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return N()},get children(){var f=Xr();return e.effect(V=>{var F=`${N().x}%`,Y=`${N().y}%`;return F!==V.e&&e.setStyleProperty(f,"left",V.e=F),Y!==V.t&&e.setStyleProperty(f,"top",V.t=Y),V},{e:void 0,t:void 0}),f}}),null),e.insert(r,e.createComponent(o.Show,{get when(){return A()},get children(){var f=qr(),V=f.firstChild,F=V.nextSibling;return f.$$click=Y=>Y.stopPropagation(),e.insert(F,(()=>{var Y=e.memo(()=>c()?.actor==="agent");return()=>Y()?"Agent is using this device":e.memo(()=>c()?.action==="boot")()?"Booting the device…":e.memo(()=>c()?.action==="create")()?"Creating the device…":c()?.action??"Working…"})()),e.insert(f,e.createComponent(o.Show,{get when(){return c()?.android?.phase},get children(){var Y=Yr();return Y.$$click=Z=>{Z.stopPropagation(),Gt()},Y}}),null),f}}),null),e.effect(f=>{var V=Qe()?"tablet":"phone",F=`width: ${Xt()}px; padding: ${xt().padding}px; border-radius: ${xt().bezelRadius}px`,Y=`aspect-ratio: ${He().width} / ${He().height}; border-radius: ${xt().screenRadius}px`,Z=A()?"true":"false";return V!==f.e&&e.setAttribute(p,"data-kind",f.e=V),f.t=e.style(p,F,f.t),f.a=e.style(r,Y,f.a),Z!==f.o&&e.setAttribute(r,"data-busy",f.o=Z),f},{e:void 0,t:void 0,a:void 0,o:void 0}),p}})),e.insert(s,e.createComponent(o.Show,{get when(){return Ot()},get children(){var p=Zr();return e.insert(p,Ot),p}}),oi),e.insert(tn,e.createComponent(o.Show,{get when(){return _e()},get fallback(){return[e.createComponent(Ee,{glyph:"home",label:"Home",get disabled(){return!b()||A()},onClick:()=>Ce("home")}),e.createComponent(Ee,{glyph:"rotate",get label(){return gt()?"Rotate the device":"Rotation needs an Android emulator, iPhone Duo, or physical device"},get disabled(){return!gt()||A()},onClick:Jt}),e.createComponent(Ee,{glyph:"screenshot",label:"Screenshot",get disabled(){return!b()||A()},onClick:()=>$t()}),e.createComponent(Ee,{glyph:"record",get label(){return et()?"Stop recording":"Record video"},get pressed(){return et()},get class(){return et()?"oc-sim-recording":void 0},get disabled(){return!b()||A()},onClick:ei}),e.createComponent(Ee,{glyph:"annotate",label:"Annotate",get disabled(){return!b()||A()},onClick:()=>kt()})]},get children(){return[e.createComponent(Ee,{glyph:"home",label:"Home",get disabled(){return!b()||A()},onClick:()=>Ce("home")}),e.createComponent(Ee,{glyph:"back",label:"Back",get disabled(){return!b()||A()},onClick:()=>Ce("back")}),e.createComponent(Ee,{glyph:"recents",label:"Recents",get disabled(){return!b()||A()},onClick:()=>Ce("recents")}),e.createComponent(Ee,{glyph:"screenshot",label:"Screenshot",get disabled(){return!b()||A()},onClick:()=>$t()}),e.createComponent(Ee,{glyph:"annotate",label:"Annotate",get disabled(){return!b()||A()},onClick:()=>kt()})]}})),e.insert(s,e.createComponent(Cn,{get open(){return we()},get platform(){return Pe()},get choices(){return J()},get existingNames(){return g().map(p=>p.name)},get loading(){return ne()},get submitting(){return m()},get error(){return M()},onClose:()=>{ve(!1),P(void 0)},onPlatformChange:p=>{U(p),P(void 0),ti(p)},onCreate:Xi,onOpenSimulatorApp:()=>{ve(!1),ji()}}),null),e.insert(s,e.createComponent(zn,{get open(){return O()!==void 0},get mode(){return O()?.mode??"rename"},get deviceName(){return O()?.deviceName??""},get submitting(){return ae()},get error(){return ye()},onClose:Ui,onSubmit:Fi}),null),e.insert(s,e.createComponent(Yn,{get open(){return W()},get png(){return $e()},get deviceName(){return b()?.name??"Simulator"},get saving(){return ke()},get error(){return ht()},onClose:Wi,onSave:Hi}),null),e.effect(p=>{var r=k()==="edit"?"true":"false",f=k()==="device"?"true":"false",V=k()==="view"?"true":"false",F=z(),Y=x()>1?"auto":"hidden",Z=x()>1?"flex-start":"center",ge=x()>1?"flex-start":"center";return r!==p.e&&e.setAttribute(_,"data-open",p.e=r),f!==p.t&&e.setAttribute(se,"data-open",p.t=f),V!==p.a&&e.setAttribute(Ae,"data-open",p.a=V),F!==p.o&&e.setAttribute(At,"aria-expanded",p.o=F),Y!==p.i&&e.setStyleProperty(Ve,"overflow",p.i=Y),Z!==p.n&&e.setStyleProperty(Ve,"align-items",p.n=Z),ge!==p.s&&e.setStyleProperty(Ve,"justify-content",p.s=ge),p},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0,s:void 0}),s})()}e.delegateEvents(["click","pointerdown","pointermove","pointerup","contextmenu"]);const ut={scale:.5,bitrate:4e6,androidWidth:540,macClipboard:!0},po=.25,go=1,fo=2e6,vo=12e6,bo=360,So=1080,Ei=[.25,.35,.5,.75,1],Li=[2e6,4e6,6e6,8e6,12e6],xo=[360,540,720,1080];function It(t,n,a,c){const l=new Set(t);return Number.isFinite(n)&&n>=a&&n<=c&&l.add(n),[...l].sort((u,y)=>u-y)}function wo(t){return It(Ei,t,po,go)}function yo(t){return It(Li,t,fo,vo)}function $o(t){return It(xo,t,bo,So)}var ko=e.template("<div class=oc-sim-settings-retry>"),_o=e.template("<div><div class=oc-sim-settings-note>Changing a value restarts the iOS stream."),xi=e.template("<div class=oc-sim-settings-error>"),Co=e.template("<div><div class=oc-sim-settings-note>Android mirrors scrcpy H.264 first, then screenrecord H.264, then PNG. Lower widths and bitrates are smoother; higher values are sharper.");function Ao(){const t=Se.usePlugin(),n=()=>t.client.rpc(mt),[a,c]=o.createSignal(ut),[l,u]=o.createSignal(!1),[y,g]=o.createSignal(!0),[$,R]=o.createSignal(!1),[L,j]=o.createSignal();let C=0;const z=o.createMemo(()=>wo(a().scale).map(w=>({value:String(w),label:`${Math.round(w*100)}%${Ei.some(x=>x===w)?"":" (custom)"}`}))),D=o.createMemo(()=>yo(a().bitrate).map(w=>({value:String(w),label:`${w/1e6} Mbps${Li.some(x=>x===w)?"":" (custom)"}`}))),N=o.createMemo(()=>$o(a().androidWidth).map(w=>({value:String(w),label:`${w}px`})));async function S(){const w=++C;g(!0);try{const x=await n().state({});if(w!==C)return;c(x.settings),R(!0),j(void 0)}catch(x){if(w!==C)return;R(!1),j(le(x))}finally{w===C&&g(!1)}}async function T(w){if(!$()||l())return;const x=a();c({...a(),...w}),u(!0),j(void 0);try{const I=await n().setSettings(w);c(I.settings),j(I.error)}catch(I){c(x),j(le(I))}finally{u(!1)}}return o.onMount(()=>{S();const w=n().events.on("changed",x=>{c(x.data.state.settings)});o.onCleanup(w)}),e.createComponent(t.ui.SettingsLayout,{title:"Simulator",description:"Live screen quality for the iOS and Android simulator pane.",get children(){return[e.createComponent(t.ui.SettingsSection,{title:"iOS streaming",get footer(){return(()=>{var w=_o();return w.firstChild,e.insert(w,e.createComponent(o.Show,{get when(){return L()},children:x=>(()=>{var I=xi();return e.insert(I,x),I})()}),null),e.insert(w,e.createComponent(o.Show,{get when(){return e.memo(()=>!$())()&&L()},get children(){var x=ko();return e.insert(x,e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get busy(){return y()},get disabled(){return y()},onClick:()=>{S()},children:"Retry"})),x}}),null),w})()},get children(){return[e.createComponent(t.ui.SettingsRow,{id:"stream-resolution",title:"Resolution",description:"Higher values are sharper but use more bandwidth and GPU.",get children(){return e.createComponent(t.ui.Select,{label:"Resolution",get options(){return z()},get value(){return String(a().scale)},onChange:w=>{T({scale:Number(w)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"stream-bitrate",title:"Bitrate",description:"Higher values preserve detail in motion; lower values use less bandwidth.",get children(){return e.createComponent(t.ui.Select,{label:"Bitrate",get options(){return D()},get value(){return String(a().bitrate)},onChange:w=>{T({bitrate:Number(w)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"stream-reset",title:"Reset iOS defaults",description:"Return to 50% resolution and 4 Mbps.",get children(){return e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get disabled(){return!$()||l()},onClick:()=>{T({scale:ut.scale,bitrate:ut.bitrate})},children:"Reset"})}})]}}),e.createComponent(t.ui.SettingsSection,{title:"Android streaming",get footer(){return(()=>{var w=Co();return w.firstChild,e.insert(w,e.createComponent(o.Show,{get when(){return L()},children:x=>(()=>{var I=xi();return e.insert(I,x),I})()}),null),w})()},get children(){return[e.createComponent(t.ui.SettingsRow,{id:"android-width",title:"Mirror width",description:"Width of the H.264/PNG mirror. Height follows the emulator display.",get children(){return e.createComponent(t.ui.Select,{label:"Android mirror width",get options(){return N()},get value(){return String(a().androidWidth)},onChange:w=>{T({androidWidth:Number(w)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"android-bitrate",title:"Video bitrate",description:"Bandwidth for scrcpy and screenrecord. Shared with the iOS stream.",get children(){return e.createComponent(t.ui.Select,{label:"Android video bitrate",get options(){return D()},get value(){return String(a().bitrate)},onChange:w=>{T({bitrate:Number(w)})},get disabled(){return!$()||l()}})}}),e.createComponent(t.ui.SettingsRow,{id:"android-reset",title:"Reset Android defaults",description:"Return to a 540px wide mirror.",get children(){return e.createComponent(t.ui.Button,{variant:"neutral",size:"small",get disabled(){return!$()||l()},onClick:()=>{T({androidWidth:ut.androidWidth})},children:"Reset"})}})]}})]}})}const Eo=`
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
`,Lo={id:"simulator",get title(){return"Simulator"},closable:"compact",fallback:!0,tabbable:!0},Vo=Se.Plugin.define({setup(t){t.add(Se.Style,Eo),t.add(Se.Panel,{id:"simulator",region:"side",width:520,mobile:{title:"Simulator",order:42,kind:"menu",icon:"monitor",cached:!0},list:l=>l.open.includes("simulator")?[Lo]:[],render:l=>e.createComponent(ho,{get sessionID(){return l.session.id}})}),t.add(Se.SettingsPage,{id:"ios-simulator",get title(){return"Simulator"},icon:"monitor",entries:[{id:"stream-resolution",title:"iOS stream resolution",description:"Sharpness of the live iOS simulator stream"},{id:"stream-bitrate",title:"iOS stream bitrate",description:"Bandwidth used by the live iOS simulator stream"},{id:"android-width",title:"Android mirror width",description:"Width of the Android H.264 or PNG mirror"},{id:"android-bitrate",title:"Android video bitrate",description:"Bandwidth for scrcpy or screenrecord H.264"},{id:"android-reset",title:"Android mirror defaults",description:"Reset the Android mirror to 540px"}],render:()=>e.createComponent(Ao,{})}),t.add(Se.Command,{id:"settings",title:"Simulator Settings",description:"Change iOS stream quality and the Android mirror width",group:"View",keywords:"simulator ios android stream resolution bitrate quality",run:()=>t.layout.settings("ios-simulator")});const n=()=>{const l=t.sessions.current();if(!l){t.toast.show({title:"Open a session",description:"The Simulator pane lives beside a session."});return}t.layout.open(`${t.id}:simulator`,l,{tab:"select",background:!0})};t.add(Se.Command,{id:"open",title:"Open Simulator",description:"Show or attach an iOS simulator or Android emulator beside this session",group:"View",keywords:"ios android simulator xcode device iphone ipad emulator avd",bind:"mod+alt+i",run:n}),t.add(Se.MenuItem,{menu:"session.panel",id:"simulator",title:"Simulator",description:"Mirror and control an iOS simulator or Android emulator",icon:"monitor",order:30,run:n});const c=t.client.rpc(mt).events.on("activity",l=>{if(!l.data.active)return;const u=t.sessions.list().find(y=>y.id===l.data.sessionID);u&&t.layout.open(`${t.id}:simulator`,u,{tab:"select",background:!0})});return()=>c()}});exports.default=Vo;
