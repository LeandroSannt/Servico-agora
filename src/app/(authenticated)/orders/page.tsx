'use client'

import { useState, useMemo, useEffect } from 'react'
import { Search, Plus, Edit2, Trash2, ClipboardList, Play, CheckCircle, ArrowRight, Calendar, X, DollarSign, Inbox, Pause, Package } from 'lucide-react'
import { Button, Input, Modal, Badge, EmptyState, Select, Textarea, Pagination } from '@/components/ui'
import { usePageState, useClampPage } from '@/hooks/use-pagination'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui'
import OrderForm from '@/components/forms/OrderForm'
import OrderPhotos from '@/components/orders/OrderPhotos'
import OrderReceipt from '@/components/orders/OrderReceipt'
import OrderShareLink from '@/components/orders/OrderShareLink'
import OrderPricingPanel from '@/components/orders/OrderPricingPanel'
import FinishOrderModal from '@/components/orders/FinishOrderModal'
import { useOrders, useDeleteOrder, useUpdateOrderStatus, fetchOrderEquipmentKm, type OrderEquipmentKm } from '@/hooks/api'
import { fetchOrderPaymentState } from '@/hooks/api/use-order-payment'
import { useCanSeeValues } from '@/hooks/use-can-see-values'
import ScopeFilter, { type ScopeValue } from '@/components/layout/ScopeFilter'
import { orderEquipmentNames, summarizeNames } from '@/lib/equipments/order-equipments'
import { statusSinceDate } from '@/lib/orders/status-date'
import { OPEN_STATUS_FILTER } from '@/lib/orders/status-filter'
import { pickupState, formatPickup } from '@/lib/orders/pickup'
import { useNow } from '@/hooks/use-now'
import PickupBadge, { pickupRowClass } from '@/components/orders/PickupBadge'
import OrderPickupPanel from '@/components/orders/OrderPickupPanel'
import OrderPaymentBlock from '@/components/payments/OrderPaymentBlock'

interface OrderService {
  id: string
  serviceId: string | null
  serviceName: string
  description: string | null
  price: number
  quantity: number
  packageUsage?: { quantity: number; clientPackage: { id: string; name: string } } | null
  notCharged?: boolean
  service?: { price: number | string } | null
  equipments?: { equipment: { id: string; name: string; isActive: boolean } }[]
}

interface Order {
  id: string
  orderNumber: string
  description: string | null
  status: 'RECEIVED' | 'IN_PROGRESS' | 'PAUSED' | 'FINISHED' | 'PAID'
  totalAmount: number
  isVipOrder?: boolean
  discountPercent?: number | string | null
  client: { id: string; name: string; phone: string; email: string | null }
  store: { id: string; name: string }
  services: OrderService[]
  products?: {
    id: string
    name: string
    quantity: number
    unitPrice: number | string
    equipments?: { equipment: { id: string; name: string; isActive: boolean } }[]
  }[]
  createdBy?: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
  statusChangedAt?: string | null
  pickupAt?: string | null
  finishedAt?: string | null
  paidAt?: string | null
}

const STATUS_OPTIONS = [
  { value: OPEN_STATUS_FILTER, label: 'Recebido + Em Andamento' },
  { value: '', label: 'Todos os status' },
  { value: 'RECEIVED', label: 'Recebido' },
  { value: 'IN_PROGRESS', label: 'Em Andamento' },
  { value: 'PAUSED', label: 'Pausado' },
  { value: 'FINISHED', label: 'Finalizado' },
  { value: 'PAID', label: 'Pago' },
]

const STATUS_CONFIG = {
  RECEIVED: { label: 'Recebido', variant: 'secondary' as const, icon: Inbox },
  IN_PROGRESS: { label: 'Em Andamento', variant: 'info' as const, icon: Play },
  PAUSED: { label: 'Pausado', variant: 'warning' as const, icon: Pause },
  FINISHED: { label: 'Finalizado', variant: 'success' as const, icon: CheckCircle },
  PAID: { label: 'Pago', variant: 'default' as const, icon: DollarSign },
}

