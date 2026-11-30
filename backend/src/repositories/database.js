import mysql from 'mysql2/promise';
export function database(options){
 const pool=mysql.createPool({...options,charset:'utf8mb4'});
 const prepare=async connection=>{await connection.query("SET time_zone = '+00:00'");await connection.query("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION'");};
 const execute=async(sql,values=[])=>{const c=await pool.getConnection();try{await prepare(c);const [rows]=await c.execute(sql,values);return rows;}finally{c.release();}};
 const transaction=async(work,readOnly=false)=>{const c=await pool.getConnection();try{await prepare(c);if(readOnly){await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');await c.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY')}else await c.beginTransaction();const tx={execute:async(sql,values=[])=>{const [rows]=await c.execute(sql,values);return rows;}};const value=await work(tx);await c.commit();return value;}catch(error){await c.rollback();throw error;}finally{c.release();}};
 return {execute,transaction,snapshot:work=>transaction(work,true),pool,close:()=>pool.end()};
}
