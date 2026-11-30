// Serve only Teacher assets. Keep the backend and .env private.
import {createServer} from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const defaultRoot=fileURLToPath(new URL('../../frontend/teacher-web/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.ttf':'font/ttf','.woff2':'font/woff2'};
export function teacherServer({root=defaultRoot}={}){
 const resolvedRoot=realpath(root);
 return createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','same-origin');
  if(!['GET','HEAD'].includes(req.method)){res.setHeader('Allow','GET, HEAD');res.writeHead(405);return res.end('Method not allowed.');}
  try{
   const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
   if(pathname.includes('\\')||pathname.includes('\0')||pathname.split('/').some(s=>s.startsWith('.')))throw Error('Path rejected');
   const base=await resolvedRoot,target=await realpath(path.resolve(base,'.'+(pathname==='/'?'/index.html':pathname))),relative=path.relative(base,target);
   if(relative.startsWith('..')||path.isAbsolute(relative)||!types[path.extname(target).toLowerCase()]||!(await stat(target)).isFile())throw Error('Path rejected');
   const body=await readFile(target);res.setHeader('Content-Type',types[path.extname(target).toLowerCase()]);res.setHeader('Content-Length',body.length);res.writeHead(200);res.end(req.method==='HEAD'?undefined:body);
  }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Resource not found.');}
 });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const port=Number(process.env.WEB_PORT||5500);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid WEB_PORT');
 const server=teacherServer();server.on('error',()=>{console.error('Teacher server could not start. Check WEB_PORT and whether it is already in use.');process.exitCode=1;});
 server.listen(port,'127.0.0.1',()=>console.log('Teacher Website: http://127.0.0.1:'+port));
 const stop=()=>server.close(()=>process.exit(0));process.on('SIGINT',stop);process.on('SIGTERM',stop);
}
