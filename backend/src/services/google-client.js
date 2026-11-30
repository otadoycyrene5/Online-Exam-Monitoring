import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {fail} from '../utils/errors.js';
export const GOOGLE_SCOPES=['openid','email','https://www.googleapis.com/auth/forms.body.readonly','https://www.googleapis.com/auth/forms.responses.readonly'];
export const digest=v=>createHash('sha256').update(v).digest('hex');
export function googleConfiguration(env){
 if(env.GOOGLE_OAUTH_ENABLED!=='true')return {configured:false,syncSeconds:300};
 const g={clientId:env.GOOGLE_CLIENT_ID||'',clientSecret:env.GOOGLE_CLIENT_SECRET||'',redirectUri:env.GOOGLE_REDIRECT_URI||'',key:env.GOOGLE_TOKEN_KEY||'',syncSeconds:Number(env.GOOGLE_SYNC_SECONDS||300)};
 if(!Number.isInteger(g.syncSeconds)||g.syncSeconds<60||g.syncSeconds>86400)throw Error('GOOGLE_SYNC_SECONDS must be 60–86400.');
 g.configured=!!(g.clientId&&g.clientSecret&&g.redirectUri&&g.key);
 if(g.key&&(!/^[A-Za-z0-9+/]{43}=$/.test(g.key)||Buffer.from(g.key,'base64').length!==32))throw Error('GOOGLE_TOKEN_KEY must be a base64-encoded 32-byte key.');
 if(g.redirectUri){const u=new URL(g.redirectUri);if(u.username||u.password||u.search||u.hash||u.pathname!=='/api/v1/google/oauth/callback'||u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw Error('Invalid GOOGLE_REDIRECT_URI.');}
 return g;
}
export function vault(key){
 const bytes=Buffer.from(key||'','base64');
 const ready=()=>{if(bytes.length!==32)fail(503,'GOOGLE_NOT_CONFIGURED','Configure Google OAuth and its token encryption key first.');};
 return {seal(value,aad){ready();const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',bytes,iv);c.setAAD(Buffer.from(aad));const data=Buffer.concat([c.update(value,'utf8'),c.final()]);return [iv,c.getAuthTag(),data].map(b=>b.toString('base64url')).join('.')},
 open(value,aad){ready();try{const [iv,tag,data]=value.split('.').map(s=>Buffer.from(s,'base64url'));const c=createDecipheriv('aes-256-gcm',bytes,iv);c.setAAD(Buffer.from(aad));c.setAuthTag(tag);return Buffer.concat([c.update(data),c.final()]).toString('utf8')}catch{fail(503,'GOOGLE_CREDENTIALS_UNREADABLE','Stored Google credentials cannot be read. Reconnect after checking the encryption key.');}}};
}
export function apiFormId(value){
 if(typeof value!=='string')fail(422,'INVALID_FORM_ID','Enter the Form editor URL or API Form ID.');const v=value.trim();
 if(/^[A-Za-z0-9_-]{10,255}$/.test(v))return v;
 let u;try{u=new URL(v)}catch{fail(422,'INVALID_FORM_ID','Enter the Form editor URL or API Form ID.');}
 const m=u.pathname.match(/^\/forms\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,255})\/(?:edit|viewform)\/?$/);
 if(u.protocol!=='https:'||u.hostname!=='docs.google.com'||u.port||u.username||u.password||!m)fail(422,'INVALID_FORM_ID','A published /d/e/ link is not the API Form ID. Use the editor /d/…/edit URL.');return m[1];
}
export function responderURL(value){
 let u;try{u=new URL(value)}catch{fail(422,'INVALID_FORM_URL','Invalid respondent Form URL.');}
 if(u.protocol!=='https:'||u.port||u.username||u.password||!((u.hostname==='docs.google.com'&&/^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform\/?$/.test(u.pathname))||(u.hostname==='forms.gle'&&/^\/[A-Za-z0-9_-]+\/?$/.test(u.pathname))))fail(422,'INVALID_FORM_URL','Use a student-accessible Google Form link.');
 u.search='';u.hash='';u.pathname=u.pathname.replace(/^\/forms\/u\/\d+\//,'/forms/').replace(/\/$/,'');return u.href;
}
export function googleTransport({fetcher=fetch,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 async function json(url,options={}){
  for(let n=0;n<4;n++){
   let r;try{r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)})}catch{if(n<3){await sleep(500*2**n);continue}fail(503,'GOOGLE_NETWORK_ERROR','Google could not be reached. Existing data is preserved.');}
   if((r.status===429||r.status>=500)&&n<3){await r.body?.cancel();const retry=Number(r.headers.get('retry-after'));await sleep(Math.min(30000,Math.max(500*2**n,Number.isFinite(retry)?retry*1000:0)));continue}
   let v;try{v=await r.json()}catch{fail(502,'GOOGLE_INVALID_RESPONSE','Google returned an unreadable response.');}
   if(!r.ok){const revoked=v.error==='invalid_grant';fail(revoked||r.status===401?401:r.status===403?403:r.status===404?404:503,revoked?'GOOGLE_REVOKED':r.status===401?'GOOGLE_UNAUTHORIZED':r.status===403?'GOOGLE_PERMISSION_DENIED':r.status===404?'GOOGLE_FORM_NOT_FOUND':r.status===429?'GOOGLE_RATE_LIMITED':'GOOGLE_API_ERROR',revoked?'Google authorization was revoked or expired. Reconnect your Google account.':'Google access failed. Check account permissions, Form access, and API configuration.');}return v;
  }
 }
 const token=body=>json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body).toString()});
 const get=(url,access)=>json(url,{headers:{Authorization:'Bearer '+access}});
 async function resolve(value){let current=responderURL(value);for(let n=0;n<5;n++){
  if(new URL(current).hostname==='docs.google.com')return current;
  let r;try{r=await fetcher(current,{redirect:'manual',signal:AbortSignal.timeout(10000)})}catch{fail(503,'FORM_LINK_UNAVAILABLE','The short Form link could not be resolved.');}
  const location=r.headers.get('location');await r.body?.cancel();if(![301,302,303,307,308].includes(r.status)||!location)fail(422,'INVALID_FORM_URL','The short link did not resolve to a Google Form.');current=responderURL(new URL(location,current).href);
 }fail(422,'INVALID_FORM_URL','Too many Form redirects.');}
 return {token,get,resolve,async revoke(value){try{const r=await fetcher('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:value}).toString(),redirect:'error',signal:AbortSignal.timeout(10000)});await r.body?.cancel();return r.ok}catch{return false}}};
}
