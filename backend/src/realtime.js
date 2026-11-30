import {monitoringEventTypes} from './services/event-counts.js';
import {Server} from 'socket.io';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {fail} from './utils/errors.js';
import {utc} from './utils/values.js';
const identifier=z.string().min(1).max(150);
const subscribe=z.object({examId:identifier}).strict(),attempt=z.object({attemptId:identifier,activity:z.object({tabActive:z.boolean(),windowFocused:z.boolean(),windowMinimized:z.boolean().optional()}).strict().optional()}).strict();
export function attachRealtime(server,{db,config,auth,workspace,bus,logger=console}){
 const interval=config.heartbeatIntervalMs||20000,timeout=config.heartbeatTimeoutMs||65000,grace=config.disconnectGraceMs??5000;
 const instance=randomUUID();config.presenceInstance=instance;config.heartbeatTimeoutMs=timeout;config.disconnectGraceMs=grace;
 const io=new Server(server,{serveClient:false,maxHttpBufferSize:16384,pingInterval:20000,pingTimeout:20000,cors:{origin:config.origins,credentials:false},allowRequest:(req,done)=>done(null,!req.headers.origin||config.origins.includes(req.headers.origin))});
 let closing=false,sweeping=false,sweepDone=Promise.resolve(),finishSweep;const pending=new Set(),timers=new Set();
 const run=promise=>{pending.add(promise);promise.catch(()=>logger.error({code:'REALTIME_DELIVERY_FAILED'},'Real-time delivery failed; clients must reconcile.')).finally(()=>pending.delete(promise));};
 const error=e=>e instanceof z.ZodError?{code:'INVALID_PAYLOAD',message:'Invalid real-time request fields.',details:e.issues.map(i=>({field:i.path.join('.'),message:i.message}))}:{code:e.code||'REALTIME_ERROR',message:e.status&&e.status<500?e.message:'Real-time request failed.'};
 async function valid(s){const user=await auth.authenticate(s.data.token);if(!['Teacher','Student'].includes(user.role))fail(403,'FORBIDDEN','Unsupported role.');return user;}
 async function activeAttempt(s,id){const user=await valid(s);if(user.role!=='Student')fail(403,'FORBIDDEN','Student connection required.');const a=await workspace.attempt(user,id);const e=await workspace.examDetails(user,a.examId);const assigned=await db.execute("SELECT id FROM examination_assignments WHERE exam_id=? AND student_id=? AND status='Assigned'",[a.examId,user.id]);const session=await workspace.activeSession(user,a.examId);if(!assigned.length||a.status!=='Active'||e.status!=='In Progress'||session?.sessionId!==a.sessionId)fail(409,'MONITORING_ENDED','No authorized active attempt.');return a;}
 const announce=async a=>{if(closing)return;const [e]=await db.execute('SELECT teacher_id FROM examinations WHERE id=?',[a.examId]);if(e)for(const s of await io.in('user:'+e.teacher_id).fetchSockets()){try{await valid(s);await workspace.ownedExam(s.data.user,a.examId);s.emit('student:connection',{examId:a.examId,attemptId:a.id,studentId:a.studentId})}catch{s.disconnect(true)}}};
 async function release(s){const a=s.data.attempt;s.data.attempt=null;if(a){await db.execute('UPDATE monitoring_connections SET disconnected_at=COALESCE(disconnected_at,UTC_TIMESTAMP(3)) WHERE connection_id=? AND instance_id=? AND attempt_id=?',[s.id,instance,a.id]);await announce(a);if(!closing){const t=setTimeout(()=>{timers.delete(t);run(announce(a))},grace+50);t.unref();timers.add(t)}}}
 io.use(async(s,next)=>{try{const v=z.object({token:z.string().min(1).max(256)}).strict().parse(s.handshake.auth);s.data.token=v.token;s.data.user=await valid(s);next()}catch(e){logger.warn?.({code:e.code||'UNAUTHENTICATED'},'Socket connection rejected');const out=new Error('Socket authentication failed.');out.data={code:e.code||'UNAUTHENTICATED'};next(out)}});
 io.on('connection',s=>{
  s.join('user:'+s.data.user.id);s.data.rooms=new Set();s.data.operations=Promise.resolve();let start=Date.now(),count=0;
  const handle=(name,schema,fn)=>s.on(name,(payload,ack)=>{
   if(typeof ack!=='function')return;
   if(Date.now()-start>60000){start=Date.now();count=0}if(++count>120){ack({ok:false,error:{code:'RATE_LIMITED',message:'Too many real-time requests.'}});return}
   s.data.operations=s.data.operations.then(async()=>{try{const input=schema.parse(payload);await valid(s);if(!s.connected)return;ack({ok:true,data:await fn(input)})}catch(e){ack({ok:false,error:error(e)});if(['SESSION_EXPIRED','UNAUTHENTICATED'].includes(e.code)){s.emit('auth:expired');s.disconnect(true)}}});
  });
  handle('monitoring:hello',z.object({}).strict(),async()=>({protocolVersion:1,activityFields:['tabActive','windowFocused','windowMinimized'],eventTypes:monitoringEventTypes}));
  handle('session:subscribe',subscribe,async({examId})=>{
   if(s.data.user.role!=='Teacher')fail(403,'FORBIDDEN','Teacher subscription required.');await workspace.ownedExam(s.data.user,examId);if(s.data.rooms.size>=100&&!s.data.rooms.has(examId))fail(429,'ROOM_LIMIT','Too many subscriptions.');s.join('exam:'+examId);s.data.rooms.add(examId);
   return {examId,summary:await workspace.summary(s.data.user,examId),students:await workspace.studentActivity(s.data.user,examId,{page:1,limit:100}),serverAt:new Date().toISOString()};
  });
  handle('session:unsubscribe',subscribe,async({examId})=>{s.leave('exam:'+examId);s.data.rooms.delete(examId);return {examId}});
  handle('attempt:connect',attempt,async({attemptId,activity})=>{
   const a=await activeAttempt(s,attemptId);if(s.data.attempt?.id!==a.id)await release(s);
   await db.execute('INSERT INTO monitoring_connections(connection_id,instance_id,attempt_id,tab_active,window_focused,window_minimized,activity_observed_at) VALUES(?,?,?,?,?,?,IF(?,UTC_TIMESTAMP(3),NULL)) ON DUPLICATE KEY UPDATE last_heartbeat_at=UTC_TIMESTAMP(3),disconnected_at=NULL,tab_active=VALUES(tab_active),window_focused=VALUES(window_focused),window_minimized=VALUES(window_minimized),activity_observed_at=VALUES(activity_observed_at)',[s.id,instance,a.id,activity?.tabActive??null,activity?.windowFocused??null,activity?.windowMinimized??null,!!activity]);s.data.attempt=a;await announce(a);return {attemptId:a.id,heartbeatIntervalMs:interval,heartbeatTimeoutMs:timeout};
  });
  handle('attempt:disconnect',z.object({}).strict(),async()=>{await release(s);return {disconnected:true}});
  handle('heartbeat',attempt,async({attemptId,activity})=>{
   const a=await activeAttempt(s,attemptId);if(s.data.attempt?.id!==a.id)fail(409,'ATTEMPT_NOT_CONNECTED','Connect the attempt first.');
   const evidence=activity?JSON.stringify(activity):null,changed=s.data.activityEvidence!==evidence;s.data.activityEvidence=evidence;
   await db.execute('UPDATE monitoring_connections SET last_heartbeat_at=UTC_TIMESTAMP(3),disconnected_at=NULL,tab_active=?,window_focused=?,window_minimized=?,activity_observed_at=IF(?,UTC_TIMESTAMP(3),NULL) WHERE connection_id=? AND instance_id=? AND attempt_id=?',[activity?.tabActive??null,activity?.windowFocused??null,activity?.windowMinimized??null,!!activity,s.id,instance,a.id]);if(s.data.timedOut||changed||!s.data.activityAnnouncedAt||Date.now()-s.data.activityAnnouncedAt>=interval){s.data.timedOut=false;s.data.activityAnnouncedAt=Date.now();await announce(a)}return {attemptId,serverAt:new Date().toISOString()};
  });
  s.on('disconnect',()=>run(s.data.operations.then(()=>release(s))));
 });
 async function broadcast(kind,payload){
  if(kind==='submission.declared'){for(const uid of new Set([payload.teacherId,payload.studentId]))for(const socket of await io.in('user:'+uid).fetchSockets()){try{const user=await valid(socket);await workspace.ownedExam(user,payload.examId);socket.emit(kind,{examId:payload.examId,attemptId:payload.attemptId})}catch{socket.disconnect(true)}}return}
  if(['google.connection','google.submissions','google.identity'].includes(kind)){const uid=payload.teacherId||payload.studentId;for(const s of await io.in('user:'+uid).fetchSockets()){try{const user=await valid(s);if(user.id===uid)s.emit(kind,{examId:payload.examId||null})}catch{s.disconnect(true)}}return}
  if(kind==='workspace.changed'){
   // Tell affected students to refresh. Keep exam details and other students' data private.

   const recipients=new Set([payload.teacherId,...(await db.execute('SELECT a.student_id FROM examination_assignments a JOIN examinations e ON e.id=a.exam_id WHERE e.teacher_id=? UNION SELECT n.student_id FROM class_enrollments n JOIN classes c ON c.id=n.class_id WHERE c.teacher_id=?',[payload.teacherId,payload.teacherId])).map(r=>r.student_id)]);
   for(const uid of recipients)for(const s of await io.in('user:'+uid).fetchSockets()){try{await valid(s);s.emit(kind,{})}catch{s.disconnect(true)}}return;
  }
  if(kind==='monitoring.events'){
   // Recheck access before sending in case it changed during the connection.

   for(const s of await io.in('exam:'+payload.examId).fetchSockets()){
    try{const u=await valid(s);await workspace.ownedExam(u,payload.examId);s.emit('monitoring:event',payload)}catch{s.leave('exam:'+payload.examId);s.data.rooms.delete(payload.examId)}
   }return;
  }
  const examId=payload.examId;if(!examId)return;
  const [e]=await db.execute('SELECT teacher_id FROM examinations WHERE id=?',[examId]);if(!e)return;
  if(kind==='attempt.changed'){for(const s of await io.in('user:'+e.teacher_id).fetchSockets()){try{await valid(s);await workspace.ownedExam(s.data.user,examId);s.emit(kind,payload)}catch{s.disconnect(true)}}return}
  const ids=[e.teacher_id,...(await db.execute("SELECT student_id FROM examination_assignments WHERE exam_id=? AND status='Assigned'",[examId])).map(r=>r.student_id)];
  for(const uid of new Set(ids))for(const s of await io.in('user:'+uid).fetchSockets()){
   try{await valid(s);await workspace.examDetails(s.data.user,examId);s.emit(kind,payload)}catch{s.disconnect(true)}
  }
  if(kind==='monitoring.ended'){
   for(const s of io.sockets.sockets.values())if(s.data.attempt?.examId===examId)await release(s);
   io.in('exam:'+examId).socketsLeave('exam:'+examId);for(const s of io.sockets.sockets.values())s.data.rooms.delete(examId);
  }
 }
 const onChange=(kind,payload)=>run(broadcast(kind,payload));bus.on('change',onChange);
 const sweep=setInterval(async()=>{if(sweeping||closing)return;sweeping=true;sweepDone=new Promise(resolve=>finishSweep=resolve);try{
  for(const s of io.sockets.sockets.values()){
   try{await valid(s);for(const id of s.data.rooms)await workspace.ownedExam(s.data.user,id);if(s.data.attempt){const a=await activeAttempt(s,s.data.attempt.id);const [p]=await db.execute('SELECT last_heartbeat_at,disconnected_at FROM monitoring_connections WHERE connection_id=? AND attempt_id=?',[s.id,a.id]);if(p&&!p.disconnected_at&&Date.now()-Date.parse(utc(p.last_heartbeat_at))>timeout){s.data.timedOut=true;await db.execute('UPDATE monitoring_connections SET disconnected_at=UTC_TIMESTAMP(3) WHERE connection_id=? AND attempt_id=?',[s.id,a.id]);await announce(a);s.emit('heartbeat:expired',{attemptId:a.id});}}}
   catch(e){if(e.code==='MONITORING_ENDED'||e.status===404){await release(s);s.emit('session:reconcile')}else if(e.status===401){s.emit('auth:expired');s.disconnect(true)}else if(e.status===403)s.disconnect(true)}
  }
 }catch{logger.error({code:'REALTIME_CHECK_FAILED'},'Real-time status unavailable.')}finally{sweeping=false;finishSweep()}},config.presenceSweepMs||5000);sweep.unref();
 const close=async()=>{closing=true;clearInterval(sweep);for(const t of timers)clearTimeout(t);bus.off('change',onChange);await new Promise(resolve=>io.close(resolve));await sweepDone;await Promise.allSettled([...pending]);};
 return {io,close,instance};
}