const NEXT_STATUS: Record<string, { status: string; label: string } | null> = {
  RECEIVED: { status: 'IN_PROGRESS', label: 'Iniciar' },
  IN_PROGRESS: { status: 'PAUSED', label: 'Pausar' },
  PAUSED: { status: 'FINISHED', label: 'Finalizar' },
  FINISHED: { status: 'PAID', label: 'Pagar' },
  PAID: null,
}

const PERIOD_OPTIONS = [
  { value: '', label: 'Todos os períodos' },
  { value: 'today', label: 'Hoje' },
  { value: 'yesterday', label: 'Ontem' },
  { value: 'week', label: 'Últimos 7 dias' },
  { value: 'month', label: 'Este mês' },
  { value: 'lastMonth', label: 'Mês passado' },
  { value: 'custom', label: 'Personalizado' },
]

function getDateRange(period: string): { startDate?: string; endDate?: string } {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  switch (period) {
    case 'today':
      return { startDate: today.toISOString().split('T')[0], endDate: today.toISOString().split('T')[0] }
    case 'yesterday': {
      const yesterday = new Date(today)
      yesterday.setDate(yesterday.getDate() - 1)
      return { startDate: yesterday.toISOString().split('T')[0], endDate: yesterday.toISOString().split('T')[0] }
    }
    case 'week': {
      const weekAgo = new Date(today)
      weekAgo.setDate(weekAgo.getDate() - 7)
      return { startDate: weekAgo.toISOString().split('T')[0], endDate: today.toISOString().split('T')[0] }
    }
    case 'month': {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1)
      return { startDate: firstDay.toISOString().split('T')[0], endDate: today.toISOString().split('T')[0] }
    }
    case 'lastMonth': {
      const firstDayLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const lastDayLastMonth = new Date(today.getFullYear(), today.getMonth(), 0)
      return { startDate: firstDayLastMonth.toISOString().split('T')[0], endDate: lastDayLastMonth.toISOString().split('T')[0] }
    }
    default:
      return {}
  }
}

function hasPackageUsage(order: Order): boolean {
  return order.services.some(s => s.packageUsage)
}

const PAGE_SIZE = 20

