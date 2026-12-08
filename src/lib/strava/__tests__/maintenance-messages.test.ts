import { describe, it, expect } from 'vitest'
import {
  bookAlertMessage,
  bookRecommendationMessage,
  maintenanceReminderMessage,
  whatsappTextLink,
} from '../maintenance-messages'

describe('whatsappTextLink', () => {
  it('monta o link com o texto codificado', () => {
    expect(whatsappTextLink('(85) 99999-0000', 'Olá, tudo bem?')).toBe(
      'https://wa.me/5585999990000?text=Ol%C3%A1%2C%20tudo%20bem%3F'
    )
  })

  it('devolve null quando o telefone não serve', () => {
    expect(whatsappTextLink(null, 'Olá')).toBeNull()
    expect(whatsappTextLink('123', 'Olá')).toBeNull()
  })
})

describe('bookAlertMessage', () => {
  it('cita a bike, o km e os componentes em alerta', () => {
    expect(bookAlertMessage('Leandro Santos', 'Laranjinha', 5543.7, ['Corrente', 'Pastilhas de freio'])).toBe(
      'Olá! Aqui é Leandro Santos. Quero agendar a manutenção da minha Laranjinha (5.544 km): corrente e pastilhas de freio.'
    )
  })

  it('com um componente só não usa "e"', () => {
    expect(bookAlertMessage('Ana', 'Speed', 1200, ['Corrente'])).toBe(
      'Olá! Aqui é Ana. Quero agendar a manutenção da minha Speed (1.200 km): corrente.'
    )
  })
})

describe('bookRecommendationMessage', () => {
  it('cita a OS e o recado do mecânico', () => {
    expect(bookRecommendationMessage('Ana', 'Speed', 'OS123', 'Pneu traseiro no fim')).toBe(
      'Olá! Aqui é Ana. Quero agendar o que foi recomendado para a minha Speed na OS #OS123: "Pneu traseiro no fim".'
    )
  })
})

describe('maintenanceReminderMessage', () => {
  it('usa o primeiro nome e lista os componentes vencidos de cada bike', () => {
    expect(
      maintenanceReminderMessage('Leandro Santos', 'Cicloficina', [
        { name: 'Laranjinha', components: ['Corrente', 'Pastilhas de freio', 'Cabos e conduítes'] },
      ])
    ).toBe(
      'Olá, Leandro! Aqui é da Cicloficina. Pelos km da sua Laranjinha, já está na hora de trocar: corrente, pastilhas de freio e cabos e conduítes. Quer agendar um horário?'
    )
  })

  it('com mais de uma bike, uma frase para cada', () => {
    expect(
      maintenanceReminderMessage('Ana', 'Loja', [
        { name: 'Speed', components: ['Corrente'] },
        { name: 'MTB', components: ['Pneus'] },
      ])
    ).toBe(
      'Olá, Ana! Aqui é da Loja. Pelos km das suas bikes, já está na hora de trocar: Speed (corrente); MTB (pneus). Quer agendar um horário?'
    )
  })
})
