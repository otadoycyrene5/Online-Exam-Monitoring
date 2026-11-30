(() => {
 'use strict';
 const KEY='ewatch_backend_auth_v1';let session=null,snapshot=null,loading=null;
 const transport=EWatchAPI.client(EWATCH_CONFIG.apiBase,()=>session?.token);
 const api={...transport,async request(path,options){try{return await transport.request(path,options)}catch(error){if(error.status===401&&session&&['SESSION_EXPIRED','UNAUTHENTICATED'].includes(error.code)){session=null;snapshot=null;persist();window.dispatchEvent(new Event('ewatch-session-expired'))}throw error}}};
 const persist=()=>{if(session)sessionStorage.setItem(KEY,JSON.stringify(session));else sessionStorage.removeItem(KEY)};
 const user=()=>session?{...session.user,authSource:'backend'}:null;
 const reload=()=>{if(loading)return loading;const owner=session;return loading=api.request('/workspace').then(data=>{if(session===owner)snapshot=data;return snapshot}).finally(()=>loading=null)};
 async function authenticate(kind,values){
  session=await api.request('/auth/'+kind+'/teacher',{method:'POST',body:values});persist();
  try{await reload();TeacherLive.start(session.token)}catch(error){snapshot=null;throw error}return user();
 }
 async function restore(){let saved;try{saved=JSON.parse(sessionStorage.getItem(KEY)||'null')}catch{}if(!saved?.token)return null;session=saved;try{session.user=await api.request('/auth/me');if(session.user.role!=='Teacher')throw Error('A Teacher account is required.');persist();await reload();TeacherLive.start(session.token);return user()}catch(error){if(error.status===401){session=null;snapshot=null;persist();return null}throw error}}
 function clear(){TeacherLive.stop();session=null;snapshot=null;persist();window.dispatchEvent(new Event('ewatch-signed-out'))}
 async function logout(){await api.request('/auth/logout',{method:'POST',body:{}});clear()}
 async function profile(values){session.user=values||await api.request('/auth/me');persist();return user()}
 window.addEventListener('pageshow',()=>{if(session)TeacherLive.start(session.token)});
 globalThis.TeacherBackend={api,authenticate,restore,logout,clear,profile,reload,user,get snapshot(){return snapshot},get active(){return !!session}};
})();
