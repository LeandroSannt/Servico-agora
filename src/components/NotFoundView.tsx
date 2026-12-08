'use client'

import { usePathname } from 'next/navigation'

// Para onde mandar quem caiu num endereço que não existe, conforme a área do site
function destination(pathname: string): { href: string; label: string; text: string } | null {
  if (pathname.startsWith('/cliente')) {
    return {
      href: '/cliente',
      label: 'Voltar para a área do cliente',
      text: 'O endereço pode ter sido digitado errado ou a página não existe mais.',
    }
  }
  // Link público de OS: quem abre não tem login, então não há para onde voltar
  if (pathname.startsWith('/os/')) return null
  return {
    href: '/',
    label: 'Voltar ao início',
    text: 'O endereço pode ter sido digitado errado ou a página foi movida.',
  }
}

export default function NotFoundView() {
  const target = destination(usePathname() ?? '')

  return (
    // Fundo opaco por baixo do degradê: sem ele o fundo escuro do tema aparece através da cor translúcida
    <div className="bg-gray-50">
      <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-gray-50 via-white to-orange-50/40 px-4">
        <div className="fixed left-0 right-0 top-0 h-1 bg-gradient-to-r from-[#FC4C02] via-orange-400 to-[#FC4C02]" />

        <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white p-8 text-center shadow-lg shadow-gray-200/60">
          <p className="text-5xl font-bold tracking-tight text-gray-900">404</p>
          <h1 className="mt-3 text-lg font-bold tracking-tight text-gray-900">Página não encontrada</h1>
          <p className="mt-1 text-sm text-gray-500">
            {target?.text ?? 'Este link não existe ou foi substituído. Peça um novo link à loja.'}
          </p>
          {target && (
            <a
              href={target.href}
              className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-gray-800 active:scale-[0.98]"
            >
              {target.label}
            </a>
          )}
        </div>
      </main>
    </div>
  )
}
