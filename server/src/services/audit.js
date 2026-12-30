// Callers supply explicit public fields only. Never pass a request or a raw user row.
export function audit(db, userId, action, recordId = null, before = null, after = null, reason = null) {
  db.prepare(
    `INSERT INTO audit_logs(user_id,action,record_id,previous_value,new_value,reason)
    VALUES(?,?,?,?,?,?)`
  ).run(
    userId,
    action,
    recordId,
    before == null ? null : JSON.stringify(before),
    after == null ? null : JSON.stringify(after),
    reason
  );
}
