// Only fixed vendor names are valid. These refs never resolve through DSH or environment variables.
export function credentialRef(value: string) {
  if (!/^(CODEX|GROK|ANTIGRAVITY)_OAUTH_1$/.test(value)) throw new Error('Unknown subscription account.')
  return value
}
