import {utc} from '../utils/values.js';
// A missing Google response cannot prove a student did not submit.
export async function googleSubmissionReadModel(db,examId){
 const [link]=await db.execute('SELECT f.*,c.status connection_status,c.generation connection_generation,e.form_url FROM google_exam_forms f JOIN examinations e ON e.id=f.exam_id LEFT JOIN google_connections c ON c.teacher_id=f.teacher_id WHERE f.exam_id=?',[examId]);
 const evidence=link?await db.execute("SELECT student_id,response_id,created_time FROM google_form_responses WHERE link_id=? AND match_status='Verified'",[link.id]):[];
 const distinct=new Map();for(const r of evidence){let item=distinct.get(r.student_id);if(!item){item={student_id:r.student_id,submitted_at:r.created_time,responses:new Set()};distinct.set(r.student_id,item)}if(Date.parse(r.created_time)<Date.parse(item.submitted_at))item.submitted_at=r.created_time;item.responses.add(r.response_id)}const rows=[...distinct.values()];
 const current=!!(link?.connection_status==='Connected'&&link.generation===link.connection_generation&&link.exam_url===link.form_url&&link.last_success_at&&!link.last_error&&link.email_collection==='VERIFIED');
 const [assigned]=await db.execute("SELECT COUNT(*) total FROM examination_assignments WHERE exam_id=? AND status='Assigned'",[examId]);
 const [versions]=link?await db.execute('SELECT COUNT(*) total FROM google_form_responses WHERE link_id=?',[link.id]):[{total:0}];
 return {examId,source:'google-forms',authorized:!!link?.last_success_at,simulated:false,retrievedAt:utc(link?.last_success_at),available:current,
  submittedCount:current||rows.length?rows.length:null,expectedCount:current?assigned.total:null,notSubmittedCount:null,
  status:current?'Synchronized':link?.last_error?'Unavailable: '+link.last_error:'Unavailable',responseVersions:versions.total,
  studentSubmissions:rows.map(r=>({studentId:r.student_id,submitted:true,status:'Submitted (verified)',verifiedAt:r.submitted_at,responseCount:r.responses.size}))};
}

// Regular reports use student declarations.
export async function submissionReadModel(db,examId){
 const rows=await db.execute("SELECT * FROM submission_declarations WHERE exam_id=? AND status='Declared'",[examId]);
 const [assigned]=await db.execute("SELECT COUNT(*) total,COALESCE(SUM(d.id IS NULL),0) not_declared FROM examination_assignments a LEFT JOIN submission_declarations d ON d.exam_id=a.exam_id AND d.student_id=a.student_id WHERE a.exam_id=? AND a.status='Assigned'",[examId]);
 return {examId,source:'STUDENT_SELF_REPORTED',backendRecorded:true,available:true,submittedCount:rows.length,declaredCount:rows.length,expectedCount:assigned.total,notDeclaredCount:Number(assigned.not_declared),notSubmittedCount:null,status:'Student declarations',
  studentSubmissions:rows.map(r=>({studentId:r.student_id,attemptId:r.attempt_id,declarationId:r.id,declaredAt:utc(r.declared_at),clientRecordedAt:r.client_recorded_at,status:'Submitted (Self-Reported)',source:r.source}))};
}
