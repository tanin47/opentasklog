import { DatabaseSync } from 'node:sqlite'
import { migrate } from 'node-jmigrate'
import m1 from './migrations/1.sql'
import m2 from './migrations/2.sql'
import m3 from './migrations/3.sql'
import m4 from './migrations/4.sql'

const scripts = [m1, m2, m3, m4]

export const SCHEMA_VERSION = scripts.length

export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export const isJMigrateTable = (name: string) => name.startsWith('jmigrate_')

export function schemaVersion(db: DatabaseSync): number {
  return (db.prepare('SELECT COUNT(*) AS count FROM jmigrate_already_migrated_script').get() as { count: number }).count
}

export async function openDatabase(path: string, allowExecutingDownScripts: boolean, upTo: number = scripts.length): Promise<DatabaseSync> {
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
    await migrate({ database: db, scripts: scripts.slice(0, upTo), allowExecutingDownScripts })
    return db
  } catch (e) {
    db.close()
    throw e
  }
}
