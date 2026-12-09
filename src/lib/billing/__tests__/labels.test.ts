import { describe, it, expect } from 'vitest'
import {
  apiErrorMessage,
  billingTypeLabel,
  blockReasonLabel,
  cycleLabel,
  formatValueWithCycle,
  formatBRL,
  invoiceStatusLabel,
  invoiceToShare,
  maskMoneyInput,
  parseMoneyInput,
  situationBadgeClass,
  situationLabel,
} from '../labels'

describe('invoiceToShare', () => {
  const inv = (status: string, dueDate: string, invoiceUrl: string | null = `https://x/${dueDate}`) => ({
    status,
    dueDate,
    invoiceUrl,
  })

  it('escolhe a fatura em aberto mais antiga com link', () => {
    const list = [inv('PENDING', '2027-01-15'), inv('OVERDUE', '2026-12-15'), inv('PAID', '2026-11-15')]
    expect(invoiceToShare(list)?.dueDate).toBe('2026-12-15')
  })

  it('ignora faturas sem link, pagas, canceladas ou estornadas', () => {
    expect(invoiceToShare([inv('PENDING', '2026-12-15', null), inv('PAID', '2026-11-15')])).toBeNull()
    expect(invoiceToShare([inv('CANCELED', '2026-12-15'), inv('REFUNDED', '2026-11-15')])).toBeNull()
    expect(invoiceToShare([])).toBeNull()
  })
})

describe('rótulos', () => {
  it('traduz situações, formas de cobrança e faturas', () => {
    expect(situationLabel('SEM_ASSINATURA')).toBe('Sem assinatura')
    expect(situationLabel('EM_DIA')).toBe('Em dia')
    expect(situationLabel('ATRASADA')).toBe('Atrasada')
    expect(situationLabel('BLOQUEADA')).toBe('Bloqueada')
    expect(situationLabel('CANCELADA')).toBe('Cancelada')
    expect(billingTypeLabel('UNDEFINED')).toBe('Boleto ou Pix')
    expect(billingTypeLabel('CREDIT_CARD')).toBe('Cartão de crédito')
    expect(invoiceStatusLabel('PENDING')).toBe('Pendente')
    expect(invoiceStatusLabel('PAID')).toBe('Paga')
    expect(invoiceStatusLabel('OVERDUE')).toBe('Vencida')
    expect(invoiceStatusLabel('CANCELED')).toBe('Cancelada')
    expect(invoiceStatusLabel('REFUNDED')).toBe('Estornada')
  })

  it('ciclos de cobrança', () => {
    expect(cycleLabel('MONTHLY')).toBe('Mensal')
    expect(cycleLabel('QUARTERLY')).toBe('Trimestral')
    expect(cycleLabel('SEMIANNUALLY')).toBe('Semestral')
    expect(cycleLabel('YEARLY')).toBe('Anual')
    expect(formatValueWithCycle(269.9, 'QUARTERLY').replace(/\s/g, ' ')).toBe('R$ 269,90 / trimestral')
    expect(formatValueWithCycle(99.9, 'MONTHLY').replace(/\s/g, ' ')).toBe('R$ 99,90 / mensal')
  })

  it('motivo do bloqueio', () => {
    expect(blockReasonLabel('MANUAL')).toBe('Bloqueio manual')
    expect(blockReasonLabel(null)).toBeNull()
  })

  it('cores das situações', () => {
    expect(situationBadgeClass('EM_DIA')).toContain('green')
    expect(situationBadgeClass('ATRASADA')).toContain('amber')
    expect(situationBadgeClass('BLOQUEADA')).toContain('red')
    expect(situationBadgeClass('CANCELADA')).toContain('gray')
    expect(situationBadgeClass('SEM_ASSINATURA')).toContain('gray')
  })
})

describe('dinheiro', () => {
  it('formata em reais', () => {
    expect(formatBRL(1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50')
  })

  it('interpreta o texto digitado', () => {
    expect(parseMoneyInput('99,90')).toBe(99.9)
    expect(parseMoneyInput('1.234,56')).toBe(1234.56)
    expect(parseMoneyInput('99.9')).toBe(99.9)
    expect(parseMoneyInput('R$ 150')).toBe(150)
    expect(parseMoneyInput('')).toBeNaN()
    expect(parseMoneyInput('abc')).toBeNaN()
  })
})

describe('apiErrorMessage', () => {
  const err = (status: number, data: unknown) => ({ response: { status, data } })

  it('502 lista os detalhes do Asaas', () => {
    expect(apiErrorMessage(err(502, { error: 'Erro no Asaas', details: ['CPF inválido', 'Outro'] }))).toBe(
      'Erro no Asaas: CPF inválido; Outro'
    )
  })

  it('400 mostra a primeira mensagem de validação', () => {
    expect(apiErrorMessage(err(400, { error: 'Dados inválidos', details: [{ message: 'Data inválida' }] }))).toBe(
      'Data inválida'
    )
  })

  it('demais usam o campo error', () => {
    expect(apiErrorMessage(err(409, { error: 'A empresa não tem assinatura ativa' }))).toBe(
      'A empresa não tem assinatura ativa'
    )
  })

  it('sem resposta devolve mensagem genérica', () => {
    expect(apiErrorMessage(new Error('Network'))).toContain('Tente novamente')
  })
})

describe('maskMoneyInput', () => {
  it('preenche da direita como centavos', () => {
    expect(maskMoneyInput('5')).toBe('R$ 0,05')
    expect(maskMoneyInput('26990')).toBe('R$ 269,90')
    expect(maskMoneyInput('123456')).toBe('R$ 1.234,56')
  })
  it('ignora o que não é dígito e zeros à esquerda; vazio fica vazio', () => {
    expect(maskMoneyInput('R$ 0,059')).toBe('R$ 0,59')
    expect(maskMoneyInput('R$ 1.234,5')).toBe('R$ 123,45') // apagou um dígito
    expect(maskMoneyInput('abc')).toBe('')
    expect(maskMoneyInput('R$ 0,0')).toBe('')
  })
  it('o valor mascarado volta a número com parseMoneyInput', () => {
    expect(parseMoneyInput(maskMoneyInput('123456'))).toBe(1234.56)
    expect(parseMoneyInput(maskMoneyInput('5'))).toBe(0.05)
  })
})
