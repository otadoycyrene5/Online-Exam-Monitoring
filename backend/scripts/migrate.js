import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {configuration} from '../src/config/env.js';
import {database} from '../src/repositories/database.js';
export async function migrate(db){
 const c=await db.pool.getConnection();try{
  const [[version]]=await c.query('SELECT VERSION() version');if(/MariaDB/i.test(version.version)||Number(version.version.split('.')[0])<8)throw Error('MySQL 8 or newer is required.');
  const [[lock]]=await c.query("SELECT GET_LOCK(CONCAT(DATABASE(),':ewatch:migrate'),10) acquired");if(!lock.acquired)throw Error('Another migration is running.');
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(200) PRIMARY KEY,checksum CHAR(64) NOT NULL,applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)) ENGINE=InnoDB');
  const folder=new URL('../database/migrations/',import.meta.url);
  for(const file of (await fs.readdir(folder)).filter(f=>f.endsWith('.sql')).sort()){
   const sql=await fs.readFile(new URL(file,folder),'utf8'),checksum=createHash('sha256').update(sql).digest('hex');const [rows]=await c.execute('SELECT checksum FROM schema_migrations WHERE name=?',[file]);
   if(rows.length){if(rows[0].checksum!==checksum)throw Error('Applied migration checksum changed: '+file);continue;}
   for(const statement of sql.split('-- statement').map(s=>s.trim()).filter(Boolean))await c.query(statement);
   await c.execute('INSERT INTO schema_migrations(name,checksum) VALUES(?,?)',[file,checksum]);
  }
 }finally{try{await c.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(),':ewatch:migrate'))")}finally{c.release()}}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const db=database(configuration().db);try{await migrate(db);console.log('Migrations applied.');}finally{await db.close();}}
