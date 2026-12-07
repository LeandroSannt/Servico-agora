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
          <label htmlFor="email" className="block text-sm font-medium text-gray-700">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            placeholder="seu@email.com"
            className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <div className="text-left">
          <label htmlFor="password" className="block text-sm font-medium text-gray-700">
            Senha
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            placeholder="••••••••"
            className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? 'Entrando...' : 'Entrar'}
        </button>
      </form>

      <p className="text-xs text-gray-500">
        Primeiro acesso?{' '}
        <a href="/cliente/definir-senha" className="font-medium text-blue-600 hover:text-blue-800">
          Defina sua senha
        </a>
      </p>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-gray-200" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="bg-gray-50 px-2 text-gray-500">ou</span>
        </div>
      </div>

      <a
        href="/api/cliente/strava"
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#FC4C02] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#e04400]"
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169" />
        </svg>
        Conectar com Strava
      </a>
    </div>
  )
}
