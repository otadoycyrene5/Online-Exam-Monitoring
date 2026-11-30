/* Keep this API client the same in both apps. */
(() => {
 'use strict';
 class ApiError extends Error {constructor(message,status=0,code='NETWORK_ERROR',details=[]){super(message);Object.assign(this,{status,code,details});}}
 function client(base,token=()=>null){
  const url=new URL(base);if(url.username||url.password||url.search||url.hash||url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))throw Error('Use an HTTPS or loopback development API URL without credentials, query or fragment.');
  async function request(path,{method='GET',body,signal,credentials='omit',timeoutMs=12000}={}){
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),timeoutMs);
   try{
    const bearer=await token();const response=await fetch(url.href.replace(/\/$/,'')+path,{method,headers:{Accept:'application/json',...(body!==undefined?{'Content-Type':'application/json'}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:signal?AbortSignal.any([signal,controller.signal]):controller.signal,credentials,cache:'no-store'});
    let result;try{result=await response.json()}catch{throw new ApiError('The API returned an invalid response.',response.status,'INVALID_RESPONSE')}
    if(!response.ok)throw new ApiError(result.error?.message||'Request failed.',response.status,result.error?.code,result.error?.details);
    return result.data;
   }catch(error){if(error instanceof ApiError)throw error;throw new ApiError(error.name==='AbortError'?'The request timed out. Your records have not been reset.':'Cannot reach the E-Watch API. Check the connection and try again.');}finally{clearTimeout(timeout)}
  }
  const all=async path=>{const items=[];let page=1,response;do{response=await request(path+(path.includes('?')?'&':'?')+'limit=100&page='+page++);items.push(...response.items)}while(response.pagination.hasNext);return items;};
  return {request,all};
 }
 globalThis.EWatchAPI={client,ApiError};
})();
