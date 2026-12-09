export function onlyDigits(s: string): string {
  return s.replace(/\D/g, '')
}

// Dígito verificador: soma ponderada dos dígitos, resto mod 11
function checkDigit(digits: number[], weights: number[]): number {
  const sum = digits.reduce((acc, d, i) => acc + d * weights[i], 0)
  const rest = sum % 11
  return rest < 2 ? 0 : 11 - rest
}

function isValidCpf(d: string): boolean {
  const n = d.split('').map(Number)
  const w1 = [10, 9, 8, 7, 6, 5, 4, 3, 2]
  const w2 = [11, ...w1]
  return checkDigit(n.slice(0, 9), w1) === n[9] && checkDigit(n.slice(0, 10), w2) === n[10]
}

function isValidCnpj(d: string): boolean {
  const n = d.split('').map(Number)
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const w2 = [6, ...w1]
  return checkDigit(n.slice(0, 12), w1) === n[12] && checkDigit(n.slice(0, 13), w2) === n[13]
}

// Aceita CPF (11 dígitos) ou CNPJ (14), com ou sem máscara
export function isValidCpfCnpj(value: string): boolean {
  const d = onlyDigits(value)
  if (d.length !== 11 && d.length !== 14) return false
  if (/^(\d)\1+$/.test(d)) return false
  return d.length === 11 ? isValidCpf(d) : isValidCnpj(d)
}
