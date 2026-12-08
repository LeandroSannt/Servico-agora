/** Textos prontos de WhatsApp sobre manutenção (cliente -> loja e loja -> cliente). Funções puras. */
import { whatsappLink } from '@/lib/orders/public-link'

const formatKm = (km: number) => Math.round(km).toLocaleString('pt-BR')

/** "corrente", "corrente e pneus", "corrente, pneus e cabos" */
function listLower(items: string[]): string {
  const lower = items.map((i) => i.toLowerCase())
  if (lower.length <= 1) return lower.join('')
  return `${lower.slice(0, -1).join(', ')} e ${lower[lower.length - 1]}`
}

/** Link do WhatsApp já com a mensagem escrita; null se o telefone não serve. */
export function whatsappTextLink(phone: string | null | undefined, text: string): string | null {
  const base = whatsappLink(phone)
  return base ? `${base}?text=${encodeURIComponent(text)}` : null
}

/** Cliente pede para agendar a partir de um alerta de componente. */
export function bookAlertMessage(clientName: string, bikeName: string, totalKm: number, components: string[]): string {
  return `Olá! Aqui é ${clientName}. Quero agendar a manutenção da minha ${bikeName} (${formatKm(totalKm)} km): ${listLower(components)}.`
}

/** Cliente pede para agendar o que o mecânico recomendou. */
export function bookRecommendationMessage(
  clientName: string,
  bikeName: string,
  orderNumber: string,
  text: string
): string {
  return `Olá! Aqui é ${clientName}. Quero agendar o que foi recomendado para a minha ${bikeName} na OS #${orderNumber}: "${text}".`
}

/** Loja avisa o cliente de que há componentes vencidos. */
export function maintenanceReminderMessage(
  clientName: string,
  storeName: string,
  bikes: { name: string; components: string[] }[]
): string {
  const firstName = clientName.trim().split(/\s+/)[0]
  const what =
    bikes.length === 1
      ? `Pelos km da sua ${bikes[0].name}, já está na hora de trocar: ${listLower(bikes[0].components)}.`
      : `Pelos km das suas bikes, já está na hora de trocar: ${bikes
          .map((b) => `${b.name} (${listLower(b.components)})`)
          .join('; ')}.`
  return `Olá, ${firstName}! Aqui é da ${storeName}. ${what} Quer agendar um horário?`
}
