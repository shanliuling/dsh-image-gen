// Binding surface needed at build time by the existing DSH plugin.
export const defineTool = <T>(definition: T) => definition
export function isCredentialRefName(ref: string) {
  return typeof ref === 'string' && /^[A-Z][A-Z0-9_]{0,179}$/.test(ref)
}
export function credentialRef(ref: string) {
  if (!isCredentialRefName(ref)) throw new Error('Invalid credential reference.')
  return ref
}
