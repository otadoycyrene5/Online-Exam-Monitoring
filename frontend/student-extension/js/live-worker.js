/* Alarms and REST help reconnect if Chrome stops the worker. */
globalThis.StudentLive=(()=>{
 let socket=null,token=null,connectedAttempt=null,heartbeat=null,recovering=false,dirty=false,lastRecovery=0,activityTimer=null,pulsing=false,pulseAgain=false,desiredAttempt=null;
 const stop=()=>{pulseAgain=false;clearInterval(heartbeat);clearTimeout(activityTimer);activityTimer=null;heartbeat=null;socket?.disconnect();socket=null;token=null;connectedAttempt=null};
 const message=async(name,payload)=>{const reply=await socket.timeout(10000).emitWithAck(name,payload);if(!reply.ok)throw Error(reply.error.message+(Array.isArray(reply.error.details)?' '+reply.error.details.map(d=>(d.field||'request')+': '+d.message).join('; '):''));return reply.data;};
 async function browserActivity(s){try{const tab=await chrome.tabs.get(s.tabId),win=await chrome.windows.get(tab.windowId);if(typeof tab.active==='boolean'&&typeof win.focused==='boolean'&&['normal','maximized','minimized','fullscreen'].includes(win.state))return {activity:{tabActive:tab.active,windowFocused:win.focused,windowMinimized:win.state==='minimized'}}}catch{}return {}}

 async function pulse(){if(pulsing){pulseAgain=true;return}if(!socket?.connected||!connectedAttempt)return;pulsing=true;try{const state=await read(),s=active(state);if(s?.id===connectedAttempt&&state.backend?.token===token)await message('heartbeat',{attemptId:s.id,...await browserActivity(s)})}catch{connectedAttempt=null;recover()}finally{pulsing=false;if(pulseAgain){pulseAgain=false;activityChanged()}}}
 function activityChanged(){if(activityTimer)return;activityTimer=setTimeout(()=>{activityTimer=null;pulse()},100)}
 function ensure(state){
  desiredAttempt=active(state)?.id||null;
  if(!globalThis.io)return;
  if(!StudentBackend.isBackend(state)||!state.backend?.token){stop();return}
  if(token!==state.backend.token){stop();token=state.backend.token;const connectionToken=token;socket=EWatchRealtime.connect(state.apiBase||EWATCH_CONFIG.apiBase,token);
   socket.on('connect',()=>{connectedAttempt=null;recover()});
   socket.on('disconnect',reason=>{connectedAttempt=null;clearInterval(heartbeat);heartbeat=null;const at=new Date().toISOString();serial(async()=>{const state=await read();if(StudentBackend.isBackend(state)&&state.backend.token===connectionToken&&state.backend.realtimeConnected){state.backend.realtimeConnected=false;const s=active(state);if(s&&reason!=='io client disconnect'){observationTime=at;try{event(state,s,'Connection interrupted','The authenticated monitoring connection was interrupted.')}finally{observationTime=null}state.backend.realtimeDisconnectedAt=at}await write(state)}}).catch(()=>{})});
   socket.on('connect_error',()=>{serial(async()=>{const state=await read();if(StudentBackend.isBackend(state)&&state.backend.token===connectionToken&&state.backend.realtimeError!=='Live connection unavailable; REST recovery remains enabled.'){state.backend.realtimeError='Live connection unavailable; REST recovery remains enabled.';await write(state)}}).catch(()=>{})});
   for(const event of ['monitoring.started','monitoring.ended','session:reconcile','workspace.changed','google.identity','submission.declared'])socket.on(event,recover);
   socket.on('heartbeat:expired',()=>{connectedAttempt=null;recover()});socket.on('auth:expired',()=>{stop();recover()});
  }
  if(socket.connected&&(active(state)?.id||null)!==connectedAttempt)recover();
 }
 function recover(){dirty=true;if(recovering)return;recovering=true;
  serial(async()=>{
   try{let passes=0;do{dirty=false;const state=await read();if(!StudentBackend.isBackend(state))return stop();const before=JSON.stringify(state);await StudentBackend.sync(state);if(socket?.connected){if(state.backend.realtimeDisconnectedAt&&active(state)){event(state,active(state),'Connection restored','The authenticated monitoring connection was restored.');delete state.backend.realtimeDisconnectedAt}}await StudentBackend.flush(state);if(JSON.stringify(state)!==before)await write(state);
    if(!socket?.connected)return;
    let protocol;try{protocol=await message('monitoring:hello',{})}catch(error){throw Error('The real-time backend protocol could not be confirmed. Restart the E-Watch backend and retry. '+error.message)}
    if(protocol.protocolVersion!==1||!protocol.activityFields?.includes('windowMinimized'))throw Error('The E-Watch backend is running an incompatible monitoring protocol. Restart the updated backend.');
    const s=active(state);desiredAttempt=s?.id||null;
    if(s?.coordination==='backend-rest'){
     const info=await message('attempt:connect',{attemptId:s.id,...await browserActivity(s)});connectedAttempt=s.id;clearInterval(heartbeat);
     heartbeat=setInterval(pulse,info.heartbeatIntervalMs);
    }else if(connectedAttempt){await message('attempt:disconnect',{});connectedAttempt=null;clearInterval(heartbeat);heartbeat=null}
    state.backend.realtimeConnected=true;state.backend.realtimeError=null;await write(state);
    }while(dirty&&++passes<2);lastRecovery=Date.now();
   }catch(error){dirty=false;try{const state=await read();if(StudentBackend.isBackend(state)&&state.backend.realtimeError!==error.message){state.backend.realtimeError=error.message;state.backend.realtimeConnected=false;await write(state)}}catch{}dirty=false}finally{recovering=false;if(dirty)recover()}
  }).catch(()=>{recovering=false});
 }
 return {ensure,stop,activityChanged,get ready(){return !!socket?.connected&&(!desiredAttempt||connectedAttempt===desiredAttempt)},get needsRecovery(){return Date.now()-lastRecovery>120000},recover};
})();
