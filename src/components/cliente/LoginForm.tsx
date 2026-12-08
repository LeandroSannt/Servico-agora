'use client'

import { useState } from 'react'

export default function LoginForm() {
  const [loading, setLoading] = useState(false)

  return (
    <div className="space-y-4">
      <form
        action="/api/cliente/login"
        method="POST"
        className="space-y-3"
        onSubmit={() => setLoading(true)}
      >
        <div className="text-left">
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-gray-700">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            placeholder="seu@email.com"
            className="block w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-900 transition-colors placeholder:text-gray-400 focus:border-[#FC4C02] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
          />
        </div>
        <div className="text-left">
          <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-gray-700">
            Senha
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            placeholder="••••••••"
            className="block w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-900 transition-colors placeholder:text-gray-400 focus:border-[#FC4C02] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#FC4C02]/20"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-gray-800 active:scale-[0.98] disabled:opacity-50"
        >
          {loading ? 'Entrando...' : 'Entrar'}
        </button>
      </form>

      <p className="text-xs text-gray-500">
        Já é cliente da loja?{' '}
        <a href="/cliente/definir-senha" className="font-medium text-[#FC4C02] hover:text-[#e04400]">
          Defina sua senha
        </a>
        <br />
        Ainda não é cliente?{' '}
        <a href="/cliente/cadastro" className="font-medium text-[#FC4C02] hover:text-[#e04400]">
          Crie seu cadastro
        </a>
      </p>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-gray-100" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="bg-white px-3 text-gray-400">ou</span>
        </div>
      </div>

      <a
        href="/api/cliente/strava"
        className="group inline-flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-[#FC4C02] to-[#e04400] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-orange-200/50 transition-all hover:shadow-lg hover:shadow-orange-200/60 active:scale-[0.98]"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
        </svg>
        Conectar com Strava
      </a>
    </div>
  )
}
