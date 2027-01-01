import {betterAuth} from 'better-auth'
import {getMigrations} from 'better-auth/db/migration'

export async function createAuth(db, env=process.env) {
  const {GOOGLE_CLIENT_ID:clientId, GOOGLE_CLIENT_SECRET:clientSecret, BETTER_AUTH_SECRET:secret} = env
  if (!clientId && !clientSecret && env.NODE_ENV !== 'production') return null
  if (!clientId || !clientSecret || !secret || secret.length < 32)
    throw new Error('Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and a random BETTER_AUTH_SECRET of at least 32 characters.')
  const url = new URL(env.BETTER_AUTH_URL || 'http://127.0.0.1:4173')
  if ((env.NODE_ENV === 'production' && url.protocol !== 'https:') ||
      url.href !== url.origin + '/' || !(url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))))
    throw new Error('BETTER_AUTH_URL must be an HTTPS origin or local development origin.')
  const isValidTrustedOrigin = candidate => {
    try {
      const parsed = new URL(candidate)
      return parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(parsed.hostname))
    } catch {
      return false
    }
  }
  const trustedOrigins = [url.origin]
  const extraOrigins = [env.APP_URL, ...(env.TRUSTED_ORIGINS || '').split(',')]
  for (const raw of extraOrigins) {
    const trimmed = raw?.trim()
    if (!trimmed || !isValidTrustedOrigin(trimmed)) continue
    const candidateOrigin = new URL(trimmed).origin
    if (!trustedOrigins.includes(candidateOrigin)) trustedOrigins.push(candidateOrigin)
  }
  const options = {
    appName:'Finora',
    baseURL:url.origin,
    trustedOrigins,
    secret,
    database:db,
    socialProviders:{google:{clientId,clientSecret}},
    account:{encryptOAuthTokens:true}
  }
  const {runMigrations} = await getMigrations(options)
  await runMigrations()
  return betterAuth(options)
}
