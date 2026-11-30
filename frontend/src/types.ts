export type Product = {
  id: string
  name: string
  category: string
  costPrice: number
  sellPrice: number
  stock: number
  lowStockAt: number
  unit: string
  image?: string
}

export type SaleItem = {
  productId: string
  name: string
  quantity: number
  unitPrice: number
  unitCost: number
}

export type Transaction = {
  id: string
  createdAt: string
  items: SaleItem[]
  total: number
  profit: number
}

export type StockMovement = {
  id: string
  productId: string
  productName: string
  direction: 'in' | 'out'
  quantity: number
  note: string
  createdAt: string
}

export type BusinessData = {
  currency?: 'IDR' | 'USD'
  products: Product[]
  transactions: Transaction[]
  stockMovements: StockMovement[]
}
