/* Keep both copies in sync. Reading status does not change or start an exam. */

(() => {
  'use strict';
  const validTime=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
  const list=value=>Array.isArray(value)?value:[];
  const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
  const normalize=value=>String(value||'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
  const interruptionTypes=Object.freeze(['Monitoring interruption','Connection interrupted']);
  const windowChangeTypes=Object.freeze(['Window resize','Window maximized','Window restored','Window minimized']);
  const participationTypes=new Set([...windowChangeTypes,'Joined','Tab switch','Focus loss','Fullscreen exit',...interruptionTypes,'Connection restored','Form launched','Examination tab navigation','Submission reported','Timer expired']);
  const observed=r=>r?.source==='student-extension'&&r.observed===true&&r.simulated!==true;
  function sourceOf(record,session){
    if(record?.simulated===true||['student-simulation','teacher-simulation'].includes(record?.source))return 'simulated';
    if(observed(record))return 'observed';
    if(record?.authorized===true&&['google-forms','google-sheets'].includes(record.source))return 'verified';
    if(record?.selfReported===true||record?.source==='self-report')return 'self-reported';
    return session?.source==='teacher-simulation'?'simulated':'unverified';
  }
  function sourceLabel(record,session){
    const labels={simulated:'Simulated',observed:'Observed',verified:'Verified','self-reported':'Self-reported',unverified:'Unverified source'};
    const source=sourceOf(record,session);
    return labels[source]+((record?.selfReported===true||record?.type==='Submission reported')&&source!=='self-reported'?' / Self-reported':'');
  }
  const sourceCounts=sources=>{
    const counts={observed:0,verified:0,simulated:0,'self-reported':0,unverified:0};
    for(const source of sources)counts[source]++;
    return Object.entries(counts).filter(([,n])=>n).map(([source,n])=>new Intl.NumberFormat('en-US').format(n)+' '+source).join(' / ');
  };
  const isExamActive=e=>['active','in progress'].includes(normalize(e?.status));
  const explicitSession=s=>s?.schemaVersion===1&&s.source==='teacher-simulation'&&s.explicitlyStarted===true&&
    typeof s.sessionId==='string'&&!!s.sessionId&&typeof s.examId==='string'&&!!s.examId&&validTime(s.startedAt)&&
    Array.isArray(s.baselineEventIds)&&object(s.participants);
  function activeSessions(data){
    if(data?.authority==='backend')return list(data.monitoringSessions).filter(s=>s.source==='backend'&&s.status==='Active'&&!s.endedAt); 
    const latest=new Map();
    for(const session of list(data?.monitoringSessions)){
      if(session?.status!=='Active'||session.endedAt||!explicitSession(session)||!['active','in progress','scheduled'].includes(normalize(list(data.exams).find(e=>e.id===session.examId)?.status)))continue;
      const previous=latest.get(session.examId);
      if(!previous||Date.parse(session.startedAt)>=Date.parse(previous.startedAt))latest.set(session.examId,session);
    }
    return [...latest.values()];
  }
  function connectionLabel(record){
    if(!observed(record))return 'Unknown';
    if(['Online','Connected'].includes(record.connectionStatus))return 'Connected';
    if(['Offline','Disconnected'].includes(record.connectionStatus))return 'Disconnected';
    return typeof record.connected==='boolean'?(record.connected?'Connected':'Disconnected'):'Unknown';
  }
  function examinationStatus(data,e){
    if(!e)return 'Unknown';
    if(data?.authority==='backend')return ['Scheduled','In Progress','Completed','Cancelled'].includes(e.status)?e.status:'Unknown';
    const status=normalize(e.status);
    // Keep the original Draft or Cancelled status.
    if(['completed','cancelled','draft'].includes(status))return {completed:'Completed',cancelled:'Cancelled',draft:'Draft'}[status];
    if(activeSessions(data).some(s=>s.examId===e.id))return 'In Progress';
    return status==='scheduled'||isExamActive(e)?'Scheduled':'Unknown';
  }
  function sessionsFor(data,e){return list(data?.monitoringSessions).filter(s=>s?.examId===e?.id)}
  function sessionFor(data,e,options={}){
    if(options.sessionId)return sessionsFor(data,e).find(s=>s.sessionId===options.sessionId)||null;
    if(options.view!=='history')return activeSessions(data).find(s=>s.examId===e?.id)||null;
    return sessionsFor(data,e).filter(s=>validTime(s.startedAt)).slice().sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt))[0]||null;
  }
  function records(data,e,options={}){
    if(options.dataAvailable===false||!Array.isArray(data?.events))return null;
    return data.events.filter(v=>v&&v.examId===e?.id&&(!options.studentId||v.studentId===options.studentId)&&
      (!options.sessionId||v.sessionId===options.sessionId)&&(!options.types||options.types.includes(v.type))&&
      (options.mode!=='observed'||observed(v))&&(!options.after||validTime(v.at)&&Date.parse(v.at)>=Date.parse(options.after)));
  }
  function activityRecords(data,events){
    if(events===null)return null;
    const seen=new Set();return events.filter(event=>{
      if(event.counted===false||!['Tab switch','Focus loss',...windowChangeTypes,'Examination tab closure','Examination tab closed','Examination tab navigation',...interruptionTypes].includes(event.type))return false;
      if(event.type==='Examination tab navigation'&&event.phase==='initialization')return false;
      if(!event.id)return true;
      if(seen.has(event.id))return false;seen.add(event.id);return true;
    });
  }
  function eventCount(data,e,options={}){
    const raw=activityRecords(data,records(data,e,{...options,types:undefined}));if(raw===null)return null;
    if(options.types&&raw.some(v=>typeof v.type!=='string'||!v.type.trim()))return null;
    const events=options.types?raw.filter(v=>options.types.includes(v.type)):raw;
    // Zero saved events does not mean the student was inactive. Missing history returns null.

    if(data?.authority==='backend'||options.mode!=='observed'||events.length||options.notJoined)return events.length;
    const s=sessionFor(data,e,options);
    return s?.observationSource==='student-extension'&&s.eventLogAvailable===true?0:null;
  }
  const roster=(data,e)=>data?.authority==='backend'?e?.assignedStudents:list(data?.classes).find(c=>c.id===e?.classId)?.students;
  const assignedCount=(data,e)=>Array.isArray(roster(data,e))?roster(data,e).length:null;
  function studentIds(data,e){
    const ids=new Set(list(roster(data,e)).map(s=>s.id));
    for(const sid of Object.keys(data?.participants?.[e?.id]||{}))ids.add(sid);
    for(const s of sessionsFor(data,e))for(const sid of Object.keys(s.participants||{}))ids.add(sid);
    for(const v of records(data,e)||[])if(v.studentId)ids.add(v.studentId);
    return [...ids];
  }
  const joinedRecord=r=>object(r)&&(r.joined===true||r.everJoined===true||validTime(r.joinedAt)||validTime(r.started));
  function studentState(data,e,sid,options={}){
    if(data?.authority==='backend'){
      const r=options.dataAvailable===false?null:list(data.studentStates?.[e?.id]).find(v=>v.studentId===sid),session=sessionFor(data,e,options);
      return {studentId:sid,participation:r?.participationStatus||'Unknown',connection:r?.connectionStatus||'Unknown',activity:r?.activityStatus||'Unknown',notJoined:r?.participationStatus==='Not Joined',lastActivity:r?.lastActivity||null,totalEvents:r?.totalEvents??null,source:r?.attemptId?'observed':'unverified',sourceLabel:r?.attemptId?'Server participation record':'Server assignment record',selfReported:r?.attemptStatus==='Completed',eventSources:'Client-reported browser observations',simulationConnection:null,record:r||null,session};
    }

    if(typeof sid!=='string'||!sid)return {studentId:sid,participation:'Unknown',connection:'Unknown',activity:'Unknown',notJoined:false,lastActivity:null,totalEvents:null,source:'unverified',sourceLabel:'Unverified source',selfReported:false,eventSources:'',simulationConnection:null,record:null,session:null};
    const history=options.view==='history',session=sessionFor(data,e,options);
    const available=options.dataAvailable!==false&&(history||!!session)&&(!options.sessionId||!!session);
    const allSessions=sessionsFor(data,e),allEvents=records(data,e,{studentId:sid,dataAvailable:available});
    const eventOptions={studentId:sid,dataAvailable:available,...(options.sessionId||session?.sessionId?{sessionId:options.sessionId||session.sessionId}:{}),...(history?{}:{after:session?.startedAt})};
    const events=records(data,e,eventOptions);
    const selected=[];
    if(object(session?.participants?.[sid]))selected.push(session.participants[sid]);
    const legacy=data?.participants?.[e?.id]?.[sid];
    if(history&&object(legacy)&&(!session&&!options.sessionId||session&&legacy.sessionId===session.sessionId))selected.push(legacy);
    const record=selected.slice().sort((a,b)=>recordTime(b)-recordTime(a))[0]||null;
    const p=available&&record&&observed(record)&&(!session||record.sessionId===session.sessionId&&validTime(record.observedAt)&&Date.parse(record.observedAt)>=Date.parse(session.startedAt))?record:null;
    const snapshot=session?.participationSnapshot;
    const complete=available&&observed(snapshot)&&snapshot.complete===true&&snapshot.sessionId===session?.sessionId&&
      (!snapshot.examId||snapshot.examId===e?.id)&&validTime(snapshot.observedAt)&&Date.parse(snapshot.observedAt)>=Date.parse(session.startedAt)&&
      Array.isArray(snapshot.joinedStudentIds)&&snapshot.joinedStudentIds.every(id=>typeof id==='string'&&id.trim());
    const evidenceSessions=history&&options.sessionId?(session?[session]:[]):allSessions;
    const evidenceEvents=history&&options.sessionId?events:allEvents;
    const legacyEvidence=history&&options.sessionId&&legacy?.sessionId!==options.sessionId?null:legacy;
    const prior=joinedRecord(legacyEvidence)||evidenceSessions.some(s=>joinedRecord(s.participants?.[sid]))||
      list(evidenceEvents).some(v=>participationTypes.has(v.type)&&validTime(v.at))||complete&&snapshot.joinedStudentIds.includes(sid);
    const reported=p?.connectionStatus;
    let connection=connectionLabel(p);
    const joined=prior||joinedRecord(record)||connection==='Connected'||reported==='Disconnected';
    const negative=p&&(p.everJoined===false||p.joined===false||p.participationStatus==='Not Joined');
    const conflict=p&&(p.everJoined===false||p.participationStatus==='Not Joined')&&joined;
    const notJoined=available&&list(roster(data,e)).some(s=>s.id===sid)&&!joined&&(negative||complete&&!snapshot.joinedStudentIds.includes(sid));
    if(conflict||connection==='Disconnected'&&!joined)connection='Unknown';
    if(notJoined)connection='Not Joined';
    const completionEvents=list(events).filter(v=>v.type==='Submission reported'&&validTime(v.at));
    const completed=selected.some(r=>r.completedSuccessfully===true&&validTime(r.completedAt||r.completed)||r.participationStatus==='Completed'&&validTime(r.completedAt||r.completed)&&r.completedSuccessfully!==false)||completionEvents.length>0;
    const ended=!!session?.endedAt||normalize(session?.status)==='ended'||validTime(record?.endedAt)||validTime(record?.completedAt)||validTime(record?.completed)||['Completed','Cancelled'].includes(examinationStatus(data,e));
    let participation=notJoined?'Not Joined':completed?'Completed':joined?'Joined':'Unknown';
    let activity=notJoined?'Not Started':joined&&(ended||completed)||connection==='Disconnected'?'Not Monitoring':'Unknown';
    const latest=[...list(events).filter(v=>validTime(v.at)).map(v=>({at:v.at,record:v})),
      ...(record?[record.lastActivityAt,record.joinedAt||record.started].filter(validTime).map(at=>({at,record})):[])].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    const signalTimes=[...list(events).filter(observed).map(v=>v.at),...(p?[p.lastActivityAt,p.joinedAt||p.started]:[])].filter(validTime).sort((a,b)=>Date.parse(b)-Date.parse(a));
    if(available&&!ended&&!completed&&connection==='Connected'){
      if(['Active','Inactive'].includes(p?.activityStatus))activity=p.activityStatus;
      else{
        const threshold=session?.inactivityThresholdMs??data?.settings?.inactivityThresholdMs;
        if(Number.isFinite(threshold)&&threshold>0&&signalTimes[0])activity=(options.now??Date.now())-Date.parse(signalTimes[0])>=threshold?'Inactive':'Active';
      }
    }
    if(!available){connection='Unknown';activity='Unknown';participation='Unknown'}
    const count=eventCount(data,e,{...eventOptions,notJoined:!!notJoined});
    const completion=completionEvents.at(-1);
    const ranks={observed:4,verified:3,simulated:2,'self-reported':1,unverified:0};
    const positive=[record,legacyEvidence,...evidenceSessions.map(s=>s.participants?.[sid])].filter(joinedRecord);
    const evidence=completion||[...positive,...list(evidenceEvents).filter(v=>participationTypes.has(v.type)&&validTime(v.at))].sort((a,b)=>ranks[sourceOf(b)]-ranks[sourceOf(a)])[0]||record||snapshot;
    const evidenceSession=evidence?.sessionId?allSessions.find(s=>s.sessionId===evidence.sessionId):session?.participants?.[sid]===evidence?session:null;
    const source=sourceOf(evidence,evidenceSession);
    return {studentId:sid,participation,connection,activity,notJoined:!!notJoined,lastActivity:notJoined?null:available?latest[0]?.at||null:null,lastActivitySource:sourceOf(latest[0]?.record,session),lastActivitySourceLabel:sourceLabel(latest[0]?.record,session),
      totalEvents:notJoined?0:count,source,sourceLabel:sourceLabel(evidence,evidenceSession),
      selfReported:!!completion||record?.selfReported===true,eventSources:sourceCounts(list(events).map(v=>sourceOf(v,session))),
      simulationConnection:source==='simulated'&&typeof record?.connected==='boolean'?(record.connected?'Connected':'Disconnected'):null,record,session};
  }
  function recordTime(r){return Math.max(...[r?.observedAt,r?.completedAt,r?.completed,r?.lastActivityAt,r?.joinedAt,r?.started].filter(validTime).map(Date.parse),0)}
  function metrics(data,e,options={}){
    const states=studentIds(data,e).map(sid=>studentState(data,e,sid,options));
    const connected=states.filter(s=>s.connection==='Connected').length;
    const connectionKnown=states.every(s=>s.connection!=='Unknown');
    const session=sessionFor(data,e,options),eventOptions={dataAvailable:options.dataAvailable!==false&&(options.view!=='live'||!!session),...(data?.authority!=='backend'&&options.view==='live'&&session?{sessionId:session.sessionId}:{} )};
    const events=activityRecords(data,records(data,e,eventOptions)),interruptions=events?.filter(v=>interruptionTypes.includes(v.type));
    return {assigned:assignedCount(data,e),connected:options.dataAvailable===false?null:connected||connectionKnown&&assignedCount(data,e)!==null&&Array.isArray(data?.monitoringSessions)?connected:null,
      events:events===null?null:events.length,interruptions:events===null||events.some(v=>typeof v.type!=='string'||!v.type.trim())?null:interruptions.length,
      eventSources:sourceCounts(list(events).map(v=>sourceOf(v,session))),interruptionSources:sourceCounts(list(interruptions).map(v=>sourceOf(v,session))),states};
  }
  function monitoredStudents(data,examinations=list(data?.exams)){
    const ids=new Set(examinations.map(e=>e.id)),students=new Map(),rank={unverified:0,'self-reported':1,simulated:2,verified:3,observed:4};
    let reliable=Array.isArray(data?.monitoringSessions)&&object(data?.participants);
    const uncertain=new Set();
    const remember=(sid,p,s,timeOverride)=>{
      if(p?.everJoined===false&&!joinedRecord(p)||p?.participationStatus==='Not Joined'){if(!observed(p)&&!students.has(sid))uncertain.add(sid);return}
      const time=timeOverride||p?.started||p?.joinedAt||(p?.joined===true?p?.observedAt:null);
      if(!sid||!object(p)||!validTime(time)||s&&(!validTime(s.startedAt)||Date.parse(time)<Date.parse(s.startedAt)||p.sessionId&&p.sessionId!==s.sessionId)){
        if(!sid)reliable=false;else if(!students.has(sid))uncertain.add(sid);return;
      }
      const source=sourceOf(p,s),previous=students.get(sid);if(previous===undefined||rank[source]>rank[previous])students.set(sid,source);uncertain.delete(sid);
    };
    const sessions=list(data?.monitoringSessions).filter(s=>s&&ids.has(s.examId)),byId=new Map(sessions.map(s=>[s.sessionId,s]));
    for(const s of sessions){
      if(s.status==='Not Started'||!s.startedAt)continue;
      if(!s.sessionId||!validTime(s.startedAt)||!object(s.participants)){reliable=false;continue}
      for(const [sid,p] of Object.entries(s.participants))remember(sid,p,s);
    }
    for(const e of examinations){
      const legacy=data?.participants?.[e.id];if(!legacy)continue;
      if(!object(legacy)){reliable=false;continue}
      for(const [sid,p] of Object.entries(legacy)){
        const s=p?.sessionId?byId.get(p.sessionId):null;
        if(p?.sessionId&&(!s||s.examId!==e.id||s.status==='Not Started')){if(!students.has(sid))uncertain.add(sid);continue}
        remember(sid,p,s);
      }
    }
    for(const event of list(data?.events)){
      const session=byId.get(event?.sessionId);
      if(event&&ids.has(event.examId)&&session?.examId===event.examId&&session.status!=='Not Started'&&participationTypes.has(event.type)&&validTime(event.at))remember(event.studentId,event,session,event.at);
    }
    return {count:reliable&&!uncertain.size?students.size:null,sources:sourceCounts(students.values())};
  }
  function overallMetrics(data){
    if(data?.authority==='backend'&&data.reportOverview){const r=data.reportOverview;return {completed:r.completedExams,monitored:{count:r.studentsMonitored,sources:'Server participation records'},events:r.recordedEvents,interruptions:r.monitoringInterruptions,eventSources:'Client-reported browser observations',interruptionSources:'Client-reported browser observations'};}

    const examinations=list(data?.exams),ids=new Set(examinations.map(e=>e.id)),events=Array.isArray(data?.events)?data.events.filter(v=>v&&ids.has(v.examId)):null;
    const interruptions=events?.filter(v=>interruptionTypes.includes(v.type)),sessions=new Map(list(data?.monitoringSessions).map(s=>[s.sessionId,s]));
    const sources=rows=>sourceCounts(list(rows).map(v=>{const s=sessions.get(v.sessionId);return sourceOf(v,s?.examId===v.examId?s:null)}));
    return {completed:Array.isArray(data?.exams)?examinations.filter(e=>examinationStatus(data,e)==='Completed').length:null,monitored:monitoredStudents(data,examinations),
      events:events===null?null:events.length,interruptions:events===null||events.some(v=>typeof v.type!=='string'||!v.type.trim())?null:interruptions.length,
      eventSources:sources(events),interruptionSources:sources(interruptions)};
  }
  function submissionSummary(e){
    const s=e?.submissionSummary;
    if(s?.source==='STUDENT_SELF_REPORTED'&&s.backendRecorded===true&&s.available===true&&(!s.examId||s.examId===e.id)&&Number.isInteger(s.submittedCount)&&s.submittedCount>=0)return {submitted:s.submittedCount,expected:s.expectedCount,selfReported:true,notDeclared:s.notDeclaredCount};
    if(!s||s.authorized!==true||s.simulated===true||!['google-forms','google-sheets'].includes(s.source)||!validTime(s.retrievedAt)||s.examId&&s.examId!==e.id||!Number.isInteger(s.submittedCount)||s.submittedCount<0)return null;
    return {submitted:s.submittedCount,expected:Number.isInteger(s.expectedCount)&&s.expectedCount>=s.submittedCount?s.expectedCount:null};
  }
  function submissionStatus(data,e,sid,options={}){
    const s=e?.submissionSummary;
    if(s?.source==='STUDENT_SELF_REPORTED'&&s.backendRecorded===true&&(!s.examId||s.examId===e.id)){const declaration=list(s.studentSubmissions).find(v=>v.studentId===sid&&v.source==='STUDENT_SELF_REPORTED'&&validTime(v.declaredAt));return declaration?'Submitted (Self-Reported)':'Not Declared';}
    if(s?.authorized===true&&s.simulated!==true&&['google-forms','google-sheets'].includes(s.source)&&validTime(s.retrievedAt)&&(!s.examId||s.examId===e.id)){
      const row=list(s.studentSubmissions).find(v=>v.studentId===sid&&(!options.sessionId||!v.sessionId||v.sessionId===options.sessionId));
      if(row?.status==='Submitted (verified)')return row.status;
      if(s.available===true&&!row)return 'Not yet verified';
      if(typeof row?.submitted==='boolean')return row.submitted?'Submitted (verified)':'Not submitted (verified)';
    }
    const reported=(records(data,e,{studentId:sid,sessionId:options.sessionId})||[]).filter(v=>v.type==='Submission reported'&&validTime(v.at)).slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
    if(reported)return sourceOf(reported)==='simulated'?'Self-reported (simulated; unverified)':'Self-reported (unverified)';
    return 'Unavailable';
  }
  const badgeClass=label=>normalize(label);
  window.EWatchStatus=Object.freeze({validTime,observed,sourceOf,sourceLabel,sourceCounts,isExamActive,explicitSession,activeSessions,examinationStatus,
    interruptionTypes,windowChangeTypes,connectionLabel,sessionFor,records,eventCount,assignedCount,studentIds,studentState,metrics,monitoredStudents,overallMetrics,submissionSummary,submissionStatus,badgeClass});
})();
