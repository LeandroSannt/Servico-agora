import { z } from 'zod'

export const orderServiceSchema = z.object({
  serviceId: z.string().optional(),
  serviceName: z.string().min(1, 'Nome do serviço é obrigatório'),
  description: z.string().optional(),
  price: z.coerce.number().min(0, 'Preço deve ser maior ou igual a zero'),
  quantity: z.coerce.number().int('Quantidade deve ser inteira').min(1, 'Quantidade deve ser pelo menos 1'),
  saveGlobally: z.boolean().optional(),
  isExisting: z.boolean().optional(), // Serviço já existe na OS (não deve ser salvo globalmente)
  // Unidades deste item que saem do saldo de pacote do cliente (o servidor zera o preço)
  usePackageQuantity: z.coerce.number().int().min(0).optional(),
  // Serviço feito mas não cobrado (cortesia): continua na OS e sai do total
  notCharged: z.boolean().optional(),
  // Equipamentos do cliente em que o serviço foi feito (sem duplicados)
  equipmentIds: z
    .array(z.string().min(1))
    .transform((ids) => Array.from(new Set(ids)))
    .optional(),
})

// Produto da OS: avulso ou do catálogo (productId)
export const orderProductSchema = z.object({
  name: z.string().trim().min(1, 'Nome do produto é obrigatório'),
  quantity: z.coerce
    .number({ error: 'Informe a quantidade' })
    .int('Quantidade deve ser inteira')
    .min(1, 'Quantidade deve ser pelo menos 1'),
  // Arredonda a centavos: igual à coluna Decimal(10,2), para o total bater com os produtos gravados
  unitPrice: z.coerce
    .number({ error: 'Informe o preço' })
    .min(0, 'Preço deve ser maior ou igual a zero')
    .transform((v) => Math.round(v * 100) / 100),
  productId: z.string().min(1).optional(),
  saveToCatalog: z.boolean().optional(),
  // Equipamentos do cliente para os quais o produto foi vendido (sem duplicados)
  equipmentIds: z
    .array(z.string().min(1))
    .transform((ids) => Array.from(new Set(ids)))
    .optional(),
})

// Desconto em %: 0 a 100, arredondado a 2 casas (coluna Decimal(5,2))
const discountPercentSchema = z.coerce
  .number({ error: 'Informe o desconto' })
  .min(0, 'Desconto não pode ser negativo')
  .max(100, 'Desconto máximo é 100%')
  .transform((v) => Math.round(v * 100) / 100)

// Ajuste de cobrança no detalhe da OS (vale até a OS ser paga)
export const updateOrderPricingSchema = z.object({
  discountPercent: discountPercentSchema,
  // Itens gravados (ids de order_services) que não serão cobrados; os demais voltam a ser cobrados
  notChargedServiceIds: z.array(z.string().min(1)).default([]),
})

// Previsão de retirada: instante ISO em UTC (o formulário converte o datetime-local do navegador)
const pickupAtSchema = z.iso.datetime({ error: 'Data de retirada inválida' })

// Alteração da previsão pelo detalhe da OS; o motivo é exigido pela rota quando já havia previsão
export const updateOrderPickupSchema = z.object({
  pickupAt: pickupAtSchema,
  reason: z.string().max(300, 'Motivo com no máximo 300 caracteres').optional(),
})

export const serviceOrderSchema = z
  .object({
    description: z.string().optional(),
    // Data de criação (YYYY-MM-DD). Vazio/ausente: criação usa agora; edição mantém a data atual
    createdAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
      .refine((v) => !Number.isNaN(new Date(`${v}T12:00:00.000Z`).getTime()), 'Data inválida')
      .or(z.literal(''))
      .optional(),
    clientId: z.string().min(1, 'Cliente é obrigatório'),
    storeId: z.string().min(1, 'Loja é obrigatória'),
    services: z.array(orderServiceSchema),
    products: z.array(orderProductSchema).default([]),
    // Desconto em % sobre o total. Ausente na edição: mantém o desconto gravado
    discountPercent: discountPercentSchema.optional(),
    // Obrigatória na criação (checada no POST); a edição ignora: muda pelo detalhe da OS, com motivo
    pickupAt: pickupAtSchema.optional(),
    // Pacotes vendidos na OS. Ausente: não mexe nas vendas já gravadas. keepIds = vendas desta
    // OS que continuam (as demais são desfeitas); addPackageIds = pacotes a vender (pode repetir)
    packageSales: z
      .object({
        keepIds: z.array(z.string().min(1)).max(50).default([]),
        addPackageIds: z.array(z.string().min(1)).max(20).default([]),
      })
      .optional(),
  })
  // path em services: o OrderForm mostra o erro onde já mostrava "pelo menos um serviço"
  .refine(
    (d) =>
      d.services.length +
        d.products.length +
        (d.packageSales?.keepIds.length ?? 0) +
        (d.packageSales?.addPackageIds.length ?? 0) >
      0,
    {
    message: 'Adicione pelo menos um serviço, produto ou pacote',
    path: ['services'],
  })

export const updateOrderStatusSchema = z.object({
  status: z.enum(['RECEIVED', 'IN_PROGRESS', 'PAUSED', 'FINISHED', 'PAID']),
  pausedReason: z.string().optional(), // Motivo quando status = PAUSED
  // Km de cada equipamento confirmado ao finalizar (equipmentId -> km)
  equipmentKm: z.record(z.string(), z.coerce.number().min(0).max(1_000_000)).optional(),
  // Recomendação do mecânico por equipamento ao finalizar (equipmentId -> texto; vazio apaga)
  recommendations: z.record(z.string(), z.string().max(500, 'Recomendação com no máximo 500 caracteres')).optional(),
  // Ao finalizar: repassar as taxas do Asaas ao cliente no pagamento online
  passPaymentCosts: z.boolean().optional(),
})

export type OrderServiceFormData = z.infer<typeof orderServiceSchema>
export type OrderProductFormData = z.infer<typeof orderProductSchema>
export type ServiceOrderFormData = z.infer<typeof serviceOrderSchema>
export type UpdateOrderPricingData = z.infer<typeof updateOrderPricingSchema>
export type UpdateOrderPickupData = z.infer<typeof updateOrderPickupSchema>
export type UpdateOrderStatusFormData = z.infer<typeof updateOrderStatusSchema>
