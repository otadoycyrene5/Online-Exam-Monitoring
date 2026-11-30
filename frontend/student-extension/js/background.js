'use strict';
globalThis.window = globalThis;
importScripts('api-config.js', 'api-client.js', 'realtime-client.js', 'live-worker.js', 'backend-worker.js', 'data-contract.js', 'status.js', 'extension-model.js');
// Load Socket.IO only where WebSocket is available.
if(typeof WebSocket!=='undefined')importScripts('vendor/socket.io.min.js');
const KEY = 'ewatch_extension_v1', MODEL = ExtensionModel;
const blank = () => ({version:1,auth:null,imports:[],workspaceIndex:-1,sessions:[],events:[],activeId:null});
let pending = Promise.resolve();
let observationTime=null;
const serial = fn => { const result = pending.then(fn); pending = result.catch(() => {}); return result; };
const active = state => state.sessions.find(s => s.id === state.activeId && s.status === 'Active');
async function read() {
  const saved = (await chrome.storage.local.get(KEY))[KEY];
  if (!saved) return blank();
  if (saved.version !== 1 || !Array.isArray(saved.sessions) || !Array.isArray(saved.events) || !Array.isArray(saved.imports)) throw Error('Extension records cannot be read safely. Export or recover the stored data before continuing.');
  await retireLocalSession(saved);
  return saved;
}
async function retireLocalSession(state) {
  const session=active(state);
  const localSession=session&&session.coordination!=='backend-rest';
  if(!localSession&&(!state.auth||StudentBackend.isBackend(state)))return;
  if(localSession)end(state,session,'Local workspace sign-in has been retired.');
  if(!StudentBackend.isBackend(state))state.auth=null;
  await write(state);
  if(localSession&&Number.isInteger(session.tabId))chrome.tabs.sendMessage(session.tabId,{type:'stop-monitoring'}).catch(()=>{});
}
async function write(state) {
  const current=active(state);
  if(current&&Number.isInteger(current.windowId)&&!current.browserWindowBounds){
    try{const window=await chrome.windows.get?.(current.windowId);if(window){current.browserWindowState=window.state;if(Number.isInteger(window.width)&&window.width>0&&Number.isInteger(window.height)&&window.height>0)current.browserWindowBounds={width:window.width,height:window.height};}}catch{/* Skip resize checks when bounds are missing. */}
  }
  // If storage is full, report the error and keep saved history.
  if (new TextEncoder().encode(JSON.stringify(state)).length > 8 * 1024 * 1024) throw Error('Local storage is nearly full. Export records before continuing; history has not been deleted.');
  await chrome.storage.local.set({[KEY]:state});
  StudentLive.ensure(state);
  const ended=state.sessions.at(-1);
  if(!state.activeId&&ended?.status!=='Active'&&Number.isInteger(ended?.tabId))chrome.tabs.sendMessage(ended.tabId,{type:'stop-monitoring'}).catch(()=>{});
}
function event(state,s,type,description,source='student-extension') {
  const r = {id:crypto.randomUUID(),examId:s.examId,studentId:s.studentId,sessionId:s.id,type,phase:s.initializingForm?'initialization':'monitoring',at:observationTime||new Date().toISOString(),source,observed:source==='student-extension',simulated:false,description,details:{coordination:'local-prototype'},...(source==='self-report'?{selfReported:true}:{})};
  if(s.coordination==='backend-rest'){r.details.coordination='backend-rest';r.delivery={status:'queued',attempts:0,nextAt:0}}
  state.events.push(r);s.lastActivityAt=r.at;return r;
}
function fullscreenExit(state,s,description){
  if(!s.fullscreenCycleOpen)return false;
  s.fullscreenCycleOpen=false;
  event(state,s,'Fullscreen exit',description);return true;
}
async function confirmedFullscreenExit(state,s,description){
  // Wait for the final window state. Minimizing can briefly look like a fullscreen exit.

  await new Promise(resolve=>setTimeout(resolve,150));
  let window;try{window=await chrome.windows.get?.(s.windowId)}catch{return false}
  if(window?.state==='minimized'){s.fullscreenCycleOpen=false;return false}
  return fullscreenExit(state,s,description);
}
function end(state,s,reason,successful=false) {
  if (!s || s.status !== 'Active') return;
  event(state,s,successful?'Submission reported':'Monitoring interruption',successful?'Student reported completing the examination. Google Forms receipt is not verified.':reason,successful?'self-report':'student-extension');
  s.status=successful?'Completed':'Interrupted';s.endedAt=new Date().toISOString();s.endReason=reason;s.selfReported=successful;s.connected=false;state.activeId=null;if(s.coordination==='backend-rest')s.pendingFinish=successful?'Completed':'Interrupted';
}
function publicState() {
  return {auth:null,sessions:[],events:[],activeId:null};
}
async function command(message,sender) {
  const state=await read();
  const popup=sender.id===chrome.runtime.id && sender.url?.split(/[?#]/)[0]===chrome.runtime.getURL('popup.html');
  const content=!popup && sender.tab && sender.frameId===0;
  if (!popup && !content) throw Error('Unsupported extension request.');
  if (content) {
    const s=active(state);
    if (!s || sender.tab.id!==s.tabId || !MODEL.formURL(sender.url) || !['form-ready','fullscreen-enter','fullscreen-exit'].includes(message.type)) return {ignored:true};
    if(message.type==='form-ready') {
      const canonical=value=>value.replace(/^\/forms\/u\/\d+\//,'/forms/').replace(/\/$/,'');
      const path=canonical(new URL(sender.url).pathname);
      const assignedURL=new URL(s.exam.url);
      const expected=s.formDocumentPath||(assignedURL.hostname==='docs.google.com'?canonical(assignedURL.pathname):null);
      if(expected&&path!==expected){end(state,s,'The examination tab opened a different form document.');await write(state);return {ignored:true};}
      s.formDocumentPath=path;
      if(s.documentId===sender.documentId)return {ignored:true,monitoring:true};
      s.documentId=sender.documentId;s.initializingForm=false;try{const tab=await chrome.tabs.get(s.tabId),win=await chrome.windows.get(s.windowId);if(typeof tab.active==='boolean')s.tabActive=tab.active;if(typeof win.focused==='boolean')s.windowFocused=win.focused;}catch{}event(state,s,'Form loaded','The linked examination form document became available.');
    } else if(message.trusted===true){
      if(message.type==='fullscreen-enter'){s.domFullscreen=true;s.fullscreenCycleOpen=true;}
      else {
        s.domFullscreen=false;
        await confirmedFullscreenExit(state,s,'The examination document exited DOM fullscreen.');
      }
    }
    else return {ignored:true};
    await write(state);if(s.coordination==='backend-rest')scheduleBackend();return {saved:true,monitoring:true};
  }
  const remote=await StudentBackend.handle(state,message);if(remote!==undefined)return remote;
  if(message.type==='get')return publicState();
  if(!StudentBackend.isBackend(state))throw Error('Sign in with your school account first.');
  throw Error('Unsupported extension request.');
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  const receivedAt=new Date().toISOString();
  serial(async()=>{if(sender.tab)observationTime=receivedAt;try{return await command(message||{},sender)}finally{observationTime=null}}).then(data=>{respond({ok:true,data});if(data?.mode==='backend')scheduleBackend();},error=>respond({ok:false,error:error.message,code:error.code,details:error.code==='VALIDATION_ERROR'?error.details:undefined}));return true;
});
function observe(fn) {
  const at=new Date().toISOString();
  serial(async()=>{const state=await read(),s=active(state);if(!s)return;observationTime=at;try{if(await fn(state,s)){await write(state);if(s.coordination==='backend-rest'){scheduleBackend();StudentLive.activityChanged();}}}finally{observationTime=null}}).catch(error=>{
      chrome.action.setBadgeText({text:'!'}).catch(()=>{});
    chrome.action.setTitle({title:'E-Watch: monitoring could not be saved. Export records and check local storage.'}).catch(()=>{});
    console.error('E-Watch recording failure:',error.message);
  });
}
chrome.tabs.onAttached?.addListener((tabId,info)=>observe((state,s)=>{if(tabId!==s.tabId)return false;s.windowId=info.newWindowId;delete s.browserWindowBounds;delete s.browserWindowState;return true;}));
chrome.tabs.onActivated.addListener(info=>observe((state,s)=>{
  if(info.windowId!==s.windowId)return false;
  const nowActive=info.tabId===s.tabId;
  if(s.tabActive===nowActive)return false;const baseline=typeof s.tabActive!=='boolean'||s.initializingForm;s.tabActive=nowActive;if(baseline)return true;
  event(state,s,nowActive?'Examination tab returned':'Tab switch',nowActive?'The examination tab became active.':'The student left the examination tab. No destination tab URL or title was collected.');return true;
}));
chrome.windows.onFocusChanged.addListener(windowId=>observe((state,s)=>{
  const focused=windowId===s.windowId;if(s.windowFocused===focused)return false;const baseline=typeof s.windowFocused!=='boolean'||s.initializingForm;s.windowFocused=focused;if(baseline)return true;
  event(state,s,focused?'Focus restored':'Focus loss',focused?'The examination browser window regained focus.':'The examination browser window lost focus.');return true;
}));
chrome.windows.onBoundsChanged?.addListener(window=>observe(async(state,s)=>{
  if(window.id!==s.windowId||!['normal','maximized','minimized','fullscreen'].includes(window.state))return false;
  const previous=s.browserWindowState;
  const before=s.browserWindowBounds;
  const bounds=Number.isInteger(window.width)&&window.width>0&&Number.isInteger(window.height)&&window.height>0?{width:window.width,height:window.height}:null;
  const resized=!!(before&&bounds&&(before.width!==bounds.width||before.height!==bounds.height));
  if(previous===window.state&&!resized)return false;
  s.browserWindowState=window.state;
  if(bounds)s.browserWindowBounds=bounds;
  if(s.initializingForm)return true;
  if(previous&&previous!==window.state){
    const change=window.state==='minimized'?['Window minimized','The examination browser window was minimized.']:window.state==='maximized'?['Window maximized','The examination browser window was maximized.']:window.state==='normal'&&['minimized','maximized'].includes(previous)?['Window restored','The examination browser window was restored.']:null;
    if(change)event(state,s,change[0],change[1]);
  }else if(resized&&previous==='normal'&&window.state==='normal'){
    const recorded=event(state,s,'Window resize','The examination browser window was resized.');
    Object.assign(recorded.details,{previousWidth:before.width,previousHeight:before.height,width:bounds.width,height:bounds.height});
  }
  if(window.state==='fullscreen'){s.fullscreenCycleOpen=true;return true;}
  if(window.state==='minimized'){s.fullscreenCycleOpen=false;return true;}
  if(previous==='fullscreen')await confirmedFullscreenExit(state,s,'The examination browser window exited fullscreen (F11/window fullscreen).');
  return true;
}));
chrome.tabs.onRemoved.addListener(tabId=>observe((state,s)=>{
  if(tabId!==s.tabId)return false;event(state,s,'Examination tab closed','The associated examination tab was closed.');end(state,s,'Examination tab closed. Monitoring stopped; completion was not verified.');return true;
}));
chrome.tabs.onUpdated.addListener((tabId,change)=>observe((state,s)=>{
  if(tabId!==s.tabId)return false;
  if(change.status==='complete'){if(!s.navigationLoading)return false;s.navigationLoading=false;return true;}
  if(change.status!=='loading'||s.navigationLoading)return false;
  s.navigationLoading=true;event(state,s,'Examination tab navigation','The examination tab began loading a document. No answers or destination browsing history were read.');return true;
}));

async function initialize() {
  await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  const state=await read();
  if(StudentBackend.isBackend(state)&&active(state)){await StudentBackend.sync(state);await write(state);}
}
chrome.runtime.onInstalled.addListener(()=>serial(initialize).catch(console.error));
chrome.runtime.onStartup.addListener(()=>serial(async()=>{
  await chrome.storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  const state=await read();const s=active(state);if(s){end(state,s,'Chrome restarted. Review consent and rejoin; activity during browser shutdown is unavailable.');await write(state);}
}).catch(console.error));

// Alarms run after the popup closes. Queue requests one at a time and save retry state.

let backendWake=false;
function scheduleBackend(){
 if(backendWake)return;backendWake=true;
 setTimeout(()=>serial(async()=>{try{const state=await read();if(StudentBackend.isBackend(state)){const before=JSON.stringify(state);await StudentBackend.flush(state);if(JSON.stringify(state)!==before)await write(state);}}finally{backendWake=false}}).catch(console.error),150);
}
chrome.alarms?.onAlarm.addListener(alarm=>{if(alarm.name!=='ewatch-backend')return;serial(async()=>{const state=await read();if(!StudentBackend.isBackend(state))return;const before=JSON.stringify(state);if(!StudentLive.ready){try{await StudentBackend.sync(state)}catch{}}await StudentBackend.flush(state);StudentLive.ensure(state);if(StudentLive.ready&&StudentLive.needsRecovery)StudentLive.recover();if(JSON.stringify(state)!==before)await write(state)}).catch(console.error)});
chrome.alarms?.create('ewatch-backend',{periodInMinutes:0.5});