export default function OrdersPage() {
  const [search, setSearch] = useState('')
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search')
    if (q) setSearch(q)
  }, [])
  const [statusFilter, setStatusFilter] = useState(OPEN_STATUS_FILTER)
  const [scope, setScope] = useState<ScopeValue>({ companyId: '', storeId: '' })
  const [periodFilter, setPeriodFilter] = useState('')
  const [customStartDate, setCustomStartDate] = useState('')
  const [customEndDate, setCustomEndDate] = useState('')
  const [page, setPage] = usePageState(
    JSON.stringify([search, statusFilter, scope, periodFilter, customStartDate, customEndDate])
  )
  const [isModalOpen, setIsModalOpen] = useState(false)
  const showValues = useCanSeeValues()
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null)
  const [viewOrder, setViewOrder] = useState<Order | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [statusChangeOrder, setStatusChangeOrder] = useState<Order | null>(null)
  const [pausedReason, setPausedReason] = useState('')
  const [finishData, setFinishData] = useState<{
    order: Order
    equipments: OrderEquipmentKm[]
    askPaymentCosts: boolean
  } | null>(null)
  const [checkingFinish, setCheckingFinish] = useState(false)

  // Calcular datas baseado no período selecionado
  const dateFilters = useMemo(() => {
    if (periodFilter === 'custom') {
      return { startDate: customStartDate || undefined, endDate: customEndDate || undefined }
    }
    return getDateRange(periodFilter)
  }, [periodFilter, customStartDate, customEndDate])

  // Estado da retirada (próxima/atrasada) recalculado a cada minuto
  const now = useNow()
  const { data: ordersData, isLoading } = useOrders({
    sort: 'pickup',
    search: search || undefined,
    status: statusFilter || undefined,
    companyId: scope.companyId || undefined,
    storeId: scope.storeId || undefined,
    startDate: dateFilters.startDate,
    endDate: dateFilters.endDate,
    page,
    limit: PAGE_SIZE,
  })
  const deleteMutation = useDeleteOrder()
  const updateStatusMutation = useUpdateOrderStatus()

  const orders = ordersData?.data || []
  const pagination = ordersData?.pagination
  useClampPage(page, pagination?.totalPages, setPage)

  const handleCreate = () => {
    setSelectedOrder(null)
    setIsModalOpen(true)
  }

  const handleEdit = (order: Order) => {
    setSelectedOrder(order)
    setIsModalOpen(true)
  }

  const handleView = (order: Order) => {
    setViewOrder(order)
  }

  const handleDelete = async (id: string) => {
    try {
      await deleteMutation.mutateAsync(id)
      setDeleteConfirm(null)
    } catch (error) {
      console.error('Erro ao deletar ordem:', error)
      alert('Erro ao deletar ordem')
    }
  }

  const handleStatusChange = async (
    orderId: string,
    newStatus: string,
    reason?: string,
    equipmentKm?: Record<string, number>,
    recommendations?: Record<string, string>,
    passPaymentCosts?: boolean
  ) => {
    try {
      await updateStatusMutation.mutateAsync({
        id: orderId,
        status: newStatus,
        pausedReason: newStatus === 'PAUSED' ? reason : undefined,
        equipmentKm,
        recommendations,
        passPaymentCosts,
      })
      setStatusChangeOrder(null)
      setFinishData(null)
      setPausedReason('')
    } catch (error) {
      console.error('Erro ao atualizar status:', error)
      alert('Erro ao atualizar status')
    }
  }

  // Finalizar OS com equipamento: antes, o mecânico confirma o km (vem preenchido do Strava)
  // e pode deixar uma recomendação para o cliente
  const requestStatusChange = async (order: Order, newStatus: string) => {
    if (checkingFinish) return
    if (newStatus === 'FINISHED') {
      setCheckingFinish(true)
      try {
        const [equipments, askPaymentCosts] = await Promise.all([
          order.services.some((s) => s.equipments?.length)
            ? fetchOrderEquipmentKm(order.id).catch((error) => {
                // Sem a lista, segue sem pedir o km: o servidor usa o do Strava
                console.error('Erro ao buscar km dos equipamentos:', error)
                return [] as OrderEquipmentKm[]
              })
            : Promise.resolve([] as OrderEquipmentKm[]),
          // Matriz recebe online e a OS tem valor a cobrar: pergunta se repassa as taxas do Asaas
          !order.isVipOrder && Number(order.totalAmount) > 0
            ? fetchOrderPaymentState(order.id)
                .then((s) => s.gatewayActive)
                .catch(() => false)
            : Promise.resolve(false),
        ])
        if (equipments.length > 0 || askPaymentCosts) {
          setStatusChangeOrder(null)
          setFinishData({ order, equipments, askPaymentCosts })
          return
        }
      } finally {
        setCheckingFinish(false)
      }
    }
    await handleStatusChange(order.id, newStatus)
  }

  const handleSuccess = () => {
    setIsModalOpen(false)
    setSelectedOrder(null)
  }

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const advanceStatus = (order: Order) => {
    const next = NEXT_STATUS[order.status]
    if (!next) return
    if (next.status === 'PAUSED') {
      setStatusChangeOrder(order)
    } else {
      requestStatusChange(order, next.status)
    }
  }


  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Ordens de Serviço</h1>
        <p className="text-sm sm:text-base text-gray-600 mt-0.5 sm:mt-1">Gerencie as ordens de serviço</p>
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-3 sm:gap-4">
        {/* Search and filters */}
        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <Input
              type="search"
              placeholder="Buscar por número, cliente ou equipamento..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <ScopeFilter value={scope} onChange={setScope} />
          <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-4">
            <Select
              options={STATUS_OPTIONS}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full sm:w-56"
            />
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
              <Select
                options={PERIOD_OPTIONS}
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value)}
                className="pl-9 w-full sm:w-44"
              />
            </div>
          </div>
          <Button onClick={handleCreate} className="w-full sm:w-auto justify-center">
            <Plus className="h-4 w-4 mr-2" />
            <span className="sm:inline">Nova OS</span>
          </Button>
        </div>

        {/* Filtros de data personalizada */}
        {periodFilter === 'custom' && (
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 sm:items-end bg-gray-50 p-3 sm:p-4 rounded-lg">
            <div className="flex-1">
              <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">Data inicial</label>
              <Input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
              />
            </div>
            <div className="flex-1">
              <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1">Data final</label>
              <Input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setCustomStartDate('')
                setCustomEndDate('')
              }}
              className="text-gray-500 w-full sm:w-auto"
            >
              <X className="h-4 w-4 mr-1" />
              Limpar
            </Button>
          </div>
        )}

        {/* Indicador de filtro ativo */}
        {(periodFilter || statusFilter) && (
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-gray-600">
            <span>Filtros:</span>
            {statusFilter && (
              <Badge variant="default" className="text-xs">
                {STATUS_OPTIONS.find(s => s.value === statusFilter)?.label}
              </Badge>
            )}
            {periodFilter && (
              <Badge variant="default" className="text-xs">
                <Calendar className="h-3 w-3 mr-1" />
                {periodFilter === 'custom'
                  ? `${customStartDate || '...'} - ${customEndDate || '...'}`
                  : PERIOD_OPTIONS.find(p => p.value === periodFilter)?.label
                }
              </Badge>
            )}
            <button
              onClick={() => {
                setStatusFilter('')
                setPeriodFilter('')
                setCustomStartDate('')
                setCustomEndDate('')
              }}
              className="text-blue-600 hover:text-blue-700"
            >
              Limpar
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-10 w-10 sm:h-12 sm:w-12" />}
          title="Nenhuma ordem encontrada"
          description="Crie uma nova ordem de serviço"
          action={
            <Button onClick={handleCreate}>
              <Plus className="h-4 w-4 mr-2" />
              Nova OS
            </Button>
          }
        />
      ) : (
        <>
          {/* Tabela (todas as larguras): clicar na linha abre o detalhe da OS */}
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead className="hidden sm:table-cell">Equipamento</TableHead>
                  <TableHead className="hidden sm:table-cell">Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Retirada</TableHead>
                  <TableHead className="hidden sm:table-cell">Aberta por</TableHead>
                  <TableHead className="hidden sm:table-cell">Criada em</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => {
                  const statusConfig = STATUS_CONFIG[order.status]
                  const StatusIcon = statusConfig.icon
                  const names = orderEquipmentNames(order.services, order.products ?? [])
                  const statusSince = formatDate(statusSinceDate(order))
                  const openedBy = order.createdBy?.name
                  const pickup = pickupState(order, now)
                  return (
                    <TableRow
                      key={order.id}
                      tabIndex={0}
                      onClick={() => handleView(order)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          handleView(order)
                        }
                      }}
                      title={`Abrir OS #${order.orderNumber}`}
                      className={`cursor-pointer focus:outline-none ${pickupRowClass(pickup)}`}
                    >
                      <TableCell className="whitespace-nowrap">
                        <p className="font-medium text-gray-900">{order.client.name}</p>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm text-gray-500">{order.client.phone}</span>
                          {hasPackageUsage(order) && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded px-1 py-px">
                              <Package className="h-2.5 w-2.5" />
                              Pacote
                            </span>
                          )}
                        </div>
                        {/* Mobile: status + equipamento + data inline */}
                        <div className="flex items-center gap-1.5 mt-1 sm:hidden">
                          <Badge variant={statusConfig.variant} className="text-[10px] px-1.5 py-0">
                            <StatusIcon className="h-2.5 w-2.5 mr-0.5" />
                            {statusConfig.label}
                          </Badge>
                          <span className="text-[10px] text-gray-400">desde {statusSince}</span>
                        </div>
                        {order.pickupAt && (
                          <div className="flex items-center gap-1.5 mt-1 sm:hidden">
                            <span className="text-[11px] text-gray-700">Retirada {formatPickup(order.pickupAt)}</span>
                            <PickupBadge state={pickup} className="text-[10px] px-1.5 py-0" />
                          </div>
                        )}
                        <p className="text-[10px] text-gray-400 mt-0.5 sm:hidden">
                          Aberta em {formatDate(order.createdAt)}
                          {openedBy && ` por ${openedBy}`}
                        </p>
                        {names.length > 0 && (
                          <p className="text-[11px] text-gray-400 truncate max-w-[200px] mt-0.5 sm:hidden" title={names.join(', ')}>
                            {summarizeNames(names)}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[220px] hidden sm:table-cell">
                        <span
                          className={`block truncate ${names.length ? 'text-sm text-gray-800' : 'text-gray-400'}`}
                          title={names.join(', ') || undefined}
                        >
                          {summarizeNames(names)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant={statusConfig.variant} className="whitespace-nowrap">
                          <StatusIcon className="h-3 w-3 mr-1" />
                          {statusConfig.label}
                        </Badge>
                        <p className="text-xs text-gray-500 mt-1 whitespace-nowrap" title="Data da última alteração de status">
                          desde {statusSince}
                        </p>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <span className={`block whitespace-nowrap text-sm ${order.pickupAt ? 'text-gray-800' : 'text-gray-400'}`}>
                          {order.pickupAt ? formatPickup(order.pickupAt) : '—'}
                        </span>
                        <PickupBadge state={pickup} className="mt-1" />
                      </TableCell>
                      <TableCell className="max-w-[180px] hidden sm:table-cell">
                        <span className={`block truncate text-sm ${openedBy ? 'text-gray-800' : 'text-gray-400'}`} title={openedBy}>
                          {openedBy || '—'}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-gray-500 hidden sm:table-cell">
                        {formatDate(order.createdAt)}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          <Pagination
            page={page}
            totalPages={pagination?.totalPages ?? 1}
            total={pagination?.total ?? 0}
            limit={PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="ordens de serviço"
          />
        </>
      )}

      {/* Create/Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={selectedOrder ? `Editar OS #${selectedOrder.orderNumber}` : 'Nova Ordem de Serviço'}
        size="lg"
      >
        <OrderForm
          order={selectedOrder}
          onSuccess={handleSuccess}
          onCancel={() => setIsModalOpen(false)}
        />
      </Modal>

      {/* View Order Modal */}
      <Modal
        isOpen={!!viewOrder}
        onClose={() => setViewOrder(null)}
        title={viewOrder ? `OS #${viewOrder.orderNumber}` : ''}
        size="lg"
      >
        {viewOrder && (
          <div className="space-y-4 sm:space-y-6">
            {/* Comprovante no estilo da planilha: cabe numa tela de celular para print ao cliente */}
            <OrderReceipt order={viewOrder} hideValues={!showValues} />

            {/* Previsão de retirada: alterável (com motivo) até a OS ser paga */}
            <OrderPickupPanel
              key={`pickup-${viewOrder.id}`}
              orderId={viewOrder.id}
              status={viewOrder.status}
              pickupAt={viewOrder.pickupAt}
              onChanged={(pickupAt) => setViewOrder((prev) => (prev ? { ...prev, pickupAt } : prev))}
            />

            {/* Pagamento online (Pix/cartão pelo Asaas) */}
            {showValues && <OrderPaymentBlock key={`pay-${viewOrder.id}`} source={{ kind: 'staff', orderId: viewOrder.id }} />}

            {/* Desconto e serviços não cobrados: até a OS ser paga (mesmo já finalizada) */}
            {showValues && viewOrder.status !== 'PAID' && (
              <OrderPricingPanel
                key={`${viewOrder.id}-${viewOrder.updatedAt}`}
                order={viewOrder}
                onSaved={(updated) => setViewOrder(updated as Order)}
              />
            )}

            {/* Link público: o cliente acompanha andamento, valores e fotos sem login */}
            <OrderShareLink
              key={viewOrder.id}
              orderId={viewOrder.id}
              orderNumber={viewOrder.orderNumber}
              clientName={viewOrder.client.name}
              clientPhone={viewOrder.client.phone}
            />

            {/* Ações da OS: no celular empilham de baixo para cima (Editar no topo, Excluir embaixo) */}
            <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:justify-end gap-2 sm:gap-3 border-t pt-4">
              <Button
                variant="outline"
                onClick={() => {
                  setDeleteConfirm(viewOrder.id)
                  setViewOrder(null)
                }}
                className="w-full sm:w-auto sm:mr-auto text-red-600 border-red-200 hover:bg-red-50"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Excluir
              </Button>
              <Button variant="outline" onClick={() => setViewOrder(null)} className="w-full sm:w-auto">
                Fechar
              </Button>
              {viewOrder.status !== 'PAID' && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setStatusChangeOrder(viewOrder)
                    setViewOrder(null)
                  }}
                  className="w-full sm:w-auto"
                >
                  Alterar status
                </Button>
              )}
              {NEXT_STATUS[viewOrder.status] && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setViewOrder(null)
                    advanceStatus(viewOrder)
                  }}
                  disabled={updateStatusMutation.isPending}
                  className="w-full sm:w-auto"
                >
                  <ArrowRight className="h-4 w-4 mr-2" />
                  {NEXT_STATUS[viewOrder.status]!.label}
                </Button>
              )}
              {viewOrder.status !== 'FINISHED' && viewOrder.status !== 'PAID' && (
                <Button
                  onClick={() => {
                    setViewOrder(null)
                    handleEdit(viewOrder)
                  }}
                  className="w-full sm:w-auto"
                >
                  <Edit2 className="h-4 w-4 mr-2" />
                  Editar
                </Button>
              )}
            </div>

            {/* Fotos do serviço: disponíveis em qualquer status (inclusive finalizada/paga) */}
            <div className="border-t pt-4">
              <OrderPhotos orderId={viewOrder.id} />
            </div>

            {/* Dates */}
            <div className="border-t pt-4 text-xs sm:text-sm text-gray-600 space-y-1">
              <p>
                Criado em: {formatDate(viewOrder.createdAt)}
                {viewOrder.createdBy?.name && ` por ${viewOrder.createdBy.name}`}
              </p>
              <p>Status alterado em: {formatDate(statusSinceDate(viewOrder))}</p>
              <p>Atualizado em: {formatDate(viewOrder.updatedAt)}</p>
            </div>
          </div>
        )}
      </Modal>

      {/* Status Change Modal */}
      <Modal
        isOpen={!!statusChangeOrder}
        onClose={() => {
          setStatusChangeOrder(null)
          setPausedReason('')
        }}
        title="Alterar Status"
      >
        {statusChangeOrder && (
          <div className="space-y-4">
            <p className="text-sm sm:text-base text-gray-600">
              Alterar status da OS <strong>#{statusChangeOrder.orderNumber}</strong>
            </p>
            <p className="text-xs sm:text-sm text-gray-500">
              Status atual:{' '}
              <Badge variant={STATUS_CONFIG[statusChangeOrder.status].variant}>
                {STATUS_CONFIG[statusChangeOrder.status].label}
              </Badge>
            </p>

            {statusChangeOrder.status === 'PAID' ? (
              <p className="text-green-600 bg-green-50 p-3 rounded-lg text-xs sm:text-sm">
                Esta ordem já foi paga e não pode ter seu status alterado.
              </p>
            ) : (
              <div className="space-y-4">
                <p className="text-xs sm:text-sm font-medium text-gray-700">Selecione o novo status:</p>
                <div className="grid grid-cols-1 gap-2">
                  {Object.entries(STATUS_CONFIG).map(([status, config]) => {
                    const Icon = config.icon
                    const isCurrentStatus = status === statusChangeOrder.status
                    const isDisabled =
                      (status === 'RECEIVED' && statusChangeOrder.status !== 'RECEIVED') ||
                      (status === 'PAID' && statusChangeOrder.status !== 'FINISHED')

                    return (
                      <button
                        key={status}
                        onClick={() => {
                          if (isCurrentStatus || isDisabled || updateStatusMutation.isPending) return
                          if (status === 'PAUSED') return
                          requestStatusChange(statusChangeOrder, status)
                        }}
                        disabled={isCurrentStatus || isDisabled || updateStatusMutation.isPending}
                        className={`flex items-center gap-2 sm:gap-3 p-2.5 sm:p-3 rounded-lg border transition-colors text-left ${
                          isCurrentStatus
                            ? 'bg-blue-50 border-blue-200 cursor-default'
                            : isDisabled
                            ? 'bg-gray-100 border-gray-200 cursor-not-allowed opacity-50'
                            : 'hover:bg-gray-50 cursor-pointer'
                        }`}
                      >
                        <Icon className={`h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0 ${
                          status === 'RECEIVED' ? 'text-gray-500' :
                          status === 'IN_PROGRESS' ? 'text-blue-500' :
                          status === 'PAUSED' ? 'text-amber-500' :
                          status === 'PAID' ? 'text-emerald-600' : 'text-green-500'
                        }`} />
                        <span className="font-medium text-gray-900 text-sm sm:text-base">{config.label}</span>
                        {isCurrentStatus && (
                          <span className="ml-auto text-xs text-blue-600">(atual)</span>
                        )}
                        {status === 'FINISHED' && !isCurrentStatus && (
                          <span className="ml-auto text-xs text-gray-500 hidden sm:inline">
                            (notifica cliente)
                          </span>
                        )}
                        {status === 'PAUSED' && !isCurrentStatus && (
                          <span className="ml-auto text-xs text-gray-500 hidden sm:inline">
                            (informar motivo)
                          </span>
                        )}
                        {status === 'PAID' && !isCurrentStatus && (
                          <span className="ml-auto text-xs text-gray-500 hidden sm:inline">
                            (após finalizar)
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>

                {/* Campo de motivo para status PAUSED */}
                {statusChangeOrder.status !== 'PAUSED' && statusChangeOrder.status !== 'FINISHED' && (
                  <div className="bg-amber-50 p-3 sm:p-4 rounded-lg border border-amber-200">
                    <label className="block text-xs sm:text-sm font-medium text-amber-800 mb-2">
                      Motivo da Pausa (opcional)
                    </label>
                    <Textarea
                      placeholder="Ex: Aguardando peça chegar..."
                      value={pausedReason}
                      onChange={(e) => setPausedReason(e.target.value)}
                      rows={3}
                      className="bg-white text-sm"
                    />
                    <p className="text-xs text-amber-600 mt-2">
                      Este motivo será enviado na mensagem WhatsApp.
                    </p>
                    <Button
                      className="mt-3 w-full"
                      onClick={() => handleStatusChange(statusChangeOrder.id, 'PAUSED', pausedReason)}
                      disabled={updateStatusMutation.isPending}
                    >
                      <Pause className="h-4 w-4 mr-2" />
                      Alterar para Pausado
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end border-t pt-4">
              <Button variant="outline" onClick={() => {
                setStatusChangeOrder(null)
                setPausedReason('')
              }} className="w-full sm:w-auto">
                Cancelar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {finishData && (
        <FinishOrderModal
          key={finishData.order.id}
          orderNumber={finishData.order.orderNumber}
          equipments={finishData.equipments}
          askPaymentCosts={finishData.askPaymentCosts}
          onConfirm={(equipmentKm, recommendations, passPaymentCosts) =>
            handleStatusChange(finishData.order.id, 'FINISHED', undefined, equipmentKm, recommendations, passPaymentCosts)
          }
          onCancel={() => setFinishData(null)}
          loading={updateStatusMutation.isPending}
        />
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={!!deleteConfirm}
        onClose={() => setDeleteConfirm(null)}
        title="Confirmar Exclusão"
      >
        <div className="space-y-4">
          <p className="text-sm sm:text-base text-gray-600">
            Tem certeza que deseja excluir esta ordem de serviço? Esta ação não pode ser desfeita.
          </p>
          <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3">
            <Button variant="outline" onClick={() => setDeleteConfirm(null)} className="w-full sm:w-auto">
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => deleteConfirm && handleDelete(deleteConfirm)}
              className="w-full sm:w-auto"
            >
              Excluir
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
