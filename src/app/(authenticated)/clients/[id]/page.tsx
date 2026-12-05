'use client'

import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft, Phone, Mail, MapPin, FileText, Edit, Package,
  ClipboardList, Wrench, DollarSign, ChevronDown, ChevronUp,
  Play, CheckCircle, Inbox, Pause, Calendar,
} from 'lucide-react'
import { Button, Badge, Modal, Pagination } from '@/components/ui'
import { usePageState } from '@/hooks/use-pagination'
import { useClient } from '@/hooks/api'
import { useOrders } from '@/hooks/api/use-orders'
import { useClientPackages, type ClientPackage } from '@/hooks/api'
import { useClientEquipments, equipmentPhotoUrl } from '@/hooks/api'
import ClientForm from '@/components/forms/ClientForm'
import SellPackageModal from '@/components/packages/SellPackageModal'
import { formatCurrency, formatPhone, formatDocument } from '@/lib/utils'
import { useCanSeeValues } from '@/hooks/use-can-see-values'

const STATUS_CONFIG: Record<string, { label: string; variant: 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'info'; icon: typeof Inbox }> = {
  RECEIVED: { label: 'Recebido', variant: 'secondary', icon: Inbox },
  IN_PROGRESS: { label: 'Em Andamento', variant: 'info', icon: Play },
  PAUSED: { label: 'Pausado', variant: 'warning', icon: Pause },
  FINISHED: { label: 'Finalizado', variant: 'success', icon: CheckCircle },
  PAID: { label: 'Pago', variant: 'default', icon: DollarSign },
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

const OS_PAGE_SIZE = 10

export default function ClientDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { data: session } = useSession()
  const showValues = useCanSeeValues()
  const canSell = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'MANAGER'].includes(session?.user?.role ?? '')

  const [editOpen, setEditOpen] = useState(false)
  const [sellOpen, setSellOpen] = useState(false)
  const [osPage, setOsPage] = usePageState(id)
  const [expandedPkg, setExpandedPkg] = useState<string | null>(null)

  const { data: client, isLoading: clientLoading } = useClient(id)
  const { data: ordersData, isLoading: ordersLoading } = useOrders({ clientId: id, page: osPage, limit: OS_PAGE_SIZE })
  const { data: packagesData, isLoading: packagesLoading } = useClientPackages(id)
  const { data: equipments = [], isLoading: equipLoading } = useClientEquipments(id)

  if (clientLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    )
  }

  if (!client) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Cliente não encontrado</p>
        <Button variant="outline" className="mt-4" onClick={() => router.push('/clients')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Voltar
        </Button>
      </div>
    )
  }

  const orders = ordersData?.data ?? []
  const osPagination = ordersData?.pagination
  const packages = packagesData?.packages ?? []
  const activePackages = packages.filter(p => p.status === 'ACTIVE' && p.remaining > 0)

  return (
    <div className="space-y-4 sm:space-y-6 pb-8">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => router.push('/clients')} title="Voltar">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 truncate">{client.name}</h1>
            {client.isVip && <Badge variant="warning">VIP</Badge>}
          </div>
          {client.isVip && client.vipCompanyName && (
            <p className="text-sm text-gray-500">{client.vipCompanyName}</p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          <Edit className="h-4 w-4 sm:mr-1" />
          <span className="hidden sm:inline">Editar</span>
        </Button>
      </div>

      {/* Info Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <InfoCard icon={<Phone className="h-4 w-4" />} label="Telefone" value={formatPhone(client.phone)} />
        {client.email && <InfoCard icon={<Mail className="h-4 w-4" />} label="E-mail" value={client.email} />}
        {client.city && client.state && (
          <InfoCard icon={<MapPin className="h-4 w-4" />} label="Localização" value={`${client.city}/${client.state}`} />
        )}
        {client.document && (
          <InfoCard icon={<FileText className="h-4 w-4" />} label="Documento" value={formatDocument(client.document)} />
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="OS" value={client._count?.serviceOrders ?? 0} icon={<ClipboardList className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Pacotes ativos" value={activePackages.length} icon={<Package className="h-5 w-5 text-purple-500" />} />
        <StatCard label="Equipamentos" value={equipments.length} icon={<Wrench className="h-5 w-5 text-green-500" />} />
      </div>

      {/* OS Section */}
      <Section title="Ordens de Serviço" icon={<ClipboardList className="h-5 w-5" />} count={client._count?.serviceOrders}>
        {ordersLoading ? (
          <Loading />
        ) : orders.length === 0 ? (
          <p className="text-sm text-gray-500 py-4">Nenhuma OS encontrada.</p>
        ) : (
          <>
            <div className="divide-y">
              {orders.map((order) => {
                const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.RECEIVED
                const StatusIcon = cfg.icon
                const serviceNames = order.services?.map((s: { serviceName: string; packageUsage?: unknown }) => s.serviceName).join(', ') || '—'
                const hasPackage = order.services?.some((s: { packageUsage?: unknown }) => s.packageUsage)
                return (
                  <div
                    key={order.id}
                    className="flex items-center gap-3 py-3 px-3 cursor-pointer hover:bg-gray-50 transition-colors"
                    onClick={() => router.push(`/orders?search=${encodeURIComponent(order.orderNumber)}`)}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-gray-900">#{order.orderNumber}</span>
                        <Badge variant={cfg.variant} className="text-[10px] sm:text-xs px-1.5 py-0">
                          <StatusIcon className="h-2.5 w-2.5 mr-0.5" />
                          {cfg.label}
                        </Badge>
                        {hasPackage && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded px-1 py-px">
                            <Package className="h-2.5 w-2.5" />
                            Pacote
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 truncate mt-0.5">{serviceNames}</p>
                    </div>
                    <div className="text-right shrink-0">
                      {showValues && (
                        <p className="text-sm font-medium text-gray-900">{formatCurrency(Number(order.totalAmount))}</p>
                      )}
                      <p className="text-xs text-gray-400">{formatDate(order.createdAt)}</p>
                    </div>
                  </div>
                )
              })}
            </div>
            {osPagination && osPagination.totalPages > 1 && (
              <div className="pt-3 border-t">
                <Pagination
                  page={osPage}
                  totalPages={osPagination.totalPages}
                  total={osPagination.total}
                  limit={OS_PAGE_SIZE}
                  onPageChange={setOsPage}
                  itemLabel="OS"
                />
              </div>
            )}
          </>
        )}
      </Section>

      {/* Packages Section */}
      <Section
        title="Pacotes"
        icon={<Package className="h-5 w-5" />}
        count={packages.length}
        action={canSell ? (
          <Button size="sm" variant="outline" onClick={() => setSellOpen(true)}>
            <Package className="h-3.5 w-3.5 mr-1" />
            Vender pacote
          </Button>
        ) : undefined}
      >
        {packagesLoading ? (
          <Loading />
        ) : packages.length === 0 ? (
          <p className="text-sm text-gray-500 py-4">Nenhum pacote comprado.</p>
        ) : (
          <div className="space-y-3">
            {packages.map((p) => {
              const cancelled = p.status === 'CANCELLED'
              const exhausted = !cancelled && p.remaining === 0
              const pct = p.quantity > 0 ? Math.round((p.remaining / p.quantity) * 100) : 0
              return (
                <div key={p.id} className={`border rounded-lg p-3 ${cancelled ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`font-medium text-sm text-gray-900 ${cancelled ? 'line-through' : ''}`}>{p.name}</p>
                      <p className="text-xs text-gray-500">
                        {formatDate(p.soldAt)}{showValues && ` · ${formatCurrency(p.price)}`}
                      </p>
                    </div>
                    {cancelled ? (
                      <Badge variant="default">Cancelado</Badge>
                    ) : exhausted ? (
                      <Badge variant="default">Esgotado</Badge>
                    ) : (
                      <Badge variant="success">{p.remaining} restantes</Badge>
                    )}
                  </div>
                  {!cancelled && (
                    <div className="mt-2">
                      <div className="h-1.5 bg-gray-200 rounded-full">
                        <div className="h-1.5 bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex justify-between mt-1">
                        <span className="text-xs text-gray-500">{p.used} de {p.quantity} usados</span>
                        <button
                          className="text-xs text-blue-600 flex items-center gap-0.5"
                          onClick={() => setExpandedPkg(expandedPkg === p.id ? null : p.id)}
                        >
                          {expandedPkg === p.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          {p.usages.length} uso(s)
                        </button>
                      </div>
                    </div>
                  )}
                  {expandedPkg === p.id && p.usages.length > 0 && (
                    <ul className="mt-2 text-xs text-gray-600 space-y-1 border-t pt-2">
                      {p.usages.map((u: { createdAt: string; quantity: number; order: { orderNumber: string; status: string } }, i: number) => (
                        <li key={i} className="flex justify-between">
                          <span>
                            {formatDate(u.createdAt)} · {u.quantity} un · OS {u.order.orderNumber}
                          </span>
                          <span>{STATUS_CONFIG[u.order.status]?.label ?? u.order.status}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Section>

      {/* Equipment Section */}
      <Section title="Equipamentos" icon={<Wrench className="h-5 w-5" />} count={equipments.length}>
        {equipLoading ? (
          <Loading />
        ) : equipments.length === 0 ? (
          <p className="text-sm text-gray-500 py-4">Nenhum equipamento cadastrado.</p>
        ) : (
          <div className="divide-y">
            {equipments.map((e) => (
              <div key={e.id} className="py-3 px-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-gray-900">
                      {e.name}
                      {!e.isActive && <Badge variant="secondary" className="ml-2 text-[10px]">Arquivado</Badge>}
                    </p>
                    <p className="text-xs text-gray-500 truncate">
                      {[e.brand, e.model, e.color].filter(Boolean).join(' · ') || '—'}
                      {e.serialNumber ? ` · Série ${e.serialNumber}` : ''}
                    </p>
                  </div>
                </div>
                {e.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {e.tags.map((t: string) => (
                      <span key={t} className="rounded-full bg-blue-50 border border-blue-100 px-2 py-0.5 text-[10px] text-blue-800">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {e.photos && e.photos.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {e.photos.map((p: { id: string }) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={p.id}
                        src={equipmentPhotoUrl(id, e.id, p.id)}
                        alt={`Foto de ${e.name}`}
                        className="h-12 w-12 rounded border object-cover"
                      />
                    ))}
                  </div>
                )}
                {e.notes && <p className="text-xs text-gray-400 mt-1">{e.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Edit Modal */}
      <Modal isOpen={editOpen} onClose={() => setEditOpen(false)} title="Editar Cliente" size="lg">
        <ClientForm
          client={client}
          onSuccess={() => setEditOpen(false)}
          onCancel={() => setEditOpen(false)}
        />
      </Modal>

      {/* Sell Package Modal */}
      <SellPackageModal client={sellOpen ? { id, name: client.name, storeId: client.storeId } : null} onClose={() => setSellOpen(false)} />
    </div>
  )
}

function InfoCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="bg-white rounded-lg border p-3 flex items-center gap-3">
      <div className="text-gray-400">{icon}</div>
      <div className="min-w-0">
        <p className="text-[10px] text-gray-400 uppercase tracking-wider">{label}</p>
        <p className="text-sm text-gray-900 truncate">{value}</p>
      </div>
    </div>
  )
}

function StatCard({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <div className="bg-white rounded-lg border p-3 sm:p-4 text-center">
      <div className="flex justify-center mb-1">{icon}</div>
      <p className="text-lg sm:text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-[10px] sm:text-xs text-gray-500">{label}</p>
    </div>
  )
}

function Section({ title, icon, count, action, children }: {
  title: string
  icon: React.ReactNode
  count?: number
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="bg-white rounded-lg border shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
        <div className="flex items-center gap-2">
          <span className="text-gray-500">{icon}</span>
          <h2 className="font-semibold text-gray-900 text-sm sm:text-base">{title}</h2>
          {count !== undefined && count > 0 && (
            <Badge variant="primary" className="text-xs">{count}</Badge>
          )}
        </div>
        {action}
      </div>
      <div className="px-4 py-2">{children}</div>
    </div>
  )
}

function Loading() {
  return (
    <div className="flex justify-center py-6">
      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-blue-600" />
    </div>
  )
}
