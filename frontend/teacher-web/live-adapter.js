(() => {
 'use strict';let socket=null,token=null,joined=new Set(),dirty=false,running=false,scheduled=null,ready=false,recoveryTimer=null;
 const changed=()=>window.dispatchEvent(new Event('ewatch-realtime-update'));
 function stop(){clearInterval(recoveryTimer);recoveryTimer=null;clearTimeout(scheduled);scheduled=null;dirty=false;socket?.disconnect();socket=null;token=null;joined.clear();ready=false}
 function invalidate(){dirty=true;if(scheduled||running)return;scheduled=setTimeout(async()=>{
  scheduled=null;if(!TeacherBackend.active)return;running=true;
  try{let passes=0;do{dirty=false;await TeacherBackend.reload();await rooms();ready=!!socket?.connected;changed();}while(dirty&&TeacherBackend.active&&++passes<2)}catch{ready=false;changed()}finally{running=false;if(dirty&&TeacherBackend.active)invalidate()}
 },100)}
 async function rooms(){if(!socket?.connected)return;const wanted=new Set((TeacherBackend.snapshot?.exams||[]).filter(e=>e.status==='In Progress').map(e=>e.id));for(const id of joined)if(!wanted.has(id)){socket.emit('session:unsubscribe',{examId:id},()=>{});joined.delete(id)}for(const id of wanted)if(!joined.has(id)){
  const answer=await socket.timeout(10000).emitWithAck('session:subscribe',{examId:id});if(!answer.ok)throw Error(answer.error.message);joined.add(id);dirty=true;
 }}
 function start(value){if(socket&&token===value)return;stop();token=value;socket=EWatchRealtime.connect(EWATCH_CONFIG.apiBase,value);
  socket.on('connect',()=>{joined.clear();invalidate();clearInterval(recoveryTimer);recoveryTimer=setInterval(()=>{if(!document.hidden&&socket?.connected)invalidate()},120000)});
  for(const name of ['monitoring:event','student:connection','monitoring.started','monitoring.ended','attempt.changed','workspace.changed','google.connection','google.submissions','submission.declared'])socket.on(name,invalidate);
  socket.on('disconnect',()=>{ready=false;joined.clear();changed()});socket.on('connect_error',()=>{ready=false;changed()});socket.on('auth:expired',()=>{stop();TeacherBackend.reload().catch(()=>{})});
 }
 window.addEventListener('pagehide',stop);
 window.addEventListener('ewatch-session-expired',stop);
 window.addEventListener('ewatch-signed-out',stop);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&socket?.connected)invalidate()});
 globalThis.TeacherLive={start,stop,invalidate,get ready(){return ready}};
})();
