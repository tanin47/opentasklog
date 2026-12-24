import * as fs from 'node:fs'
import { safeStorage } from 'electron'
import type { GoogleCalendarChoice, IntegrationSettings, MercuryAccount, MercurySendOptions, MercurySettingsInput } from '../shared/types'
import type { Api } from './api'
import { createMercury } from './mercury'

export interface StoredSettings {
  mercury?: { apiKey?: string; sandbox?: boolean; accountId?: string }
  backup?: { folder: string; bookmark?: string }
  notificationsExplained?: boolean
  dockTimer?: boolean
  meetingAlertMinutes?: number | null
  google?: { refreshToken?: string; account?: string; calendars?: GoogleCalendarChoice[]; lastSyncedAt?: number; error?: string }
}

export interface SettingsStore {
  read(): StoredSettings
  write(settings: StoredSettings): void
}

const ENCRYPTED_PREFIX = 'encrypted:'
const SECRETS = [
  ['mercury', 'apiKey', 'Mercury API key'],
  ['google', 'refreshToken', 'Google Calendar token'],
] as const

export async function openFileSettingsStore(file: string): Promise<SettingsStore> {
  let settings: StoredSettings = {}
  let reEncrypt = false
  try {
    settings = JSON.parse(await fs.promises.readFile(file, 'utf8'))
  } catch {
    settings = {}
  }
  for (const [section, field, name] of SECRETS) {
    const holder = settings[section] as Record<string, unknown> | undefined
    const value = holder?.[field]
    if (typeof value !== 'string' || !value.startsWith(ENCRYPTED_PREFIX)) continue
    try {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(value.slice(ENCRYPTED_PREFIX.length), 'base64'))
      holder![field] = decrypted.result
      reEncrypt ||= decrypted.shouldReEncrypt
    } catch (e) {
      console.error(`Failed to decrypt the ${name}`, e)
      delete holder![field]
    }
  }

  const encrypt = async (value: string) =>
    (await safeStorage.isAsyncEncryptionAvailable())
      ? ENCRYPTED_PREFIX + (await safeStorage.encryptStringAsync(value)).toString('base64')
      : value

  let saving = Promise.resolve()
  const save = (snapshot: StoredSettings) => {
    saving = saving
      .then(async () => {
        const stored = structuredClone(snapshot)
        for (const [section, field] of SECRETS) {
          const holder = stored[section] as Record<string, unknown> | undefined
          const value = holder?.[field]
          if (typeof value === 'string' && value) holder![field] = await encrypt(value)
        }
        await fs.promises.writeFile(file, JSON.stringify(stored, null, 2), { mode: 0o600 })
      })
      .catch((e) => console.error('Failed to save settings', e))
  }
  if (reEncrypt) save(structuredClone(settings))

  return {
    read: () => structuredClone(settings),
    write(next) {
      settings = structuredClone(next)
      save(structuredClone(next))
    },
  }
}

export function memorySettingsStore(): SettingsStore & { clear(): void } {
  let settings: StoredSettings = {}
  return {
    read: () => structuredClone(settings),
    write: (s) => (settings = structuredClone(s)),
    clear: () => (settings = {}),
  }
}

export type Integrations = ReturnType<typeof createIntegrations>

export function createIntegrations(api: Api, store: SettingsStore, fetchFn: typeof fetch) {
  const mercury = () => {
    const settings = store.read().mercury
    if (!settings?.apiKey) throw new Error('Add your Mercury API key in Settings first')
    return createMercury(fetchFn, settings.apiKey, settings.sandbox ?? false)
  }

  return {
    getIntegrationSettings(): IntegrationSettings {
      const m = store.read().mercury
      return {
        mercury: {
          configured: !!m?.apiKey,
          keyHint: m?.apiKey ? m.apiKey.slice(-4) : '',
          sandbox: m?.sandbox ?? false,
          accountId: m?.accountId ?? '',
        },
      }
    },

    saveMercurySettings(input: MercurySettingsInput): void {
      const settings = store.read()
      const current = settings.mercury ?? {}
      const apiKey = input.apiKey === undefined ? current.apiKey : input.apiKey.trim()
      const keyChanged = apiKey !== current.apiKey || input.sandbox !== (current.sandbox ?? false)
      store.write({
        ...settings,
        mercury: { apiKey: apiKey || undefined, sandbox: input.sandbox, accountId: keyChanged ? undefined : current.accountId },
      })
    },

    async testMercurySettings(input: MercurySettingsInput): Promise<MercuryAccount[]> {
      const apiKey = input.apiKey?.trim() || store.read().mercury?.apiKey
      if (!apiKey) throw new Error('Enter an API key to test')
      return createMercury(fetchFn, apiKey, input.sandbox).listAccounts()
    },

    listMercuryAccounts(): Promise<MercuryAccount[]> {
      return mercury().listAccounts()
    },

    async sendInvoiceToMercury(invoiceId: string, options: MercurySendOptions): Promise<void> {
      const client = mercury()
      const { invoice, items } = api.getInvoice(invoiceId)
      if (!options.accountId) throw new Error('Choose the account to get paid into')
      if (!invoice.to.name.trim()) throw new Error('Add the name of who the invoice is to')
      if (!invoice.to.email.trim()) throw new Error('Add the email of who the invoice is to')
      if (!invoice.dueDate) throw new Error('Add a due date')
      if (items.length === 0) throw new Error('Add at least one line item')
      if (items.some((i) => !i.description.trim())) throw new Error('Every line item needs a description')
      const externalId = await client.createInvoice(invoice, items, options)
      api.recordInvoiceSend(invoiceId, 'mercury', externalId)
      const settings = store.read()
      store.write({ ...settings, mercury: { ...settings.mercury, accountId: options.accountId } })
    },
  }
}
