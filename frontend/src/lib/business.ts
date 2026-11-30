import type { BusinessData, Product, Transaction } from '../types'

export const demoData: BusinessData = {
  currency: 'IDR',
  products: [
    { id: 'p-1', name: 'Beras Setra Ramos', category: 'Groceries', costPrice: 13200, sellPrice: 15000, stock: 18, lowStockAt: 8, unit: 'kg' },
    { id: 'p-2', name: 'Minyak Goreng Kita', category: 'Groceries', costPrice: 15500, sellPrice: 17800, stock: 6, lowStockAt: 10, unit: 'liter' },
    { id: 'p-3', name: 'Gula Pasir Gulaku', category: 'Groceries', costPrice: 14500, sellPrice: 16500, stock: 12, lowStockAt: 8, unit: 'kg' },
    { id: 'p-4', name: 'Telur Ayam Negeri', category: 'Fresh', costPrice: 27000, sellPrice: 31000, stock: 4, lowStockAt: 8, unit: 'kg' },
    { id: 'p-5', name: 'Kopi Kapal Api', category: 'Drinks', costPrice: 1200, sellPrice: 1500, stock: 42, lowStockAt: 12, unit: 'sachet' },
    { id: 'p-6', name: 'Mi Goreng Spesial', category: 'Food', costPrice: 2800, sellPrice: 3500, stock: 34, lowStockAt: 12, unit: 'pcs' },
  ],
  transactions: [
    { id: 't-1', createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(), items: [{ productId: 'p-1', name: 'Beras Setra Ramos', quantity: 2, unitPrice: 15000, unitCost: 13200 }, { productId: 'p-5', name: 'Kopi Kapal Api', quantity: 5, unitPrice: 1500, unitCost: 1200 }], total: 37500, profit: 9600 },
    { id: 't-2', createdAt: new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString(), items: [{ productId: 'p-3', name: 'Gula Pasir Gulaku', quantity: 1, unitPrice: 16500, unitCost: 14500 }, { productId: 'p-6', name: 'Mi Goreng Spesial', quantity: 4, unitPrice: 3500, unitCost: 2800 }], total: 30500, profit: 4800 },
    { id: 't-3', createdAt: new Date(Date.now() - 14 * 60 * 60 * 1000).toISOString(), items: [{ productId: 'p-2', name: 'Minyak Goreng Kita', quantity: 2, unitPrice: 17800, unitCost: 15500 }], total: 35600, profit: 4600 },
    { id: 't-4', createdAt: new Date(Date.now() - 28 * 60 * 60 * 1000).toISOString(), items: [{ productId: 'p-5', name: 'Kopi Kapal Api', quantity: 8, unitPrice: 1500, unitCost: 1200 }, { productId: 'p-6', name: 'Mi Goreng Spesial', quantity: 3, unitPrice: 3500, unitCost: 2800 }], total: 22500, profit: 6000 },
  ],
  stockMovements: [],
}

// Bank Indonesia reference midpoint for 30 Nov 2026; used once to migrate legacy IDR data.
export const LEGACY_IDR_PER_USD = (18466.88 + 18283.13) / 2

function toUsd(amount: number) {
  return Math.round((amount / LEGACY_IDR_PER_USD) * 100) / 100
}

export function migrateBusinessDataToUsd(data: BusinessData): BusinessData {
  if (data.currency === 'USD') return data

  return {
    currency: 'USD',
    products: (data.products ?? []).map((product) => ({
      ...product,
      costPrice: toUsd(product.costPrice),
      sellPrice: toUsd(product.sellPrice),
    })),
    transactions: (data.transactions ?? []).map((transaction) => ({
      ...transaction,
      total: toUsd(transaction.total),
      profit: toUsd(transaction.profit),
      items: transaction.items.map((item) => ({
        ...item,
        unitPrice: toUsd(item.unitPrice),
        unitCost: toUsd(item.unitCost),
      })),
    })),
    stockMovements: data.stockMovements ?? [],
  }
}

export function readLocalData(key: string, fallback: BusinessData = demoData): BusinessData {
  try {
    const saved = localStorage.getItem(key)
    if (!saved) return migrateBusinessDataToUsd(structuredClone(fallback))
    const parsed = JSON.parse(saved) as BusinessData
    return migrateBusinessDataToUsd({ ...parsed, stockMovements: parsed.stockMovements ?? [] })
  } catch {
    return migrateBusinessDataToUsd(structuredClone(fallback))
  }
}

export function totalRevenue(transactions: Transaction[]) {
  const today = new Date().toDateString()
  return transactions.filter((transaction) => new Date(transaction.createdAt).toDateString() === today)
    .reduce((sum, transaction) => sum + transaction.total, 0)
}

export function totalProfit(transactions: Transaction[]) {
  const today = new Date().toDateString()
  return transactions.filter((transaction) => new Date(transaction.createdAt).toDateString() === today)
    .reduce((sum, transaction) => sum + transaction.profit, 0)
}

export function stockStatus(product: Product) {
  if (product.stock <= 0) return 'Out of stock'
  if (product.stock <= product.lowStockAt) return 'Low stock'
  return 'In stock'
}

export function makeTransaction(items: Transaction['items']): Transaction {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    items,
    total: items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    profit: items.reduce((sum, item) => sum + (item.unitPrice - item.unitCost) * item.quantity, 0),
  }
}
