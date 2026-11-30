import {randomUUID,randomBytes,createHash,createHmac} from 'node:crypto';
export const id=()=>randomUUID();
export const code=()=>'EW-'+randomBytes(8).toString('hex').toUpperCase();
export const utc=value=>value==null?null:new Date(typeof value==='string'&&!/(?:Z|[+-]\d\d:\d\d)$/.test(value)?value.replace(' ','T')+'Z':value).toISOString();
export const sqlTime=value=>new Date(value).toISOString().slice(0,23).replace('T',' ');
export const tokenHash=(token,secret)=>createHmac('sha256',secret).update(token).digest('hex');
export const opaqueToken=()=>randomBytes(32).toString('base64url');
export const json=value=>typeof value==='string'?JSON.parse(value):value;
export function canonical(value){if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value;}
export const fingerprint=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
export const page=query=>({limit:Math.min(100,Math.max(1,Number(query.limit)||10)),page:Math.max(1,Number(query.page)||1),offset:(Math.max(1,Number(query.page)||1)-1)*Math.min(100,Math.max(1,Number(query.limit)||10))});
