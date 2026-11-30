/* Shared Teacher workspace and browser storage helpers. */
(() => {
  'use strict';
  const localDate = d => new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=v=>v?new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—';
  const csv=rows=>rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^(?:[\s\uFEFF]*[=+@\-\uFF1D\uFF0B\uFF0D\uFF20]|[\t\r\n])/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const download=(name,content,type='text/csv;charset=utf-8')=>{const url=URL.createObjectURL(new Blob(['\ufeff',content],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)};
  const validUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'&&((u.hostname==='docs.google.com'&&u.pathname.startsWith('/forms/'))||u.hostname==='forms.gle')}catch{return false}};
  // Older exam records may point to the Forms homepage.
  const linkedFormUrl=value=>{
    if(!validUrl(value))return null;
    const url=new URL(value),parts=url.pathname.split('/').filter(Boolean);
    if(url.hostname==='forms.gle')return parts.length?url.href:null;
    if(parts[0]!=='forms')return null;
    let index=1;if(parts[index]==='u'&&/^\d+$/.test(parts[index+1]||''))index+=2;
    if(parts[index++]!=='d')return null;
    if(parts[index]==='e')index++;
    const formId=parts[index];
    return formId&&formId!=='create'&&/^[A-Za-z0-9_-]+$/.test(formId)&&parts[index+1]==='viewform'&&parts.length===index+2?url.href:null;
  };
  const paths={dashboard:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',classes:'<path d="M3 5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 10h18"/>',examinations:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v4H9zM9 12h6M9 16h6"/>',monitoring:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',reports:'<path d="M4 3v18h17M8 16v-4M13 16V7M18 16v-6"/>',integration:'<path d="m10 14 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(0 -1)"/>',profile:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',settings:'<path d="m9 3-1 3-3 1-2 3 2 3-1 3 3 3 3-1 3 2 3-2 3 1 2-3-1-3 1-3-3-2-1-3z"/><circle cx="12" cy="12" r="3"/>'};
  const icon=name=>UI.html("workspace-svg-template",[(paths[name]||paths.monitoring)]);
  document.addEventListener('click',event=>{if(event.target.closest('a.skip-link')){event.preventDefault();document.getElementById('main-content')?.focus()}});
  const services={
    examinationStatus(data,examination){return EWatchStatus.examinationStatus(data,examination)},
    examinationStartTime(examination){return Date.parse(examination?.schedule)},
    upcomingExaminations(data,now=Date.now()){
      const activeIds=new Set(this.activeMonitoringSessions(data).map(session=>session.examId));
      return data.exams.filter(e=>!data.classes.find(c=>c.id===e.classId)?.archived&&this.examinationStatus(data,e)==='Scheduled'&&!activeIds.has(e.id)&&this.examinationStartTime(e)>now)
        .sort((a,b)=>this.examinationStartTime(a)-this.examinationStartTime(b)||a.id.localeCompare(b.id));
    },
    recentCompletedExams(data){
      const time=e=>{const completed=Date.parse(e.completedAt);return Number.isFinite(completed)?completed:(Date.parse(e.schedule)||0)};
      return data.exams.filter(e=>this.examinationStatus(data,e)==='Completed').slice().sort((a,b)=>time(b)-time(a)).slice(0,3);
    },
    examinationSubmissionSummary(data,examination){return EWatchStatus.submissionSummary(examination)},
    workspace(){return structuredClone(TeacherBackend.snapshot)},
    activeMonitoringSessions(data){return EWatchStatus.activeSessions(data)},
    roster(data,e){return data.authority==='backend'?e?.assignedStudents||[]:data.classes.find(c=>c.id===e?.classId)?.students||[]},
    teacherName(t){return t.displayName?.trim()||[t.firstName,t.lastName].filter(Boolean).join(' ')},
  };
  window.WorkspaceHelpers={esc,date,csv,download,linkedFormUrl,localDate,icon,services};
})();
