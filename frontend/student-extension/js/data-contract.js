/* Keep both copies in sync. Validation leaves IDs and saved data alone. */

(() => {
  'use strict';
  const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const text=(v,max=300)=>typeof v==='string'&&!!v.trim()&&v.length<=max;
  const optionalText=(v,max=300)=>v==null||typeof v==='string'&&v.length<=max;
  const id=v=>text(v,150);
  const timestamp=v=>{
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(v)||!Number.isFinite(Date.parse(v)))return false;
    const [y,m,d]=v.slice(0,10).split('-').map(Number),day=new Date(Date.UTC(y,m-1,d));
    return day.getUTCFullYear()===y&&day.getUTCMonth()===m-1&&day.getUTCDate()===d;
  };
  const formURL=value=>{
    try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
      if(u.hostname==='forms.gle'&&/^\/[A-Za-z0-9_-]+\/?$/.test(u.pathname))return u.href;
      return u.hostname==='docs.google.com'&&/^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform\/?$/.test(u.pathname)?u.href:null;
    }catch{return null;}
  };
  const identityKey=s=>text(s?.number,150)&&text(s?.email,150)?JSON.stringify([s.number.trim().toLowerCase(),s.email.trim().toLowerCase()]):null;
  const teacherKey=(teacher,fallback)=>text(teacher?.id,150)?'id:'+teacher.id: text(teacher?.email)?'email:'+teacher.email.trim().toLowerCase():text(teacher?.name)?'legacy-name:'+teacher.name:fallback;
  const sessionOrigin=s=>s?.source==='teacher-simulation'?'demo':s?.source==='student-extension'&&s?.coordination==='local-prototype'?'local':s?.source==='backend'&&s?.authorized===true?'backend':'legacy-unverified';
  function validateWorkspace(data,{allowLegacyFormLinks=false}={}){
    const reject=message=>{throw Error('Workspace import rejected: '+message)};
    if(!object(data)||data.version!==1||!Array.isArray(data.classes)||!Array.isArray(data.exams)||!Array.isArray(data.events))reject('expected version 1 classes, examinations and events.');
    if(data.teacher!=null&&(!object(data.teacher)||!optionalText(data.teacher.id,150)||!optionalText(data.teacher.name)||!optionalText(data.teacher.email)))reject('teacher fields must be text.');
    const classes=new Map(),students=new Map(),identities=new Map();
    for(const c of data.classes){
      if(!object(c)||!id(c.id)||!text(c.name)||!text(c.section,150)||!Array.isArray(c.students)||c.archived!=null&&typeof c.archived!=='boolean')reject('each class needs a text ID, name, section and student roster.');
      if(classes.has(c.id))reject('duplicate class ID '+c.id+'.');classes.set(c.id,c);
      const roster=new Set(),rosterIdentities=new Set();
      for(const s of c.students){
        if(!object(s)||!id(s.id)||!text(s.name)||!text(s.number,150)||!text(s.email,150)||!/^\S+@\S+\.\S+$/.test(s.email)||!optionalText(s.section,150))reject('student identity fields are incomplete or invalid.');
        const identity=identityKey(s);
        if(roster.has(s.id)||rosterIdentities.has(identity))reject('duplicate student in class '+c.id+'.');
        if(students.has(s.id)&&students.get(s.id)!==identity||identities.has(identity)&&identities.get(identity)!==s.id)reject('conflicting student identifiers across classes.');
        roster.add(s.id);rosterIdentities.add(identity);students.set(s.id,identity);identities.set(identity,s.id);
      }
    }
    const exams=new Map(),codes=new Set();
    for(const e of data.exams){
      if(!object(e)||!id(e.id)||!text(e.title)||!id(e.classId)||!text(e.code,24)||!/^[A-Za-z0-9-]{4,24}$/.test(e.code))reject('examination identifiers, title or code are invalid.');
      if(exams.has(e.id)||codes.has(e.code.toUpperCase()))reject('duplicate examination ID or code.');
      if(!classes.has(e.classId))reject('examination '+e.id+' references a missing class.');
      if(!['Draft','Scheduled','Active','In Progress','Completed','Cancelled'].includes(e.status))reject('unsupported examination status.');
      if(!timestamp(e.schedule)||!Number.isInteger(e.duration)||e.duration<1||e.duration>480)reject('each examination needs a valid schedule and duration of 1?480 minutes.');
      const legacyLink=allowLegacyFormLinks&&['https://docs.google.com/forms/',''].includes(e.url);
      if(!formURL(e.url)&&!legacyLink)reject('examination '+e.id+' needs a specific Google Form viewform or forms.gle link.');
      for(const field of ['completedAt','endedAt'])if(e[field]!=null&&!timestamp(e[field]))reject('invalid examination '+field+'.');
      exams.set(e.id,e);codes.add(e.code.toUpperCase());
    }
    const eventIds=new Set(),eventSessions=[];
    for(const e of data.events){
      if(!object(e)||!id(e.examId)||!exams.has(e.examId)||!id(e.studentId)||!text(e.type)||!timestamp(e.at)||e.id!=null&&!id(e.id))reject('monitoring events need an examination, student, type and valid timestamp.');
      if(e.id!=null){if(eventIds.has(e.id))reject('duplicate monitoring event ID.');eventIds.add(e.id);}
      if(e.sessionId!=null){if(!id(e.sessionId))reject('invalid event session ID.');eventSessions.push(e.sessionId);}
      for(const field of ['source','description','message','detail'])if(!optionalText(e[field],10000))reject('event '+field+' must be text.');
      for(const field of ['observed','simulated','selfReported','authorized'])if(e[field]!=null&&typeof e[field]!=='boolean')reject('event '+field+' must be boolean.');
      // Keep events after a student leaves the class.
    }
    const validateParticipants=(ps,examId)=>{
      if(!object(ps))reject('invalid participant collection.');
      for(const [sid,p] of Object.entries(ps)){
        if(!id(sid)||!object(p))reject('invalid participant record.');
        for(const field of ['connected','submitted','joined'])if(p[field]!=null&&typeof p[field]!=='boolean')reject('participant '+field+' must be boolean.');
        for(const field of ['started','joinedAt','observedAt','endedAt','completedAt'])if(p[field]!=null&&!timestamp(p[field]))reject('invalid participant '+field+'.');
      }
    };
    if(data.participants!=null){if(!object(data.participants))reject('invalid examination participants.');for(const [eid,ps]of Object.entries(data.participants)){if(!exams.has(eid))reject('participants reference a missing examination.');validateParticipants(ps,eid);}}
    const sessionIds=new Set();
    if(data.monitoringSessions!=null){
      if(!Array.isArray(data.monitoringSessions))reject('monitoringSessions must be an array.');const ids=sessionIds;
      for(const s of data.monitoringSessions){
        if(!object(s)||!id(s.examId)||!exams.has(s.examId)||!id(s.sessionId)||ids.has(s.sessionId)||!['Not Started','Active','Ended','Completed','Interrupted'].includes(s.status))reject('invalid or duplicate monitoring session.');
        ids.add(s.sessionId);for(const field of ['startedAt','endedAt'])if(s[field]!=null&&!timestamp(s[field]))reject('invalid monitoring '+field+'.');
        if(s.status==='Active'&&!timestamp(s.startedAt))reject('an active monitoring session needs its start time.');
        if(s.participants!=null)validateParticipants(s.participants,s.examId);
        if(s.baselineEventIds!=null&&(!Array.isArray(s.baselineEventIds)||s.baselineEventIds.some(v=>!id(v))))reject('invalid monitoring baseline.');
      }
    }
    if(eventSessions.some(id=>!sessionIds.has(id)))reject('an event references a missing monitoring session.');
    return data;
  }
  globalThis.EWatchContract=Object.freeze({version:1,id,timestamp,formURL,identityKey,teacherKey,sessionOrigin,validateWorkspace,examinationStatuses:Object.freeze(['Scheduled','In Progress','Completed','Draft','Cancelled']),submissionStates:Object.freeze(['Unavailable','Verified','Self-reported'])});
})();
