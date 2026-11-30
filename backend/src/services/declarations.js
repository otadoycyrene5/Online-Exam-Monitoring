import {utc} from '../utils/values.js';
import {fail,requireValue} from '../utils/errors.js';
export const declarationView=r=>r?({id:r.id,studentId:r.student_id,examId:r.exam_id,attemptId:r.attempt_id,declaredAt:utc(r.declared_at),clientRecordedAt:r.client_recorded_at,source:r.source,status:r.status,label:'Submitted (Self-Reported)'}):null;
export function declarationService(db,workspace,{publish=()=>{}}={}){
 return {
  async get(user,attemptId){await workspace.attempt(user,attemptId);return declarationView((await db.execute('SELECT * FROM submission_declarations WHERE attempt_id=?',[attemptId]))[0]);},
  async declare(user,attemptId,input){
   const [reference]=await db.execute('SELECT exam_id FROM student_attempts WHERE id=? AND student_id=?',[attemptId,user.id]);requireValue(reference);
   let teacherId,created=false;
   const receipt=await db.transaction(async tx=>{
    const exam=await workspace.ownedExam(user,reference.exam_id,tx,true);teacherId=exam.teacher_id;
    const [attempt]=await tx.execute('SELECT * FROM student_attempts WHERE id=? AND student_id=? FOR UPDATE',[attemptId,user.id]);requireValue(attempt);
    const [existing]=await tx.execute('SELECT * FROM submission_declarations WHERE attempt_id=?',[attemptId]);if(existing)return declarationView(existing);
    const [assignment]=await tx.execute("SELECT status FROM examination_assignments WHERE exam_id=? AND student_id=? FOR UPDATE",[attempt.exam_id,user.id]);
    if(assignment?.status!=='Assigned')fail(403,'NOT_ASSIGNED','You are no longer assigned to this examination.');
    if(!attempt.consented_at||attempt.consent_version!=='1')fail(403,'CONSENT_REQUIRED','An authorized, consented examination attempt is required.');
    if(exam.status==='Cancelled')fail(409,'EXAM_CANCELLED','Declarations are not accepted for cancelled examinations.');
    if(input.clientAt&&Date.parse(input.clientAt)>Date.now()+300000)fail(422,'FUTURE_DECLARATION','The client timestamp is too far in the future.');
    // Accept late uploads and use the server receipt time. Client time cannot prove when the form was sent.

    try{await tx.execute('INSERT INTO submission_declarations(id,student_id,exam_id,attempt_id,client_recorded_at) VALUES(?,?,?,?,?)',[input.id,user.id,attempt.exam_id,attemptId,input.clientAt||null]);}
    catch(error){if(error.code==='ER_DUP_ENTRY')fail(409,'DECLARATION_ID_CONFLICT','That declaration ID belongs to another action.');throw error}
    created=true;return declarationView((await tx.execute('SELECT * FROM submission_declarations WHERE attempt_id=?',[attemptId]))[0]);
   });
   if(created)publish('submission.declared',{teacherId,studentId:user.id,examId:receipt.examId,attemptId:receipt.attemptId});return receipt;
  }
 };
}
