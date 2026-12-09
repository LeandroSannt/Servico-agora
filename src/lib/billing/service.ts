/** Chamado quando uma fatura passa a vencida; a Task 7 preenche o corpo (aviso por e-mail). */
export async function onInvoiceOverdue(invoiceId: string): Promise<void> {
  void invoiceId
}
