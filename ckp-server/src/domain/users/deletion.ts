import { createHash, randomUUID } from 'node:crypto';
import type { Db, Queryable } from '../../db/pool.js';
import type { Storage } from '../../storage/index.js';
import { AppError } from '../../lib/errors.js';

export const deletionIdHash = (id: string): string => createHash('sha256').update(id.trim().toLowerCase()).digest('hex');

export async function loginDeleted(q: Queryable, id: string, now: Date): Promise<boolean> {
  const ready = await q.query<{ ready: boolean }>("SELECT to_regclass('public.ckp_app_deleted_login') IS NOT NULL AS ready");
  if (!ready.rows[0]?.ready) return false;
  return (await q.query('SELECT 1 FROM public.ckp_app_deleted_login WHERE id_hash=$1 AND expires_at >= $2', [deletionIdHash(id), now])).rowCount > 0;
}

/** Hold this row lock throughout a write so deletion cannot race an in-flight upload/submission. */
export async function lockAccount(q: Queryable, id: string): Promise<void> {
  const row = await q.query("SELECT 1 FROM public.sys_app_usr_mng WHERE usr_id=$1 AND apr_yn='Y' FOR SHARE", [id]);
  if (!row.rowCount) throw new AppError('UNAUTHORIZED', '계정이 삭제되었거나 사용할 수 없습니다.');
}

async function tables(q: Queryable): Promise<Set<string>> {
  return new Set((await q.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).rows.map(r => r.table_name));
}

/** Permanent profile deletion; retained business rows use an unrelated random identifier. */
export async function deleteAccount(db: Db, id: string, now: Date, tokenLifetimeSec: number): Promise<void> {
  await db.tx(async q => {
    const available = await tables(q);
    if (!available.has('ckp_app_deleted_account')) throw new AppError('SCHEMA_NOT_READY');
    await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`ckp_app:register:${id.toLowerCase()}`]);
    const user = await q.query('SELECT usr_id FROM public.sys_app_usr_mng WHERE usr_id=$1 FOR UPDATE', [id]);
    if (!user.rowCount) throw new AppError('UNAUTHORIZED');
    const subject = `deleted_${randomUUID().replaceAll('-', '')}`;
    await q.query('INSERT INTO public.ckp_app_deleted_account VALUES ($1,$2)', [subject, now]);
    await q.query(`INSERT INTO public.ckp_app_deleted_login VALUES ($1,$2)
      ON CONFLICT (id_hash) DO UPDATE SET expires_at=EXCLUDED.expires_at`,
      [deletionIdHash(id), new Date(now.getTime() + (tokenLifetimeSec + 86400) * 1000)]);
    for (const [table, column] of [
      ['edi','user_id'], ['edi_backup','user_id'], ['sales','manager'], ['calculate','manager'],
      ['ckp_app_edi_upload','usr_id'], ['ckp_app_edi_submission','usr_id'],
    ]) {
      if (available.has(table!)) await q.query(`UPDATE public.${table} SET ${column}=$2 WHERE ${column}=$1`, [id, subject]);
    }
    // calculate.idx embeds the login ID in the legacy application.
    if (available.has('calculate')) await q.query(`UPDATE public.calculate SET idx=$2 || substring(idx from length($1)+1)
      WHERE manager=$2 AND left(idx,length($1)+1)=$1 || '_'`, [id,subject]);
    // Client records belong to CKP; remove the departing user's assignment, not the client's business record.
    await q.query("UPDATE public.mannager_by_hospital SET user_id='' WHERE user_id=$1", [id]);
    for (const [table,column] of [
      ['manager','user_id'], ['one_to_one_inquiry','user_id'], ['move_hospital','user_id'],
      ['possible_deal','user_id'], ['ckp_app_refresh_token','usr_id'],
    ]) {
      if (available.has(table!)) await q.query(`DELETE FROM public.${table} WHERE ${column}=$1`, [id]);
    }
    // sys_menu_usr_map belongs to administrator accounts; do not remove an unrelated administrator's roles.
    await q.query('DELETE FROM public.sys_app_usr_mng WHERE usr_id=$1', [id]);
  });
}

