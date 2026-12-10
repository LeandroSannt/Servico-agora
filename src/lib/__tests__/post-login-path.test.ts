import { describe, it, expect } from 'vitest'
import { postLoginPath } from '../post-login-path'

const ORIGIN = 'http://localhost:3001'

describe('postLoginPath', () => {
  it('sem callbackUrl vai para as OS', () => {
    expect(postLoginPath(null, ORIGIN)).toBe('/orders')
    expect(postLoginPath('', ORIGIN)).toBe('/orders')
  })
  it('a raiz (relativa ou absoluta) vai para as OS', () => {
    expect(postLoginPath('/', ORIGIN)).toBe('/orders')
    expect(postLoginPath('http://localhost:3001/', ORIGIN)).toBe('/orders')
  })
  it('mantém a página que a pessoa tentou abrir', () => {
    expect(postLoginPath('http://localhost:3001/clients/abc', ORIGIN)).toBe('/clients/abc')
    expect(postLoginPath('/orders?status=PAID', ORIGIN)).toBe('/orders?status=PAID')
    expect(postLoginPath('/?period=today', ORIGIN)).toBe('/?period=today')
  })
  it('ignora destino de outro domínio', () => {
    expect(postLoginPath('https://evil.example/', ORIGIN)).toBe('/orders')
    expect(postLoginPath('//evil.example/x', ORIGIN)).toBe('/orders')
  })
})
