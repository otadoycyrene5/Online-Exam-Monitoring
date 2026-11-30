
(() => {
  'use strict';
  const formURL=EWatchContract.formURL;
  const validateWorkspace=EWatchContract.validateWorkspace;
  const sameIdentity=(a,b)=>{const key=EWatchContract.identityKey(a);return key!==null&&key===EWatchContract.identityKey(b)};
  const roster = (w,e) => w?.classes.find(c => c.id === e.classId)?.students || [];
  const assigned = (w,identity) => (w?.exams || []).filter(e => w.authority==='backend'?e.assignedStudents?.some(s=>s.id===identity.id):roster(w,e).some(s => sameIdentity(s,identity)));
  const eligibility = (w,e,identity) => {
    if (!e || !(w.authority==='backend'?e.assignedStudents?.some(s=>s.id===identity.id):roster(w,e).some(s => sameIdentity(s,identity)))) throw Error('This examination is not assigned to this local identity.');
    if (w.classes.find(c => c.id === e.classId)?.archived) throw Error('This class is archived.');
    if (EWatchStatus.examinationStatus(w,e) !== 'In Progress') throw Error('The teacher must explicitly start monitoring before you can join. Import an updated workspace export.');
    if (!formURL(e.url)) throw Error('No valid examination-specific Google Form is linked. Ask your teacher to update it.');
    if (!Number.isFinite(Number(e.duration)) || Number(e.duration) <= 0) throw Error('Examination duration is invalid.');
    return roster(w,e).find(s => sameIdentity(s,identity));
  };
  globalThis.ExtensionModel = Object.freeze({formURL,validateWorkspace,sameIdentity,roster,assigned,eligibility});
})();
