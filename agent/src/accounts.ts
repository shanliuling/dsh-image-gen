import { AsyncLocalStorage } from 'node:async_hooks'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { credentialRef } from './account-ref.js'
import { home, optionalText } from './files.js'
import { exclusive, readSecret, saveSecret } from './vault.js'
import { SubscriptionManager, SUBSCRIPTION_PROVIDERS, vendorOf, type SubscriptionProvider } from './engine.js'

function accountFile(ref: string) {
  return join(home, 'subscriptions', credentialRef(ref) + '.json')
}

// The encrypted envelope changes even on a re-login with identical tokens.
// Only refreshes wait for network I/O. Logout and login take the short file
// lock and invalidate the pending commit without waiting for the provider.
const refreshing = new AsyncLocalStorage<{ ref: string; envelope?: string | undefined }>()
function locked<T>(ref: string, fn: () => Promise<T>) {
  return exclusive('account-' + credentialRef(ref), fn)
}

export const credentials = {
  withSubscriptionRefresh<T>(ref: string, run: () => Promise<T>) {
    return exclusive('refresh-' + credentialRef(ref), () => refreshing.run({ ref }, run))
  },
  async resolve(ref: string) {
    return locked(ref, async () => {
      const value = await readSecret(accountFile(ref), true)
      const transaction = refreshing.getStore()
      if (transaction?.ref === ref) transaction.envelope = await optionalText(accountFile(ref))
      return value ? { value } : undefined
    })
  },
  async set(ref: string, value: string) {
    return locked(ref, async () => {
      const transaction = refreshing.getStore()
      if (transaction && (transaction.ref !== ref || !transaction.envelope ||
        transaction.envelope !== await optionalText(accountFile(ref)))) throw new Error('订阅账号已变更，请重新检查登录状态。')
      await saveSecret(accountFile(ref), value)
    })
  },
  async unset(ref: string) { await locked(ref, () => rm(accountFile(ref), { force: true })) },
}

export function newManager() {
  return new SubscriptionManager({ credentials } as unknown as ConstructorParameters<typeof SubscriptionManager>[0])
}

export const accounts = newManager()
export function isSubscription(provider: string): provider is SubscriptionProvider {
  return SUBSCRIPTION_PROVIDERS.some(item => item === provider)
}

export function accountStatus(provider: SubscriptionProvider) {
  return accounts.loginStatus(vendorOf(provider))
}

export const origins: Record<SubscriptionProvider, string> = {
  'chatgpt-sub': 'https://chatgpt.com',
  'grok-sub': 'https://api.x.ai',
  'google-sub': 'https://accounts.google.com',
}
