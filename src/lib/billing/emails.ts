// E-mails de cobrança (puro, sem dependências de banco).
import { addDays } from './dates'
import { formatBillingDate } from './banner'

export interface BillingEmailData {
  companyName: string
  value: number
  dueDate: string // 'YYYY-MM-DD'
  blockDate: string // 'YYYY-MM-DD'
  invoiceUrl: string | null
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Valor em reais; troca o espaço não separável que o Intl põe após "R$" por espaço comum. */
function formatMoney(value: number): string {
  return brl.format(value).replace(/\u00a0/g, ' ')
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/** E-mails da empresa + admins ativos, minúsculos e sem repetição. */
export function billingRecipients(
  company: { email: string },
  admins: { email: string; isActive: boolean }[]
): string[] {
  const all = [company.email, ...admins.filter((a) => a.isActive).map((a) => a.email)]
  return Array.from(new Set(all.map((e) => e.trim().toLowerCase()).filter(Boolean)))
}

/** Faltam 2 dias ou menos para o bloqueio e ele ainda não aconteceu. */
export function needsFinalWarning(blockDate: string, today: string): boolean {
  return today < blockDate && addDays(today, 2) >= blockDate
}

function layout(d: BillingEmailData, intro: string): string {
  const link = d.invoiceUrl ?? `${process.env.AUTH_URL || 'http://localhost:3000'}/assinatura-pendente`
  return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f4f4f4;">
        <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background-color: #3B82F6; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
            <h1 style="color: white; margin: 0; font-size: 28px;">Serviço Agora</h1>
          </div>
          <div style="background-color: white; padding: 40px; border-radius: 0 0 8px 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h2 style="color: #1f2937; margin-top: 0;">Olá, ${escapeHtml(d.companyName)}!</h2>
            <p style="color: #4b5563; line-height: 1.6;">${intro}</p>
            <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
              <p style="margin: 0 0 10px; color: #374151;"><strong>Valor:</strong> ${formatMoney(d.value)}</p>
              <p style="margin: 0 0 10px; color: #374151;"><strong>Vencimento:</strong> ${formatBillingDate(d.dueDate)}</p>
              <p style="margin: 0; color: #374151;"><strong>Bloqueio do acesso:</strong> ${formatBillingDate(d.blockDate)}</p>
            </div>
            <a href="${escapeHtml(link)}"
               style="display: inline-block; background-color: #3B82F6; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; margin-top: 10px;">
              Pagar fatura
            </a>
            <p style="color: #9ca3af; font-size: 12px; margin-top: 30px;">
              Se você já pagou, desconsidere este aviso: a baixa pode levar alguns minutos.
            </p>
          </div>
          <div style="text-align: center; padding: 20px; color: #9ca3af; font-size: 12px;">
            <p>&copy; ${new Date().getFullYear()} Serviço Agora. Todos os direitos reservados.</p>
          </div>
        </div>
      </body>
      </html>
    `
}

export function overdueEmail(d: BillingEmailData): { subject: string; html: string } {
  return {
    subject: 'Fatura em atraso - Serviço Agora',
    html: layout(
      d,
      `Sua fatura da assinatura do Serviço Agora está em atraso. Para evitar o bloqueio do acesso, regularize o pagamento até ${formatBillingDate(d.blockDate)}.`
    ),
  }
}

export function finalWarningEmail(d: BillingEmailData): { subject: string; html: string } {
  const [, m, day] = d.blockDate.split('-')
  return {
    subject: `Seu acesso será bloqueado em ${day}/${m} - Serviço Agora`,
    html: layout(
      d,
      `Sua fatura continua em atraso e o acesso da empresa será bloqueado em ${formatBillingDate(d.blockDate)}. Pague agora para manter o sistema liberado.`
    ),
  }
}
