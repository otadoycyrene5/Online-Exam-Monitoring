import {monitoringEventTypes} from './services/event-counts.js';
import express from 'express';
import {declarationService} from './services/declarations.js';
import {googleService} from './services/google.js';
import helmet from 'helmet';
import cors from 'cors';
import {randomUUID} from 'node:crypto';
import {api} from './routes/api.js';
import {authService} from './services/auth.js';
import {workspaceService} from './services/workspace.js';
import {ApiError} from './utils/errors.js';
import {EventEmitter} from 'node:events';
import {attachRealtime} from './realtime.js';
export function createApp({db,config,publish,logger=console,googleDependencies={}}){
 const app=express();app.disable('x-powered-by');
 if(config.trustProxyHops)app.set('trust proxy',config.trustProxyHops);
 const bus=new EventEmitter(),auth=authService(db,config),workspace=workspaceService(db,config,{publish:(kind,payload)=>{bus.emit('change',kind,payload);publish?.(kind,payload)}});
 const google=googleService(db,config,workspace,{...googleDependencies,publish:(kind,payload)=>{bus.emit('change',kind,payload);publish?.(kind,payload)}});app.locals.google=google;const declarations=declarationService(db,workspace,{publish:(kind,payload)=>{bus.emit('change',kind,payload);publish?.(kind,payload)}});
 const listen=app.listen.bind(app);
 app.use((req,res,next)=>{res.once('finish',()=>{if(res.statusCode<300&&req.user?.role==='Teacher'&&['POST','PATCH','DELETE'].includes(req.method)&&/^\/api\/v1\/(classes|examinations)(\/|$)/.test(req.path)&&!req.path.includes('/monitoring/')&&!/\/(google-form|submissions)(\/|$)/.test(req.path))bus.emit('change','workspace.changed',{teacherId:req.user.id})});next()});
 app.listen=(...args)=>{const server=listen(...args),live=attachRealtime(server,{db,config,auth,workspace,bus,logger}),nativeClose=server.close.bind(server);app.locals.realtime=live;let pending=null;const timer=config.google?.configured?setInterval(()=>{if(!pending)pending=google.scheduled().catch(()=>{}).finally(()=>pending=null)},30000):null;timer?.unref();server.close=callback=>{server.close=nativeClose;clearInterval(timer);Promise.resolve(pending).then(()=>live.close()).then(()=>callback?.()).catch(error=>callback?.(error));return server};return server};
 app.use((req,res,next)=>{req.id=randomUUID();res.setHeader('X-Request-ID',req.id);res.setHeader('Cache-Control','no-store');next();});
 app.use(helmet());
 app.use('/api/v1/google/oauth/start',(req,res,next)=>{if(req.headers.origin&&config.origins.includes(req.headers.origin))res.setHeader('Access-Control-Allow-Credentials','true');next()});
 app.use(cors({origin:(origin,done)=>!origin||config.origins.includes(origin)?done(null,true):done(new ApiError(403,'ORIGIN_FORBIDDEN','This origin is not allowed.')),credentials:false,allowedHeaders:['Content-Type','Authorization'],methods:['GET','POST','PATCH','DELETE','OPTIONS']}));
 app.use(express.json({limit:'256kb',strict:true}));app.use((req,res,next)=>{req.body??={};next();});
 app.get('/health',(_req,res)=>res.json({data:{status:'ok',phase:4,realtime:{protocolVersion:1,activityFields:['tabActive','windowFocused','windowMinimized'],eventTypes:monitoringEventTypes}}}));
 app.get('/ready',async(req,res)=>{await db.execute('SELECT 1');res.json({data:{status:'ready'},requestId:req.id});});
 app.use('/api/v1',api({auth,workspace,config,google,declarations}));
 app.use((_req,_res,next)=>next(new ApiError(404,'NOT_FOUND','Endpoint not found.')));
 app.use((error,req,res,_next)=>{
  let status=500,code='INTERNAL_ERROR',message='The request could not be completed.';
  if(error instanceof ApiError){status=error.status;code=error.code;message=error.message;}
  else if(['ECONNREFUSED','ECONNRESET','ETIMEDOUT','PROTOCOL_CONNECTION_LOST','ER_CON_COUNT_ERROR','ER_TOO_MANY_USER_CONNECTIONS'].includes(error.code)){status=503;code='DATABASE_UNAVAILABLE';message='The database is temporarily unavailable. Please try again. Existing records have not been reset.';}
  else if(error.code==='ER_DUP_ENTRY'){status=409;code='DUPLICATE_RECORD';message='A record with these unique fields already exists.';}
  else if(['ER_NO_REFERENCED_ROW_2','ER_ROW_IS_REFERENCED_2'].includes(error.code)){status=409;code='RELATIONSHIP_CONFLICT';message='The requested relationship is invalid or protected.';}
  else if(error.code==='ER_SIGNAL_EXCEPTION'){status=422;code='CONSTRAINT_VIOLATION';message='A database value constraint was violated.';}
  else if(error.type==='entity.too.large'){status=413;code='BODY_TOO_LARGE';message='Request body is too large.';}
  else if(error.type==='entity.parse.failed'){status=400;code='INVALID_JSON';message='Invalid JSON request body.';}
  if(status>=500)logger.error({requestId:req.id,code:error.code||error.name},'Backend request failed');
  res.status(status).json({error:{code,message,...(error instanceof ApiError&&error.details?{details:error.details}:{})},requestId:req.id});
 });return app;
}
