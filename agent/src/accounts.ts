import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { credentialRef } from './account-ref.js'
import { home } from './files.js'
import { readSecret, saveSecret } from './vault.js'
import { SubscriptionManager, SUBSCRIPTION_PROVIDERS, vendorOf, type SubscriptionProvider } from './engine.js'

function accountFile(ref: string) {
  return join(home, 'subscriptions', credentialRef(ref) + '.json')
}

// Supply just the three account operations the original manager uses. No host profile access.
export const credentials = {
  async resolve(ref: string) {
    const value = await readSecret(accountFile(ref), true)
    return value ? { value } : undefined
  },
  async set(ref: string, value: string) { await saveSecret(accountFile(ref), value) },
  async unset(ref: string) { await rm(accountFile(ref), { force: true }) },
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
