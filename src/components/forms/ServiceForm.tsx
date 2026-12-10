'use client'

import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Input, Textarea, Select } from '@/components/ui'
import { serviceSchema, type ServiceFormData } from '@/lib/validations'
import { useCreateService, useUpdateService, useStores } from '@/hooks/api'
import { useEffect } from 'react'
import { useCanSeeValues } from '@/hooks/use-can-see-values'
import { MAINTENANCE_INTERVALS } from '@/lib/strava/maintenance-intervals'

interface ServiceFormProps {
  service?: {
    id: string
    name: string
    description: string | null
    price: number
    isActive: boolean
    renewsComponents?: string[]
    store: { id: string; name: string }
  } | null
  onSuccess: () => void
  onCancel: () => void
}

export default function ServiceForm({ service, onSuccess, onCancel }: ServiceFormProps) {
  const createMutation = useCreateService()
  // Funcionário não vê o preço: o campo some e o valor atual (ou 0, ao cadastrar) segue no envio
  const showValues = useCanSeeValues()
  const updateMutation = useUpdateService()

  const isLoading = createMutation.isPending || updateMutation.isPending

  const { data: storesData } = useStores({ limit: 100 })
  const stores = storesData?.data || []

  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
    watch,
    setValue,
  } = useForm<ServiceFormData>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(serviceSchema) as any,
    defaultValues: {
      name: service?.name || '',
      description: service?.description || '',
      price: service?.price || 0,
      isActive: service?.isActive ?? true,
      storeId: service?.store?.id || '',
      renewsComponents: service?.renewsComponents ?? [],
    },
  })

  const renewsComponents = watch('renewsComponents') ?? []
  const toggleComponent = (key: string) => {
    setValue(
      'renewsComponents',
      renewsComponents.includes(key) ? renewsComponents.filter((k) => k !== key) : [...renewsComponents, key],
      { shouldDirty: true }
    )
  }

  // Handle mutation errors
  useEffect(() => {
    if (createMutation.error || updateMutation.error) {
      const error = createMutation.error || updateMutation.error
      const axiosError = error as { response?: { data?: { error?: string } } } | null
      setError('root', {
        message: axiosError?.response?.data?.error || 'Erro ao salvar serviço',
      })
    }
  }, [createMutation.error, updateMutation.error, setError])

  const onSubmit = async (data: ServiceFormData) => {
    try {
      // Garantir que price é número (pode vir como string do input com máscara)
      const normalizedData = {
        ...data,
        price: typeof data.price === 'string' ? parseFloat(data.price) || 0 : data.price,
      }

      if (service) {
        await updateMutation.mutateAsync({ id: service.id, data: normalizedData })
      } else {
        await createMutation.mutateAsync(normalizedData)
      }
      onSuccess()
    } catch {
      // Error is handled by useEffect above
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {errors.root && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {errors.root.message}
        </div>
      )}

      <Select
        label="Loja"
        options={stores.map((s) => ({ value: s.id, label: s.name }))}
        placeholder="Selecione a loja"
        error={errors.storeId?.message}
        {...register('storeId')}
      />

      <Input
        label="Nome do Serviço"
        placeholder="Ex: Troca de tela"
        error={errors.name?.message}
        {...register('name')}
      />

      <Textarea
        label="Descrição"
        placeholder="Descreva o serviço..."
        {...register('description')}
      />

      {showValues && (
        <Input
          label="Preço (R$)"
          placeholder="R$ 0,00"
          mask="currency"
          inputMode="numeric"
          error={errors.price?.message}
          {...register('price')}
        />
      )}

      <div>
        <p className="block text-sm font-medium text-gray-700">Renova componentes da bike (opcional)</p>
        <p className="mt-0.5 text-xs text-gray-500">
          Ao finalizar uma OS com este serviço, o medidor destes componentes zera na área do cliente.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {MAINTENANCE_INTERVALS.map((item) => {
            const selected = renewsComponents.includes(item.key)
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleComponent(item.key)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  selected
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                <span className="mr-1">{item.icon}</span>
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      {service && (
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="isActive"
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            {...register('isActive')}
          />
          <label htmlFor="isActive" className="text-sm text-gray-700">
            Serviço ativo
          </label>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-col sm:flex-row justify-end gap-2 sm:gap-3 border-t pt-4">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isLoading} className="w-full sm:w-auto">
          Cancelar
        </Button>
        <Button type="submit" isLoading={isLoading} className="w-full sm:w-auto">
          {service ? 'Salvar Alterações' : 'Cadastrar Serviço'}
        </Button>
      </div>
    </form>
  )
}
