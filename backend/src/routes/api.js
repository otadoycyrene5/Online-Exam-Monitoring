import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import * as V from '../validators/schemas.js';
import {validate,parse} from '../middleware/validation.js';
import {authenticate,role} from '../middleware/auth.js';
import {respond} from '../controllers/respond.js';
import {fail} from '../utils/errors.js';
export function api({auth,workspace,config,google,declarations}){
 const r=Router(),teacher=role('Teacher'),student=role('Student');
 const limit=rateLimit({windowMs:15*60*1000,limit:config.authLimit,standardHeaders:'draft-8',legacyHeaders:false,handler:(req,res)=>res.status(429).json({error:{code:'RATE_LIMITED',message:'Too many authentication attempts. Try again later.'},requestId:req.id})});
 const unavailable=()=>fail(503,'EMAIL_SERVICE_UNAVAILABLE','Email delivery is not configured. No verification or reset email was sent.');
 for(const [segment,kind,schema]of [['teacher','Teacher',V.registerTeacher],['student','Student',V.registerStudent]]){
  r.post('/auth/register/'+segment,limit,validate(schema),respond(req=>auth.register(kind,req.input),201));
  r.post('/auth/login/'+segment,limit,validate(V.login),respond(req=>auth.login(kind,req.input)));
 }
 r.post('/auth/password-reset/request',limit,validate(V.emailRequest),unavailable);
 r.post('/auth/password-reset/confirm',limit,validate(V.resetPassword),unavailable);
 r.post('/auth/email-verification/confirm',limit,validate(V.tokenUse),unavailable);
 r.get('/google/oauth/callback',limit,async(req,res)=>{
  const cookie=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('ewatch_google='))?.slice(14);
  res.clearCookie('ewatch_google',{path:'/api/v1/google/oauth/callback',httpOnly:true,sameSite:'lax',secure:config.google?.redirectUri?.startsWith('https:')});
  try{await google.callback(req.query,cookie);res.type('html').send('<!doctype html><meta charset="utf-8"><title>E-Watch authorization</title><p>Google authorization completed. You can close this tab and return to E-Watch.</p>')}catch(error){const message=String(error.status?error.message:'Google authorization could not be completed.').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));res.status(error.status||500).type('html').send('<!doctype html><meta charset="utf-8"><title>E-Watch authorization</title><p>'+message+'</p><p>Return to E-Watch and reconnect. No submission was verified by this request.</p>')}
 });
 r.use(authenticate(auth));
 r.post('/google/oauth/start',limit,respond(async req=>{
  if(!req.headers.origin||!config.origins.includes(req.headers.origin))fail(403,'ORIGIN_FORBIDDEN','Start authorization from an allowed E-Watch origin.');
  if(Object.keys(req.body).some(k=>k!=='allowReplace')||req.body.allowReplace!==undefined&&typeof req.body.allowReplace!=='boolean')fail(422,'INVALID_INPUT','Invalid authorization options.');
  const {authorizationUrl,browser}=await google.start(req.user,req.body.allowReplace===true);
  req.res.cookie('ewatch_google',browser,{httpOnly:true,sameSite:'lax',secure:config.google?.redirectUri?.startsWith('https:'),maxAge:600000,path:'/api/v1/google/oauth/callback'});return {authorizationUrl};
 }));
 r.get('/google/connection',teacher,respond(req=>google.status(req.user)));
 r.delete('/google/connection',teacher,respond(req=>google.disconnect(req.user)));

 r.post('/auth/logout',validate(V.empty),respond(req=>auth.logout(req.user)));
 r.get('/auth/me',respond(req=>auth.profile(req.user.id)));
 r.get('/users/me',respond(req=>auth.profile(req.user.id)));
 r.get('/profile',respond(req=>auth.profile(req.user.id)));
 r.patch('/profile',respond(req=>auth.updateProfile(req.user,parse(req.user.role==='Teacher'?V.teacherProfile:V.studentProfile,req.body))));
 r.post('/profile/password',limit,validate(V.passwordChange),respond(req=>auth.changePassword(req.user,req.input)));
 r.get('/profile/verification',respond(req=>({emailVerified:req.user.emailVerified,emailDeliveryConfigured:false})));
 r.post('/auth/email-verification/request',validate(V.empty),unavailable);
 r.get('/workspace',teacher,respond(req=>workspace.frontendWorkspace(req.user)));
 // Validate filters before using them to build SQL.
 const query=(req,res,next)=>{req.filters=parse(V.query,req.query);next();};
 r.param('id',(req,res,next,value)=>{parse(V.identifier,value);next();});
 r.param('studentId',(req,res,next,value)=>{parse(V.identifier,value);next();});
 r.get('/examinations/:id/google-form',teacher,respond(req=>google.formStatus(req.user,req.params.id)));
 r.post('/examinations/:id/google-form',teacher,respond(req=>{if(typeof req.body.formId!=='string'||req.body.formId.length>2048||Object.keys(req.body).some(k=>k!=='formId'))fail(422,'INVALID_INPUT','Enter the Google Form editor URL or API ID.');return google.link(req.user,req.params.id,req.body.formId)}));
 r.post('/examinations/:id/submissions/sync',teacher,respond(req=>{if(Object.keys(req.body).some(k=>k!=='full')||req.body.full!==undefined&&typeof req.body.full!=='boolean')fail(422,'INVALID_INPUT','Invalid synchronization options.');return google.sync(req.user,req.params.id,{full:req.body.full===true})}));
 r.get('/examinations/:id/submissions/sync-history',teacher,query,respond(req=>google.history(req.user,req.params.id,req.filters)));
 r.get('/examinations/:id/submissions/responses',teacher,query,respond(req=>google.responses(req.user,req.params.id,req.filters)));
 r.get('/classes',teacher,query,respond(req=>workspace.classes(req.user,req.filters)));
 r.post('/classes',teacher,validate(V.classroom),respond(req=>workspace.createClass(req.user,req.input),201));
 r.get('/classes/:id',teacher,respond(req=>workspace.classDetails(req.user,req.params.id)));
 r.patch('/classes/:id',teacher,validate(V.classroomUpdate),respond(req=>workspace.updateClass(req.user,req.params.id,req.input)));
 r.post('/classes/:id/archive',teacher,validate(V.empty),respond(req=>workspace.archiveClass(req.user,req.params.id,true)));
 r.post('/classes/:id/restore',teacher,validate(V.empty),respond(req=>workspace.archiveClass(req.user,req.params.id,false)));
 r.get('/classes/:id/students',teacher,query,respond(req=>workspace.roster(req.user,req.params.id,req.filters)));
 r.post('/classes/:id/enrollments',teacher,validate(V.enrollRegistered),respond(req=>workspace.enrollRegistered(req.user,req.params.id,req.input),201));
 r.delete('/classes/:id/enrollments/:studentId',teacher,respond(req=>workspace.removeStudent(req.user,req.params.id,req.params.studentId)));
 r.get('/enrollments',student,query,respond(req=>workspace.enrollments(req.user,req.filters)));
 r.get('/examinations',query,respond(req=>workspace.examinations(req.user,req.filters)));
 r.post('/examinations',teacher,validate(V.examination),respond(req=>workspace.createExam(req.user,req.input),201));
 r.get('/examinations/code/:code',student,respond(req=>workspace.lookup(req.user,parse(V.identifier,req.params.code))));
 r.get('/examinations/:id',respond(req=>workspace.examDetails(req.user,req.params.id)));
 r.get('/examinations/:id/status',respond(async req=>{const e=await workspace.examDetails(req.user,req.params.id);return {examId:e.id,status:e.status};}));
 r.patch('/examinations/:id',teacher,validate(V.examinationUpdate),respond(req=>workspace.updateExam(req.user,req.params.id,req.input)));
 r.post('/examinations/:id/archive',teacher,validate(V.empty),respond(req=>workspace.archiveExam(req.user,req.params.id)));
 r.post('/examinations/:id/cancel',teacher,validate(V.empty),respond(req=>workspace.cancelExam(req.user,req.params.id)));
 r.get('/examinations/:id/assignments',teacher,query,respond(req=>workspace.assignments(req.user,req.params.id,req.filters)));
 r.post('/examinations/:id/assignments',teacher,validate(V.enrollment),respond(req=>workspace.assign(req.user,req.params.id,req.input.studentId,true),201));
 r.delete('/examinations/:id/assignments/:studentId',teacher,respond(req=>workspace.assign(req.user,req.params.id,req.params.studentId,false)));
 r.post('/examinations/:id/monitoring/start',teacher,validate(V.empty),respond(req=>workspace.start(req.user,req.params.id)));
 r.post('/examinations/:id/monitoring/end',teacher,validate(V.empty),respond(req=>workspace.end(req.user,req.params.id)));
 r.get('/examinations/:id/monitoring/active',respond(req=>workspace.activeSession(req.user,req.params.id)));
 r.get('/examinations/:id/monitoring-sessions',query,respond(req=>workspace.sessions(req.user,req.params.id,req.filters)));
 r.get('/monitoring-sessions/:id',respond(req=>workspace.session(req.user,req.params.id)));
 r.post('/examinations/:id/attempts',student,validate(V.consent),respond(req=>workspace.join(req.user,req.params.id,req.input),201));
 r.get('/attempts',query,respond(req=>workspace.attempts(req.user,req.filters)));
 r.get('/attempts/:id',respond(req=>workspace.attempt(req.user,req.params.id)));
 r.get('/attempts/:id/submission-declaration',respond(req=>declarations.get(req.user,req.params.id)));
 r.post('/attempts/:id/submission-declaration',student,validate(V.submissionDeclaration),respond(req=>declarations.declare(req.user,req.params.id,req.input)));
 r.post('/attempts/:id/end',student,validate(V.finish),respond(req=>workspace.finish(req.user,req.params.id,req.input)));
 r.post('/monitoring-events',student,validate(V.eventBatch),respond(req=>workspace.ingest(req.user,req.input.events)));
 r.get('/examinations/:id/events',query,respond(req=>workspace.eventHistory(req.user,req.params.id,req.filters)));
 r.get('/notifications',query,respond(req=>workspace.notifications(req.user,req.filters)));
 r.post('/notifications/read-all',validate(V.empty),respond(req=>workspace.markAll(req.user)));
 r.delete('/notifications',respond(req=>workspace.clearNotifications(req.user)));
 r.post('/notifications/:id/read',validate(V.empty),respond(req=>workspace.readNotification(req.user,req.params.id)));
 r.get('/dashboard',teacher,respond(req=>workspace.dashboard(req.user)));
 r.get('/reports/overview',teacher,respond(req=>workspace.overview(req.user)));
 r.get('/reports',teacher,query,respond(req=>workspace.reports(req.user,req.filters)));
 r.get('/reports/:id',teacher,respond(req=>workspace.summary(req.user,req.params.id)));
 r.get('/reports/:id/students',teacher,query,respond(req=>workspace.studentActivity(req.user,req.params.id,req.filters)));
 return r;
}
