/* Keep tokens in extension storage and out of popup replies. */

globalThis.StudentBackend=(()=>{
 const isBackend=state=>state.auth?.authSource==='backend'&&!!state.backend?.token;
 const api=state=>{
  const transport=EWatchAPI.client(state.apiBase||EWATCH_CONFIG.apiBase,()=>state.backend?.token);
  return {...transport,async request(path,options){try{return await transport.request(path,options)}catch(error){
   if(error.code==='VALIDATION_ERROR'&&Array.isArray(error.details))error.message+=' '+error.details.map(d=>(d.field||'request')+': '+d.message).join('; ');
   if(error.status===401&&['SESSION_EXPIRED','UNAUTHENTICATED'].includes(error.code)&&state.backend){
    const s=active(state);if(s?.coordination==='backend-rest'){s.status='Interrupted';s.connected=false;s.endedAt=new Date().toISOString();s.endReason='Authentication expired.';state.activeId=null}
    state.auth=null;delete state.backend.token;state.backend.error='Your session expired. Please log in again.';await write(state);
   }throw error;
  }}};
 };
 const identity=user=>({...user,verified:user.emailVerified,authSource:'backend'});
 function publicView(state){
  if(!isBackend(state))return publicState(state);
  const sessions=state.sessions.filter(s=>s.coordination==='backend-rest'&&s.studentId===state.auth.id),ids=new Set(sessions.map(s=>s.id));
  return {realtimeReady:StudentLive.ready,attempts:state.backend.attempts||[],auth:state.auth,workspace:state.backend.workspace,workspaceId:'backend',workspaces:[{id:'backend',data:state.backend.workspace}],workspaceErrors:[],sessions,events:state.events.filter(e=>ids.has(e.sessionId)),activeId:state.activeId,mode:'backend',capabilities:{authentication:true,remoteSessions:true,eventUpload:true,verifiedSubmissions:false},connectionError:state.backend.error||state.backend.realtimeError||null};
 }
 async function hydrate(state){
  const client=api(state),user=await client.request('/auth/me');if(user.role!=='Student')throw Error('A Student account is required.');state.auth=identity(user);
  const exams=await client.all('/examinations'),enrollments=await client.all('/enrollments'),attempts=await client.all('/attempts');
  const classes=enrollments.filter(c=>c.enrollmentStatus==='Active').map(c=>({...c,students:[{...state.auth,id:user.id}]}));
  for(const e of exams)if(!classes.some(c=>c.id===e.classId))classes.push({id:e.classId,teacherId:e.teacherId,name:e.subject,section:e.section,students:[{...state.auth,id:user.id}]});
  const monitoringSessions=[];for(const e of exams.filter(e=>e.status==='In Progress')){const s=await client.request('/examinations/'+encodeURIComponent(e.id)+'/monitoring/active');if(s)monitoringSessions.push({...s,participants:{}})}
  state.backend.workspace={version:1,authority:'backend',teacher:{id:'backend',name:'Assigned examinations'},classes,exams:exams.map(e=>({...e,assignedStudents:[{...state.auth,id:user.id}]})),monitoringSessions,events:[],participants:{},settings:{autoSimulate:false}};
  state.backend.attempts=attempts;state.backend.error=null;
  for(const a of attempts){const local=state.sessions.find(s=>s.id===a.id&&s.studentId===user.id&&s.examId===a.examId);if(local){if(a.sessionId&&local.teacherSessionId!==a.sessionId){local.teacherSessionId=a.sessionId;for(const event of state.events.filter(e=>e.sessionId===local.id&&e.delivery?.status==='rejected'&&e.delivery.error?.startsWith('Request validation failed.'))){event.delivery={...event.delivery,status:'queued',nextAt:0,previousError:event.delivery.error};delete event.delivery.error;}}if(a.submissionDeclaration){local.declarationReceipt=a.submissionDeclaration;delete local.pendingDeclaration;}}}
  const current=active(state);
  if(current?.coordination==='backend-rest'){
   const attempt=await client.request('/attempts/'+encodeURIComponent(current.id));
   if(attempt.status!=='Active'){
    // Stop watching when the server closes the attempt.

    current.status=attempt.status==='Completed'?'Completed':'Interrupted';current.endedAt=attempt.endedAt;current.endReason='The server examination session has ended.';current.connected=false;state.activeId=null;
   }
  }
 }
 async function sync(state){
  try{await hydrate(state)}catch(error){state.backend.error=error.message;if(error.status===401){const s=active(state);if(s?.coordination==='backend-rest'){s.status='Interrupted';s.endedAt=new Date().toISOString();s.endReason='Authentication expired.';s.connected=false;state.activeId=null}state.auth=null;delete state.backend.token;throw error}}
 }
 async function flush(state,force=false){
  if(!isBackend(state)||!state.backend?.token)return;
  for(const s of state.sessions.filter(s=>s.coordination==='backend-rest'&&s.studentId===state.auth.id)){
   if(s.pendingDeclaration&&s.pendingDeclaration.status==='queued'&&(force||s.pendingDeclaration.nextAt<=Date.now())){
    const pending=s.pendingDeclaration;try{const receipt=await api(state).request('/attempts/'+encodeURIComponent(s.id)+'/submission-declaration',{method:'POST',body:{id:pending.id,clientAt:pending.clientAt}});if(receipt.attemptId!==s.id||receipt.examId!==s.examId||receipt.studentId!==s.studentId||receipt.source!=='STUDENT_SELF_REPORTED'||!receipt.declaredAt)throw Error('Invalid declaration acknowledgement.');s.declarationReceipt=receipt;delete s.pendingDeclaration;await write(state)}catch(error){pending.attempts++;pending.nextAt=Date.now()+Math.min(300000,5000*2**Math.min(pending.attempts,6));pending.error=error.message;pending.status=[403,404,409,422].includes(error.status)?'rejected':'queued';await write(state);if(!isBackend(state))return;}
   }
   const pending=state.events.filter(e=>e.sessionId===s.id&&e.delivery&&e.delivery.status!=='acknowledged'&&e.delivery.status!=='rejected');
   const batch=pending.filter(e=>(force||e.delivery.attempts<10&&e.delivery.nextAt<=Date.now())).slice(0,100);
   if(batch.length){
    const failure=(events,error,terminal=true)=>{for(const e of events){e.delivery.attempts++;e.delivery.status=terminal&&[403,404,409,422].includes(error.status)?'rejected':'queued';e.delivery.nextAt=Date.now()+Math.min(300000,5000*2**Math.min(e.delivery.attempts,6));e.delivery.error=error.message}state.backend.error=error.message;};
    const send=async items=>{
     try{
      const response=await api(state).request('/monitoring-events',{method:'POST',body:{events:items.map(e=>({id:e.id,attemptId:s.id,sessionId:s.teacherSessionId,examId:s.examId,type:e.type,at:e.at,metadata:{description:e.description.slice(0,500),selfReported:e.source==='self-report',...(e.phase?{phase:e.phase}:{})}}))}});
      const confirmed=new Set();for(const ack of response.accepted){const e=items.find(e=>e.id===ack.id);if(e&&ack.receivedAt){e.delivery={...e.delivery,status:'acknowledged',receivedAt:ack.receivedAt};confirmed.add(e.id)}}
      const missing=items.filter(e=>!confirmed.has(e.id));if(missing.length)failure(missing,{message:'The server did not acknowledge these records.'},false);
     }catch(error){
      // If a batch has mixed results, check up to ten events one at a time.

      if(items.length>1&&[409,422].includes(error.status)){for(const e of items.slice(0,10))await send([e]);if(items.length>10)failure(items.slice(10),error,false)}else failure(items,error);
     }
    };await send(batch);
   }
   if(s.pendingFinish&&!state.events.some(e=>e.sessionId===s.id&&e.delivery?.status==='queued')){
    try{await api(state).request('/attempts/'+encodeURIComponent(s.id)+'/end',{method:'POST',body:{status:s.pendingFinish}});delete s.pendingFinish}catch(error){if([404,409].includes(error.status))delete s.pendingFinish;else state.backend.error=error.message}
   }
  }
 }
 async function handle(state,message){
  const client=api(state);
  if(message.type==='configure-api'){
   if(state.auth||active(state))throw Error('Sign out before changing the API address.');EWatchAPI.client(message.apiBase);state.apiBase=message.apiBase;await write(state);return publicState(state);
  }
  if(['backend-login','backend-register'].includes(message.type)){
   if(active(state))throw Error('Finish the current session before changing accounts.');
   const login=await client.request('/auth/'+(message.type==='backend-login'?'login':'register')+'/student',{method:'POST',body:message.values});
   state.backend={token:login.token,user:login.user,workspace:null};state.auth=identity(login.user);await write(state);
   await sync(state);await flush(state,true);await write(state);return publicView(state);
  }
  if(message.type==='backend-forgot')return client.request('/auth/password-reset/request',{method:'POST',body:message.values});
  if(!isBackend(state))return undefined;
  if(message.type==='get'){
   const before=JSON.stringify(state);try{await sync(state)}catch(error){if(error.status!==401)state.backend.error=error.message}await flush(state);if(JSON.stringify(state)!==before)await write(state);return isBackend(state)?publicView(state):publicState(state);
  }
  if(message.type==='declare-submission'){const s=active(state);if(!s||s.coordination!=='backend-rest'||s.studentId!==state.auth.id||s.id!==message.attemptId)throw Error('Select your current authorized examination attempt.');if(!s.declarationReceipt){s.pendingDeclaration??={id:crypto.randomUUID(),clientAt:new Date().toISOString(),attempts:0,nextAt:0,status:'queued'};s.pendingDeclaration.status='queued';await write(state);await flush(state,true);await write(state);}return isBackend(state)?publicView(state):publicState(state)}
  if(message.type==='retry-uploads'){await flush(state,true);await write(state);return publicView(state)}
  if(message.type==='export'){const mine=publicView(state);return {version:1,exportedAt:new Date().toISOString(),mode:'backend',identity:mine.auth,sessions:mine.sessions,events:mine.events,verification:'Client-reported browser observations. Only delivery.status=acknowledged records have a server receipt.',submissionVerification:'Student declarations are self-reported, not Google-verified.'}}
  if(message.type==='lookup-code'){
   const e=await client.request('/examinations/code/'+encodeURIComponent(String(message.code||'').trim().toUpperCase()));if(!['Scheduled','In Progress'].includes(e.status))throw Error('This examination is no longer available.');
   await sync(state);await write(state);
   if(state.backend.error)throw Error(state.backend.error);
   if(!state.backend.workspace?.exams.some(exam=>exam.id===e.id))throw Error('No assigned examination matches that code.');
   return {state:publicView(state),examId:e.id};
  }
  if(message.type==='save-profile'){state.auth=identity(await client.request('/profile',{method:'PATCH',body:{firstName:message.firstName,lastName:message.lastName,section:message.section}}));await sync(state);await write(state);return publicView(state)}
  if(message.type==='start'||message.type==='rejoin'){
   const running=active(state);
   await sync(state);
   const previousAttempt=state.backend.attempts?.find(a=>a.examId===message.examId);
   const previous=state.sessions.find(s=>s.coordination==='backend-rest'&&s.studentId===state.auth.id&&s.examId===message.examId);
   const rejoining=message.type==='rejoin'||!!previousAttempt;
   if(running&&running.examId!==message.examId)throw Error('An examination session is already active.');
   if(rejoining&&(!previousAttempt||!['Active','Interrupted'].includes(previousAttempt.status)||previousAttempt.submissionDeclaration||previous?.status==='Completed'||previous?.declarationReceipt||previous?.pendingDeclaration))throw Error('This examination attempt is completed or submitted and cannot be rejoined.');
   const validConsent=rejoining&&previousAttempt.consentVersion==='1'&&!!previousAttempt.consentedAt;
   if(!validConsent&&(message.consent!==true||message.consentVersion!=='1'))throw Error('Explicit monitoring consent is required.');
   const e=await client.request('/examinations/'+encodeURIComponent(message.examId));if(!MODEL.formURL(e.url))throw Error('No valid examination-specific Google Form is linked.');
   if(e.status!=='In Progress')throw Error('This examination is no longer in progress.');
   if(rejoining&&running?.status==='Active'&&previousAttempt.status==='Active'&&StudentLive.ready&&Number.isInteger(running.tabId)){
    let tab;try{tab=await chrome.tabs.get(running.tabId)}catch{}
    if(tab&&MODEL.formURL(tab.url)&&(!running.formDocumentPath||new URL(tab.url).pathname.replace(/^\/forms\/u\/\d+\//,'/forms/').replace(/\/$/,'')===running.formDocumentPath)){
     await client.request('/examinations/'+encodeURIComponent(e.id)+'/attempts',{method:'POST',body:{consent:true,consentVersion:'1'}});
     if(running.windowId!==tab.windowId)delete running.browserWindowBounds;running.windowId=tab.windowId;
     await chrome.tabs.update(tab.id,{active:true});await chrome.windows.update(tab.windowId,{focused:true});await write(state);StudentLive.recover?.();return publicView(state);
    }
   }
   let pendingRejoin;
   if(rejoining){state.backend.pendingRejoins??={};pendingRejoin=state.backend.pendingRejoins[e.id]??={id:crypto.randomUUID()};if(previous)delete previous.pendingFinish;await write(state);}
   const a=await client.request('/examinations/'+encodeURIComponent(e.id)+'/attempts',{method:'POST',body:{consent:true,consentVersion:'1',...(pendingRejoin?{rejoinId:pendingRejoin.id}:{})}});
   if(previous&&previous.id!==a.id)throw Error('The server returned a different examination attempt.');
   const s=previous||{id:a.id,examId:e.id,studentId:state.auth.id,identity:{...state.auth},workspaceId:'backend',teacherSessionId:a.sessionId,source:'student-extension',observed:true,coordination:'backend-rest'};
   Object.assign(s,{studentId:state.auth.id,teacherSessionId:a.sessionId,coordination:'backend-rest',status:'Active',startedAt:a.startedAt,consent:{version:a.consentVersion,acceptedAt:a.consentedAt},exam:e,classroom:{name:e.subject,section:e.section},connected:false});
   delete s.endedAt;delete s.endReason;delete s.pendingFinish;
   if(a.submissionDeclaration)s.declarationReceipt=a.submissionDeclaration;
   if(!previous)state.sessions.push(s);state.activeId=s.id;
   let tab;
   if(rejoining&&Number.isInteger(s.tabId)){try{const existing=await chrome.tabs.get(s.tabId);if(MODEL.formURL(existing.url)&&(!s.formDocumentPath||new URL(existing.url).pathname.replace(/^\/forms\/u\/\d+\//,'/forms/').replace(/\/$/,'')===s.formDocumentPath))tab=existing}catch{}}
   try{
    if(!tab){s.initializingForm=true;delete s.navigationLoading;delete s.documentId;delete s.formDocumentPath;delete s.browserWindowBounds;delete s.browserWindowState;delete s.fullscreenCycleOpen;tab=await chrome.tabs.create({url:'about:blank',active:true});Object.assign(s,{tabId:tab.id,windowId:tab.windowId});await write(state);await chrome.tabs.update(tab.id,{url:e.url});}
    else {if(s.windowId!==tab.windowId)delete s.browserWindowBounds;Object.assign(s,{tabId:tab.id,windowId:tab.windowId});await chrome.tabs.update(tab.id,{active:true});await chrome.windows.update(tab.windowId,{focused:true});}
    Object.assign(s,{tabActive:true,windowFocused:true,connected:true});s.formOpenedAt=new Date().toISOString();
    if(!rejoining)event(state,s,'Joined','Student consented to the examination session.');
    if(rejoining){delete state.backend.pendingRejoins[e.id];delete state.backend.realtimeDisconnectedAt;}
    await write(state);await flush(state);await sync(state);await write(state);StudentLive.recover?.();
   }catch(error){end(state,s,'The linked examination form could not be opened.');s.pendingFinish='Interrupted';await write(state);throw error}return publicView(state);
  }
  if(message.type==='focus-form'){
   const s=active(state);
   if(!s||s.coordination!=='backend-rest'||s.studentId!==state.auth.id)throw Error('No examination session is running.');
   await chrome.tabs.update(s.tabId,{active:true});
   await chrome.windows.update(s.windowId,{focused:true});
   return publicView(state);
  }
  if(message.type==='complete'){
   const completed=state.sessions.find(s=>s.id===message.sessionId&&s.studentId===state.auth.id&&s.coordination==='backend-rest'&&s.status==='Completed');
   if(completed){await flush(state);await write(state);return publicView(state);}
   const s=active(state);if(!s||s.id!==message.sessionId)throw Error('This attempt has already ended.');
   if(!s.declarationReceipt){s.pendingDeclaration??={id:crypto.randomUUID(),clientAt:new Date().toISOString(),attempts:0,nextAt:0,status:'queued'};s.pendingDeclaration.status='queued';}
   end(state,s,'Student reported completion',true);s.pendingFinish='Completed';await write(state);await flush(state);await write(state);return publicView(state);
  }
  if(message.type==='logout'){
   const s=active(state);if(s){end(state,s,'Student signed out.');s.pendingFinish='Interrupted';await write(state)}await flush(state);await write(state);
   await client.request('/auth/logout',{method:'POST',body:{}});state.auth=null;delete state.backend.token;await write(state);return publicState(state);
  }
  return undefined;
 }
 return {isBackend,publicView,handle,flush,sync};
})();
