import {googleConfiguration} from '../services/google-client.js';
export function configuration(env=process.env){
  const integer=(name,fallback,min,max)=>{const n=Number(env[name]??fallback);if(!Number.isInteger(n)||n<min||n>max)throw Error('Invalid '+name);return n;};
  const mode=env.NODE_ENV||'development',secret=env.SESSION_SECRET||'';
  if(!['development','test','production'].includes(mode))throw Error('Invalid NODE_ENV');
  if(secret.length<32||mode==='production'&&secret.startsWith('replace-'))throw Error('SESSION_SECRET must contain at least 32 secret characters.');
  const database=env.DB_NAME||'ewatch';if(!/^[A-Za-z0-9_]{1,64}$/.test(database))throw Error('Invalid DB_NAME');
  const origins=(env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
  for(const origin of origins){const u=new URL(origin);if(!['http:','https:','chrome-extension:'].includes(u.protocol)||u.username||u.password||u.search||u.hash||origin.includes('*')||origin!==u.protocol+'//'+u.host)throw Error('ALLOWED_ORIGINS must contain exact origins.');}
  if(mode==='production'&&origins.some(o=>o.startsWith('http:')))throw Error('Production web origins require HTTPS.');
  const trustProxyHops=integer('TRUST_PROXY_HOPS',0,0,10);
  const heartbeatIntervalMs=integer('HEARTBEAT_INTERVAL_MS',20000,100,25000),heartbeatTimeoutMs=integer('HEARTBEAT_TIMEOUT_MS',65000,500,300000);if(heartbeatTimeoutMs<=heartbeatIntervalMs*2)throw Error('Heartbeat timeout must exceed two heartbeat intervals.');
  return {google:googleConfiguration(env),heartbeatIntervalMs,heartbeatTimeoutMs,disconnectGraceMs:integer('DISCONNECT_GRACE_MS',5000,0,60000),presenceSweepMs:integer('PRESENCE_SWEEP_MS',5000,100,60000),mode,host:env.HOST||'127.0.0.1',port:integer('PORT',3000,1,65535),secret,origins,trustProxyHops,ttl:integer('SESSION_TTL_SECONDS',28800,60,604800),idle:integer('SESSION_IDLE_SECONDS',1800,60,86400),authLimit:integer('AUTH_RATE_LIMIT',10,1,10000),requireVerified:env.REQUIRE_VERIFIED_EMAIL===undefined?mode==='production':env.REQUIRE_VERIFIED_EMAIL==='true',db:{host:env.DB_HOST||'127.0.0.1',port:integer('DB_PORT',3306,1,65535),database,user:env.DB_USER||'ewatch_app',password:env.DB_PASSWORD||'',timezone:'Z',dateStrings:true,connectionLimit:10,multipleStatements:false}};
}
