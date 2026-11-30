import {configuration} from './config/env.js';
import {database} from './repositories/database.js';
import {createApp} from './app.js';
const config=configuration(),db=database(config.db);await db.execute('SELECT 1');
const server=createApp({db,config}).listen(config.port,config.host,()=>console.log('E-Watch API listening on port '+config.port));
let stopping=false;async function stop(){if(stopping)return;stopping=true;server.close(async()=>{await db.close();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
