'use client'

import { useState } from 'react'

interface Props {
  stores: { id: string; label: string }[]
  /** Loja já escolhida pelo link que a loja compartilhou (?loja=) */
  initialStoreId?: string
}

const inputClass =
  'block w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-900 transition-colors placeholder:text-gray-400 focus:border-[#FC4C02] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20'
const labelClass = 'mb-1.5 block text-sm font-medium text-gray-700'

export default function SignupForm({ stores, initialStoreId }: Props) {
  const preselected = stores.find((s) => s.id === initialStoreId)?.id
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    storeId: preselected ?? (stores.length === 1 ? stores[0].id : ''),
    website: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (loading) return
    if (form.password !== form.confirmPassword) {
      setError('As senhas não conferem.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/cliente/cadastro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (res.ok) {
        // Navegação completa: o painel é renderizado no servidor já com a sessão criada
        window.location.assign('/cliente')
        return
      }
      const data = await res.json().catch(() => null)
      setError(data?.error || 'Não foi possível criar o cadastro. Tente novamente.')
    } catch {
      setError('Sem conexão. Tente novamente.')
    }
    setLoading(false)
  }

  const onlyStore = stores.length === 1 ? stores[0] : null

  return (
    <form onSubmit={submit} className="space-y-3 text-left" noValidate={false}>
      {error && (
        <div role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {onlyStore ? (
        <p className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Loja: <span className="font-medium text-gray-900">{onlyStore.label}</span>
        </p>
      ) : (
        <div>
          <label htmlFor="storeId" className={labelClass}>
            Loja que você frequenta
          </label>
          <select id="storeId" required value={form.storeId} onChange={set('storeId')} className={inputClass}>
            <option value="">Escolha a loja</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label htmlFor="name" className={labelClass}>
          Nome
        </label>
        <input
          id="name"
          type="text"
          required
          minLength={2}
          maxLength={120}
          autoComplete="name"
          value={form.name}
          onChange={set('name')}
          placeholder="Seu nome completo"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={form.email}
          onChange={set('email')}
          placeholder="seu@email.com"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="phone" className={labelClass}>
          Telefone (com DDD)
        </label>
        <input
          id="phone"
          type="tel"
          required
          autoComplete="tel"
          value={form.phone}
          onChange={set('phone')}
          placeholder="(85) 99999-9999"
          className={inputClass}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="password" className={labelClass}>
            Senha
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
            placeholder="Mínimo 6 caracteres"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="confirmPassword" className={labelClass}>
            Confirmar senha
          </label>
          <input
            id="confirmPassword"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={set('confirmPassword')}
            placeholder="Repita a senha"
            className={inputClass}
          />
        </div>
      </div>

      {/* Campo isca para robôs: fora da tela e fora da navegação por teclado */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Site
          <input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
        </label>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-gray-800 active:scale-[0.98] disabled:opacity-50"
      >
        {loading ? 'Criando cadastro...' : 'Criar cadastro'}
      </button>
    </form>
  )
}