/** Only data of deleted accounts is processed. Failed object deletes remain in the durable outbox. */
export async function purgeDeletedAccounts(db: Db, storage: Storage, now: Date): Promise<{ objectsDeleted: number; failed: number }> {
  await db.tx(async q => {
    await q.query("SELECT pg_advisory_xact_lock(hashtext('ckp_app:retention'))");
    const available = await tables(q);
    if (!available.has('ckp_app_deleted_account')) return;
    // Missing historical dates expire immediately, instead of silently retaining them forever.
    for (const table of ['edi','edi_backup']) {
      if (!available.has(table)) continue;
      const expired = await q.query<{idx: number; aws_url: string | null}>(`SELECT e.idx,e.aws_url FROM public.${table} e
        JOIN public.ckp_app_deleted_account d ON d.subject=e.user_id
        WHERE e.reg_ymd IS NULL OR e.reg_ymd + interval '6 months' <= ($1::timestamptz AT TIME ZONE 'Asia/Seoul')`, [now]);
      for (const row of expired.rows) {
        if (row.aws_url) {
          const key = storage.keyFromUrl(row.aws_url);
          if (!key) throw new Error('Retained EDI image uses an unconfigured storage location');
          // A legacy copied image may still belong to another account. Do not delete their shared object.
          const shared = await q.query(`SELECT 1 FROM public.edi WHERE aws_url=$1 AND user_id NOT IN (SELECT subject FROM public.ckp_app_deleted_account) LIMIT 1`, [row.aws_url]);
          if (!shared.rowCount) await q.query('INSERT INTO public.ckp_app_object_deletion(object_key) VALUES ($1) ON CONFLICT DO NOTHING', [key]);
        }
        if (table === 'edi') {
          if (available.has('edi_ocr_result')) await q.query('DELETE FROM public.edi_ocr_result WHERE source_idx=$1', [row.idx]);
          await q.query('DELETE FROM public.ckp_app_edi_submission_photo WHERE edi_idx=$1', [row.idx]);
        }
        await q.query(`DELETE FROM public.${table} WHERE idx=$1 AND user_id IN (SELECT subject FROM public.ckp_app_deleted_account) AND (reg_ymd IS NULL OR reg_ymd + interval '6 months' <= ($2::timestamptz AT TIME ZONE 'Asia/Seoul'))`, [row.idx,now]);
      }
    }
    const uploads = await q.query<{upload_id:string;object_key:string;thumb_key:string|null}>(`SELECT u.upload_id,u.object_key,u.thumb_key
      FROM public.ckp_app_edi_upload u JOIN public.ckp_app_deleted_account d ON d.subject=u.usr_id
      WHERE u.status <> 'USED' OR u.created_at + interval '6 months' <= $1`, [now]);
    for (const u of uploads.rows) {
      for (const key of [u.object_key,u.thumb_key]) if (key) await q.query('INSERT INTO public.ckp_app_object_deletion(object_key) VALUES ($1) ON CONFLICT DO NOTHING',[key]);
      await q.query('DELETE FROM public.ckp_app_edi_submission_photo WHERE upload_id=$1',[u.upload_id]);
      await q.query('DELETE FROM public.ckp_app_edi_upload WHERE upload_id=$1',[u.upload_id]);
    }
    await q.query(`DELETE FROM public.ckp_app_edi_submission s USING public.ckp_app_deleted_account d
      WHERE s.usr_id=d.subject AND s.created_at + interval '6 months' <= $1`,[now]);
    for (const table of ['sales','calculate']) {
      if (available.has(table)) await q.query(`DELETE FROM public.${table} s USING public.ckp_app_deleted_account d
        WHERE s.manager=d.subject AND (s.reg_ymd IS NULL OR s.reg_ymd + interval '1 year' <= ($1::timestamptz AT TIME ZONE 'Asia/Seoul'))`,[now]);
    }
    await q.query('DELETE FROM public.ckp_app_deleted_login WHERE expires_at < $1',[now]);
    // Keep only random subjects with remaining retained business rows.
    const refs = [['edi','user_id'],['edi_backup','user_id'],['sales','manager'],['calculate','manager'],['ckp_app_edi_upload','usr_id'],['ckp_app_edi_submission','usr_id']]
      .filter(([table]) => available.has(table!)).map(([table,col])=>`NOT EXISTS(SELECT 1 FROM public.${table} r WHERE r.${col}=d.subject)`);
    await q.query(`DELETE FROM public.ckp_app_deleted_account d WHERE ${refs.join(' AND ')}`);
  });
  let objectsDeleted=0,failed=0;
  const pending = await db.query<{object_key:string}>('SELECT object_key FROM public.ckp_app_object_deletion ORDER BY queued_at LIMIT 1000');
  for (const row of pending.rows) {
    try {
      const url = storage.publicUrl(row.object_key);
      const refs = await db.query(`SELECT 1 FROM public.edi WHERE aws_url=$1
        UNION ALL SELECT 1 FROM public.ckp_app_edi_upload WHERE object_key=$2 OR thumb_key=$2 LIMIT 1`, [url,row.object_key]);
      if (refs.rowCount) continue;
      const backup = await db.query<{present:boolean}>("SELECT to_regclass('public.edi_backup') IS NOT NULL AS present");
      if (backup.rows[0]?.present && (await db.query('SELECT 1 FROM public.edi_backup WHERE aws_url=$1 LIMIT 1',[url])).rowCount) continue;
      await storage.delete(row.object_key);
      await db.query('DELETE FROM public.ckp_app_object_deletion WHERE object_key=$1',[row.object_key]);
      objectsDeleted++;
    } catch { failed++; }
  }
  return {objectsDeleted,failed};
}
