import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai'
import { appCheck, firebaseApp } from './firebase'
import type { BusinessData } from '../types'

export type AiMode = 'hybrid' | 'on-device' | 'cloud'

function summarizeBusiness(data: BusinessData, periodDays = 7) {
  const now = new Date()
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const periodStart = new Date(today)
  periodStart.setDate(periodStart.getDate() - (periodDays - 1))
  const previousPeriodStart = new Date(periodStart)
  previousPeriodStart.setDate(previousPeriodStart.getDate() - periodDays)

  const sales = data.transactions.map((transaction) => ({
    transaction,
    time: new Date(transaction.createdAt).getTime(),
  })).filter(({ time }) => Number.isFinite(time))

  const inPeriod = (time: number, start: Date, end: Date) => time >= start.getTime() && time < end.getTime()
  const totals = (items: typeof sales) => items.reduce((result, { transaction }) => ({
    revenue: result.revenue + transaction.total,
    profit: result.profit + transaction.profit,
    transactions: result.transactions + 1,
  }), { revenue: 0, profit: 0, transactions: 0 })

  const selectedPeriod = totals(sales.filter(({ time }) => inPeriod(time, periodStart, now)))
  const previousPeriod = totals(sales.filter(({ time }) => inPeriod(time, previousPeriodStart, periodStart)))
  const todayTotals = totals(sales.filter(({ time }) => inPeriod(time, today, now)))
  const soldByProduct = new Map<string, { name: string; quantity: number; revenue: number; profit: number }>()

  for (const { transaction, time } of sales) {
    if (!inPeriod(time, periodStart, now)) continue
    for (const item of transaction.items) {
      const current = soldByProduct.get(item.productId) ?? { name: item.name, quantity: 0, revenue: 0, profit: 0 }
      current.quantity += item.quantity
      current.revenue += item.unitPrice * item.quantity
      current.profit += (item.unitPrice - item.unitCost) * item.quantity
      soldByProduct.set(item.productId, current)
    }
  }

  return {
    products: data.products.map(({ name, category, stock, lowStockAt, costPrice, sellPrice, unit }) => ({ name, category, stock, lowStockAt, costPrice, sellPrice, unit })),
    outOfStockProducts: data.products.filter((product) => product.stock <= 0).map(({ name, unit }) => ({ name, unit })),
    lowStockProducts: data.products.filter((product) => product.stock > 0 && product.stock <= product.lowStockAt).map(({ name, stock, lowStockAt, unit }) => ({ name, stock, lowStockAt, unit })),
    today: todayTotals,
    selectedPeriod: { days: periodDays, ...selectedPeriod },
    previousPeriod: { days: periodDays, ...previousPeriod },
    topProductsInPeriod: [...soldByProduct.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5),
    recentTransactions: data.transactions.slice(0, 8).map(({ createdAt, items, total, profit }) => ({ createdAt, items, total, profit })),
  }
}

export async function askBusinessAssistant(question: string, data: BusinessData, mode: AiMode, onProgress: (value: number) => void, periodDays = 7) {
  if (mode === 'on-device' && !(globalThis as typeof globalThis & { LanguageModel?: unknown }).LanguageModel) {
    throw new Error('On-device AI is not available in this browser. Use desktop Chrome 139 or newer, or switch to Hybrid or Cloud only.')
  }
  if (!firebaseApp) throw new Error('Firebase AI Logic is not configured. Add Firebase configuration to enable the model.')
  if (!appCheck) throw new Error('App Check is not configured. Add the App Check site key to frontend/.env.local, then reload the app.')
  const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() })

  const inferenceMode = mode === 'on-device'
    ? InferenceMode.ONLY_ON_DEVICE
    : mode === 'cloud'
      ? InferenceMode.ONLY_IN_CLOUD
      : InferenceMode.PREFER_ON_DEVICE
  const model = getGenerativeModel(ai, {
    mode: inferenceMode,
    inCloudParams: { model: 'gemini-3.5-flash-lite' },
  })

  if (mode === 'on-device') await model.initializeDeviceModel(onProgress)
  else if (mode === 'hybrid') void model.initializeDeviceModel(onProgress).catch(() => undefined)

  const context = summarizeBusiness(data, periodDays)
  const result = await model.generateContent([
    'You are WarungMate, a practical business partner for small shop owners in Indonesia.',
    'Answer in clear, warm English. Use the business summary to give specific, realistic actions.',
    'All prices, revenue, and profit values in the business data are in USD.',
    `Compare selectedPeriod for ${periodDays} days with the previous period to assess revenue or profit changes. Use topProductsInPeriod for sales suggestions. Distinguish out-of-stock products from low-stock products when recommending restocks.`,
    'Never invent figures or infer trends from empty data. If information is insufficient, say what has not been recorded. Limit the answer to at most 3 concise steps.',
    `Current business data: ${JSON.stringify(context)}`,
    `Shop owner's question: ${question}`,
  ].join('\n\n'))

  const text = result.response.text()
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2')

  return { text, source: result.response.inferenceSource?.toUpperCase() }
}
