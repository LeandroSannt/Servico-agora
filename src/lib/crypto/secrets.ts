import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

// Formato armazenado: v1:<iv b64>:<tag b64>:<dados b64> (AES-256-GCM)
const VERSION = 'v1'
const TAG_LENGTH = 16

function getKey(): Buffer {
  const raw = process.env.SECRETS_ENCRYPTION_KEY ?? ''
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32) {
    throw new Error('SECRETS_ENCRYPTION_KEY ausente ou inválida (esperado 32 bytes em base64)')
  }
  return key
}

export function encryptSecret(plain: string): string {
  const key = getKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':')
}

export function decryptSecret(stored: string): string {
  const key = getKey()
  const [version, iv, tag, data] = stored.split(':')
  if (version !== VERSION || !iv || !tag || data === undefined) {
    throw new Error('Segredo cifrado em formato inválido')
  }
  // Tag truncada enfraqueceria a autenticação: só aceita os 16 bytes completos
  const authTag = Buffer.from(tag, 'base64')
  if (authTag.length !== TAG_LENGTH) throw new Error('Segredo cifrado em formato inválido')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'), { authTagLength: TAG_LENGTH })
  decipher.setAuthTag(authTag)
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}

// Últimos 4 caracteres, para exibir sem revelar o segredo
export function secretLast4(plain: string): string {
  return plain.slice(-4)
}
