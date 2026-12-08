import { describe, it, expect } from 'vitest'
import { stravaPhotoUrl } from '../profile-photo'

describe('stravaPhotoUrl', () => {
  it('aceita o endereço https da foto', () => {
    const url = 'https://dgalywyr863hv.cloudfront.net/pictures/athletes/1/2/3/large.jpg'
    expect(stravaPhotoUrl(url)).toBe(url)
  })

  it('ignora a imagem padrão de quem não tem foto (caminho relativo)', () => {
    expect(stravaPhotoUrl('avatar/athlete/large.png')).toBeNull()
  })

  it('ignora o que não é endereço https', () => {
    expect(stravaPhotoUrl('http://exemplo.com/foto.jpg')).toBeNull()
    expect(stravaPhotoUrl('javascript:alert(1)')).toBeNull()
    expect(stravaPhotoUrl(undefined)).toBeNull()
    expect(stravaPhotoUrl(42)).toBeNull()
  })
})
