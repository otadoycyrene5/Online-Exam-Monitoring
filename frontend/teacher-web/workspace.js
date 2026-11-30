(() => {
  'use strict';
  const D=window.WorkspaceHelpers, S=D.services, Z=window.EWatchStatus, E=D.esc, app=document.getElementById('app');
  let teacher,db,page,search='',filter='all',selectedExam='e1',toastTimer,dialogReturn;
  let pendingReport=null,notificationFilter='all',reminderTimer;
  let monitorQuery='',monitorFilter='all';
  let classDetailId='',classDetailTab='overview',classStudentSearch='';
  let examDetailId='',examDetailTab='overview',copiedExamCodeId=null,copyCodeTimer;
  let reportStudent='',reportEventType='all',reportDetailId='';
  let livePollTimer=null,livePollReading=false,livePollError=false;
  let profileEditing=false,profilePhotoDraft,profileFeedback='';
  const recordPages=new Map(),recordRenderers=new Map();let paginationRoute='';
  let statusAvailability={records:true,events:true,participants:true,sessions:true};
  function refreshStatusAvailability(){
    statusAvailability={records:!!TeacherBackend.snapshot,events:!livePollError,participants:true,sessions:true};
  }
  const statusData=()=>({...db,exams:statusAvailability.records?db.exams:null,classes:statusAvailability.records?db.classes:null,events:statusAvailability.events?db.events:null,participants:statusAvailability.participants?db.participants:null,monitoringSessions:statusAvailability.sessions?db.monitoringSessions:null});

  const labels={dashboard:'Dashboard',classes:'Classes','class-details':'Class Details',examinations:'Examinations','exam-details':'Examination Details','exam-history':'Monitoring History','exam-report':'Detailed Activity Report',monitoring:'Live Monitoring',reports:'Reports',profile:'Profile',notifications:'Notifications'};
  const buttonVariants={'report':'small','exam-edit':'secondary','exam-delete':'danger','end-monitoring':'danger','student-remove':'danger','close-dialog':'secondary'};
  const btn=(label,action,id='',cls='secondary',size='')=>UI.html("workspace-btn-template",[([Object.hasOwn(buttonVariants,action)?buttonVariants[action]:cls,size].filter(Boolean).join(' ')),(action),(E(id)),(label)]);
  const badge=(s,compact=false)=>UI.html("workspace-tag-template",[E(Z.badgeClass(s))+(compact?' tag-compact':''),E(s)]);
  const cls=id=>db.classes.find(c=>c.id===id);
  const exam=id=>db.exams.find(e=>e.id===id);
  const archivedClass=id=>!!cls(id)?.archived;
  function blockArchivedClass(id){
    const latest=S.workspace().classes.find(c=>c.id===id);
    if(!latest||latest.archived){toast(latest?'This class is archived and read-only. Restore it before making changes.':'This class no longer exists.');return true}
    return false;
  }
  const matchingClasses=()=>db.classes.filter(c=>c.archived===(filter==='archived')&&match(c.name+' '+c.section));
  const student=(e,sid)=>cls(e?.classId)?.students.find(s=>s.id===sid);
  const activeSessions=()=>S.activeMonitoringSessions(db);
  const activeSession=e=>activeSessions().find(session=>session.examId===e?.id);
  const empty=(message,action='')=>{
    const descriptions={
      'No matching examinations':'Try a different examination, class, code, or status.',
      'No matching examination reports':'Try a different search, subject, or class filter.',
      'No assigned students':'Students enrolled in this examination class will appear here.',
      'No students match these filters':'Try another student name or connection status.',
      'No activity recorded':'Recorded activity will appear here when available.',
      'No student records available':'Assigned students and recorded participants will appear here.'
    };
    const description=action&&!action.trim().startsWith('<')?action:descriptions[message]||(message.includes('archived classes')?'Archived classes will appear here.':message.includes('active classes')?'Create a class or try another search.':'No matching records are available.');
    return UI.html("workspace-empty-template",[message,action===description?'':action,E(description)]);
  };
  const toast=message=>{const el=document.getElementById('toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,4000)};
  const heading=(title,action='')=>UI.html('workspace-section-head-template',[E(title)])+(action?UI.html('workspace-page-actions-template',[action]):'');
  const metrics=(items,dashboard=false)=>UI.html("workspace-metric-grid-template",[(items.map(([n,l,i])=>UI.html("workspace-card-template",[(D.icon(({'▣':'classes','♙':'profile','▤':'examinations','◉':'monitoring','▥':'reports','✓':'reports'})[i])),(n),(l),dashboard?'':' statistics-card',dashboard?'':'title="'+E(l)+'"'])).join('')),dashboard?'':' statistics-grid']);
  const field=(name,label,value='',type='text',extra='')=>UI.html("workspace-field-template",[(name),(label),(name),(name),(type),(E(value)),(extra)]);
  const select=(name,label,options,current)=>UI.html("workspace-field-template-2",[(name),(label),(name),(name),(options.map(([v,l])=>UI.html("workspace-option-template",[(E(v)),(v===current?'selected':''),(E(l))])).join(''))]);
  const toolbar=(placeholder,options,action='')=>UI.html("workspace-toolbar-template",[(placeholder),(E(search)),(options.map(([v,l])=>UI.html("workspace-option-template-2",[(v),(filter===v?'selected':''),(l)])).join('')),(action?' classes-toolbar':''),action]);
  const match=text=>text.toLowerCase().includes(search.toLowerCase());
  const reportListKey='#reports::Completed examination reports';
  function rememberReportList(){
    if(!teacher)return;
    const state={search,filter,index:recordPages.get(reportListKey)?.index||0};
    try{sessionStorage.setItem('ewatch_report_view_v1_'+teacher.id,JSON.stringify(state))}catch{}
  }
  function restoreReportList(){
    let state;try{state=JSON.parse(sessionStorage.getItem('ewatch_report_view_v1_'+teacher.id)||'null')}catch{}
    if(!state||typeof state!=='object')return;
    for(const name of ['search','filter'])if(typeof state[name]!=='string')return;
    search=state.search;filter=state.filter;
    recordPages.set(reportListKey,{index:Number.isInteger(state.index)&&state.index>=0?state.index:0,signature:recordFilters()});
  }
  const recordKey=name=>[location.hash||'#dashboard',page==='monitoring'?selectedExam:'',name].join(':');
  const recordFilters=()=>JSON.stringify([search,filter,monitorQuery,monitorFilter,classStudentSearch]);
  function recordList(items,name,render,signature=recordFilters(),size=10,compact=false){
    const key=recordKey(name);let state=recordPages.get(key);
    if(!state||state.signature!==signature){state={index:0,signature};recordPages.set(key,state)}
    const draw=()=>{
      const records=typeof items==='function'?items():items;
      state.pages=Math.max(1,Math.ceil(records.length/size));state.index=Math.max(0,Math.min(state.index,state.pages-1));
      const controls=records.length>size?UI.html('workspace-record-pagination-template',[E(key),state.index?'':'disabled',state.index+1,state.pages,state.index<state.pages-1?'':'disabled',E(name),compact?' upcoming-pagination':'']):'';
      return render(records.slice(state.index*size,state.index*size+size))+controls;
    };
    recordRenderers.set(key,draw);
    return UI.html('workspace-record-list-template',[E(key),draw()]);
  }
  function refreshOpenRecordDialogs(){
    document.querySelectorAll('#workspace-dialog [data-record-list]').forEach(region=>{const draw=recordRenderers.get(region.dataset.recordList);if(draw)UI.update(region,draw())});
  }
  function pruneRecordPages(){
    const visible=new Set([...document.querySelectorAll('#'+page+'-page [data-record-list],#workspace-dialog [data-record-list]')].map(region=>region.dataset.recordList));
    for(const key of recordPages.keys())if(!visible.has(key)){recordPages.delete(key);recordRenderers.delete(key)}
  }
  function recordTableKind(headers){
    if(headers[0]==='Timestamp')return 'history';
    if(headers.includes('Submission Status'))return 'student-summary';
    if(headers.includes('Connection Status'))return 'monitoring';
    if(headers.includes('School Email'))return headers.length===3?'archived-roster':'roster';
    if(headers.includes('Class / Section'))return 'reports';
    if(headers.includes('Schedule'))return 'examinations';
    return 'standard';
  }
  const table=(headers,rows,name='table:'+headers.join('|'),signature=recordFilters())=>recordList(rows,name,visible=>UI.html('workspace-table-scroll-template',[
    headers.map(h=>UI.html('workspace-th-template',[h])).join(''),visible.join(''),recordTableKind(headers)
  ]),signature);
  const examRows=list=>list.map(e=>UI.html("workspace-text-btn-template",[(e.id),(E(e.title)),(E(cls(e.classId)?.section||'Archived class')),(E(e.code)),(D.date(e.schedule)),(e.duration),(badge(S.examinationStatus(db,e))),(btn('View Details','exam-details',e.id,'')),'<small>'+E((e.submissionSummary?.declaredCount??0)+' Submitted')+'</small>']));

  function dashboardExamRows(list){return list.map(e=>UI.html("workspace-text-btn-template-2",[(e.id),(E(e.title)),(E(cls(e.classId)?.section||'Class')),(E(cls(e.classId)?.name||'Archived class')),(D.date(e.schedule)),(e.duration),(badge(S.examinationStatus(db,e),true)),(btn('View Details','exam-details',e.id,'','small'))]))}
  function dashboard(){
    const active=db.classes.filter(c=>!c.archived),unique=new Set(active.flatMap(c=>c.students.map(s=>s.id)));
    const upcoming=S.upcomingExaminations(db);
    const sessions=activeSessions();
    const ongoing=sessions.map(session=>exam(session.examId)).filter(Boolean);
    const live=ongoing.find(e=>e.id===selectedExam)||ongoing[0];
    const recent=S.recentCompletedExams(db);
    const results=recent.length?UI.html('workspace-recent-results-list-template',[recent.map(e=>{
      const classroom=cls(e.classId);
      return UI.html('workspace-recent-result-template',[E(e.id),E(e.title),E(classroom?.section||classroom?.name||'Archived class')]);
    }).join('')]):UI.html('workspace-recent-results-empty-template');
    return heading(`Good day, ${teacher.displayName||teacher.firstName}!`)+
      metrics([[statusAvailability.records?active.length:'Unavailable','Total Classes','▣'],[statusAvailability.records?unique.size:'Unavailable','Total Students','♙'],[statusAvailability.records?db.exams.length:'Unavailable','Total Examinations','▤'],[statusAvailability.records?sessions.length:'Unavailable','Active Exams','◉']],true)+
      UI.html("workspace-dashboard-grid-template",[(upcoming.length),(upcoming.length?recordList(upcoming,'Upcoming examinations',visible=>UI.html('workspace-upcoming-table-template',[dashboardExamRows(visible).join(''),'']),'',1,true):UI.html('workspace-upcoming-empty-template')),(dashboardSnapshot(live)),(results),(live?UI.html('workspace-snapshot-action-template',[E(live.id)]):'')]);
  }
  function dashboardSnapshot(e){
    if(!activeSession(e))return UI.html('workspace-empty-template-2');
    const online=Z.metrics(statusData(),e,{view:'live',dataAvailable:statusAvailability.records}).connected;
    const classroom=cls(e.classId);
    return UI.html('workspace-snapshot-body-template',[
      E(e.title),E(classroom?.section||classroom?.name||'Class'),
      online===null?'Connection data unavailable':online+' of '+S.roster(db,e).length+' students connected',S.roster(db,e).length,badge('In Progress',true)
    ]);
  }
  function classes(){return heading('Classes')+toolbar('Search class or section…',[['all','Active classes'],['archived','Archived classes']],btn('＋ Create Class','class-new','',''))+UI.html("workspace-results-template",[(classResults())])}
  function classTerm(c){const term=c.academicTerm??c.term;return typeof term==='string'&&term.trim()?UI.html('workspace-class-term-template',[E(term.trim())]):''}
  function classResults(){const list=matchingClasses();return list.length?recordList(list,'Classes',visible=>UI.html('workspace-class-grid-template',[visible.map(c=>UI.html('workspace-card-template-2',[D.icon('classes'),c.archived?badge('Archived'):'',E(c.name),E(c.section),classTerm(c),c.students.length,btn('View Class','class-details',c.id,''),db.exams.filter(e=>e.classId===c.id).length])).join('')])):empty(filter==='archived'?'No archived classes match your search':'No active classes match your search',filter==='archived'?'':btn('Create class','class-new'))}

  function examinations(){return heading('Examinations')+toolbar('Search examination, class, or code…',[['all','All statuses'],...['Scheduled','Active','Completed'].map(s=>[s,s==='Active'?'In Progress':s])],btn('＋ Create Examination','exam-new','',''))+UI.html("workspace-card-template-3",[(examResults())])}

  function filteredExams(){
    return db.exams.filter(e=>{
      const students=page==='reports'?S.roster(db,e).map(s=>s.name+' '+s.number+' '+s.email).join(' '):'';
      return (filter==='all'||(filter==='Active'?S.examinationStatus(db,e)==='In Progress':S.examinationStatus(db,e)===filter))&&match(e.title+' '+e.code+' '+(cls(e.classId)?.name||'')+' '+(cls(e.classId)?.section||'')+' '+students);
    });
  }
  function sortedExaminations(list){
    const priority={'In Progress':0,Scheduled:1,Draft:2,Cancelled:3,Completed:5};
    const entries=list.map(e=>{
      const status=S.examinationStatus(db,e),start=Date.parse(e.schedule),completed=Date.parse(e.completedAt);
      return {e,status,priority:priority[status]??4,time:status==='Completed'?(Number.isFinite(completed)?completed:Number.isFinite(start)?start:-Infinity):(Number.isFinite(start)?start:Infinity)};
    });
    return entries.sort((a,b)=>a.priority-b.priority||(a.status==='Completed'?b.time-a.time:a.time-b.time)||a.e.id.localeCompare(b.e.id)).map(item=>item.e);
  }
  function examResults(){const list=sortedExaminations(filteredExams());return list.length?table(['Examination','Schedule','Status','Actions'],examRows(list)):empty('No matching examinations')}
  function participants(e){
    const latest=new Map();
    for(const [sid,record] of Object.entries(db.participants[e.id]||{}))latest.set(sid,{sid,...record});
    for(const session of (db.monitoringSessions||[]).filter(s=>s.examId===e.id&&s.startedAt).slice().sort((a,b)=>Date.parse(a.startedAt)-Date.parse(b.startedAt))){
      for(const [sid,record] of Object.entries(session.participants||{}))latest.set(sid,{sid,...record,sessionId:session.sessionId});
    }
    return [...latest.values()];
  }
  const events=(eid,sid)=>Z.records(db,exam(eid),{studentId:sid,...(page==='monitoring'?{sessionId:activeSession(exam(eid))?.sessionId,dataAvailable:!livePollError}:{})})||[];
  const count=(eid,sid,type)=>Z.eventCount(statusData(),exam(eid),{studentId:sid,types:[type]})??'Unavailable';
  function liveStudentInfo(e,sid){return student(e,sid)||reportStudents(e).find(s=>s.id===sid)||{id:sid,name:'Former student',number:sid}}
  function liveStudents(e){
    return Z.studentIds(db,e).map(sid=>{
      const state=Z.studentState(statusData(),e,sid,{view:'live',dataAvailable:!livePollError&&statusAvailability.records});
      const evidence=state.record?.browserActivity;
      const activity=!livePollError&&(state.connection==='Connected'||evidence?.status==='Exam Tab Closed')&&evidence?.source==='student-extension'&&Date.parse(evidence.expiresAt)>Date.now()&&['Exam Tab Active','Other Tab Active','Browser Unfocused','Window Minimized','Exam Tab Closed'].includes(evidence.status)?evidence.status:'Activity Unknown';
      return {...state,activity,sid,st:liveStudentInfo(e,sid),displayConnection:state.connection,last:state.lastActivity,total:state.totalEvents??'Unavailable'};
    });
  }
  function participationBadge(state){return badge(state.participation)+((state.participation==='Joined'||state.participation==='Completed')&&state.sourceLabel!=='Server participation record'?' '+E(state.sourceLabel):'')}
  function activityValue(state){
    if(state.notJoined)return '\u2014';
    if(!state.lastActivity)return 'Unavailable';
    const label=state.lastActivitySource==='observed'?'':state.lastActivitySourceLabel;
    return E(D.date(state.lastActivity))+(label?'<small class="muted">'+E(label)+'</small>':'');
  }
  function monitoring(){
    const list=db.exams.filter(e=>S.examinationStatus(db,e)==='In Progress'&&activeSession(e));
    if(!list.some(e=>e.id===selectedExam))selectedExam=list[0]?.id;
    if(!list.length){
      return heading('Live Monitoring')+UI.html('workspace-live-empty-template');
    }
    const e=exam(selectedExam),classroom=cls(e.classId);
    const choices=list.length>1?recordList(list,'Ongoing examinations',visible=>UI.html('workspace-live-examination-choices-template',[visible.map(x=>{
      const c=cls(x.classId);return UI.html('workspace-live-examination-choice-template',[E(x.id),x.id===selectedExam?'true':'false',E(examDisplayTitle(x)),E(c?.name||'Class unavailable'),E(c?.section||'Section unavailable')]);
    }).join('')]),''):'';
    return heading('Live Monitoring')+UI.html('workspace-live-monitoring-template',[
      choices,E(examDisplayTitle(e)),E(classroom?.name||'Class unavailable'),E(classroom?.section||'Section unavailable'),'',btn('End Monitoring','end-monitoring',e.id,'danger','small').replace('data-action=',(livePollError?'disabled ':'')+'data-action='),
      monitorBody(e),E(livePollError?'Reconnecting... Monitoring data unavailable.':!TeacherLive.ready?'Reconnecting...':''),livePollError?'live-connection-error':''
    ]);
  }
  function monitorBody(e){
    const visibleSource=value=>String(value||'').split(' / ').filter(part=>part!=='Client-reported browser observations'&&!/^[\d,]+ observed$/.test(part)).join(' / ');
    const session=activeSession(e),all=liveStudents(e),summaryData=Z.metrics(statusData(),e,{view:'live',dataAvailable:!livePollError&&statusAvailability.records});
    const ps=all.filter(s=>(s.st.name+' '+(s.st.number||'')+' '+(s.st.email||'')).toLowerCase().includes(monitorQuery.toLowerCase())&&(monitorFilter==='all'||s.connection===monitorFilter));
    const counts=[[summaryData.assigned,'Assigned Students','classes'],[summaryData.connected,'Connected Students','profile'],[summaryData.events,'Recorded Events','monitoring'],[summaryData.interruptions,'Monitoring Interruptions','reports']];
    const summary=UI.html('workspace-live-summary-grid-template',[counts.map(([value,label,icon])=>UI.html('workspace-live-summary-card-template',[
      E(value??'Unavailable'),E(label),D.icon(icon),''
    ])).join('')]);
    const students=ps.length?table(['Student Name','Connection Status','Activity Status','Last Activity','Total Events','Submission'],ps.map(state=>UI.html('workspace-live-student-row-template',[
      E(state.st.name),E(state.st.number||state.sid),badge(state.connection),badge(state.activity),activityValue(state),E(state.total),participationBadge(state),E(visibleSource(state.eventSources)),E(reportSubmissionStatus(e,state.sid)),E(submissionRecordedTime(e,state.sid)?D.date(submissionRecordedTime(e,state.sid)):'')
    ])),'Live students:'+e.id):empty(all.length?'No students match these filters':'No assigned students');
    return UI.html('workspace-live-content-template',[summary,students,E(monitorQuery),['all','Not Joined','Connected','Disconnected','Unknown'].map(v=>UI.html('workspace-option-template',[v,monitorFilter===v?'selected':'',v==='all'?'All statuses':v])).join('')]);
  }
  const statisticsNote=note=>note?UI.html('workspace-statistics-note-template',[E(note)]):'';
  function openLiveActivity(eid,sid){
    const e=exam(eid);if(!e||!reportStudents(e).some(s=>s.id===sid))return;
    close();location.hash=reportRoute(eid,sid);
  }
  function timeline(eid,sid){
    const list=()=>events(eid,sid).slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    return recordList(list,'Recorded events:'+eid+':'+(sid||'all'),visible=>visible.length?visible.map(v=>UI.html('workspace-activity-template-3',[
      E(v.type),E(student(exam(eid),v.studentId)?.name||v.studentName||'Former student'),D.date(v.at),
      E(reportEventSource(exam(eid),v))
    ])).join(''):empty('No activity recorded'));
  }


  function completedReportExams(){
    return db.exams.filter(e=>S.examinationStatus(db,e)==='Completed').slice().sort((a,b)=>{
      const time=e=>Number.isFinite(Date.parse(e.completedAt))?Date.parse(e.completedAt):Date.parse(e.schedule);
      return time(b)-time(a)||a.id.localeCompare(b.id);
    });
  }
  function reportExaminations(){
    return completedReportExams().filter(e=>{
      const classroom=cls(e.classId);
      const students=reportStudents(e).map(s=>[s.name,s.number,s.email].filter(Boolean).join(' ')).join(' ');
      return match([e.title,e.code,classroom?.name,classroom?.section,students].filter(Boolean).join(' '));
    });
  }
  function reports(){
    return heading('Reports')+UI.html('workspace-reports-overview-template',[reportSummary(),E(search),reportResults()]);
  }
  function reportSummary(){
    const overall=Z.overallMetrics(statusData());
    const totals=[
      [overall.completed,'Completed Exams','examinations',''],
      [overall.monitored.count,'Students Monitored','profile',overall.monitored.count===null?'Student session records incomplete':''],
      [overall.events,'Recorded Events','monitoring',overall.events===null?'Monitoring event records unavailable':''],
      [overall.interruptions,'Monitoring Interruptions','reports',overall.interruptions===null?'Event types unavailable':'']
    ];
    const formatter=new Intl.NumberFormat('en-US');
    const cards=UI.html('workspace-live-summary-grid-template',[totals.map(([value,label,icon,note])=>UI.html('workspace-reports-overview-card-template',[
      E(value===null?'\u2014':formatter.format(value)),E(label),D.icon(icon),statisticsNote(note)
    ])).join('')]);
    return UI.html('workspace-reports-analytics-template',[cards,'']);
  }
  function reportResults(){
    const list=reportExaminations();
    return list.length?table(['Examination','Class / Section','Assigned Students','Monitoring Events','Report'],list.map(e=>{
      const classroom=cls(e.classId),recorded=db.events.filter(v=>v.examId===e.id);
      const available=Z.eventCount(statusData(),e);
      const sourceNote=Z.sourceCounts(recorded.map(v=>Z.sourceOf(v,(db.monitoringSessions||[]).find(s=>s.examId===e.id&&s.sessionId===v.sessionId))).filter(source=>source!=='observed'&&source!=='unverified'));
      return UI.html('workspace-reports-examination-row-template',[E(examDisplayTitle(e)),E(classroom?.name||'Class unavailable'),E(classroom?.section||'Section unavailable'),E(Z.assignedCount(db,e)??'Unavailable'),E(available??'Unavailable'),E(sourceNote),btn('View Report','report',e.id,'','small')]);
    }),'Completed examination reports'):(completedReportExams().length?empty('No matching examination reports'):UI.html('workspace-report-list-empty-template'));
  }


  const safeProfilePhoto=value=>typeof value==='string'&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)&&value.length<400000?value:'';
  const profileFields={
    firstName:{label:'First Name',max:60},
    lastName:{label:'Last Name',max:60},
    displayName:{label:'Display Name',max:80,optional:true},
    email:{label:'School Email Address',max:254,readOnly:true},
    school:{label:'School / Institution',max:120},
    academicPosition:{label:'Position / Designation',max:80},
    department:{label:'Department',max:120}
  };
  function profileField(name){
    const {label,max,optional,readOnly}=profileFields[name],value=teacher[name]?.trim()||'';
    if(!profileEditing)return `<div class="field"><dt>${label}</dt><dd>${E(value||'Not provided')}</dd></div>`;
    const id='profile-'+name;
    return `<div class="field"><label for="${id}">${label}${optional?' (optional)':' *'}</label><input id="${id}" name="${name}" type="${readOnly?'email':'text'}" value="${E(value)}" maxlength="${max}" ${optional?'':'required'} ${readOnly?'readonly aria-readonly="true"':''} aria-invalid="false" aria-describedby="${id}-error"><span class="error" id="${id}-error" aria-live="polite"></span></div>`;
  }
  function profileSection(title,rows){
    const group=profileEditing?'div':'dl';
    return `<section class="profile-information"><h3 class="section-heading">${title}</h3>${rows.map(names=>`<${group} class="${names.length>1?'twocol ':''}profile-fields">${names.map(profileField).join('')}</${group}>`).join('')}</section>`;
  }
  function profile(){
    const photo=safeProfilePhoto(profilePhotoDraft??teacher.profileImage),initials=(teacher.firstName?.[0]||'')+(teacher.lastName?.[0]||'');
    const sections=profileSection('Personal Information',[['firstName','lastName'],['displayName','email']])+
      profileSection('Professional Information',[['school'],['academicPosition','department']]);
    const feedback=profileEditing
      ?'<p id="profile-feedback" class="notice save-error" role="alert"></p><div class="actions profile-save-actions"><button type="button" class="btn outline" data-action="profile-cancel">Cancel</button><button type="submit" class="btn">Save Changes</button></div></form>'
      :`<p id="profile-feedback" class="notice success" role="status" aria-live="polite">${E(profileFeedback)}</p>`;
    return heading('Teacher Profile')+UI.html('workspace-card-template-5',[
      photo?'<img src="'+E(photo)+'" alt="Teacher profile photo">':E(initials),E([teacher.firstName,teacher.lastName].filter(Boolean).join(' ')),E(teacher.email),E(teacher.school),
      profileEditing?'<form id="profile-form" novalidate>':'',
      profileEditing?'<input id="profile-photo-input" class="profile-photo-input" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Upload or change profile photo" tabindex="-1" aria-describedby="profile-photo-error">':'',
      profileEditing?'':'<button type="button" class="btn outline profile-edit-button" data-action="profile-edit">Edit Profile</button>',
      sections,feedback
    ]);
  }
  function setProfileMode(editing,message=''){
    profileEditing=editing;
    profilePhotoDraft=undefined;
    profileFeedback=message;
    refresh();
    document.querySelector(editing?'#profile-firstName':'[data-action="profile-edit"]')?.focus({preventScroll:true});
  }
  function changePassword(){
    modal('Change Password','<form>'+field('currentPassword','Current Password','','password','required autocomplete="current-password"')+field('newPassword','New Password','','password','required minlength="12" autocomplete="new-password"')+field('confirmPassword','Confirm New Password','','password','required autocomplete="new-password"')+'<p class="notice" role="alert" hidden></p><div class="actions">'+btn('Cancel','close-dialog','','outline')+'<button class="btn" type="submit">Change Password</button></div></form>',async(v,form)=>{
      const error=form.querySelector('[role=alert]');if(v.newPassword!==v.confirmPassword){error.textContent='Passwords do not match.';error.hidden=false;return}if(form.dataset.pending)return;form.dataset.pending='true';form.querySelector('[type=submit]').disabled=true;
      try{await TeacherBackend.api.request('/profile/password',{method:'POST',body:{currentPassword:v.currentPassword,newPassword:v.newPassword}});close();TeacherBackend.clear();location.hash='login';toast('Password changed. Please log in again.')}catch(e){error.textContent=e.message;error.hidden=false}finally{delete form.dataset.pending;form.querySelector('[type=submit]').disabled=false}
    });
  }
  async function uploadProfilePhoto(input){
    const f=input.closest('form'),file=input.files?.[0];if(!file||!f)return;
    const error=f.querySelector('#profile-photo-error'),submit=f.querySelector('[type=submit]');error.textContent='';
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){error.textContent='Choose a JPG, PNG, or WebP image up to 5 MB.';input.value='';return}
    f.dataset.photoLoading='true';submit.disabled=true;
    let bitmap;
    try{
      bitmap=await createImageBitmap(file);
      if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>24000000)throw new Error('Image is too large');
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
      const ctx=canvas.getContext('2d'),size=Math.min(bitmap.width,bitmap.height);
      ctx.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,256,256);
      const photo=canvas.toDataURL('image/webp',.85);if(!safeProfilePhoto(photo))throw new Error('Image could not be prepared');
      if(!f.isConnected)return;profilePhotoDraft=photo;
      const preview=f.querySelector('#profile-photo-preview'),image=document.createElement('img');image.src=photo;image.alt='Teacher profile photo';preview.replaceChildren(image);
      f.querySelector('#profile-feedback').textContent='';
    }catch{if(f.isConnected)error.textContent='This image could not be loaded. Choose a smaller JPG, PNG, or WebP image.'}
    finally{bitmap?.close();if(f.isConnected){f.dataset.photoLoading='false';submit.disabled=false}}
  }
  async function saveTeacherProfile(f){
    if(f.dataset.pending||f.dataset.photoLoading==='true')return;
    const v=Object.fromEntries(new FormData(f)),errors={},feedback=f.querySelector('#profile-feedback');
    const names=Object.keys(profileFields).filter(name=>!profileFields[name].readOnly);
    for(const name of names)v[name]=String(v[name]||'').trim();
    for(const name of names){
      const {optional,max}=profileFields[name];
      if(!optional&&!v[name])errors[name]='This field is required.';
      else if(v[name].length>max)errors[name]='Use no more than '+max+' characters.';
    }
    if(v.email!==teacher.email)errors.email='Email changes require verification and are not available yet.';
    for(const name of [...names,'email']){f.elements[name].setAttribute('aria-invalid',errors[name]?'true':'false');f.querySelector('#profile-'+name+'-error').textContent=errors[name]||''}
    const first=Object.keys(errors)[0];if(first){f.elements[first].focus();return}
    if(!statusAvailability.records||!statusAvailability.events){
      feedback.textContent='Saved workspace records are unavailable. Try again when the connection is restored.';
      return;
    }
    const updates=Object.fromEntries(names.map(name=>[name,v[name]]));
    if(profilePhotoDraft!==undefined)updates.profileImage=profilePhotoDraft;
    const controls=f.querySelectorAll('[data-action="profile-cancel"],[data-action="profile-photo"]');
    controls.forEach(control=>control.disabled=true);
    try{
      await remoteChange(f,'/profile','PATCH',updates,()=>{
        if(f.isConnected)setProfileMode(false,'Profile updated successfully.');
      });
    }finally{controls.forEach(control=>control.disabled=false)}
  }
  function render(){
    const t=TeacherBackend.snapshot&&TeacherBackend.user();
    if(!t)return;
    const legacyReport=location.hash.match(/^#examinations\/([^/]+)\/(?:report|history)(?:\/student\/([^/]+))?$/);
    if(legacyReport)history.replaceState(history.state,'','#reports/'+legacyReport[1]+(legacyReport[2]?'/student/'+legacyReport[2]:''));
    if(page==='reports'&&paginationRoute!==location.hash&&teacher?.id===t.id)rememberReportList();
    if(paginationRoute!==location.hash){profileEditing=false;profilePhotoDraft=undefined;profileFeedback='';recordPages.clear();recordRenderers.clear();paginationRoute=location.hash}
    teacher=t;
    db=structuredClone(TeacherBackend.snapshot);
    refreshStatusAvailability();
    const raw=(location.hash||'#dashboard').slice(1),parts=raw.split('/');
    let next=raw==='main-content'?(page||'dashboard'):raw;
    if(parts[0]==='settings'||raw==='integration'){next='dashboard';history.replaceState(history.state,'','#dashboard')}
    if(parts[0]==='classes'&&parts.length>1){
      let id='';try{id=decodeURIComponent(parts[1])}catch{}
      if(id!==classDetailId)classStudentSearch='';
      classDetailId=id;classDetailTab=['overview','students','examinations'].includes(parts[2])?parts[2]:'overview';next='class-details';
    }
    if(parts[0]==='examinations'&&parts.length>1){
      try{examDetailId=decodeURIComponent(parts[1])}catch{examDetailId=''}
      examDetailTab=['overview','monitoring'].includes(parts[2])?parts[2]:'overview';next=parts[2]==='history'?'exam-history':'exam-details';
      if(parts[2]==='instructions')history.replaceState(history.state,'','#'+examRoute(examDetailId));
    }
    if(parts[0]==='reports'&&parts.length>1){
      try{examDetailId=decodeURIComponent(parts[1])}catch{examDetailId=''}
      let sid='';if(parts[2]==='student')try{sid=decodeURIComponent(parts[3]||'')}catch{}
      if(reportDetailId!==examDetailId||reportStudent!==sid)reportEventType='all';
      reportDetailId=examDetailId;reportStudent=sid;next='exam-report';
    }
    if(page!==next){search='';filter='all';if(next==='reports')restoreReportList()}
    page=labels[next]?next:next==='create-exam'?'examinations':'dashboard';
    const body=(!statusAvailability.records||!statusAvailability.events?UI.html('workspace-status-unavailable-template'):'')+({dashboard,classes,'class-details':classDetailPage,examinations,'exam-details':examDetailPage,'exam-history':examHistoryPage,'exam-report':detailedReportPage,monitoring,reports,profile,notifications}[page])();
    UI.workspace(page,labels[page],teacher.firstName[0]+teacher.lastName[0],S.teacherName(teacher),body,safeProfilePhoto(teacher.profileImage));
    refreshOpenRecordDialogs();pruneRecordPages();
    if(page==='classes')document.getElementById('result-count').textContent=matchingClasses().length+' results';
    if(page!=='monitoring'||!livePollError)updateNotificationBell();
    if(next==='create-exam')openExam();syncLivePolling();
    if(page==='reports'&&pendingReport){const id=pendingReport;pendingReport=null;if(exam(id))report(id)}
  }

  function refresh(){render()}
  async function remoteChange(form,path,method='POST',body={},after){
    if(form?.dataset.pending)return false;
    const owner=teacher?.id;
    if(form){form.dataset.pending='true';form.querySelectorAll('[type=submit]').forEach(b=>b.disabled=true)}
    try{const result=await TeacherBackend.api.request(path,{method,body:method==='DELETE'?undefined:body});if(TeacherBackend.user()?.id!==owner)return false;if(path==='/profile')await TeacherBackend.profile(result);await TeacherBackend.reload();if(TeacherBackend.user()?.id!==owner)return false;db=S.workspace();if(after)await after();else{close();refresh()}return true}
    catch(error){let feedback=form?.querySelector('[role=alert],.save-error,#create-exam-save-error');if(!feedback&&form){feedback=document.createElement('p');feedback.className='notice save-error';feedback.setAttribute('role','alert');form.prepend(feedback)}if(feedback){feedback.hidden=false;feedback.textContent=error.message}else toast(error.message);return false}
    finally{if(form){delete form.dataset.pending;form.querySelectorAll('[type=submit]').forEach(b=>b.disabled=false)}}
  }
  function close(){const el=document.getElementById('workspace-dialog');el?.close();el?.remove();dialogReturn?.focus({preventScroll:true})}
  function modal(title,body,onSubmit,wide=false){close();dialogReturn=document.activeElement;const el=document.createElement('dialog');el.id='workspace-dialog';el.className=wide?'wide':'';el.setAttribute('aria-labelledby','dialog-title');el.innerHTML=UI.html("workspace-dialog-head-template",[(E(title)),(body)]);UI.prepareDialog(el);document.body.append(el);el.querySelector('.close-dialog').onclick=close;el.addEventListener('click',e=>{if(e.target===el)close()});el.addEventListener('cancel',e=>{e.preventDefault();close()});el.addEventListener('submit',e=>{e.preventDefault();const form=e.target;if(!form.dataset.customValidation&&!UI.validateForm(form))return;onSubmit?.(Object.fromEntries(new FormData(form)),form)});el.showModal();}
  function confirmAction(title,message,fn){modal(title,UI.html("workspace-actions-template-2",[E(message),btn('Cancel','close-dialog','','outline'),title==='Remove student?'?'Remove Student':title==='Delete examination?'?'Delete Examination':'Confirm']),()=>{Promise.resolve().then(fn).then(result=>{if(result!==false){close();refresh()}}).catch(error=>toast(error.message));return})}
  function confirmClassStatus(id,archive){
    const latest=S.workspace(),c=latest.classes.find(c=>c.id===id);if(!c)return toast('This class no longer exists.');
    const hasSession=data=>S.activeMonitoringSessions(data).some(session=>data.exams.find(e=>e.id===session.examId)?.classId===id);
    if(archive&&hasSession(latest))return toast('End the active monitoring session before archiving this class.');
    modal(archive?'Archive Class':'Restore Class',UI.html('workspace-class-status-confirm-template',[
      archive?'Are you sure you want to archive this class? The class will become read-only, but its students, examinations, and reports will remain available.':'Restore this class to Active? Its existing students, examinations, and reports will be preserved.',
      archive?'Archive Class':'Restore Class'
    ]),(_,form)=>{
      return remoteChange(form,'/classes/'+encodeURIComponent(id)+'/'+(archive?'archive':'restore'));
    });
  }
  function openClass(id){
    const c=cls(id);if(id&&blockArchivedClass(id))return;
    modal(c?'Edit class':'Create class',UI.html('workspace-btn-template-2',[field('name','Class name',c?.name||'','text','required maxlength="100"'),field('section','Section',c?.section||'','text','required maxlength="50"')]),(v,form)=>{
      const next=S.workspace();v.name=v.name.trim();v.section=v.section.trim();
      if(id&&(!next.classes.some(x=>x.id===id)||blockArchivedClass(id)))return;
      if(next.classes.some(x=>x.id!==id&&x.name.trim().toLowerCase()===v.name.toLowerCase()&&x.section.trim().toLowerCase()===v.section.toLowerCase())){UI.fieldError(form,'section','This class and section already exist.');form.elements.section.focus();return}
      return remoteChange(form,'/classes'+(id?'/'+encodeURIComponent(id):''),id?'PATCH':'POST',{name:v.name,section:v.section});
    });
  }
  const classRoute=(id,tab='overview')=>'classes/'+encodeURIComponent(id)+'/'+tab;
  function classDetails(id){close();location.hash=classRoute(id)}
  function classDetailPage(){
    const c=cls(classDetailId);
    if(!c)return heading('Class not found')+UI.html('workspace-class-missing-template');
    const exams=db.exams.filter(e=>e.classId===c.id),term=c.academicTerm??c.term;
    const termInfo=typeof term==='string'&&term.trim()?UI.html('workspace-class-overview-term-template',[E(term.trim())]):'';
    const overview=UI.html('workspace-class-overview-template',[E(c.name),E(c.section),termInfo,'',c.students.length,exams.length,c.archived?UI.html('workspace-class-archived-status-template',[badge('Archived')]):'',UI.html('workspace-class-management-template',[c.archived?btn('Restore Class','class-restore',c.id):btn('Edit Class','class-edit',c.id)+btn('Archive Class','class-archive',c.id)])]);
    const students=UI.html('workspace-class-students-template',[E(classStudentSearch),c.students.length,c.archived?'':btn('＋ Add Student','student-new',c.id,'','small'),E(c.id),roster(c,classStudentSearch)]);
    return heading(c.name)+UI.html('workspace-class-details-page-template',[
      E(c.section),c.students.length,exams.length,c.archived?badge('Archived'):'',classTerm(c),
      classDetailTab==='overview'?'true':'false',classDetailTab==='students'?'true':'false',classDetailTab==='examinations'?'true':'false',
      classDetailTab==='overview'?'':'hidden',overview,classDetailTab==='students'?'':'hidden',students,classDetailTab==='examinations'?'':'hidden',classExaminations(c),
      classDetailTab==='overview'?'0':'-1',classDetailTab==='students'?'0':'-1',classDetailTab==='examinations'?'0':'-1'
    ]);
  }
  function roster(c,q){
    const rows=c.students.filter(s=>(s.name+' '+s.email+' '+s.number).toLowerCase().includes(q.toLowerCase()));
    if(!rows.length)return UI.html('workspace-class-students-empty-template',[c.students.length?'No matching students':'No enrolled students',c.students.length?'Try another name, student number, or school email.':c.archived?'No students are recorded for this archived class.':'Add students to begin building this class roster.']);
    return table(['Student Name','Student Number','School Email',...(c.archived?[]:['Actions'])],rows.map(s=>UI.html(c.archived?'workspace-tr-template-4':'workspace-tr-template-2',[E(s.name),E(s.number),E(s.email),c.archived?'':btn('Remove','student-remove',c.id+'|'+s.id,'outline','small')])))
  }
  function classExaminations(c){
    const list=db.exams.filter(e=>e.classId===c.id).slice().sort((a,b)=>Date.parse(b.schedule)-Date.parse(a.schedule));
    return list.length?table(['Examination','Schedule','Status','Actions'],list.map(e=>UI.html('workspace-class-examination-row-template',[E(e.title),D.date(e.schedule),badge(S.examinationStatus(db,e)),btn('View Details','exam-details',e.id)]))):UI.html('workspace-class-examinations-empty-template');
  }

  function addStudent(id){
    if(blockArchivedClass(id))return;
    modal('Add student',UI.html('workspace-btn-template-3',[field('name','Full name','','text','required maxlength="100"'),field('number','Student number','','text','required maxlength="40"'),field('email','Student email','','email','required')]),(v,form)=>{
      return remoteChange(form,'/classes/'+encodeURIComponent(id)+'/enrollments','POST',{number:v.number.trim(),email:v.email.trim()});
    });
  }
  function openCreateExam(){
    const eligible=db.classes.filter(c=>!c.archived);
    if(!eligible.length){toast('Create an active class before creating an examination.');openClass();return}
    modal('Create Examination',UI.html('workspace-create-examination-template',[
      E(''),eligible.map((c,index)=>UI.html('workspace-option-template',[E(c.id),index===0?'selected':'',E(c.name+' / '+c.section)])).join(''),
      E(''),E(D.localDate(new Date(Date.now()+3600000))),60,'Create Examination'
    ]),(v,f)=>{
      if(!f.isConnected)return;
      const latest=S.workspace(),errors={};
      v.title=(v.title||'').trim();v.url=(v.url||'').trim();
      if(!v.title)errors.title='Examination title is required.';else if(v.title.length>140)errors.title='Use no more than 140 characters.';
      if(!v.classId)errors.classId='Choose a class.';else if(!latest.classes.some(c=>c.id===v.classId&&!c.archived))errors.classId='Choose an available active class.';
      if(!v.url)errors.url='Google Form URL is required.';else if(!D.linkedFormUrl(v.url))errors.url='Enter a valid examination-specific Google Forms link.';
      const start=Date.parse(v.schedule),duration=Number(v.duration);
      if(!v.schedule)errors.schedule='Schedule is required.';else if(!Number.isFinite(start))errors.schedule='Enter a valid date and time.';else if(start<=Date.now())errors.schedule='Choose a future date and time.';
      if(!v.duration)errors.duration='Duration is required.';else if(!Number.isInteger(duration)||duration<1||duration>480)errors.duration='Enter a whole number from 1 to 480 minutes.';
      for(const name of ['title','classId','url','schedule','duration']){
        f.elements[name].setAttribute('aria-invalid',errors[name]?'true':'false');
        document.getElementById('create-exam-'+name+'-error').textContent=errors[name]||'';
      }
      const first=Object.keys(errors)[0];if(first){f.elements[first].focus();return}
      return remoteChange(f,'/examinations','POST',{title:v.title,classId:v.classId,url:v.url,schedule:new Date(start).toISOString(),duration});
    },true);
    document.getElementById('workspace-dialog').classList.add('exam-create-dialog');
    const form=document.querySelector('#workspace-dialog form');
    for(const type of ['input','change'])form.addEventListener(type,event=>{
      const input=event.target;if(!input.name)return;
      input.setAttribute('aria-invalid','false');const error=document.getElementById('create-exam-'+input.name+'-error');if(error)error.textContent='';
      form.querySelector('#create-exam-save-error').hidden=true;
    });
  }
  function examinationEditable(data,e){
    return e&&!data.classes.find(c=>c.id===e.classId)?.archived&&['Draft','Scheduled'].includes(S.examinationStatus(data,e))&&
      !(data.monitoringSessions||[]).some(session=>session.examId===e.id&&session.startedAt);
  }
  function openExam(id){
    if(!id)return openCreateExam();
    db=S.workspace();
    const e=exam(id);if(!e)return toast('This examination no longer exists.');
    if(!examinationEditable(db,e))return toast('This examination is read-only because it has started, ended, or is unavailable for editing.');
    const eligible=db.classes.filter(c=>!c.archived);
    modal('Edit Examination',UI.html('workspace-create-examination-template',[
      E(e.title),eligible.map(c=>UI.html('workspace-option-template',[E(c.id),c.id===e.classId?'selected':'',E(c.name+' / '+c.section)])).join(''),
      E(e.url||''),E(D.localDate(new Date(e.schedule))),E(e.duration),'Save Changes'
    ]),(v,f)=>{
      if(!f.isConnected)return;
      const latest=S.workspace(),current=latest.exams.find(x=>x.id===id),errors={};
      const feedback=f.querySelector('#create-exam-save-error');
      if(!examinationEditable(latest,current)){
        feedback.textContent='This examination can no longer be edited. Close this form to view its current status.';feedback.hidden=false;return;
      }
      v.title=(v.title||'').trim();v.url=(v.url||'').trim();
      if(!v.title)errors.title='Examination title is required.';else if(v.title.length>140)errors.title='Use no more than 140 characters.';
      if(!latest.classes.some(c=>c.id===v.classId&&!c.archived))errors.classId='Choose an available active class.';
      if(!v.url)errors.url='Google Form URL is required.';else if(!D.linkedFormUrl(v.url))errors.url='Enter a student-accessible Google Forms viewform or forms.gle link.';
      const start=Date.parse(v.schedule),duration=Number(v.duration);
      if(!v.schedule||!Number.isFinite(start))errors.schedule='Enter a valid date and time.';
      else if(start<=Date.now()&&start!==Date.parse(current.schedule))errors.schedule='Choose a future date and time.';
      if(!v.duration||!Number.isInteger(duration)||duration<1||duration>480)errors.duration='Enter a whole number from 1 to 480 minutes.';
      for(const name of ['title','classId','url','schedule','duration']){
        f.elements[name].setAttribute('aria-invalid',errors[name]?'true':'false');
        f.querySelector('#create-exam-'+name+'-error').textContent=errors[name]||'';
      }
      const first=Object.keys(errors)[0];if(first){f.elements[first].focus();return}
      return remoteChange(f,'/examinations/'+encodeURIComponent(id),'PATCH',{title:v.title,classId:v.classId,url:v.url,schedule:new Date(start).toISOString(),duration});
    },true);
    document.getElementById('workspace-dialog').classList.add('exam-create-dialog');
    const form=document.querySelector('#workspace-dialog form');
    form.querySelector('#create-exam-save-error').insertAdjacentHTML('beforebegin',UI.html('workspace-exam-management-template',[
      btn('Manage Assignments','exam-assignments',e.id,'outline','small')+btn('Delete Examination','exam-delete',e.id,'danger','small')
    ]));
    for(const type of ['input','change'])form.addEventListener(type,event=>{
      const input=event.target;if(!input.name)return;
      input.setAttribute('aria-invalid','false');const error=form.querySelector('#create-exam-'+input.name+'-error');if(error)error.textContent='';
      form.querySelector('#create-exam-save-error').hidden=true;
    });
  }
  const examRoute=(id,tab='overview')=>'examinations/'+encodeURIComponent(id)+'/'+tab;
  function examDetails(id){close();location.hash=examRoute(id)}
  function examHistoryExists(e,data=db){
    return data.events.some(v=>v.examId===e.id)||Object.keys(data.participants[e.id]||{}).length>0||
      (data.monitoringSessions||[]).some(session=>session.examId===e.id&&(session.startedAt||Object.keys(session.participants||{}).length));
  }
  function canDeleteExam(e,data=db){
    const summary=e?.submissionSummary,emptyDeclarations=summary?.source==='STUDENT_SELF_REPORTED'&&summary.backendRecorded===true&&summary.available===true&&summary.declaredCount===0&&summary.submittedCount===0&&Array.isArray(summary.studentSubmissions)&&summary.studentSubmissions.length===0;
    return !!e&&!data.classes.find(c=>c.id===e.classId)?.archived&&!S.activeMonitoringSessions(data).some(session=>session.examId===e.id)&&e.status!=='Completed'&&!examHistoryExists(e,data)&&(!summary||emptyDeclarations);
  }
  function examDisplayTitle(e){
    const title=String(e.title||'').trim(),name=String(cls(e.classId)?.name||'').trim();
    if(name&&title.slice(0,name.length).toLowerCase()===name.toLowerCase()){
      const remainder=title.slice(name.length).trim();
      const withoutPrefix=remainder.replace(/^[\u00b7\u2013\u2014:|\-]+\s*/, '').trim();
      if(withoutPrefix&&withoutPrefix!==remainder)return withoutPrefix;
    }
    return title;
  }
  function examDetailPage(){
    const e=exam(examDetailId);if(!e)return heading('Examination not found')+UI.html('workspace-exam-missing-template');
    const displayTitle=examDisplayTitle(e),classroom=cls(e.classId),status=S.examinationStatus(db,e),formUrl=D.linkedFormUrl(e.url),readOnly=archivedClass(e.classId);
    const editButton=btn('Edit Examination','exam-edit',e.id,'secondary','small');
    const management=(examinationEditable(db,e)?editButton:editButton.replace('data-action=', 'disabled title="This examination is read-only." data-action='))+(status==='Scheduled'&&!readOnly?btn('Start Monitoring','start-monitoring',e.id,'','small'):'');
    const overview=UI.html('workspace-exam-overview-template',[
      E(displayTitle),E(classroom?.name||'Class unavailable'),E(classroom?.section||'Section unavailable'),badge(status),D.date(e.schedule),e.duration,E(e.code),btn(copiedExamCodeId===e.id?'Copied':'Copy Code','copy-code',e.id,'outline','small'),
      formUrl?UI.html('workspace-exam-form-template',[E(formUrl)]):UI.html('workspace-exam-form-unavailable-template'),management
    ]);
    const monitoring=examinationMonitoringSummary(e);
    return heading(displayTitle)+UI.html('workspace-exam-details-page-template',[
      E(classroom?.name||'Class unavailable'),E(classroom?.section||'Section unavailable'),badge(status),
      ...['overview','monitoring'].map(tab=>examDetailTab===tab?'true':'false'),
      examDetailTab==='overview'?'':'hidden',overview,examDetailTab==='monitoring'?'':'hidden',monitoring,
      ...['overview','monitoring'].map(tab=>examDetailTab===tab?'0':'-1')
    ]);
  }
  function examinationMonitoringSummary(e){
    const recorded=Z.records(db,e)||[];
    const count=types=>Z.eventCount(statusData(),e,{types})??'Unavailable';
    const submission=S.examinationSubmissionSummary(db,e),payload=e.submissionSummary;
    const remaining=payload?.notDeclaredCount??'Unavailable';
    const availability=payload?.available?'Student-reported':submission?'Historical records; sync unavailable':'Unavailable';
    const status=S.examinationStatus(db,e);
    const reportButton=btn('View Report','open-exam-report',e.id,'','small');
    const actionButtons=['In Progress','Completed'].includes(status)?reportButton:'';
    const actionMessage=status==='Scheduled'||status==='Draft'?'Monitoring has not started':status==='Cancelled'?'This examination was cancelled.':'';
    const actions=UI.html('workspace-exam-summary-actions-template',[actionButtons,E(actionMessage)]);
    return UI.html('workspace-exam-monitoring-template',[
      badge(S.examinationStatus(db,e)),D.date(e.schedule),e.duration,Z.assignedCount(db,e)??'Unavailable',
      submission?String(submission.submitted):'Unavailable',remaining,availability,'','',
      count(['Tab switch'],'tab'),count(['Focus loss'],'focus'),count(Z.windowChangeTypes,'window'),count(['Monitoring interruption','Connection interrupted'],'interruptions'),
      E(Z.sourceCounts(recorded.map(event=>Z.sourceOf(event,(db.monitoringSessions||[]).find(s=>s.examId===e.id&&s.sessionId===event.sessionId))))),actions
    ]).replace('Students submitted','Submitted').replace('Students not submitted','Not Declared');
  }
  function monitoringHistory(id){report(id)}
  function manageAssignments(id){
    const e=exam(id);if(!examinationEditable(db,e))return;
    const students=cls(e.classId)?.students||[],assigned=new Set((e.assignedStudents||[]).map(s=>s.id));
    modal('Examination Assignments','<form><p>Assign enrolled students to this scheduled examination.</p>'+students.map(s=>'<label class="check"><input type="checkbox" name="student" value="'+E(s.id)+'" '+(assigned.has(s.id)?'checked':'')+'><span>'+E(s.name)+' · '+E(s.number)+'</span></label>').join('')+'<p class="notice" role="alert" hidden></p><div class="actions">'+btn('Cancel','close-dialog','','outline')+'<button type="submit" class="btn">Save Assignments</button></div></form>',async(_,form)=>{
      if(form.dataset.pending)return;form.dataset.pending='true';form.querySelector('[type=submit]').disabled=true;
      const path='/examinations/'+encodeURIComponent(id)+'/assignments',selected=new Set([...form.querySelectorAll('input:checked')].map(i=>i.value));
      try{
        const current=await TeacherBackend.api.all(path),currentIds=new Set(current.filter(a=>a.status==='Assigned').map(a=>a.studentId));
        for(const sid of selected)if(!currentIds.has(sid))await TeacherBackend.api.request(path,{method:'POST',body:{studentId:sid}});
        for(const sid of currentIds)if(!selected.has(sid))await TeacherBackend.api.request(path+'/'+encodeURIComponent(sid),{method:'DELETE'});
        await TeacherBackend.reload();db=S.workspace();close();refresh();toast('Assignments saved');
      }catch(error){const feedback=form.querySelector('[role=alert]');feedback.hidden=false;feedback.textContent=error.message+' Confirmed changes remain saved; retry to finish.'}
      finally{delete form.dataset.pending;form.querySelector('[type=submit]').disabled=false}
    });
  }
  function examHistoryPage(){
    const e=exam(examDetailId);if(!e)return heading('Examination not found')+UI.html('workspace-exam-missing-template');
    const sessions=(db.monitoringSessions||[]).filter(session=>session.examId===e.id&&session.startedAt);
    const sessionRecords=recordList(sessions,'Monitoring sessions',visible=>visible.map(session=>UI.html('workspace-exam-session-record-template',[E(session.sessionId),E(session.status),D.date(session.startedAt),session.endedAt?D.date(session.endedAt):'Not ended'])).join(''));
    return heading('Monitoring History')+UI.html('workspace-exam-history-page-template',[E(examRoute(e.id,'monitoring')),E(examDisplayTitle(e)),sessionRecords,timeline(e.id,undefined,0)]);
  }

  const reportRoute=(id,sid='')=>'reports/'+encodeURIComponent(id)+(sid?'/student/'+encodeURIComponent(sid):'');
  function report(id){close();location.hash=reportRoute(id)}
  function reportStudents(e){
    return (db.studentStates[e.id]||[]).filter(s=>s.assignmentStatus==='Assigned'||s.attemptId).map(s=>({id:s.studentId,name:s.name,number:s.number,email:s.email,assigned:s.assignmentStatus==='Assigned'}));
  }
  function reportEventCount(e,sid,types){const state=sid?Z.studentState(statusData(),e,sid,{view:'history',dataAvailable:statusAvailability.records}):null;return Z.eventCount(statusData(),e,{studentId:sid,types,notJoined:state?.notJoined})??'Unavailable'}
  function reportSubmissionStatus(e,sid){return Z.submissionStatus(db,e,sid).replace(/ \(Self-Reported\)$/,'')}
  const submissionRecordedTime=(e,sid)=>{const row=e.submissionSummary?.studentSubmissions?.find(s=>s.studentId===sid);return row?.source==='STUDENT_SELF_REPORTED'?row.declaredAt||'':row?.submitted===true?row.verifiedAt||'':''};
  function reportEventSource(e,event){
    const session=(db.monitoringSessions||[]).find(s=>s.examId===e.id&&s.sessionId===event.sessionId);
    const label=Z.sourceLabel(event,session);
    return /^Observed(?: \/ Self-reported)?$/.test(label)?'':label+' monitoring event';
  }
  function reportEventDescription(event){
    return String(event.description||event.message||event.detail||'No additional description recorded.')
      .replaceAll('Google Forms receipt is not verified.','')
      .replaceAll('No destination tab URL or title was collected.','')
      .replaceAll('No answers or destination browsing history were read.','')
      .replaceAll('Monitoring stopped; completion was not verified.','').trim();
  }
  function detailedReportPage(){
    const e=exam(examDetailId);if(!e)return heading('Report not found')+UI.html('workspace-report-missing-template');
    const classroom=cls(e.classId),submission=S.examinationSubmissionSummary(db,e),recorded=db.events.filter(v=>v.examId===e.id);
    const assigned=Z.assignedCount(db,e)??'Unavailable';
    const totalAvailable=Z.eventCount(statusData(),e);
    const totals=[[assigned,'Assigned Students'],[submission?submission.submitted:'Unavailable','Submitted'],[e.submissionSummary?.notDeclaredCount??'Unavailable','Not Declared'],[totalAvailable??'Unavailable','Recorded Events']];
    const students=reportStudents(e);
    const rows=students.map(s=>UI.html('workspace-report-student-row-template',[
      E(s.name),E(s.number||s.id),E(reportSubmissionStatus(e,s.id))+(submissionRecordedTime(e,s.id)?'<small>'+E(D.date(submissionRecordedTime(e,s.id)))+'</small>':''),
      ...[['Tab switch','tab'],['Focus loss','focus'],['Window Changes','window'],['Monitoring interruption','interruptions']].map(([type,setting])=>E(reportEventCount(e,s.id,type==='Window Changes'?Z.windowChangeTypes:type==='Monitoring interruption'?[type,'Connection interrupted']:[type],setting))),
      btn('View Activity','report-student-activity',s.id,'secondary','small'),participationBadge(Z.studentState(statusData(),e,s.id,{view:'history',dataAvailable:statusAvailability.records}))
    ]));
    const selected=students.find(s=>s.id===reportStudent),studentEvents=selected?recorded.filter(v=>v.studentId===selected.id):[];
    const types=[...new Set(studentEvents.map(v=>v.type))].sort();
    if(reportEventType!=='all'&&!types.includes(reportEventType))types.push(reportEventType);
    const history=studentEvents.filter(v=>reportEventType==='all'||v.type===reportEventType).slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    const activity=selected?UI.html('workspace-report-history-template',[
      E(selected.name),[UI.html('workspace-option-template',['all',reportEventType==='all'?'selected':'','All event types']),...types.map(type=>UI.html('workspace-option-template',[E(type),reportEventType===type?'selected':'',E(type)]))].join(''),
      history.length?table(['Timestamp','Event Type','Description','Student'],history.map(v=>UI.html('workspace-report-event-row-template',[E(D.date(v.at)),E(v.type),E(reportEventDescription(v)),E(reportEventSource(e,v)),E(selected.name),E(selected.number||selected.id)])),'Detailed activity:'+e.id+':'+selected.id,reportEventType):empty('No activity recorded','No matching monitoring events exist for this student.'),''
    ]):UI.html('workspace-report-select-student-template');
    return heading('Detailed Activity Report')+UI.html('workspace-detailed-report-template',[
      'reports',btn('Export Report','export-one',e.id,'','small'),E(examDisplayTitle(e)),E(classroom?.name||'Class unavailable'),E(classroom?.section||'Section unavailable'),badge(S.examinationStatus(db,e)),E(D.date(e.schedule)),E(e.duration),E(assigned),
      totals.map(([value,label],index)=>UI.html('workspace-report-summary-card-template',[E(value),E(label),D.icon(['profile','reports','examinations','monitoring'][index]),index===3&&!statusAvailability.events?statisticsNote('Event records unavailable'):''])).join(''),
      '',
      rows.length?table(['Student Name','Submission Status','Tab Switches','Focus Loss','Window Changes','Monitoring Interruptions','Actions'],rows):empty('No student records available'),activity
    ]);
  }
  function exportDetailedReport(e){
    const classroom=cls(e.classId),submission=S.examinationSubmissionSummary(db,e),records=db.events.filter(v=>v.examId===e.id);
    const rows=[['E-Watch Detailed Activity Report'],['Monitoring policy','Silent Logging - No Penalties'],['Examination ID',e.id],['Examination',e.title],['Class',classroom?.name||'Unavailable'],['Section',classroom?.section||'Unavailable'],['Status',S.examinationStatus(db,e)],['Schedule',e.schedule],['Duration (minutes)',e.duration],['Assigned students',Z.assignedCount(db,e)??'Unavailable'],['Submitted',submission?.submitted??'Unavailable'],['Not Declared',e.submissionSummary?.notDeclaredCount??'Unavailable'],[],['Student ID','Student Name','Student Number','Submission Status','Declaration Recorded At','Participation','Participation Source',...(db.settings.emailSummary?['Tab Switches','Focus Loss','Window Changes','Monitoring Interruptions']:[])]];
    const students=reportStudents(e);
    for(const s of students)rows.push([s.id,s.name,s.number||'',reportSubmissionStatus(e,s.id),submissionRecordedTime(e,s.id),Z.studentState(statusData(),e,s.id,{view:'history',dataAvailable:statusAvailability.records}).participation,Z.studentState(statusData(),e,s.id,{view:'history',dataAvailable:statusAvailability.records}).sourceLabel,...(db.settings.emailSummary?[reportEventCount(e,s.id,['Tab switch'],'tab'),reportEventCount(e,s.id,['Focus loss'],'focus'),reportEventCount(e,s.id,Z.windowChangeTypes,'window'),reportEventCount(e,s.id,['Monitoring interruption','Connection interrupted'],'interruptions')]:[])]);
    rows.push([],['Timestamp','Event Type','Description','Student ID','Student Name','Record Source']);
    for(const v of records.slice().sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)))rows.push([v.at,v.type,v.description||v.message||v.detail||'',v.studentId||'',students.find(s=>s.id===v.studentId)?.name||'Unknown student',reportEventSource(e,v)]);
    D.download('E-Watch-'+e.id+'-report.csv',D.csv(rows));toast('Report exported');
  }
  function exportReport(id){if(id){const e=exam(id);if(e)return exportDetailedReport(e);return}const list=id?[exam(id)]:filteredExams();const rows=[['Examination','Class','Status','Student','Student number','Last recorded connection','Started','Submission status',...(db.settings.emailSummary?['Tab switches','Focus losses','Window changes','Interruptions']:[])]];for(const e of list){const ps=participants(e);for(const p of ps.length?ps:[null])rows.push([e.title,cls(e.classId)?.name,S.examinationStatus(db,e),p?liveStudentInfo(e,p.sid).name:'No participants',p?liveStudentInfo(e,p.sid).number:'',p?Z.studentState(statusData(),e,p.sid,{view:'history',sessionId:p.sessionId,dataAvailable:statusAvailability.records}).connection:'',p?.started||'',p?reportSubmissionStatus(e,p.sid):'Unavailable',...(db.settings.emailSummary?['Tab switch','Focus loss','Window Changes','Monitoring interruption'].map(t=>p?(t==='Window Changes'?reportEventCount(e,p.sid,Z.windowChangeTypes):count(e.id,p.sid,t)):'Unavailable'):[])]);}D.download('E-Watch-'+(id||'reports')+'.csv',D.csv(rows));toast('Mock report exported')}
  function updateResults(){const el=document.getElementById('results');if(!el)return;UI.update(el,page==='classes'?classResults():page==='reports'?reportResults():examResults());document.getElementById('result-count').textContent=(page==='classes'?matchingClasses().length:(page==='reports'?reportExaminations().length:filteredExams().length))+' results';pruneRecordPages()}
  document.addEventListener('input',ev=>{if(ev.target.closest('#profile-form')){const input=ev.target;input.setAttribute('aria-invalid','false');const error=document.getElementById('profile-'+input.name+'-error');if(error)error.textContent='';document.getElementById('profile-feedback').textContent=''}if(ev.target.id==='monitor-search'){monitorQuery=ev.target.value;updateMonitor()}if(ev.target.id==='search'){search=ev.target.value;updateResults()}if(ev.target.id==='class-student-search'){classStudentSearch=ev.target.value;const c=cls(classDetailId);if(c){UI.update(document.getElementById('roster'),roster(c,classStudentSearch));pruneRecordPages()}}});
  document.addEventListener('keydown',ev=>{
    const action=ev.target.dataset.action;
    if(!ev.target.matches('[role="tab"]')||!['class-tab','exam-tab'].includes(action))return;
    const tabs=action==='class-tab'?['overview','students','examinations']:['overview','monitoring'];let index=tabs.indexOf(ev.target.dataset.id);
    if(ev.key==='ArrowRight')index=(index+1)%tabs.length;else if(ev.key==='ArrowLeft')index=(index+tabs.length-1)%tabs.length;else if(ev.key==='Home')index=0;else if(ev.key==='End')index=tabs.length-1;else return;
    ev.preventDefault();location.hash=action==='class-tab'?classRoute(classDetailId,tabs[index]):examRoute(examDetailId,tabs[index]);
    requestAnimationFrame(()=>document.querySelector('[data-action="'+action+'"][data-id="'+tabs[index]+'"]')?.focus({preventScroll:true}));
  });
  document.addEventListener('change',ev=>{if(ev.target.id==='profile-photo-input'){uploadProfilePhoto(ev.target);return}if(ev.target.id==='report-event-type'){reportEventType=ev.target.value;refresh()}if(ev.target.id==='monitor-filter'){monitorFilter=ev.target.value;updateMonitor()}if(ev.target.id==='filter'){filter=ev.target.value;updateResults()}});
  document.addEventListener('click',ev=>{const b=ev.target.closest('[data-action]');if(!b||!teacher)return;const a=b.dataset.action,id=b.dataset.id;if((!statusAvailability.records||!statusAvailability.events)&&['class-new','class-edit','class-archive','class-restore','student-new','student-remove','exam-new','exam-edit','exam-delete','start-monitoring','end-monitoring'].includes(a)){toast('Saved records are unavailable. Retry after they can be read safely.');return}const [cid,sid]=(id||'').split('|');if(['exam-edit','exam-details','exam-delete','start-monitoring','end-monitoring','copy-code','report','open-exam-report','class-monitor-history','export-one','monitor-exam'].includes(a)&&!exam(id)){close();refresh();toast('This examination no longer exists. The workspace has been refreshed.');return}if(['timeline','monitor-details','live-student-activity'].includes(a)&&!exam(cid)){close();refresh();toast('This monitoring record no longer exists.');return}if(['exam-edit','exam-delete'].includes(a)&&blockArchivedClass(exam(id)?.classId))return;if(['class-edit','student-new'].includes(a)&&blockArchivedClass(id))return;if(a==='student-remove'&&blockArchivedClass(cid))return;if(a.startsWith('go-')){location.hash=a.slice(3);return}switch(a){
    case 'records-previous':case 'records-next':{
      if(b.disabled)return;const state=recordPages.get(id),draw=recordRenderers.get(id),region=b.closest('[data-record-list]');
      if(!state||!draw||!region)return;state.index=Math.max(0,Math.min(state.pages-1,state.index+(a==='records-next'?1:-1)));UI.update(region,draw());break;
    }
    case 'profile-edit':setProfileMode(true);break;
    case 'profile-cancel':setProfileMode(false);break;
    case 'profile-photo':
      if(!profileEditing)setProfileMode(true);
      document.getElementById('profile-photo-input')?.click();
      break;
    case 'close-dialog':close();break;
    case 'start-monitoring':confirmStartMonitoring(id);break;case 'end-monitoring':confirmEndMonitoring(id);break;case 'select-live-examination':{const e=exam(id);if(!e||S.examinationStatus(db,e)!=='In Progress'||!activeSession(e))return refresh();selectedExam=id;monitorQuery='';monitorFilter='all';recordPages.clear();recordRenderers.clear();refresh();break;}case 'live-student-activity':openLiveActivity(cid,sid);break;case 'copy-code':copyCode(id);break;case 'monitor-details':monitorDetails(cid,sid);break;case 'notifications':location.hash='notifications';break;case 'notifications-clear':confirmClearNotifications();break;case 'notifications-read':db.settings.notificationsReadAt=new Date().toISOString();markNotificationsRead(notificationItems());refresh();break;case 'notification-filter':notificationFilter=id==='unread'?'unread':'all';refresh();break;case 'notification-open':openNotification(id);break;case 'monitor-refresh':db=S.workspace();refresh();toast('Monitoring data refreshed');break;case 'clear-report-filters':search='';filter='all';recordPages.delete(reportListKey);refresh();break;
    case 'change-password':changePassword();break;
    case 'exam-assignments':manageAssignments(id);break;
    case 'class-new':openClass();break;case 'class-edit':openClass(id);break;case 'class-details':classDetails(id);break;case 'class-tab':if(['overview','students','examinations'].includes(id))location.hash=classRoute(classDetailId,id);break;
    case 'class-archive':confirmClassStatus(id,true);break;
    case 'class-restore':confirmClassStatus(id,false);break;
    case 'class-monitor-history':monitoringHistory(id);break;
    case 'student-new':addStudent(id);break;
    case 'student-remove':confirmAction('Remove student?','Remove this student from the class and its current monitoring roster? Historical event entries remain.',()=>{if(blockArchivedClass(cid))return false;return remoteChange(document.querySelector('#workspace-dialog form'),'/classes/'+encodeURIComponent(cid)+'/enrollments/'+encodeURIComponent(sid),'DELETE')});break;
    case 'exam-new':openExam();break;case 'exam-edit':openExam(id);break;case 'exam-details':examDetails(id);break;case 'exam-tab':if(['overview','monitoring'].includes(id))location.hash=examRoute(examDetailId,id);break;
    case 'exam-delete':{
      if(!canDeleteExam(exam(id)))return toast('This examination cannot be deleted because it is active, completed, archived, or has monitoring/report history.');
      confirmAction('Delete examination?','Delete this examination? No monitoring or report history is associated with it.',()=>{
        return remoteChange(document.querySelector('#workspace-dialog form'),'/examinations/'+encodeURIComponent(id)+'/archive','POST',{},()=>{close();location.hash='examinations';refresh()});
      });break;
    }
    case 'monitor-exam':{
      let latest;try{latest=S.workspace()}catch{return toast('Monitoring data is unavailable. Please try again.')}
      const e=latest.exams.find(e=>e.id===id),session=S.activeMonitoringSessions(latest).find(s=>s.examId===id);
      db=latest;
      if(!e||S.examinationStatus(latest,e)!=='In Progress'||!session){refresh();return toast('This examination is not currently in progress.')}
      selectedExam=id;monitorQuery='';monitorFilter='all';close();
      if(location.hash==='#monitoring')refresh();else location.hash='monitoring';break;
    }
    case 'timeline':recordPages.delete(recordKey('Recorded events:'+cid+':'+sid));modal('Student activity timeline',UI.html("workspace-h-template",[(E(student(exam(cid),sid)?.name)),(timeline(cid,sid))]),null,true);break;
    case 'open-exam-report':
      report(id);
      break;
    case 'all-reports':
      ev.preventDefault();search='';filter='all';pendingReport=null;recordPages.delete(reportListKey);try{sessionStorage.removeItem('ewatch_report_view_v1_'+teacher.id)}catch{}
      if(location.hash==='#reports')refresh();else location.hash='reports';
      break;
    case 'report-student-activity':reportEventType='all';recordPages.delete(recordKey('Detailed activity:'+examDetailId+':'+id));if(location.hash==='#'+reportRoute(examDetailId,id)){refresh()}else openLiveActivity(examDetailId,id);break;case 'report':report(id);break;case 'export':exportReport();break;case 'export-one':exportReport(id);break;

  }});
  document.addEventListener('submit',ev=>{const f=ev.target;if(f.id!=='profile-form')return;ev.preventDefault();saveTeacherProfile(f)});
  window.addEventListener('hashchange',()=>{stopLivePolling();livePollError=false;close();if(!TeacherBackend.snapshot){teacher=null;db=null}});

  window.addEventListener('pagehide',stopLivePolling);
  window.addEventListener('ewatch-realtime-update',()=>{
    if(!teacher||!TeacherBackend.snapshot)return;
    db=structuredClone(TeacherBackend.snapshot);
    if(!document.querySelector('dialog[open]')&&!document.activeElement?.closest('form')&&page!=='profile')refresh();
    syncLivePolling();
  });
  window.addEventListener('ewatch-session-expired',()=>{stopLivePolling();clearTimeout(reminderTimer);close();teacher=null;db=null;});
  window.addEventListener('ewatch-signed-out',()=>{stopLivePolling();clearTimeout(reminderTimer);close();teacher=null;db=null;});
  window.addEventListener('pageshow',()=>syncLivePolling());
  document.addEventListener('visibilitychange',()=>document.hidden?stopLivePolling():syncLivePolling());  function stopLivePolling(){if(livePollTimer!==null)clearTimeout(livePollTimer);livePollTimer=null}
  function syncLivePolling(){
    if(TeacherLive.ready){stopLivePolling();return}
    if(!teacher||document.hidden||page==='profile'){stopLivePolling();return}
    if(livePollTimer!==null||livePollReading)return;
    livePollTimer=setTimeout(()=>{livePollTimer=null;pollLiveMonitoring()},30000);
  }
  async function pollLiveMonitoring(){
    if(livePollReading||!teacher)return;
    const owner=teacher.id;
    livePollReading=true;
    try{
      await TeacherBackend.reload();
      if(TeacherBackend.user()?.id!==owner||teacher?.id!==owner)return;
      db=S.workspace();
      livePollError=false;
      if(!document.querySelector('dialog[open]')&&!document.activeElement?.closest('form'))refresh();
    }catch(error){livePollError=true;toast(error.message)}
    finally{livePollReading=false;syncLivePolling()}
  }
  function confirmStartMonitoring(id){
    return modal('Start Monitoring?',UI.html('workspace-start-monitoring-template'),(_,form)=>remoteChange(form,'/examinations/'+encodeURIComponent(id)+'/monitoring/start','POST',{},()=>{selectedExam=id;close();location.hash='monitoring';refresh()}));
  }
  function confirmEndMonitoring(id){
    return modal('End Monitoring?',UI.html('workspace-end-monitoring-template'),(_,form)=>remoteChange(form,'/examinations/'+encodeURIComponent(id)+'/monitoring/end'));
  }
  function updateMonitor(){const e=exam(selectedExam),el=document.getElementById('monitor-content');if(e&&activeSession(e)&&S.examinationStatus(db,e)==='In Progress'&&el)UI.update(el,monitorBody(e));else if(page==='monitoring')refresh();refreshOpenRecordDialogs();pruneRecordPages()}

  function codeCopied(id){
    copiedExamCodeId=id;clearTimeout(copyCodeTimer);
    const update=()=>document.querySelectorAll('[data-action="copy-code"]').forEach(button=>button.textContent=button.dataset.id===copiedExamCodeId?'Copied':'Copy Code');
    update();
    copyCodeTimer=setTimeout(()=>{copiedExamCodeId=null;update()},2200);
  }
  async function copyCode(id){
    const e=exam(id);if(!e)return toast('This examination no longer exists.');
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(e.code);codeCopied(id);return}}catch{}
    const previousFocus=document.activeElement;const input=document.createElement('textarea');input.className='clipboard-copy-buffer';input.value=e.code;input.setAttribute('aria-label','Examination code to copy');const host=document.getElementById('workspace-dialog')||document.body;host.append(input);input.focus({preventScroll:true});input.select();
    let copied=false;try{copied=document.execCommand('copy')}catch{}input.remove();previousFocus?.focus({preventScroll:true});
    if(copied)return codeCopied(id);
    modal('Copy examination code',UI.html("workspace-p-template",[(field('copyCode','Examination code',e.code,'text','readonly'))]));
    const copy=document.getElementById('f-copyCode');copy.focus();copy.select();
  }
  function monitorDetails(eid,sid){recordPages.delete(recordKey('Recorded events:'+eid+':'+sid));const e=exam(eid),p=e?participants(e).find(p=>p.sid===sid):null,st=student(e,sid);if(!e||!p||!st)return toast('This monitoring record no longer exists.');modal('Student monitoring details',UI.html("workspace-detail-grid-template-2",[(E(st.name)),(E(st.number)),(E(st.email)),(E(e.title)),(badge(S.examinationStatus(db,e))),(badge(Z.studentState(statusData(),e,sid,{view:'history',sessionId:p.sessionId,dataAvailable:statusAvailability.records}).connection)),(D.date(p.started)),(reportSubmissionStatus(e,sid)),(metrics(['Tab switch','Focus loss','Window Changes','Monitoring interruption'].map(t=>[t==='Window Changes'?reportEventCount(e,sid,Z.windowChangeTypes):count(eid,sid,t),t+' events','▥']))),(timeline(eid,sid)),E(Z.sourceLabel(p,(db.monitoringSessions||[]).find(s=>s.sessionId===p.sessionId&&s.examId===eid)))]),null,true)}
  function confirmClearNotifications(){
    if(!notificationItems().length)return;
    modal('Clear Notifications',UI.html('workspace-clear-notifications-template'),(_,form)=>remoteChange(form,'/notifications','DELETE'));
  }
  function notificationItems(){
    return (db.notifications||[]).map(n=>({...n,at:n.createdAt,unread:!n.read,sourceId:n.id,component:exam(n.examId)?.title||'Examination',kind:n.type.startsWith('Verified submission:')?'Submission':n.type.includes('Completed')?'Completed':'Started',description:''}));
  }
  function notificationDestination(i){
    if(i.kind==='Integration')return {page:'notifications'};
    const e=exam(i.examId);if(!e)return null;
    if(i.kind==='Completed'||i.kind==='Submission')return {page:'exam-report',examId:e.id};
    if(i.kind==='Started'||i.kind==='Interruption')return {page:activeSession(e)?'monitoring':'exam-report',examId:e.id};
    return {page:'examinations',examId:e.id};
  }
  function updateNotificationBell(){
    const bell=document.querySelector('[data-action="notifications"]');if(!bell)return;
    const count=notificationItems().filter(i=>i.unread).length;
    bell.setAttribute('aria-label',`Notifications${count?', '+count+' unread':''}`);
    const indicator=bell.querySelector('.notification-count');indicator.textContent=count>99?'99+':String(count);indicator.hidden=!count;
    clearTimeout(reminderTimer);
    const nextReminder=S.upcomingExaminations(db).map(e=>new Date(e.schedule).getTime()-30*60000-Date.now()).filter(delay=>delay>0).sort((a,b)=>a-b)[0];
    if(db.settings.notifyExams&&nextReminder!==undefined)reminderTimer=setTimeout(()=>{
      if(!teacher||!TeacherBackend.snapshot)return;
      db=S.workspace();if(page==='notifications')refresh();else updateNotificationBell();
    },Math.min(nextReminder+50,2147483647));
  }
  function markNotificationsRead(items){
    const operation=items.length===(db.notifications||[]).length
      ?TeacherBackend.api.request('/notifications/read-all',{method:'POST',body:{}})
      :Promise.all(items.map(i=>TeacherBackend.api.request('/notifications/'+encodeURIComponent(i.id)+'/read',{method:'POST',body:{}})));
    operation.then(()=>TeacherBackend.reload()).then(()=>{db=S.workspace();refresh()}).catch(error=>toast(error.message));
  }
  function openNotification(id){
    const item=notificationItems().find(i=>i.id===id);if(!item)return;
    markNotificationsRead([item]);const target=notificationDestination(item);
    if(!target){refresh();return}
    if(target.page==='exam-report'){report(target.examId);return}
    if(target.page==='exam-history'){monitoringHistory(target.examId);return}
    if(target.page==='reports'){report(target.examId);return}
    if(target.page==='monitoring'){selectedExam=target.examId;monitorQuery='';monitorFilter='all'}
    if(target.page==='examinations'){location.hash=examRoute(target.examId);return}
    if(target.page===page){refresh();return}
    location.hash=target.page;
  }
  function notifications(){
    const all=notificationItems(),filtered=all.filter(i=>notificationFilter!=='unread'||i.unread);
    const today=new Date();today.setHours(0,0,0,0);const yesterday=new Date(today);yesterday.setDate(yesterday.getDate()-1);
    const groups=[['Today',i=>new Date(i.at)>=today],['Yesterday',i=>new Date(i.at)>=yesterday&&new Date(i.at)<today],['Earlier',i=>!(new Date(i.at)>=yesterday)]];
    const content=recordList(filtered,'Notifications',items=>items.length?groups.map(([label,test])=>{
      const rows=items.filter(test);if(!rows.length)return '';
      return UI.html('workspace-notification-group-template',[label,rows.map(i=>{
        return UI.html('workspace-notification-row-template',[i.unread?' notification-unread':'',D.icon(i.kind==='Integration'?'integration':i.kind==='Completed'?'reports':i.kind==='Reminder'?'examinations':'monitoring'),E(i.id),E(i.message),E(i.component),E(i.at),E(D.date(i.at)),i.unread?'<span class="notification-unread-dot" aria-label="Unread"></span>':'',E(i.description)]);
      }).join('')]);
    }).join(''):UI.html('workspace-notifications-empty-template',[notificationFilter==='unread'?'No unread notifications':'No notifications yet',notificationFilter==='unread'?'You are all caught up.':'Notifications will appear here when activity is available in your selected categories.']),notificationFilter);
    return heading('Notifications')+UI.html('workspace-notifications-template',[notificationFilter==='all'?'true':'false',notificationFilter==='unread'?'true':'false',all.some(i=>i.unread)?'':'disabled',content,'',all.length?'':'disabled']);
  }

  window.EWatch={render};
})();
