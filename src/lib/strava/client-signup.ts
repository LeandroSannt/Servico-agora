/**
 * Autocadastro na área do cliente (quem ainda não é cliente de nenhuma loja e não usa Strava).
 * Lógica pura: validação do formulário, comparação de telefone e limite de tentativas.
 */
import { z } from 'zod'

const digits = (value: string) => value.replace(/\D/g, '')

/** Dígitos do telefone sem o código do país (55) */
function nationalDigits(phone: string): string {
  const d = digits(phone)
  return d.length > 11 && d.startsWith('55') ? d.slice(2) : d
}

/** Mesmo telefone, com ou sem máscara e código do país. */
export function samePhone(a: string, b: string): boolean {
  const da = nationalDigits(a)
  return da.length > 0 && da === nationalDigits(b)
}

export const signupSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe seu nome.').max(120, 'Nome muito longo.'),
    email: z.string().trim().toLowerCase().email('Informe um email válido.').max(160, 'Email muito longo.'),
    phone: z
      .string()
      .transform(nationalDigits)
      .refine((d) => d.length === 10 || d.length === 11, 'Informe o telefone com DDD.'),
    password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.').max(200, 'Senha muito longa.'),
    confirmPassword: z.string(),
    storeId: z.string().min(1, 'Escolha a loja.'),
  })
  .refine((d) => d.password === d.confirmPassword, { message: 'As senhas não conferem.', path: ['confirmPassword'] })

export type SignupData = z.output<typeof signupSchema>

/**
 * Limite simples de tentativas por origem, em memória (vale por processo: serve para o
 * servidor único de hoje; com mais de uma instância precisa ir para um armazenamento comum).
 * Devolve true se a tentativa pode seguir.
 */
export function createRateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>()
  return (key: string, now: number = Date.now()): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
    if (recent.length >= max) {
      hits.set(key, recent)
      return false
    }
    recent.push(now)
    hits.set(key, recent)
    // Não deixa o mapa crescer sem fim com origens que não voltam
    if (hits.size > 5000) {
      hits.forEach((times, k) => {
        if (times.every((t) => now - t >= windowMs)) hits.delete(k)
      })
    }
    return true
  }
}
