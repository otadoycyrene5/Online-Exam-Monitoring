/* The worker keeps monitoring after the popup closes. */
(() => {
  'use strict';
  if(!globalThis.chrome?.runtime?.id){location.replace(new URL('index.html',location.href));return;}
  // Request 400 by 400 and fit the layout if Chrome gives us less space.

  let resizeFrame;
  const fitHostViewport=()=>{
    cancelAnimationFrame(resizeFrame);
    resizeFrame=requestAnimationFrame(()=>{resizeFrame=requestAnimationFrame(()=>{
      if(innerWidth<380||innerHeight<200||innerHeight>=400)return;
      const value=innerHeight+'px';
      if(document.documentElement.style.getPropertyValue('--popup-host-height')!==value)document.documentElement.style.setProperty('--popup-host-height',value);
    });});
  };
  window.addEventListener('resize',fitHostViewport);fitHostViewport();
  const $=s=>document.querySelector(s),M=ExtensionModel;
  let state,selectedId=null,historySessionId=null,view='home',page=1,busy=false,timer,homeVisible=5,selectedWorkspaceId=null,homeChoices=[];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=v=>v?new Date(v).toLocaleString([], {dateStyle:'medium',timeStyle:'short'}):'Unavailable';
  const badge=v=>`<span class="badge ${esc(v.toLowerCase().replace(/\s+/g,'-'))}">${esc(v)}</span>`;
  const button=(label,action,kind='')=>`<button class="btn ${kind}" data-action="${action}">${label}</button>`;
  const backLink=(label,action,spacing='back')=>`<button type="button" class="home-back-link ${spacing}" data-action="${esc(action)}"><span aria-hidden="true">&larr;</span><span>${esc(label)}</span></button>`;
  const homeLink=(spacing='')=>backLink('Back to Home','home',spacing);
  const SCROLL_KEY='ewatch_popup_scroll_v1';
  let renderedScreen=null,restoredScroll=null,renderedIdentity=null,lastWorkspaceWarning='',lastBackendError='';
  const w=()=>state.workspaces?.find(row=>row.id===selectedWorkspaceId)?.data||state.workspace;
  const workspaceId=()=>selectedWorkspaceId||state.workspaceId;
  const matchesWorkspace=s=>!s.workspaceId||s.workspaceId===workspaceId();
  const current=()=>state.sessions.find(s=>s.id===state.activeId&&s.status==='Active');
  const rejoinAttempt=e=>state.mode==='backend'&&e?.status==='In Progress'&&!state.sessions.some(s=>s.examId===e.id&&s.studentId===state.auth?.id&&(s.status==='Completed'||s.declarationReceipt||s.pendingDeclaration))?(state.attempts||[]).find(a=>a.examId===e.id&&['Active','Interrupted'].includes(a.status)&&!a.submissionDeclaration):null;
  async function rejoinSelected(){const a=rejoinAttempt(chosen());if(a?.consentVersion==='1'&&a.consentedAt){state=await request('rejoin',{examId:selectedId});view='active'}else view='consent';}

  const chosen=()=>w()?.exams.find(e=>e.id===selectedId);
  const mySessions=()=>state.sessions.filter(s=>(!selectedId||s.examId===selectedId)&&matchesWorkspace(s)).slice().sort((a,b)=>Date.parse(b.startedAt)-Date.parse(a.startedAt));
  const shownSession=()=>mySessions().find(s=>s.id===historySessionId)||(current()?.examId===selectedId?current():null)||mySessions()[0];
  const events=s=>state.events.filter(e=>e.sessionId===s?.id).slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  let toastTimer;
  const notify=(message,type='success')=>{
    clearTimeout(toastTimer);const toast=$('#feedback');
    toast.setAttribute('role',type==='error'?'alert':'status');toast.setAttribute('aria-live',type==='error'?'assertive':'polite');
    toast.dataset.type=type;toast.textContent=message;toast.hidden=!message;
    if(message)toastTimer=setTimeout(()=>{toast.hidden=true;toast.textContent='';},4000);
  };
  document.addEventListener('student-notification',event=>notify(event.detail.message,event.detail.type));
  async function request(type,data={}) {
    const response=await chrome.runtime.sendMessage({type,...data});
    if(!response?.ok)throw Error(response?.error||'The extension service worker is unavailable.');
    return response.data;
  }
  function confirm(title,message,label) {
    const d=$('#confirm-dialog'),form=d.querySelector('form');$('#confirm-title').textContent=title;$('#confirm-message').textContent=message;$('#confirm-action').textContent=label;d.returnValue='';
    return new Promise(resolve=>{let settled=false;const finish=value=>{if(settled)return;settled=true;form.removeEventListener('submit',submit);d.removeEventListener('close',closed);d.removeEventListener('cancel',cancel);resolve(value)};const closed=()=>finish(d.returnValue==='confirm');const submit=event=>{event.preventDefault();const value=event.submitter?.value||'cancel';d.close(value);finish(value==='confirm')};const cancel=event=>{event.preventDefault();d.close('cancel');finish(false)};form.addEventListener('submit',submit);d.addEventListener('close',closed);d.addEventListener('cancel',cancel);d.showModal();});
  }
  const field=(id,label,type='text')=>`<label class="field"><span>${label}</span><input id="${id}" name="${id}" type="${type}" required maxlength="150" autocomplete="${id==='email'?'email':id==='name'?'name':'off'}"></label>`;
  // Hide the subject prefix only when a separator follows it.

  const cardExamTitle=(value,subject)=>{
    const title=String(value||'').trim(),prefix=String(subject||'').trim();
    if(!prefix||!title.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase()))return title;
    const tail=title.slice(prefix.length).replace(/^(?:\s*[\u00b7:|\u2013\u2014]\s*|\s+-\s*|-\s+)/u,'');
    return tail!==title.slice(prefix.length)&&tail.trim()?tail.trim():title;
  };
  const cardSchedule=value=>{
    if(!value)return 'Schedule unavailable';
    const scheduled=new Date(value);
    return Number.isNaN(scheduled.getTime())?'Schedule unavailable':scheduled.toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true});
  };
  function home() {
    const rank={'In Progress':0,Scheduled:1};
    const time=(value,fallback)=>Number.isFinite(Date.parse(value))?Date.parse(value):fallback;
    const savedSources=state.workspaces?.length?state.workspaces:[{id:state.workspaceId,data:state.workspace}];
    const latestSources=new Map();
    for(const row of savedSources){const teacher=row.data?.teacher;const key=EWatchContract.teacherKey(teacher,row.id);latestSources.set(key,row);}
    const sources=[...latestSources.values()].filter(row=>row.data);
    const assigned=sources.flatMap(row=>M.assigned(row.data,state.auth).map(e=>({e,workspace:row.data,workspaceId:row.id,status:EWatchStatus.examinationStatus(row.data,e)})))
      .filter(row=>Object.hasOwn(rank,row.status))
      .sort((a,b)=>rank[a.status]-rank[b.status]||time(a.e.schedule,Infinity)-time(b.e.schedule,Infinity));
    homeChoices=assigned;
    const cards=homeChoices.slice(0,homeVisible).map(({e,workspace,workspaceId:sourceId,status},index)=>{
      const classroom=workspace.classes.find(c=>c.id===e.classId);
      const resumable=status==='In Progress'&&current()?.examId===e.id&&(current().workspaceId||state.workspaceId)===sourceId&&(state.mode!=='backend'||state.realtimeReady);
      const action=button(resumable?'Continue Exam':'View Details',(resumable?'home-resume:':'home-exam:')+index,'secondary');
      return `<article class="card home-exam"><div class="row"><h3>${esc(cardExamTitle(e.title,classroom?.name))}</h3>${badge(status)}</div><p class="home-exam-meta">${esc(cardSchedule(e.schedule))}</p><div class="actions end">${action}</div></article>`;
    }).join('');
    return `<section class="home-greeting"><h1>Hello, ${esc(state.auth.name.trim().split(/\s+/)[0])}!</h1></section><div class="home-main-action"><form id="code-form">${field('code','Examination code')}<button class="btn">Find Examination</button></form></div><section class="home-examinations" aria-labelledby="my-examinations"><div class="row home-list-heading"><h2 id="my-examinations">My Examinations</h2><span class="assigned-count" aria-label="${homeChoices.length} matching examinations">${homeChoices.length}</span></div><div class="home-exam-list">${cards||`<div class="card empty home-exam-empty"><h2>No examinations available.</h2><p>Your scheduled and ongoing examinations will appear here.</p></div>`}</div>${homeChoices.length>homeVisible?`<div class="actions end home-load-more">${button('Load More','home-load-more','secondary')}</div>`:''}</section>`;

  }
  function details() {
    const e=chosen();if(!e)return home();const c=w().classes.find(c=>c.id===e.classId);let reason='';try{M.eligibility(w(),e,state.auth);}catch(error){reason=error.message==='The teacher must explicitly start monitoring before you can join. Import an updated workspace export.'?'This examination is not yet available. Please wait for your teacher to start the examination.':error.message;}
    const prior=state.mode==='backend'&&(state.attempts||[]).find(a=>a.examId===e.id);if(prior&&(!['Active','Interrupted'].includes(prior.status)||prior.submissionDeclaration))reason='This examination attempt is completed or submitted. Retakes are not enabled.';
    return `${homeLink('back')}<section class="card examination-details-card"><dl class="exam-overview"><div><dt>Examination Title</dt><dd>${esc(cardExamTitle(e.title,c?.name))}</dd></div><div><dt>Subject</dt><dd>${esc(c?.name)}</dd></div><div><dt>Section</dt><dd>${esc(c?.section)}</dd></div><div><dt>Status</dt><dd>${badge(EWatchStatus.examinationStatus(w(),e))}</dd></div><div><dt>Schedule</dt><dd>${esc(date(e.schedule))}</dd></div><div><dt>Duration</dt><dd>${esc(e.duration)} minutes</dd></div><div class="exam-overview-code"><dt>Examination Code</dt><dd>${esc(e.code)}</dd></div></dl>${rejoinAttempt(e)&&(!current()||!state.realtimeReady)?button('Rejoin Examination','rejoin','full'):current()?.examId===e.id&&matchesWorkspace(current())?button('Resume examination','active','full'):reason?`<p class="notice">${esc(reason)}</p>`:button('Review monitoring consent','consent','full')}</section>`;
  }
  function consent() {return `${backLink('Back to Examination Details','details')}<section class="card consent-card"><h1>Monitoring consent</h1><p>During this session, E-Watch records leaving the examination tab, browser-window focus changes, window resizing, optional fullscreen exits when detectable, examination-tab navigation and closure, and interruptions.</p><p class="muted">It does not read answers, capture screens, record unrelated URLs, verify Google Forms submissions, or apply penalties. Monitoring stops when you finish, sign out, or the examination tab closes. ${state.mode==='backend'?'Recorded observations are queued on this device and uploaded to your teacher through the E-Watch API.':'Demo events remain on this device.'}</p><form id="consent-form"><label class="check"><input type="checkbox" name="consent" required><span>I understand and explicitly agree to the monitoring described above.</span></label><button class="btn full">Start Examination</button></form></section>`;}
  function activity() {
    const s=shownSession(),all=events(s),pages=Math.max(1,Math.ceil(all.length/10));page=Math.min(page,pages);
    return `${backLink(current()?'Back to Examination Status':'Back to Examination Details',current()?'active':'details')}<section class="card"><h1>Activity history</h1><p>${esc(s?.exam.title||chosen()?.title)}</p>${mySessions().length>1?`<label class="field"><span>Session</span><select id="history-session">${mySessions().map(row=>`<option value="${esc(row.id)}" ${row.id===s?.id?'selected':''}>${esc(date(row.startedAt))} · ${esc(row.status)}</option>`).join('')}</select></label>`:''}<small>Only this student's selected session. Imported demonstration records remain separate from this student's locally recorded session events.</small>${all.length?all.slice((page-1)*10,page*10).map(e=>`<article class="event"><strong>${esc(e.type)}</strong><small>${esc(date(e.at))} · ${e.observed?'Observed browser event':e.selfReported?'Self-reported':'Unverified'}</small><p>${esc(e.description)}</p></article>`).join(''):`<div class="empty"><h2>No recorded activity</h2><p>Saved session events will appear here.</p></div>`}${pages>1?`<nav class="pagination" aria-label="Activity pages"><button class="text-action" data-action="previous" ${page===1?'disabled':''}>Previous</button><span>Page ${page} of ${pages}</span><button class="text-action" data-action="next" ${page===pages?'disabled':''}>Next</button></nav>`:''}</section>`;
  }
  function status() {
    const s=current();if(!s)return completion();
    return `<section class="examination-status"><h1>Examination status</h1><section class="card"><div class="row"><h2>${esc(s.exam.title)}</h2>${badge('In Progress')}</div><small>${esc(s.classroom.name)} &middot; ${esc(s.classroom.section)}</small><div id="timer" class="timer"></div><p class="muted">${s.coordination==='backend-rest'?'Server session':'Local demo session'} &middot; ${events(s).length.toLocaleString()} recorded events</p><dl><div><dt>Started</dt><dd>${esc(date(s.startedAt))}</dd></div><div><dt>Participation</dt><dd>Joined</dd></div><div><dt>Browser tab</dt><dd>${s.tabActive?'Active':'Not active'}</dd></div><div><dt>Submission</dt><dd>${esc(s.declarationReceipt?'Submitted':s.pendingDeclaration?.status==='queued'?'Pending upload':'Not Declared')}</dd></div></dl><div class="actions">${button('Finish Examination','finish','outline')}</div></section></section>`;
  }
  function completion() {
    const s=shownSession();if(!s)return details();
    return `${homeLink('back')}<h1>${s.status==='Completed'?'Session completed':'Monitoring interrupted'}</h1><section class="card"><h2>${esc(s.exam.title)}</h2>${badge(s.status)}<dl><div><dt>Started</dt><dd>${esc(date(s.startedAt))}</dd></div><div><dt>Ended</dt><dd>${esc(date(s.endedAt))}</dd></div><div><dt>Recorded events</dt><dd>${events(s).length.toLocaleString()}</dd></div><div><dt>Submission declaration</dt><dd>${esc((s.declarationReceipt||s.coordination!=='backend-rest'&&s.selfReported)?'Submitted':s.pendingDeclaration?.status==='queued'?'Pending upload':'Not Declared')}${s.declarationReceipt?'<small>'+esc(date(s.declarationReceipt.declaredAt))+'</small>':''}</dd></div></dl>${!s.selfReported?`<p class="muted">${esc(s.endReason)}</p>`:''}</section>`;
  }
  function profileSection(){
    if(typeof state.auth.section==='string'&&state.auth.section.trim())return state.auth.section.trim();
    const sources=[{data:state.workspace},...(state.workspaces||[]).slice().reverse()];
    const sections=new Set();
    for(const row of sources)for(const c of row.data?.classes||[]){
      const student=c.students?.find(s=>M.sameIdentity(s,state.auth));if(!student)continue;
      if(typeof student.section==='string'&&student.section.trim())return student.section.trim();
      if(typeof c.section==='string'&&c.section.trim())sections.add(c.section.trim());
    }
    return sections.size===1?[...sections][0]:'';
  }
  function profile(){
    return `${homeLink('back')}<section class="card"><h1>My Profile</h1><dl class="exam-overview"><div><dt>Student Name</dt><dd>${esc(state.auth.name)}</dd></div><div><dt>Student Number</dt><dd>${esc(state.auth.number)}</dd></div><div><dt>School Email Address</dt><dd>${esc(state.auth.email)}</dd></div><div><dt>Profile Section</dt><dd>${esc(profileSection()||'Unavailable')}</dd></div></dl>${button('Edit Profile','profile-edit')}</section>`;
  }
  function profileEdit(){
    const names=state.auth.name.trim().split(/\s+/),first=state.auth.firstName||names.shift()||'',last=state.auth.lastName||names.join(' ');
    const input=(name,label,value,readOnly=false)=>`<label class="field"><span>${label}</span><input id="student-profile-${name}" name="${name}" aria-describedby="student-profile-${name}-error" value="${esc(value)}" ${readOnly?'readonly':'required'} maxlength="150"><small id="student-profile-${name}-error" class="error" data-profile-error="${name}" aria-live="polite"></small></label>`;
    return `${homeLink('back')}<section class="card"><h1>Edit Profile</h1><form id="profile-form" novalidate><div class="exam-overview">${input('firstName','First Name',first)}${input('lastName','Last Name',last)}${input('number','Student Number',state.auth.number,true)}${input('email','School Email Address',state.auth.email,true)}</div>${input('section','Profile Section',profileSection())}<p class="muted profile-section-note">Profile section only. Examination sections come from your class enrollment; saving this field does not change assignments.</p><div class="actions end"><button type="button" class="btn outline" data-action="profile">Cancel</button><button type="submit" class="btn">Save</button></div></form></section>`;
  }
  function render() {
    clearInterval(timer);if(!state)return;
    if(state.connectionError&&state.connectionError!==lastBackendError)notify(state.connectionError,'warning');
    lastBackendError=state.connectionError||'';
    const content=$('#content'),previousScroll=content.scrollTop;
    const focused=document.activeElement;
    const drafts=[...content.querySelectorAll('form')].map(form=>({id:form.id,fields:[...form.elements].filter(input=>input.name&&!input.readOnly&&['INPUT','TEXTAREA','SELECT'].includes(input.tagName)).map(input=>({name:input.name,value:input.value,checked:input.checked,invalid:input.getAttribute('aria-invalid')})),errors:[...form.querySelectorAll('.error')].map(el=>({id:el.id,name:el.dataset.profileError,text:el.textContent}))}));
    const screen=!state.auth?(['register','forgot'].includes(view)?view:'login'):view+(['details','consent','active','complete','history'].includes(view)?':'+(view==='active'?current()?.id||selectedId:selectedId||''):'')+(view==='history'?':'+page+':'+(historySessionId||''):'');
    $('#account-toggle').hidden=!state.auth;$('#account-toggle').disabled=busy;$('#signout').disabled=busy;
    $('#account-menu [data-action=profile]').disabled=busy;
    if(state.auth){
      $('#account-toggle').textContent=state.auth.name.trim().split(/\s+/).map(n=>n[0]).slice(0,2).join('').toUpperCase();
    }else{closeAccount();}
    if(!state.auth)$('#content').innerHTML=EWatchAuthUI.render(view);
    else $('#content').innerHTML=({home,details,consent,active:status,complete:completion,history:activity,profile,'profile-edit':profileEdit}[view]||home)();
    const identity=EWatchContract.identityKey(state.auth);
    if(screen===renderedScreen&&identity===renderedIdentity){
      for(const draft of drafts){const form=document.getElementById(draft.id);if(!form)continue;
        for(const saved of draft.fields){const input=form.elements.namedItem(saved.name);if(!input||input.readOnly)continue;input.value=saved.value;if(typeof saved.checked==='boolean')input.checked=saved.checked;if(saved.invalid!==null)input.setAttribute('aria-invalid',saved.invalid);}
        for(const error of draft.errors){const el=error.id?document.getElementById(error.id):form.querySelector(`[data-profile-error="${error.name}"]`);if(el)el.textContent=error.text;}
      }
      if(focused?.form){const form=document.getElementById(focused.form.id),input=form?.elements.namedItem(focused.name);input?.focus({preventScroll:true});}
    }
    renderedIdentity=identity;
    if(state.workspaceErrors?.length&&lastWorkspaceWarning!==state.workspaceErrors.join(' ')){lastWorkspaceWarning=state.workspaceErrors.join(' ');notify('Some saved workspace records are invalid and cannot be displayed. Existing records were preserved. Import a valid workspace to continue.','error');}
    const restoreActive=renderedScreen===null&&view==='active'&&!!current()&&current().id===restoredScroll?.sessionId;
    content.scrollTop=restoreActive?Math.max(0,Number(restoredScroll.top)||0):screen===renderedScreen?previousScroll:0;
    renderedScreen=screen;
    if(view==='active'&&current()) {
      const tick=()=>{const el=$('#timer'),s=current();if(!el||!s)return;const seconds=Math.max(0,Math.ceil((Date.parse(s.startedAt)+Number(s.exam.duration)*60000-Date.now())/1000));el.textContent=seconds?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')} remaining`:'Scheduled duration elapsed';};tick();timer=setInterval(tick,1000);
    }
    document.querySelectorAll('button').forEach(b=>{if(busy&&!b.closest('dialog'))b.disabled=true;});
  }
  async function run(fn) {
    if(busy)return;closeAccount();busy=true;notify('');document.querySelectorAll('button').forEach(b=>{if(!b.closest('dialog'))b.disabled=true;});
    try{await fn();}catch(error){notify(error.message,'error');}finally{busy=false;render();}
  }
  function download(data,name,type='application/json') {
    const url=URL.createObjectURL(new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  document.addEventListener('submit',event=>{
    if(event.target.closest('dialog'))return;event.preventDefault();const form=event.target;if(form.id==='profile-form'){
      const values=Object.fromEntries(new FormData(form));let first;
      for(const name of ['firstName','lastName','section']){const input=form.elements.namedItem(name),invalid=!values[name].trim();form.querySelector(`[data-profile-error="${name}"]`).textContent=invalid?'This field is required.':'';input.setAttribute('aria-invalid',String(invalid));if(invalid&&!first)first=input;}
      if(first){first.focus();return;}
      run(async()=>{state=await request('save-profile',{firstName:values.firstName,lastName:values.lastName,section:values.section});view='profile';notify('Profile saved.');});return;
    }if(EWatchAuthUI.submit(form,(kind,values)=>run(async()=>{delete values.confirmPassword;state=await request('backend-'+(kind==='forgot'?'forgot':kind),{values});view='home';})))return;if(!form.reportValidity())return;
    const values=Object.fromEntries(new FormData(form));
    run(async()=>{
      if(form.id==='code-form'){
        const code=values.code.trim().toUpperCase();
        if(state.mode==='backend'){const found=await request('lookup-code',{code});state=found.state;selectedId=found.examId;selectedWorkspaceId='backend';view='details';return;}

      }
      if(form.id==='consent-form'){state=await request(rejoinAttempt(chosen())?'rejoin':'start',{workspaceId:workspaceId(),examId:selectedId,consent:values.consent==='on',consentVersion:'1'});view='active';}
    });
  });
  document.addEventListener('click',event=>{
    const authLink=event.target.closest('[data-auth-route]');if(authLink){event.preventDefault();if(!state.auth){view=authLink.dataset.authRoute;notify('');render();document.getElementById('auth-heading')?.focus();}return;}
    const b=event.target.closest('[data-action]');if(!b||b.disabled)return;const action=b.dataset.action;
    run(async()=>{
      if(action==='export-records'){const records=await request('export');download(records,'E-Watch-local-monitoring-records.json');notify('Local records exported. These records are not server-verified.');return;}
      if(action==='retry-uploads'){state=await request('retry-uploads');notify('Upload retry finished. Check delivery receipts in exported records.');return;}
      if(action==='home-load-more'){homeVisible+=5;return;}
      if(action.startsWith('home-exam:')||action.startsWith('home-resume:')){const row=homeChoices[Number(action.split(':')[1])];if(!row)return;selectedWorkspaceId=row.workspaceId;selectedId=row.e.id;historySessionId=null;page=1;view=action.startsWith('home-resume:')?'active':'details';return;}
      if(action==='rejoin'){await rejoinSelected();return;}
      if(action.startsWith('join:')){selectedId=action.slice(5);historySessionId=null;page=1;M.eligibility(w(),chosen(),state.auth);view='consent';return;}
      if(action.startsWith('choose:')){selectedId=action.slice(7);historySessionId=null;page=1;view='details';return;}
      if(action==='focus-form'){state=await request(action);return;}
      if(action==='declare-submission'){const activeAttempt=current();if(!activeAttempt||state.mode!=='backend')return;if(!await confirm('Declare submission?','You are declaring that you submitted this examination through Google Forms. E-Watch will record your declaration; it does not submit the Form or verify receipt. Monitoring will continue.','I Submitted'))return;state=await request('declare-submission',{attemptId:activeAttempt.id});const saved=state.sessions?.find(s=>s.id===activeAttempt.id);if(saved?.declarationReceipt)notify('Submission declaration recorded.');else if(!state.auth)notify('Session expired. Your declaration is saved locally; log in again to upload it.','warning');else notify(saved?.pendingDeclaration?.status==='rejected'?saved.pendingDeclaration.error:'Declaration saved locally. Waiting for server acknowledgement.','warning');return;}
      if(action==='finish'){const attempt=current();if(!attempt)return;if(await confirm('Finish Examination?','Confirm that you submitted the Google Form and finish monitoring? E-Watch records this as student-reported; Google Forms receipt is not verified.','Finish Examination')){state=await request('complete',{sessionId:attempt.id});view='complete';const saved=state.sessions?.find(s=>s.id===attempt.id);if(saved?.pendingDeclaration||saved?.pendingFinish)notify('Completion saved locally. Waiting for server acknowledgement.','warning');}return;}
      if(action==='receipt'){const s=shownSession();download({student:state.auth,session:s,recordedEvents:events(s).length,submissionVerification:'Unavailable',source:s.coordination||'local-prototype'},'E-Watch-session-receipt.json');return;}
      if(action==='previous'){page=Math.max(1,page-1);return;}if(action==='next'){page++;return;}
      if(action==='active'&&current()){selectedWorkspaceId=current().workspaceId||state.workspaceId;selectedId=current().examId;historySessionId=null;}
      if(action==='history')page=1;view=action;
    });
  });
  function closeAccount(){if($('#account-menu').matches(':popover-open'))$('#account-menu').hidePopover();}
  $('#account-menu').addEventListener('toggle',event=>$('#account-toggle').setAttribute('aria-expanded',String(event.newState==='open')));
  $('#account-toggle').addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();$('#account-menu').showPopover();$('#account-menu [role=menuitem]').focus();}});
  $('#account-menu').addEventListener('keydown',event=>{const items=[...$('#account-menu').querySelectorAll('[role=menuitem]')];if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const index=items.indexOf(document.activeElement);items[event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}if(event.key==='Escape'){$('#account-menu').hidePopover();$('#account-toggle').focus();}});
  $('#signout').addEventListener('click',()=>run(async()=>{
    if(current()&&!await confirm('Sign out?','Signing out stops this local monitoring session. Recorded history is preserved.','Sign out'))return;
    state=await request('logout');selectedId=null;selectedWorkspaceId=null;homeVisible=5;view='home';
  }));
  document.addEventListener('change',event=>{if(event.target.id==='history-session'){historySessionId=event.target.value;page=1;render();}});
  $('.brand').addEventListener('click',event=>{event.preventDefault();closeAccount();view='home';render();});
  let refreshing=false;
  async function refresh(){
    if(busy||refreshing)return;
    refreshing=true;
    try{
      const before=state,data=await request('get');
      if(busy||state!==before||JSON.stringify(data)===JSON.stringify(before))return;
      state=data;
      if(view==='active'&&!current())view='complete';
      else if(state.mode==='backend'&&['details','consent'].includes(view)&&!chosen())view='home';
      render();
    }catch(error){if(!busy)notify(error.message,'error');}
    finally{refreshing=false;}
  }
  // A live monitoring connection does not signal all examination or assignment edits.
  const apiPoll=setInterval(()=>{if(state?.mode==='backend')refresh();},5000);
  window.addEventListener('pagehide',()=>clearInterval(apiPoll),{once:true});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local'||!changes.ewatch_extension_v1||busy)return;
    refresh();
  });
  $('#content').addEventListener('scroll',()=>{
    if(view==='active'&&current())chrome.storage.session.set({[SCROLL_KEY]:{sessionId:current().id,top:$('#content').scrollTop}}).catch(()=>{});
  },{passive:true});
  Promise.all([request('get'),chrome.storage.session.get(SCROLL_KEY).catch(()=>({}))]).then(([data,saved])=>{state=data;restoredScroll=saved[SCROLL_KEY];selectedId=current()?.examId||null;view=current()?'active':'home';render();}).catch(error=>notify(error.message,'error'));
})();
