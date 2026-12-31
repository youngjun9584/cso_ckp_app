import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestContext } from './helpers.js';
import { deleteAccount, purgeDeletedAccounts } from '../src/domain/users/deletion.js';

describe('permanent account deletion', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestApp({now:'2026-11-23T03:00:00Z'});
    await t.db.query(`CREATE TABLE calculate(idx varchar(100) PRIMARY KEY, manager varchar(100), reg_ymd date);
      CREATE TABLE edi_backup(LIKE edi INCLUDING ALL);
      CREATE TABLE one_to_one_inquiry(idx serial PRIMARY KEY,user_id text,contents text);`);
  });
  afterAll(async () => {await t?.close();});
  async function account(id:string, approved=true) {
    await t.db.query(`INSERT INTO sys_app_usr_mng(usr_id,usr_pwd,usr_nam,phone,email,apr_yn)
      SELECT $1,usr_pwd,'삭제 테스트','010-0000-0000','test@example.com',$2 FROM sys_app_usr_mng WHERE usr_id='ckp_demo'`,[id,approved?'Y':'N']);
  }
  it('requires explicit confirmation and rejects incorrect credentials without changing the account',async()=>{
    await account('del_confirm');
    const no = await t.app.inject({method:'POST',url:'/v1/auth/delete-account',payload:{usrId:'del_confirm',password:'demo1234'}});
    expect(no.statusCode).toBe(400);
    const bad = await t.app.inject({method:'POST',url:'/v1/auth/delete-account',payload:{usrId:'del_confirm',password:'wrong',confirm:'DELETE'}});
    expect(bad.statusCode).toBe(401);
    expect((await t.db.query("SELECT 1 FROM sys_app_usr_mng WHERE usr_id='del_confirm'")).rowCount).toBe(1);
  });
  it('deletes a pending account without approval or a new password',async()=>{
    await account('del_pending',false);
    const res=await t.app.inject({method:'POST',url:'/v1/auth/delete-account',payload:{usrId:'del_pending',password:'demo1234',confirm:'DELETE'}});
    expect(res.statusCode).toBe(200);
    expect(res.json().deleted).toBe(true);
    expect((await t.db.query("SELECT 1 FROM sys_app_usr_mng WHERE usr_id='del_pending'")).rowCount).toBe(0);
  });
  it('removes the complete profile and sessions; retained records cannot be inherited by a reused ID',async()=>{
    await account('del_active');
    const login=await t.loginAs('del_active');
    await t.db.query("INSERT INTO calculate VALUES ('del_active_202611_f','del_active','2026-11-01')");
    await t.db.query("INSERT INTO one_to_one_inquiry(user_id,contents) VALUES ('del_active','personal information')");
    const res=await t.app.inject({method:'POST',url:'/v1/auth/delete-account',headers:login.headers,payload:{confirm:'DELETE',usrId:'ckp_demo'}});
    expect(res.statusCode).toBe(200);
    expect((await t.db.query("SELECT 1 FROM sys_app_usr_mng WHERE usr_id='del_active'")).rowCount).toBe(0);
    expect((await t.db.query("SELECT 1 FROM sys_app_usr_mng WHERE usr_id='ckp_demo'")).rowCount).toBe(1);
    expect((await t.db.query("SELECT 1 FROM ckp_app_refresh_token WHERE usr_id='del_active'")).rowCount).toBe(0);
    expect((await t.db.query("SELECT 1 FROM one_to_one_inquiry WHERE user_id='del_active'")).rowCount).toBe(0);
    const retained=(await t.db.query<{manager:string;idx:string}>("SELECT manager,idx FROM calculate")).rows[0]!;
    expect(retained.manager).toMatch(/^deleted_/); expect(retained.idx).not.toContain('del_active');
    expect((await t.app.inject({method:'GET',url:'/v1/auth/me',headers:login.headers})).statusCode).toBe(401);
    expect((await t.app.inject({method:'POST',url:'/v1/auth/refresh',payload:{refreshToken:login.refreshToken}})).statusCode).toBe(401);
    const check=await t.app.inject({method:'GET',url:'/v1/auth/check-id?usrId=del_active'});
    expect(check.json().available).toBe(false);
  });
  it('rejects a deleted account even when another server still has its approved profile cached', async () => {
    await account('del_cached');
    const login = await t.loginAs('del_cached');
    expect((await t.app.inject({ method: 'GET', url: '/v1/auth/me', headers: login.headers })).statusCode).toBe(200);
    await deleteAccount(t.db, 'del_cached', t.clock.now(), 2592000);
    expect((await t.app.inject({ method: 'GET', url: '/v1/auth/me', headers: login.headers })).statusCode).toBe(401);
  });
  it('expires only deleted users records at six calendar months / one year; object failures are retried',async()=>{
    await account('del_retention');
    await t.storage.put('expiry/old.jpg',Buffer.from('old'),'image/jpeg');
    await t.storage.put('expiry/new.jpg',Buffer.from('new'),'image/jpeg');
    await t.db.query(`INSERT INTO edi(user_id,reg_ymd,aws_url) VALUES
      ('del_retention','2026-05-23',$1),('del_retention','2026-05-24',$2),('ckp_demo','2020-01-01',NULL)`,[t.storage.publicUrl('expiry/old.jpg'),t.storage.publicUrl('expiry/new.jpg')]);
    await t.db.query("INSERT INTO sales(manager,reg_ymd) VALUES ('del_retention','2025-11-23'),('del_retention','2025-11-24'),('ckp_demo','2020-01-01')");
    await deleteAccount(t.db,'del_retention',t.clock.now(),2592000);
    const original=t.storage.delete.bind(t.storage);
    t.storage.delete=async()=>{throw new Error('temporary storage failure');};
    const failed=await purgeDeletedAccounts(t.db,t.storage,t.clock.now());
    expect(failed.failed).toBe(1);
    expect((await t.db.query('SELECT 1 FROM ckp_app_object_deletion')).rowCount).toBe(1);
    expect((await t.db.query("SELECT 1 FROM sales WHERE manager LIKE 'deleted_%'")).rowCount).toBe(1);
    expect((await t.db.query("SELECT 1 FROM sales WHERE manager='ckp_demo' AND reg_ymd='2020-01-01'")).rowCount).toBe(1);
    t.storage.delete=original;
    expect((await purgeDeletedAccounts(t.db,t.storage,t.clock.now())).objectsDeleted).toBe(1);
    expect(await t.storage.getBuffer('expiry/old.jpg')).toBeNull();
    expect(await t.storage.getBuffer('expiry/new.jpg')).not.toBeNull();
  });
  it('rolls back profile deletion if a retention update fails',async()=>{
    await account('del_rollback');
    await t.db.query("ALTER TABLE calculate ADD CONSTRAINT fail_retention CHECK(manager NOT LIKE 'deleted_%') NOT VALID");
    await t.db.query("INSERT INTO calculate VALUES ('del_rollback_x','del_rollback','2026-11-23')");
    await expect(deleteAccount(t.db,'del_rollback',t.clock.now(),2592000)).rejects.toThrow();
    expect((await t.db.query("SELECT 1 FROM sys_app_usr_mng WHERE usr_id='del_rollback'")).rowCount).toBe(1);
    await t.db.query('ALTER TABLE calculate DROP CONSTRAINT fail_retention');
  });
});
