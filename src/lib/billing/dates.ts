// Datas puras da cobrança: sempre strings 'YYYY-MM-DD'.

const DAY_MS = 24 * 60 * 60 * 1000

function parse(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`)
}

function format(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** Dia corrente em São Paulo, não em UTC. */
export function todayInSaoPaulo(now: Date): string {
  // 'en-CA' formata como YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDays(date: string, days: number): string {
  return format(new Date(parse(date).getTime() + days * DAY_MS))
}

/** Próximo vencimento (dia 1–28) a partir de hoje: este mês se ainda não passou, senão o próximo. */
export function nextDueDate(dueDay: number, today: string): string {
  const [y, m, d] = today.split('-').map(Number)
  let year = y
  let month = m
  if (dueDay <= d) {
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`
}

/** Dias de tolerância após o vencimento (BILLING_GRACE_DAYS, padrão 7). */
export function graceDays(): number {
  const raw = process.env.BILLING_GRACE_DAYS
  if (raw === undefined || raw.trim() === '') return 7
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 ? n : 7
}
