import { useEffect, useMemo, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react'
import { onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, Boxes, BrainCircuit, Check, LoaderCircle,
  ChevronDown, CircleHelp, Cloud, Coffee, CreditCard, House, LogOut, Menu,
  Download, FileText, Image as ImageIcon, Package, Plus, Search, Send, ShieldCheck, ShoppingBag, ShoppingCart,
  Sparkles, TrendingDown, TrendingUp, Trash2, Upload, Wallet, X,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useBusinessData } from './hooks/useBusinessData'
import { Button } from './components/ui/button'
import { Card } from './components/ui/card'
import { firebaseConfigured, auth } from './lib/firebase'
import type { AiMode } from './lib/assistant'
import { formatCompactCurrency, formatCurrency } from './lib/utils'
import { makeTransaction, stockStatus, totalProfit, totalRevenue } from './lib/business'
import type { BusinessData, Product, SaleItem, StockMovement } from './types'

const navItems = [
  { to: '/', label: 'Dashboard', icon: House, end: true },
  { to: '/inventory', label: 'Inventory', icon: Boxes },
  { to: '/sales', label: 'Sales', icon: ShoppingBag },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/assistant', label: 'AI Assistant', icon: BrainCircuit, badge: 'AI' },
]

const analysisPeriods = [
  { days: 7, label: '7 days' },
  { days: 21, label: '21 days' },
  { days: 30, label: '1 month' },
  { days: 60, label: '2 months' },
]

function periodLabel(days: number) {
  return analysisPeriods.find((period) => period.days === days)?.label ?? `${days} days`
}

async function compressProductImage(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file such as JPG, PNG, or WebP.')
  if (file.size > 8 * 1024 * 1024) throw new Error('Images must be 8 MB or smaller.')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 420 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) { bitmap.close(); throw new Error('This image could not be processed. Try another file.') }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  let image = canvas.toDataURL('image/webp', .72)
  if (image.length > 110_000) image = canvas.toDataURL('image/webp', .58)
  if (image.length > 110_000) throw new Error('The image is still too large after compression. Try a simpler image.')
  return image
}

function ProductImage({ product, className, size = 17 }: { product: Product; className: string; size?: number }) {
  return <span className={className}>{product.image ? <img src={product.image} alt="" loading="lazy" /> : <Package size={size} />}</span>
}

function PeriodPicker({ value, onChange, disabled = false, label }: { value: number; onChange: (days: number) => void; disabled?: boolean; label: string }) {
  const [open, setOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return <div className="period-picker" ref={pickerRef}>
    <button type="button" className="period-picker-trigger" aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((current) => !current)}>
      <span>{periodLabel(value)}</span><ChevronDown size={15} className={open ? 'picker-chevron-open' : ''} />
    </button>
    {open && <div className="period-picker-menu" role="menu" aria-label={label}>{analysisPeriods.map((period) => <button key={period.days} type="button" role="menuitemradio" aria-checked={value === period.days} className={value === period.days ? 'selected' : ''} onClick={() => { onChange(period.days); setOpen(false) }}><span>{period.label}</span>{value === period.days && <Check size={15} />}</button>)}</div>}
  </div>
}

function Pagination({ label, total, page, pageSize, onChange }: { label: string; total: number; page: number; pageSize: number; onChange: (page: number) => void }) {
  const pageCount = Math.ceil(total / pageSize)
  if (pageCount <= 1) return null
  const currentPage = Math.min(page, pageCount - 1)
  return <nav className="inventory-pagination" aria-label={`${label} pages`}>
    <span>Showing {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, total)} of {total} {label}</span>
    <div><button type="button" onClick={() => onChange(currentPage - 1)} disabled={currentPage === 0} aria-label="Previous page">‹</button><span>Page {currentPage + 1} of {pageCount}</span><button type="button" onClick={() => onChange(currentPage + 1)} disabled={currentPage >= pageCount - 1} aria-label="Next page">›</button></div>
  </nav>
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(!firebaseConfigured)
  const location = useLocation()
  const suppressSignupAuth = useRef(false)

  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, (nextUser) => {
      if (suppressSignupAuth.current) {
        if (!nextUser) {
          setUser(null)
          setAuthReady(true)
        }
        return
      }
      setUser(nextUser)
      setAuthReady(true)
    })
  }, [])

  if (!authReady) return <div className="boot-screen"><div className="brand-mark"><img src="/warungmate-mark.svg" alt="" /></div><span>Preparing WarungMate...</span></div>
  if (firebaseConfigured && !user) return <MotionConfig reducedMotion="user"><LoginScreen onSignupPendingChange={(pending) => {
    suppressSignupAuth.current = pending
    if (!pending && auth?.currentUser) setUser(auth.currentUser)
  }} /></MotionConfig>

  return <Workspace user={user} pathname={location.pathname} />
}

function LoginScreen({ onSignupPendingChange }: { onSignupPendingChange: (pending: boolean) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [createAccount, setCreateAccount] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!auth) return
    setBusy(true)
    setError('')
    setNotice('')
    let accountCreated = false
    try {
      if (createAccount) {
        onSignupPendingChange(true)
        await createUserWithEmailAndPassword(auth, email, password)
        accountCreated = true
        await signOut(auth)
        setCreateAccount(false)
        setPassword('')
        setNotice('Your account has been created. Please sign in to continue.')
      } else {
        await signInWithEmailAndPassword(auth, email, password)
      }
    } catch {
      setError(accountCreated
        ? 'Your account was created, but we could not sign you out automatically. Please try signing in.'
        : createAccount
          ? 'Could not create your account. Check that your email is valid and your password has at least 6 characters.'
          : 'The email or password is incorrect.')
    } finally {
      if (createAccount) onSignupPendingChange(false)
      setBusy(false)
    }
  }

  return (
    <main className={`login-shell ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
      <section className="login-art">
        <div className="brand"><span className="brand-mark"><img src="/warungmate-mark.svg" alt="" /></span><span>warungmate</span></div>
        <div className="login-copy"><span className="eyebrow">YOUR INTELLIGENT BUSINESS PARTNER</span><h1>Small shop.<br /><em>Big possibilities.</em></h1><p>Understand your business, keep stock healthy, and make decisions with confidence.</p></div>
        <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" /><div className="art-leaf"><Sparkles size={35} /></div>
        <div className="art-caption"><ShieldCheck size={17} /> Your business data stays in your space</div>
      </section>
      <section className="login-panel"><div className="login-form-wrap">
        <span className="eyebrow">WELCOME</span><h2>{createAccount ? 'Create your WarungMate account' : 'Sign in to WarungMate'}</h2><p className="muted">Manage your business with confidence. Get started here.</p>
        <form onSubmit={submit} className="form-stack"><label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" required autoComplete="email" /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" required minLength={6} autoComplete={createAccount ? 'new-password' : 'current-password'} /></label>
          {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="form-success" role="status">{notice}</div>}<button className="button button-primary button-wide" disabled={busy}>{busy ? 'Processing...' : createAccount ? 'Create account' : 'Sign in'}<ArrowRight size={17} /></button>
        </form>
        <p className="login-switch">{createAccount ? 'Already have an account?' : 'New to WarungMate?'} <button onClick={() => { setCreateAccount(!createAccount); setError(''); setNotice('') }}>{createAccount ? 'Sign in' : 'Create account'}</button></p>
      </div><span className="login-foot">Made for growing businesses <span>✳</span></span></section>
      <AnimatePresence>
        {busy && <motion.div className="login-busy-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .2 }}>
          <motion.div className="login-busy-card" role="status" aria-live="polite" initial={{ opacity: 0, y: 10, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: .99 }} transition={{ duration: .24, ease: 'easeOut' }}>
            <div className="login-busy-illustration" aria-hidden="true">
              <svg viewBox="0 0 260 132" role="presentation">
                <defs>
                  <linearGradient id="shopFront" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4bc778"/><stop offset="1" stopColor="#16834c"/></linearGradient>
                  <linearGradient id="shopSide" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#2c9c5b"/><stop offset="1" stopColor="#12673d"/></linearGradient>
                  <linearGradient id="awning" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#fff8d9"/><stop offset="1" stopColor="#f2c96c"/></linearGradient>
                  <filter id="shopShadow" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="5"/></filter>
                </defs>
                <ellipse cx="129" cy="111" rx="61" ry="8" fill="#34764d" opacity=".18" filter="url(#shopShadow)"/>
                <path d="M42 83c14-20 31-27 48-17 14-25 41-32 61-13 19-13 42-5 48 13 17 0 25 8 26 19H42Z" fill="#e5f8e9"/>
                <path d="M74 45 95 31h78l-21 15H74Z" fill="#48bd75"/>
                <path d="m152 46 21-15v48l-21 13V46Z" fill="url(#shopSide)"/>
                <path d="M79 46h73v48H79z" fill="url(#shopFront)"/>
                <path d="m79 46 16-13h78l-21 13H79Z" fill="#5bd486"/>
                <path d="M72 46h88v12c0 4-3 7-7 7s-7-3-7-7c0 4-3 7-7 7s-7-3-7-7c0 4-3 7-7 7s-7-3-7-7c0 4-3 7-7 7s-7-3-7-7c0 4-3 7-7 7s-7-3-7-7V46Z" fill="url(#awning)"/>
                <path d="M89 46h12v17c-2 1-4 2-6 2-2 0-4-1-6-2V46Zm25 0h12v18c-2 1-4 1-6 1s-4 0-6-1V46Zm25 0h12v17c-2 1-4 2-6 2-2 0-4-1-6-2V46Z" fill="#f2c96c"/>
                <path d="M91 68h18v25H91z" fill="#f8f4dd"/><path d="M94 71h12v17H94z" fill="#bcebd0"/>
                <path d="M118 69h22v15h-22z" fill="#f5f1db"/><path d="M121 72h16v9h-16z" fill="#bcebd0"/>
                <path d="M122 88h17v6h-17z" fill="#15663e" opacity=".45"/>
                <path d="m184 26 24-9-10 25-5-10-9-6Z" fill="#39ce76"/><path d="m193 32 14-15" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
                <path d="m62 28 2.5 5.5L70 36l-5.5 2.5L62 44l-2.5-5.5L54 36l5.5-2.5L62 28Z" fill="#f2c96c"/>
                <path d="m199 55 1.5 3.5L204 60l-3.5 1.5L199 65l-1.5-3.5L194 60l3.5-1.5 1.5-3.5Z" fill="#f2c96c"/>
                <path d="M74 101c26 8 68 8 97-3" stroke="#b7edc8" strokeWidth="3" strokeLinecap="round"/>
              </svg>
            </div>
            <h2>{createAccount ? 'Setting up your account' : 'Opening WarungMate'}</h2>
            <p>{createAccount ? 'We are setting up a secure space for your business.' : 'We are getting everything ready for you.'}</p>
            <div className="login-busy-meter" aria-hidden="true"><div className="login-busy-track"><span /></div><span className="login-busy-cart-stop"><ShoppingCart size={13} /></span></div>
            <div className="login-busy-dots" aria-hidden="true"><i /><i /><i /></div>
            <div className="login-busy-footer"><span>♡</span> Thank you for using WarungMate</div>
          </motion.div>
        </motion.div>}
      </AnimatePresence>
    </main>
  )
}

function Workspace({ user, pathname }: { user: User | null; pathname: string }) {
  const { data, setData, syncError } = useBusinessData(user?.uid)
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const title = navItems.find((item) => item.to === pathname)?.label ?? 'Dashboard'

  useEffect(() => {
    if (!profileOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.top-profile')) setProfileOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProfileOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [profileOpen])

  return (
    <MotionConfig reducedMotion="user">
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <Link to="/" className="brand"><span className="brand-mark"><img src="/warungmate-mark.svg" alt="" /></span><span>warungmate</span></Link>
        <div className="nav-label">MAIN MENU</div>
        <nav className="side-nav" aria-label="Main navigation">{navItems.map(({ to, label, icon: Icon, end, badge }) => <NavLink key={to} to={to} end={end} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{badge && <span className="nav-badge">{badge}</span>}</NavLink>)}</nav>
        <div className="sidebar-bottom"><div className="sidebar-tip"><img className="sidebar-robot" src="/robo_ai.png" alt="" aria-hidden="true" /><b>Run your shop with insight</b><p>Ask the AI Assistant to find opportunities in your shop data.</p><Link to="/assistant">Try it now <ArrowRight size={14} /></Link></div>
          <div className="profile-row"><span className="profile-avatar">{user?.email?.[0]?.toUpperCase() ?? 'R'}</span><span className="profile-meta"><b>{user?.email ?? 'Rani Puspita'}</b><small>{user ? 'Personal account' : 'Demo mode'}</small></span></div>
        </div>
      </aside>
      {menuOpen && <button aria-label="Close menu" className="mobile-scrim" onClick={() => setMenuOpen(false)} />}
      <div className="main-column"><header className="topbar"><button className="mobile-menu" aria-label="Open menu" onClick={() => setMenuOpen(!menuOpen)}><Menu size={19} /></button><div className="breadcrumb"><span>WarungMate</span><span className="crumb-slash">/</span><b>{title}</b></div><div className="topbar-right"><span className="today-label"><span className="live-dot" /> {new Intl.DateTimeFormat('en-US', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span><button className="icon-button" aria-label="Help" onClick={() => setHelpOpen(true)}><CircleHelp size={18} /></button><div className="top-profile"><button className="top-avatar top-avatar-button" aria-label="Account menu" aria-expanded={profileOpen} onClick={() => setProfileOpen(!profileOpen)}>{user?.email?.[0]?.toUpperCase() ?? 'R'}</button>{profileOpen && <div className="top-profile-menu">{user ? <><span className="top-profile-email">{user.email}</span><button className="signout-button" onClick={() => auth && signOut(auth)}><LogOut size={15} /> Sign out</button></> : <span className="top-profile-email">Demo mode</span>}</div>}</div></div></header>
        {syncError && <div className="sync-warning"><Cloud size={15} /> {syncError}</div>}
        {!user && <div className="demo-banner"><span className="demo-dot" /> Demo mode · Changes are saved in this browser <span className="banner-spacer" /><span>Connect Firebase to enable cloud sync</span></div>}
        <main className="page-content"><AnimatePresence mode="wait" initial={false}><motion.div key={location.pathname} className="route-transition" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .2, ease: 'easeOut' }}><Routes location={location}>
          <Route path="/" element={<Dashboard data={data} onNavigate={navigate} />} />
          <Route path="/inventory" element={<InventoryPage data={data} setData={setData} />} />
          <Route path="/sales" element={<SalesPage data={data} setData={setData} />} />
          <Route path="/reports" element={<ReportsPage data={data} />} />
          <Route path="/assistant" element={<AssistantPage data={data} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes></motion.div></AnimatePresence></main>
      </div>
      <Modal open={helpOpen} onClose={() => setHelpOpen(false)} title={<>Meet <span className="help-title-brand">WarungMate</span></>} subtitle="A simple partner to help your shop run smoothly." variant="help">
        <div className="help-modal-content">
          <div className="help-intro"><span className="help-hero-icon"><img src="/warungmate-mark.svg" alt="" aria-hidden="true" /></span><p>Track daily activity, understand your business, and choose your next step with confidence.</p></div>
          <div className="help-feature-grid">
            <div className="help-feature"><span className="help-feature-icon green"><ShoppingBag size={17} /></span><div><b>Sales tracking</b><p>Record sales quickly. Totals and product stock update automatically.</p></div></div>
            <div className="help-feature"><span className="help-feature-icon amber"><Boxes size={17} /></span><div><b>Keep stock in check</b><p>See low or out-of-stock products and review stock changes.</p></div></div>
            <div className="help-feature"><span className="help-feature-icon blue"><TrendingUp size={17} /></span><div><b>Understand performance</b><p>Track revenue, estimated profit, best sellers, and sales trends.</p></div></div>
            <div className="help-feature"><span className="help-feature-icon lilac"><BrainCircuit size={17} /></span><div><b>Data-driven AI assistant</b><p>Get advice based on your business records, processed on-device or in the cloud.</p></div></div>
          </div>
          <div className="help-modal-note"><ShieldCheck size={16} /><span>AI offers suggestions based on recorded data. Business decisions are always yours.</span></div>
          <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setHelpOpen(false)}>Got it</button><button type="button" className="button button-dark" onClick={() => { setHelpOpen(false); navigate('/assistant') }}>Try the AI Assistant <ArrowRight size={15} /></button></div>
        </div>
      </Modal>
    </div>
    </MotionConfig>
  )
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: ReactNode; description?: string; action?: ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}

function Dashboard({ data, onNavigate }: { data: BusinessData; onNavigate: (path: string) => void }) {
  const [periodDays, setPeriodDays] = useState(7)
  const revenue = totalRevenue(data.transactions)
  const profit = totalProfit(data.transactions)
  const outOfStock = data.products.filter((product) => product.stock <= 0)
  const lowStock = data.products.filter((product) => product.stock > 0 && product.stock <= product.lowStockAt)
  const restockNeeded = [...outOfStock, ...lowStock]
  const chart = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const bucketSize = periodDays > 21 ? 7 : 1
    const bucketCount = Math.ceil(periodDays / bucketSize)
    return Array.from({ length: bucketCount }, (_, index) => {
      const newestOffset = periodDays - 1 - index * bucketSize
      const oldestOffset = Math.max(0, newestOffset - bucketSize + 1)
      const start = new Date(today); start.setDate(today.getDate() - newestOffset)
      const end = new Date(today); end.setDate(today.getDate() - oldestOffset + 1)
      const revenue = data.transactions.filter((transaction) => {
        const createdAt = new Date(transaction.createdAt).getTime()
        return createdAt >= start.getTime() && createdAt < end.getTime()
      }).reduce((sum, transaction) => sum + transaction.total, 0)
      const startLabel = new Intl.DateTimeFormat('en-US', periodDays > 21 ? { day: 'numeric', month: 'short' } : { weekday: 'short' }).format(start)
      const endLabel = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(new Date(end.getTime() - 1))
      return { day: periodDays > 21 ? `${startLabel}–${endLabel}` : startLabel, revenue }
    })
  }, [data.transactions, periodDays])
  const recent = [...data.transactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4)
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
  const bestSeller = Object.values(data.transactions.filter((transaction) => new Date(transaction.createdAt).getTime() >= sevenDaysAgo).flatMap((transaction) => transaction.items).reduce<Record<string, { productId: string; name: string; quantity: number }>>((items, item) => {
    items[item.productId] ??= { productId: item.productId, name: item.name, quantity: 0 }; items[item.productId].quantity += item.quantity; return items
  }, {})).sort((a, b) => b.quantity - a.quantity)[0]
  const bestSellerProduct = bestSeller ? data.products.find((product) => product.id === bestSeller.productId) : undefined

  return <>
    <section className="dashboard-welcome">
      <PageHeading eyebrow={new Intl.DateTimeFormat('en-US', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()).toLocaleUpperCase('en-US')} title={<>Welcome to <span className="welcome-brand">WarungMate</span></>} description="Here is your shop’s performance summary for today." action={<Button variant="dark" onClick={() => onNavigate('/sales')}><Plus size={17} /> Record a sale</Button>} />
      <img className="dashboard-store-art" src="/warungmate-cream.png" alt="" aria-hidden="true" />
    </section>
    <motion.section className="metric-grid" aria-label="Today's business summary" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: .07, delayChildren: .04 } } }}>
      <MetricCard icon={<MetricGlyph kind="revenue" />} label="Today’s revenue" value={formatCurrency(revenue)} trend="Recorded" tone="green" foot="from today’s sales" />
      <MetricCard icon={<MetricGlyph kind="transaction" />} label="Transactions" value={data.transactions.filter((transaction) => new Date(transaction.createdAt).toDateString() === new Date().toDateString()).length.toString()} trend="Today" tone="blue" foot="transactions today" />
      <MetricCard icon={<MetricGlyph kind="profit" />} label="Est. profit" value={formatCurrency(profit)} trend="Estimated" tone="lilac" foot="based on product costs" />
      <MetricCard icon={<MetricGlyph kind="product" />} label="Active products" value={data.products.length.toString()} trend={outOfStock.length ? `${outOfStock.length} habis` : lowStock.length ? `${lowStock.length} menipis` : 'Stock healthy'} tone={restockNeeded.length ? 'amber' : 'green'} foot="stock is monitored automatically" />
    </motion.section>
    <section className="dashboard-grid">
      <div className="panel revenue-panel"><div className="panel-heading"><div><span className="eyebrow">PERFORMANCE</span><h2>Shop revenue</h2><p>Sales activity over {periodLabel(periodDays)}</p></div><PeriodPicker value={periodDays} onChange={setPeriodDays} label="Choose a revenue chart period" /></div>
        <div className="chart-legend"><span className="legend-dot" /> Sales revenue</div>
        <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chart} margin={{ top: 12, right: 6, left: 0, bottom: 0 }} barSize={periodDays > 21 ? 30 : 23}><CartesianGrid vertical={false} stroke="#edf0eb" strokeDasharray="4 5" /><XAxis dataKey="day" interval={periodDays > 21 ? 1 : 'preserveStartEnd'} axisLine={false} tickLine={false} tick={{ fill: '#89918b', fontSize: periodDays > 21 ? 8 : 11 }} dy={8} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#89918b', fontSize: 10 }} tickFormatter={(value) => formatCompactCurrency(Number(value))} width={48} /><Tooltip cursor={{ fill: '#f3f5f0' }} formatter={(value) => [formatCurrency(Number(value)), 'Revenue']} contentStyle={{ borderRadius: 12, border: '1px solid #e8ebe5', fontSize: 12 }} /><Bar dataKey="revenue" fill="#356c4d" radius={[6, 6, 2, 2]} /></BarChart></ResponsiveContainer></div>
      </div>
      <div className="panel insight-panel"><div className="insight-head"><span className="insight-orb"><WarungInsightMark size={20} /></span><span className="eyebrow">AUTOMATIC ALERTS</span><span className="insight-spark">✳</span></div><h2>Needs your attention</h2><p>{restockNeeded.length ? `${outOfStock.length ? `${outOfStock.length} out of stock` : ''}${outOfStock.length && lowStock.length ? ' and ' : ''}${lowStock.length ? `${lowStock.length} low on stock` : ''}. Check if you need to restock.` : 'Your stock looks healthy. Keep recording activity for more accurate insights.'}</p>
        {restockNeeded.slice(0, 2).map((product) => { const status = stockStatus(product); return <div className="stock-alert" key={product.id}><span className={`alert-icon ${product.image ? 'alert-product-photo' : ''}`}>{product.image ? <img src={product.image} alt="" loading="lazy" /> : <TrendingDown size={15} />}</span><span><b>{product.name}</b><small>Remaining: {product.stock} {product.unit}</small></span><span className={`stock-tag ${status === 'Out of stock' ? 'stock-tag-empty' : ''}`}>{status}</span></div> })}
        <Link to="/assistant" className="text-link">View shop recommendations <ArrowRight size={15} /></Link>
      </div>
      <div className="panel recent-panel"><div className="panel-heading compact"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>Recent sales</h2></div><Link to="/sales" className="text-link">View all <ArrowRight size={14} /></Link></div>
        <div className="table-wrap"><table><thead><tr><th>Transaction</th><th>Time</th><th>Item</th><th>Total</th></tr></thead><tbody>{recent.map((transaction) => <tr key={transaction.id}><td><span className="transaction-id">#{transaction.id.slice(-4).toUpperCase()}</span></td><td>{new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit' }).format(new Date(transaction.createdAt))}</td><td>{transaction.items.length} items</td><td className="strong-cell">{formatCurrency(transaction.total)}</td></tr>)}</tbody></table>{recent.length === 0 && <div className="empty-inline">No sales yet. Record your first transaction.</div>}</div>
      </div>
      <div className="panel bestseller-panel"><div className="panel-heading compact"><div><span className="eyebrow">TOP SELLERS</span><h2>Best-selling product</h2></div><span className="round-icon"><ShoppingBag size={17} /></span></div>
        {bestSeller ? <><div className="bestseller-product"><span className="product-illustration">{bestSellerProduct?.image ? <img src={bestSellerProduct.image} alt="" loading="lazy" /> : <Coffee size={21} />}</span><span><b>{bestSeller.name}</b><small>{bestSeller.quantity} sold this week</small></span><TrendingUp className="bestseller-trend" size={17} /></div><div className="bestseller-bottom"><span>Keep recording sales for more accurate insights.</span><Link to="/inventory" aria-label="View products"><ArrowRight size={16} /></Link></div></> : <div className="empty-inline">Best sellers will appear after you record sales.</div>}
      </div>
    </section>
    <div className="dashboard-footnote"><span><ShieldCheck size={14} /> Figures are based on recorded transactions</span><span>Updated automatically</span></div>
  </>
}

function WarungInsightMark({ size = 20 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 9.5 6.2 5h11.6L20 9.5" />
    <path d="M4 9.5h16v10H4z" fill="currentColor" fillOpacity=".08" />
    <path d="M4 9.5c0 2.2 3.1 2.7 4 .6.9 2.1 4 1.6 4-.6 0 2.2 4 2.7 4.1.6.9 2.1 3.9 1.6 3.9-.6" />
    <path d="M7.5 13h4v6.5h-4zm7 .5h3.2v2.4h-3.2z" />
    <path d="m17.5 4 2-2m0 0v2m0-2h-2" />
  </svg>
}

function MetricGlyph({ kind }: { kind: 'revenue' | 'transaction' | 'profit' | 'product' }) {
  return <svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {kind === 'revenue' && <>
      <path d="M5.5 10.5h18a2.5 2.5 0 0 1 2.5 2.5v12H7.5A3.5 3.5 0 0 1 4 21.5v-14A2.5 2.5 0 0 1 6.5 5H22" />
      <path d="M4.5 10.5h18v-4h-13" />
      <circle cx="22" cy="18.5" r="4.5" fill="currentColor" fillOpacity=".14" />
      <path d="M20.5 18.5h3" />
    </>}
    {kind === 'transaction' && <>
      <path d="M8 5.5h15a2 2 0 0 1 2 2v17l-3-1.8-3 1.8-3-1.8-3 1.8-3-1.8-3 1.8v-17a2 2 0 0 1 2-2Z" fill="currentColor" fillOpacity=".08" />
      <path d="M11 10h9m-9 4h6m-6 4h4" />
      <path d="m18 21 1.5 1.5L23 19" />
    </>}
    {kind === 'profit' && <>
      <path d="M5 24.5h22" />
      <path d="M8 20v-4h5v4m1 0v-8h5v8m1 0V8h5v12" fill="currentColor" fillOpacity=".12" />
      <path d="m7 12 6-4 5 2 8-6m-5 0h5v5" />
    </>}
    {kind === 'product' && <>
      <path d="M5 12.5h22v14H5z" fill="currentColor" fillOpacity=".08" />
      <path d="M4 12.5 7 6h18l3 6.5M4 12.5c0 2.7 4 3.4 5.2.8 1.2 2.6 5.4 1.9 5.4-.8 0 2.7 4.4 3.4 5.5.8 1.2 2.6 5.9 1.9 5.9-.8" />
      <path d="M8 17.5h5v9H8zm10 0h5v4h-5z" />
    </>}
  </svg>
}

function MetricCard({ icon, label, value, trend, tone, foot }: { icon: ReactNode; label: string; value: string; trend: string; tone: string; foot: string }) {
  return <motion.div className="metric-card" variants={{ hidden: { opacity: 0, y: 12, scale: .985 }, show: { opacity: 1, y: 0, scale: 1, transition: { duration: .32, ease: 'easeOut' } } }}><div className="metric-top"><span className={`metric-icon ${tone}`}>{icon}</span><span className={`metric-change ${tone}`}>{trend}</span></div><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-foot">{foot}</span></motion.div>
}

function InventoryPage({ data, setData }: { data: BusinessData; setData: Dispatch<SetStateAction<BusinessData>> }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All products')
  const [productPage, setProductPage] = useState(0)
  const [editing, setEditing] = useState<Product | null>(null)
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null)
  const [busyAction, setBusyAction] = useState<'save' | 'delete' | 'stock' | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [movementProduct, setMovementProduct] = useState<Product | null>(null)
  const [movementType, setMovementType] = useState<'in' | 'out'>('in')
  const [movementAmount, setMovementAmount] = useState('1')
  const [movementNote, setMovementNote] = useState('')
  const [tab, setTab] = useState<'products' | 'history'>('products')
  const [productImage, setProductImage] = useState<string | undefined>()
  const [imageError, setImageError] = useState('')
  const [imageDragging, setImageDragging] = useState(false)
  const normalizeCategory = (category: string) => category.trim().toLocaleLowerCase('en-US')
  const categoryLabels = new Map<string, string>()
  data.products.forEach((product) => {
    const label = product.category.trim() || 'Other'
    const key = normalizeCategory(label)
    if (!categoryLabels.has(key)) categoryLabels.set(key, label)
  })
  const categories = ['All products', ...categoryLabels.values()]
  const filtered = data.products.filter((product) => (filter === 'All products' || normalizeCategory(product.category) === normalizeCategory(filter)) && product.name.toLowerCase().includes(search.toLowerCase()))
  const pageSize = 5
  const pageCount = Math.ceil(filtered.length / pageSize)
  const currentPage = Math.min(productPage, Math.max(0, pageCount - 1))
  const visibleProducts = filtered.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  const lowCount = data.products.filter((product) => product.stock <= product.lowStockAt).length

  function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busyAction) return
    const form = new FormData(event.currentTarget)
    const product: Product = {
      id: editing?.id ?? crypto.randomUUID(), name: String(form.get('name')).trim(), category: String(form.get('category')).trim() || 'Other',
      costPrice: Number(form.get('costPrice')), sellPrice: Number(form.get('sellPrice')), stock: editing ? editing.stock : Number(form.get('stock')),
      lowStockAt: Number(form.get('lowStockAt')), unit: String(form.get('unit')).trim() || 'pcs', image: productImage,
    }
    const imageBytes = data.products.filter((item) => item.id !== product.id).reduce((total, item) => total + (item.image ? new Blob([item.image]).size : 0), 0) + (product.image ? new Blob([product.image]).size : 0)
    if (imageBytes > 480_000) { setImageError('Product image storage is full. Remove another product image before adding a new one.'); return }
    setBusyAction('save')
    setData((current) => ({ ...current, products: editing ? current.products.map((item) => item.id === product.id ? product : item) : [product, ...current.products] }))
    setProductPage(0)
    window.setTimeout(() => { setShowForm(false); setEditing(null); setProductImage(undefined); setImageError(''); setBusyAction(null) }, 350)
  }

  function deleteProduct() {
    if (!deletingProduct || busyAction) return
    setBusyAction('delete')
    setData((current) => ({ ...current, products: current.products.filter((product) => product.id !== deletingProduct.id) }))
    setProductPage(0)
    window.setTimeout(() => { setDeletingProduct(null); setBusyAction(null) }, 350)
  }

  async function chooseProductImage(file?: File) {
    setImageError('')
    if (!file) return
    try { setProductImage(await compressProductImage(file)) }
    catch (error) { setImageError(error instanceof Error ? error.message : 'This image could not be used.') }
  }

  function adjustStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!movementProduct || busyAction) return
    const quantity = Math.max(1, Number(movementAmount))
    if (movementType === 'out' && quantity > movementProduct.stock) return
    setBusyAction('stock')
    setData((current) => ({
      ...current,
      products: current.products.map((product) => product.id === movementProduct.id ? { ...product, stock: Math.max(0, product.stock + (movementType === 'in' ? quantity : -quantity)) } : product),
      stockMovements: [{ id: crypto.randomUUID(), productId: movementProduct.id, productName: movementProduct.name, direction: movementType, quantity, note: movementNote || (movementType === 'in' ? 'Stock received' : 'Stock adjustment'), createdAt: new Date().toISOString() }, ...current.stockMovements],
    }))
    window.setTimeout(() => { setMovementProduct(null); setMovementAmount('1'); setMovementNote(''); setBusyAction(null) }, 350)
  }

  return <>
    <PageHeading eyebrow="MANAGE PRODUCTS" title="Shop inventory" description="Keep essential items available for your customers." action={<Button variant="dark" onClick={() => { setEditing(null); setProductImage(undefined); setImageError(''); setShowForm(true) }}><Plus size={17} /> Add product</Button>} />
    <div className="inventory-summary"><div className="inventory-summary-icon"><Boxes size={19} /></div><span><b>{data.products.length} products listed</b><small>Cost, selling price, and stock quantities are stored here.</small></span><div className="summary-divider" /><span className="summary-low"><span className="low-dot" /> {lowCount} products need restocking</span></div>
    <section className="panel inventory-panel"><div className="inventory-toolbar"><div className="tab-switch"><button className={tab === 'products' ? 'selected' : ''} onClick={() => setTab('products')}>Product list</button><button className={tab === 'history' ? 'selected' : ''} onClick={() => setTab('history')}>Stock history <span>{data.stockMovements.length}</span></button></div>
      {tab === 'products' && <div className="toolbar-controls"><label className="search-box"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setProductPage(0) }} placeholder="Search products..." /></label><select className="filter-select" value={filter} onChange={(event) => { setFilter(event.target.value); setProductPage(0) }}>{categories.map((category) => <option key={category}>{category}</option>)}</select></div>}
    </div>
    {tab === 'products' ? <><div className="table-wrap"><table className="inventory-table"><thead><tr><th>Product name</th><th>Category</th><th>Cost price</th><th>Selling price</th><th>Stock</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visibleProducts.map((product, index) => { const status = stockStatus(product); return <tr key={product.id}><td><ProductImage product={product} className={`mini-product mini-${index % 5}`} /><b className="product-name">{product.name}</b></td><td><span className="category-label">{categoryLabels.get(normalizeCategory(product.category)) ?? product.category}</span></td><td>{formatCurrency(product.costPrice)}</td><td className="strong-cell">{formatCurrency(product.sellPrice)}</td><td><b>{product.stock}</b> <span className="muted">{product.unit}</span></td><td><span className={`status-pill ${status === 'In stock' ? 'status-good' : status === 'Out of stock' ? 'status-empty' : 'status-low'}`}><span />{status}</span></td><td><div className="row-actions"><button title="Edit product" aria-label={`Edit ${product.name}`} onClick={() => { setEditing(product); setProductImage(product.image); setImageError(''); setShowForm(true) }}>Edit</button><button title="Adjust stock" aria-label={`Adjust stock ${product.name}`} onClick={() => { setMovementProduct(product); setMovementType('in') }}><Plus size={15} /></button><button className="row-action-delete" title="Delete product" aria-label={`Delete ${product.name}`} onClick={() => setDeletingProduct(product)}><Trash2 size={14} /></button></div></td></tr> })}{pageCount > 1 && Array.from({ length: pageSize - visibleProducts.length }, (_, index) => <tr key={`placeholder-${index}`} className="inventory-placeholder" aria-hidden="true"><td colSpan={7} /></tr>)}</tbody></table>{filtered.length === 0 && <div className="empty-state"><Package size={22} /><b>No products found</b><span>Try a different search or category.</span></div>}</div><Pagination label="products" total={filtered.length} page={currentPage} pageSize={pageSize} onChange={setProductPage} /></> : <StockHistory movements={data.stockMovements} />}
    </section>
    <div className="inventory-note"><ShieldCheck size={15} /> Stock and price changes are saved in this browser{firebaseConfigured ? ' and Firestore.' : '.'}</div>
    <Modal open={showForm} onClose={() => { if (!busyAction) { setShowForm(false); setImageError('') } }} title={editing ? 'Edit product' : 'Add product'} subtitle="Enter product details for more accurate business insights."><form className="form-stack product-form" onSubmit={saveProduct}><label>Product name<input name="name" defaultValue={editing?.name} placeholder="Example: Jasmine rice" required autoFocus /></label><label>Category<input name="category" defaultValue={editing?.category} placeholder="Example: Groceries" required /></label><div className="product-image-field"><span className="product-image-label">Product photo <small>Optional</small></span><div className="product-image-picker"><div className="product-image-preview">{productImage ? <img src={productImage} alt="Product photo preview" /> : <ImageIcon size={22} />}{productImage && <button type="button" aria-label="Remove photo" className="product-image-clear" onClick={() => { setProductImage(undefined); setImageError('') }}><X size={12} /></button>}</div><label className={`product-image-dropzone ${imageDragging ? 'is-dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setImageDragging(true) }} onDragLeave={() => setImageDragging(false)} onDrop={(event) => { event.preventDefault(); setImageDragging(false); void chooseProductImage(event.dataTransfer.files?.[0]) }}><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => { void chooseProductImage(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} /><Upload size={17} /><b>{productImage ? 'Product photo siap' : 'Upload product photo'}</b><span>{productImage ? 'Click or drop another image to replace it' : 'Drop an image here, or browse files'}</span><small>(Max 8 MB, JPG, PNG, or WebP)</small></label></div>{imageError && <p className="form-error">{imageError}</p>}</div><div className="form-columns"><label>Cost price (USD)<input name="costPrice" type="number" min="0" step="0.01" defaultValue={editing?.costPrice} placeholder="0" required /></label><label>Selling price (USD)<input name="sellPrice" type="number" min="0" step="0.01" defaultValue={editing?.sellPrice} placeholder="0" required /></label></div><div className="form-columns"><label>Current stock<input name="stock" type="number" min="0" defaultValue={editing?.stock ?? 0} required disabled={Boolean(editing)} /></label><label>Low stock threshold<input name="lowStockAt" type="number" min="0" defaultValue={editing?.lowStockAt ?? 5} required /></label></div><label>Unit<input name="unit" defaultValue={editing?.unit ?? 'pcs'} placeholder="pcs, kg, liters..." required /></label><div className="modal-actions"><button type="button" className="button button-quiet" disabled={Boolean(busyAction)} onClick={() => { setShowForm(false); setImageError('') }}>Cancel</button><button className="button button-dark" disabled={Boolean(busyAction)}>{busyAction === 'save' ? <><LoaderCircle className="button-spinner" size={16} /> Saving...</> : <><Check size={16} /> Save product</>}</button></div></form></Modal>
    <Modal open={!!movementProduct} onClose={() => { if (!busyAction) setMovementProduct(null) }} title="Record a stock change" subtitle={movementProduct?.name}><form className="form-stack" onSubmit={adjustStock}><div className="movement-toggle"><button type="button" className={movementType === 'in' ? 'selected' : ''} onClick={() => setMovementType('in')}><ArrowDownLeft size={16} /> Stock received</button><button type="button" className={movementType === 'out' ? 'selected' : ''} onClick={() => setMovementType('out')}><ArrowUpRight size={16} /> Stock removed</button></div><label>Quantity ({movementProduct?.unit})<input type="number" min="1" max={movementType === 'out' ? movementProduct?.stock : undefined} value={movementAmount} onChange={(event) => setMovementAmount(event.target.value)} required /></label>{movementType === 'out' && Number(movementAmount) > (movementProduct?.stock ?? 0) && <p className="form-error">The quantity exceeds the available stock.</p>}<label>Note<input value={movementNote} onChange={(event) => setMovementNote(event.target.value)} placeholder="Example: Purchase from supplier" /></label><p className="modal-hint">Current stock: <b>{movementProduct?.stock} {movementProduct?.unit}</b></p><div className="modal-actions"><button type="button" className="button button-quiet" disabled={Boolean(busyAction)} onClick={() => setMovementProduct(null)}>Cancel</button><button className="button button-dark" disabled={Boolean(busyAction) || (movementType === 'out' && Number(movementAmount) > (movementProduct?.stock ?? 0))}>{busyAction === 'stock' ? <><LoaderCircle className="button-spinner" size={16} /> Saving...</> : <><Check size={16} /> Save changes</>}</button></div></form></Modal>
    <Modal open={!!deletingProduct} onClose={() => { if (!busyAction) setDeletingProduct(null) }} title="Delete product?"><div className="form-stack delete-confirm"><div className="delete-product-summary">{deletingProduct && <ProductImage product={deletingProduct} className="delete-product-image" size={25} />}<div><b>{deletingProduct?.name}</b><span>{deletingProduct?.category || 'Other'} · Stock {deletingProduct?.stock} {deletingProduct?.unit}</span></div></div><p className="delete-confirm-copy">This product will be removed from Inventory. Its sales and stock history will be kept.</p><div className="modal-actions"><button type="button" className="button button-quiet" disabled={Boolean(busyAction)} onClick={() => setDeletingProduct(null)}>Cancel</button><button type="button" className="button button-danger" disabled={Boolean(busyAction)} onClick={deleteProduct}>{busyAction === 'delete' ? <><LoaderCircle className="button-spinner" size={15} /> Deleting...</> : <><Trash2 size={15} /> Delete product</>}</button></div></div></Modal>
  </>
}

function StockHistory({ movements }: { movements: StockMovement[] }) {
  const [page, setPage] = useState(0)
  const pageSize = 5
  const currentPage = Math.min(page, Math.max(0, Math.ceil(movements.length / pageSize) - 1))
  if (!movements.length) return <div className="empty-state"><Activity size={22} /><b>No stock history yet</b><span>Stock received or removed will be recorded here.</span></div>
  const visibleMovements = movements.slice(currentPage * pageSize, (currentPage + 1) * pageSize)
  return <><div className="table-wrap"><table className="stock-history-table"><thead><tr><th>Product</th><th>Change</th><th>Note</th><th>Time</th></tr></thead><tbody>{visibleMovements.map((movement) => <tr key={movement.id}><td><b>{movement.productName}</b></td><td><span className={`movement-label ${movement.direction}`}>{movement.direction === 'in' ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}{movement.direction === 'in' ? '+' : '−'}{movement.quantity}</span></td><td>{movement.note.replace('Stok masuk', 'Stock received').replace('Penyesuaian stok', 'Stock adjustment').replace('Terjual · #', 'Sold · #')}</td><td>{new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(movement.createdAt))}</td></tr>)}{movements.length > pageSize && Array.from({ length: pageSize - visibleMovements.length }, (_, index) => <tr className="pagination-placeholder-row" aria-hidden="true" key={`stock-placeholder-${index}`}><td colSpan={4} /></tr>)}</tbody></table></div><Pagination label="stock changes" total={movements.length} page={currentPage} pageSize={pageSize} onChange={setPage} /></>
}

function SalesPage({ data, setData }: { data: BusinessData; setData: Dispatch<SetStateAction<BusinessData>> }) {
  const [cart, setCart] = useState<Record<string, number>>({})
  const [search, setSearch] = useState('')
  const [productPage, setProductPage] = useState(0)
  const [transactionPage, setTransactionPage] = useState(0)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [done, setDone] = useState(false)
  const products = data.products.filter((product) => product.stock > 0 && product.name.toLowerCase().includes(search.toLowerCase()))
  const cartItems: SaleItem[] = Object.entries(cart).flatMap(([id, quantity]) => { const product = data.products.find((item) => item.id === id); return product && quantity > 0 ? [{ productId: id, name: product.name, quantity, unitPrice: product.sellPrice, unitCost: product.costPrice }] : [] })
  const cartTotal = cartItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0)
  const cartProfit = cartItems.reduce((sum, item) => sum + (item.unitPrice - item.unitCost) * item.quantity, 0)
  const sortedTransactions = [...data.transactions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const productPageSize = 6
  const transactionPageSize = 5
  const productPageIndex = Math.min(productPage, Math.max(0, Math.ceil(products.length / productPageSize) - 1))
  const transactionPageIndex = Math.min(transactionPage, Math.max(0, Math.ceil(sortedTransactions.length / transactionPageSize) - 1))
  const visibleProducts = products.slice(productPageIndex * productPageSize, (productPageIndex + 1) * productPageSize)
  const visibleTransactions = sortedTransactions.slice(transactionPageIndex * transactionPageSize, (transactionPageIndex + 1) * transactionPageSize)

  function checkout() {
    if (!cartItems.length) return
    setConfirmOpen(true)
  }

  function completeCheckout() {
    if (!cartItems.length) return
    const sale = makeTransaction(cartItems)
    setData((current) => ({
      ...current,
      products: current.products.map((product) => {
        const sold = cartItems.find((item) => item.productId === product.id)?.quantity ?? 0
        return sold ? { ...product, stock: Math.max(0, product.stock - sold) } : product
      }),
      transactions: [sale, ...current.transactions],
      stockMovements: [...cartItems.map((item) => ({ id: crypto.randomUUID(), productId: item.productId, productName: item.name, direction: 'out' as const, quantity: item.quantity, note: `Sold · #${sale.id.slice(-4).toUpperCase()}`, createdAt: sale.createdAt })), ...current.stockMovements],
    }))
    setConfirmOpen(false); setCart({}); setTransactionPage(0); setDone(true); window.setTimeout(() => setDone(false), 3200)
  }
  
//cart
  const cartPanel = <aside className="panel cart-panel"><div className="cart-title"><span className="round-icon"><ShoppingCart size={17} /></span><span><b>New sale</b><small>{cartItems.reduce((sum, item) => sum + item.quantity, 0)} items selected</small></span></div>


      <div className="cart-items">{cartItems.length ? cartItems.map((item) => <div className="cart-item" key={item.productId}><span><b>{item.name}</b><small>{formatCurrency(item.unitPrice)} / item</small></span><div className="quantity-control"><button aria-label="Decrease quantity" onClick={() => setCart((current) => ({ ...current, [item.productId]: Math.max(0, item.quantity - 1) }))}>−</button><b>{item.quantity}</b><button aria-label="Increase quantity" onClick={() => setCart((current) => ({ ...current, [item.productId]: Math.min(item.quantity + 1, data.products.find((product) => product.id === item.productId)?.stock ?? item.quantity) }))}>+</button></div></div>) : <div className="cart-empty"><span className="cart-empty-icon"><ShoppingCart size={20} /></span><b>Your cart is empty</b><span>Select a product on the left to get started.</span></div>}</div>
       <div className="cart-summary"><div><span>Subtotal</span><b>{formatCurrency(cartTotal)}</b></div><div><span>Estimated profit</span><b className="profit-text">{formatCurrency(cartProfit)}</b></div><div className="cart-total"><span>Total due</span><strong>{formatCurrency(cartTotal)}</strong></div><button className="button button-primary button-wide" disabled={!cartItems.length} onClick={checkout}><CreditCard size={17} /> Complete sale</button></div>
      {done && <div className="toast-success"><Check size={16} /> Sale recorded successfully</div>}
    </aside>
  return <>
    <PageHeading eyebrow="RECORD A SALE" title="Shop sales" description="Record customer purchases. Stock and profit update automatically." />
    <div className="sales-layout"><div className="sales-main-stack"><Card className="sale-products"><div className="panel-heading compact"><div><span className="eyebrow">SELECT PRODUCTS</span><h2>Available products</h2></div><span className="select-chip">{products.length} products</span></div><label className="search-box sale-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setProductPage(0) }} placeholder="Search products by name..." /></label>
      <div className={`sale-product-grid ${products.length === 0 ? 'sale-product-grid-empty' : ''}`}>{visibleProducts.map((product, index) => <button className="sale-product" key={product.id} onClick={() => setCart((current) => ({ ...current, [product.id]: Math.min((current[product.id] ?? 0) + 1, product.stock) }))}><ProductImage product={product} className={`sale-product-art art-${index % 5}`} size={22} /><span className="sale-product-text"><b>{product.name}</b><small>{product.stock} {product.unit} left</small><strong>{formatCurrency(product.sellPrice)}</strong></span><span className="add-product"><Plus size={16} /></span></button>)}{products.length === 0 ? Array.from({ length: productPageSize }, (_, index) => <span className="sale-product-placeholder" aria-hidden="true" key={`sales-empty-placeholder-${index}`} />) : products.length > productPageSize && Array.from({ length: productPageSize - visibleProducts.length }, (_, index) => <span className="sale-product-placeholder" aria-hidden="true" key={`sales-product-placeholder-${index}`} />)}{products.length === 0 && <div className="sale-products-empty"><span><Package size={20} /></span><b>{data.products.some((product) => product.stock > 0) ? 'No matching products' : 'No available products'}</b><small>{data.products.some((product) => product.stock > 0) ? 'Try another product name.' : 'Add products to your inventory to start recording sales.'}</small></div>}</div>
      {products.length ? <Pagination label="products" total={products.length} page={productPageIndex} pageSize={productPageSize} onChange={setProductPage} /> : <div className="inventory-pagination sales-pagination-placeholder" aria-hidden="true" />}
    </Card></div>{cartPanel}</div><section className="panel transaction-panel"><div className="panel-heading compact"><div><span className="eyebrow">BUSINESS RECORDS</span><h2>Sales history</h2></div><span className="select-chip">{data.transactions.length} transactions</span></div><div className="table-wrap"><table><thead><tr><th>Transaction ID</th><th>Date & time</th><th>Items sold</th><th>Total</th><th>Profit</th></tr></thead><tbody>{visibleTransactions.map((transaction) => <tr key={transaction.id}><td><span className="transaction-id">#{transaction.id.slice(-4).toUpperCase()}</span></td><td>{new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(transaction.createdAt))}</td><td>{transaction.items.reduce((sum, item) => sum + item.quantity, 0)} item</td><td className="strong-cell">{formatCurrency(transaction.total)}</td><td className="profit-text">{formatCurrency(transaction.profit)}</td></tr>)}{sortedTransactions.length > transactionPageSize && Array.from({ length: transactionPageSize - visibleTransactions.length }, (_, index) => <tr className="pagination-placeholder-row" aria-hidden="true" key={`transaction-placeholder-${index}`}><td colSpan={5} /></tr>)}</tbody></table>{!sortedTransactions.length && <div className="empty-inline">Recorded sales will appear here.</div>}</div><Pagination label="transactions" total={sortedTransactions.length} page={transactionPageIndex} pageSize={transactionPageSize} onChange={setTransactionPage} /></section>
    <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Complete this sale?" subtitle="Review the sale summary before saving.">
      <div className="checkout-confirm"><div className="checkout-confirm-intro"><span className="checkout-confirm-icon"><ShoppingCart size={18} /></span><p>The sale will be recorded and product stock will be updated immediately.</p></div><div className="checkout-confirm-items">{cartItems.map((item) => <div key={item.productId}><span>{item.name} <small>× {item.quantity}</small></span><b>{formatCurrency(item.unitPrice * item.quantity)}</b></div>)}</div><div className="checkout-confirm-total"><span>Total due</span><strong>{formatCurrency(cartTotal)}</strong></div><div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setConfirmOpen(false)}>No, go back</button><button type="button" className="button button-dark" onClick={completeCheckout}><Check size={16} /> Yes, complete sale</button></div></div>
    </Modal>
  </>
}

function ReportsPage({ data }: { data: BusinessData }) {
  const [periodDays, setPeriodDays] = useState(7)
  const [report, setReport] = useState<{ text: string; source: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const now = new Date()
  const periodStart = new Date(now)
  periodStart.setHours(0, 0, 0, 0)
  periodStart.setDate(periodStart.getDate() - (periodDays - 1))
  const periodTransactions = data.transactions.filter((transaction) => {
    const createdAt = new Date(transaction.createdAt).getTime()
    return createdAt >= periodStart.getTime() && createdAt <= now.getTime()
  })
  const revenue = periodTransactions.reduce((sum, transaction) => sum + transaction.total, 0)
  const profit = periodTransactions.reduce((sum, transaction) => sum + transaction.profit, 0)
  const topProducts = periodTransactions.flatMap((transaction) => transaction.items).reduce<Record<string, { name: string; quantity: number }>>((items, item) => {
    items[item.productId] ??= { name: item.name, quantity: 0 }
    items[item.productId].quantity += item.quantity
    return items
  }, {})
  const bestseller = Object.values(topProducts).sort((a, b) => b.quantity - a.quantity)[0]
  const outOfStock = data.products.filter((product) => product.stock <= 0)
  const lowStock = data.products.filter((product) => product.stock > 0 && product.stock <= product.lowStockAt)
  const restockNeeded = [...outOfStock, ...lowStock]

  function saveReportPdf() {
    if (!report) return
    const generatedAt = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(now)
    const rawLines = [
      'WarungMate Business Report',
      `Period: ${new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(periodStart)} - ${new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(now)}`,
      `Generated: ${generatedAt}`,
      '',
      'BUSINESS SUMMARY',
      `Recorded revenue: ${formatCurrency(revenue)} (${periodTransactions.length} transactions)`,
      `Estimated profit: ${formatCurrency(profit)}`,
      `Best-selling product: ${bestseller ? `${bestseller.name} (${bestseller.quantity} items sold)` : 'No data yet'}`,
      `Stock needing attention: ${restockNeeded.length} products (${outOfStock.length} out of stock, ${lowStock.length} low on stock)`,
      '',
      'AI-GENERATED REPORT',
      ...report.text.split('\n'),
      '',
      `Inference source: ${report.source === 'ON_DEVICE' ? 'On-device' : report.source === 'IN_CLOUD' ? 'Cloud' : report.source}`,
      'This report summarizes recorded sales and stock. Review it before making business decisions.',
    ]
    const printable = rawLines.map((line) => line
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7E]/g, ''))
    const lines = printable.flatMap((line) => {
      if (!line) return ['']
      const wrapped: string[] = []
      let remaining = line
      while (remaining.length > 92) {
        let cut = remaining.lastIndexOf(' ', 92)
        if (cut < 1) cut = 92
        wrapped.push(remaining.slice(0, cut))
        remaining = remaining.slice(cut).trimStart()
      }
      wrapped.push(remaining)
      return wrapped
    })
    const pages = Array.from({ length: Math.ceil(lines.length / 48) }, (_, index) => lines.slice(index * 48, (index + 1) * 48))
    const escapePdfText = (value: string) => value.replace(/([\\()])/g, '\\$1')
    const objects: string[] = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ]
    pages.forEach((pageLines, index) => {
      const pageId = 4 + index * 2
      const contentId = pageId + 1
      const textCommands = pageLines.map((line, lineIndex) =>
        `BT /F1 ${index === 0 && lineIndex === 0 ? 18 : 10} Tf 50 ${790 - lineIndex * 15} Td (${escapePdfText(line)}) Tj ET`,
      ).join('\n')
      const content = `${textCommands}\nBT /F1 8 Tf 50 28 Td (WarungMate | Page ${index + 1} of ${pages.length}) Tj ET`
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`)
      objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    })
    let pdf = '%PDF-1.4\n'
    const offsets = [0]
    objects.forEach((object, index) => {
      offsets.push(pdf.length)
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    })
    const xrefOffset = pdf.length
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n` })
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
    const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `warungmate-report-${now.toISOString().slice(0, 10)}.pdf`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function createReport() {
    if (busy) return
    setBusy(true); setError(''); setProgress(0)
    try {
      const { askBusinessAssistant } = await import('./lib/assistant')
      const result = await askBusinessAssistant(
        `Create a concise business report for the last ${periodLabel(periodDays)} using the provided data. Include Summary, Sales performance, Stock status, and Suggested actions. Compare with the previous ${periodLabel(periodDays)} when data is available. State clearly when information is insufficient. Never invent figures.`,
        data,
        'hybrid',
        setProgress,
        periodDays,
      )
      setReport({ text: result.text, source: result.source ?? 'UNKNOWN' })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The report could not be generated. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageHeading eyebrow="BUSINESS SUMMARY" title="Shop report" description={`View performance over the past ${periodLabel(periodDays)} terakhir and minta AI merangkum langkah berikutnya.`} action={<div className="report-actions print-hide"><Button variant="dark" onClick={createReport} disabled={busy}><Sparkles size={16} /> {busy ? 'Generating report...' : 'Generate AI report'}</Button>{report && <Button variant="quiet" onClick={saveReportPdf}><Download size={15} /> Save PDF</Button>}</div>} />
     <div className="report-period"><span className="live-dot" /> Period <PeriodPicker value={periodDays} onChange={(days) => { setPeriodDays(days); setReport(null); setError('') }} disabled={busy} label="Choose a report period" /> · {new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(periodStart)} – {new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' }).format(now)}</div>
    <section className="report-metrics" aria-label={`Dashboard laporan ${periodLabel(periodDays)}`}>
      <div className="panel report-metric"><span>Recorded revenue</span><strong>{formatCurrency(revenue)}</strong><small>{periodTransactions.length} transactions</small></div>
      <div className="panel report-metric"><span>Est. profit</span><strong>{formatCurrency(profit)}</strong><small>Based on product cost</small></div>
      <div className="panel report-metric"><span>Best-selling product</span><strong>{bestseller?.name ?? 'No data yet'}</strong><small>{bestseller ? `${bestseller.quantity} items sold` : 'Record sales to see trends'}</small></div>
      <div className="panel report-metric"><span>Stock needing attention</span><strong>{restockNeeded.length} products</strong><small>{outOfStock.length} out of stock · {lowStock.length} low on stock</small></div>
    </section>
    <section className="panel report-ai-panel">
      <div className="report-ai-heading"><span className="insight-orb"><Sparkles size={17} /></span><div><span className="eyebrow">ANALYSIS BASED ON YOUR SHOP DATA</span><h2>AI-generated report</h2></div></div>
      {report ? <><div className="answer-content report-ai-content">{report.text.split('\n').filter(Boolean).map((line, index) => <p key={index}>{line}</p>)}</div><span className={`source-pill ${report.source === 'ON_DEVICE' ? 'source-device' : 'source-cloud'}`}>{report.source === 'ON_DEVICE' ? <ShieldCheck size={12} /> : <Cloud size={12} />}{report.source === 'ON_DEVICE' ? 'Generated on-device' : report.source === 'IN_CLOUD' ? 'Generated in the cloud' : `Inference source: ${report.source}`}</span></> : busy ? <div className="loading-answer report-loading"><span className="thinking-dots"><i /><i /><i /></span><span>{progress ? `Preparing on-device model · ${Math.round(progress * 100)}%` : 'Generating a report from your business data...'}</span></div> : <div className="report-empty"><p>The AI report summarizes sales, profit, best sellers, and low stock using figures recorded in WarungMate.</p><span>Select “Generate AI report” to create an analysis.</span></div>}
      {error && <div className="ai-error"><CircleHelp size={16} /><span>{error}</span></div>}
      {report && <p className="report-disclaimer">This report summarizes recorded sales and stock. Review it before making business decisions.</p>}
    </section>
  </>
}

function AssistantPage({ data }: { data: BusinessData }) {
  const [mode, setMode] = useState<AiMode>('hybrid')
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [answers, setAnswers] = useState<{ question: string; answer: string; source: string }[]>([])
  const outOfStock = data.products.filter((product) => product.stock <= 0)
  const lowStock = data.products.filter((product) => product.stock > 0 && product.stock <= product.lowStockAt)
  const restockNeeded = [...outOfStock, ...lowStock]
  const prompts = [
    'Which products should I restock first?',
    'How can I increase my shop’s profit?',
    'Which products have been selling best lately?',
  ]

  async function submit(event?: FormEvent, suggested?: string) {
    event?.preventDefault()
    const prompt = (suggested ?? question).trim()
    if (!prompt || busy) return
    setQuestion(prompt); setBusy(true); setError(''); setProgress(0)
    try {
      const { askBusinessAssistant } = await import('./lib/assistant')
      const result = await askBusinessAssistant(prompt, data, mode, setProgress)
      setAnswers((current) => [{ question: prompt, answer: result.text, source: result.source ?? 'UNKNOWN' }, ...current])
      setQuestion('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The assistant could not answer. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <PageHeading eyebrow="YOUR SMART BUSINESS PARTNER" title="AI Assistant" description="Get business advice based on your shop data." action={<span className="ai-status"><span className="live-dot" /> {firebaseConfigured ? 'Firebase connected' : 'Ready to configure'}</span>} />
    <section className="assistant-layout"><div className="assistant-main"><div className="assistant-welcome"><div className="assistant-glow"><BrainCircuit size={24} /></div><span className="eyebrow">WARUNGMATE BUSINESS ASSISTANT</span><h2>Your shop’s AI assistant.<br /><em>What’s on your mind?</em></h2><p>I’ll review your recorded stock and sales to help find your next step.</p><div className="context-chips"><span><Boxes size={13} /> {data.products.length} products</span><span><ShoppingBag size={13} /> {data.transactions.length} transactions</span><span><Activity size={13} /> {restockNeeded.length} need restocking</span></div></div>
      <div className="prompt-list"><span className="eyebrow">SUGGESTED QUESTIONS</span>{prompts.map((prompt) => <button key={prompt} onClick={() => submit(undefined, prompt)} disabled={busy}><span>{prompt}</span><ArrowUpRight size={15} /></button>)}</div>
      {answers.map((item, index) => <div className="answer-card" key={`${index}-${item.question}`}><div className="answer-question"><span className="user-bubble">R</span><b>{item.question}</b></div><div className="answer-body"><span className="assistant-mini"><Sparkles size={14} /></span><div><div className="answer-content">{item.answer.split('\n').filter(Boolean).map((line, lineIndex) => <p key={lineIndex}>{line}</p>)}</div><span className={`source-pill ${item.source === 'ON_DEVICE' ? 'source-device' : 'source-cloud'}`}>{item.source === 'ON_DEVICE' ? <ShieldCheck size={12} /> : <Cloud size={12} />}{item.source === 'ON_DEVICE' ? 'Processed on-device' : item.source === 'IN_CLOUD' ? 'Processed in the cloud' : `Inference source: ${item.source}`}</span></div></div></div>)}
      {busy && <div className="answer-card loading-answer"><span className="thinking-dots"><i /><i /><i /></span><span>{mode === 'on-device' ? progress ? `Preparing on-device model · ${Math.round(progress * 100)}%` : 'Preparing on-device model...' : 'Reviewing your shop...'}</span></div>}
      {error && <div className="ai-error"><CircleHelp size={16} /><span>{error}</span></div>}
      <form className="assistant-composer" onSubmit={(event) => submit(event)}><textarea value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask something about your shop..." rows={2} disabled={busy} /><div className="composer-bottom"><span><ShieldCheck size={13} /> Answers use your recorded data</span><button aria-label="Send question" disabled={!question.trim() || busy}><Send size={16} /></button></div></form>
      <p className="assistant-disclaimer">AI responses are suggestions. Use your own judgment and knowledge of your business.</p>
    </div><aside className="assistant-side"><div className="panel mode-panel"><div className="panel-heading compact"><div><span className="eyebrow">PROOF OF CONCEPT</span><h2>AI mode</h2></div><span className={`mode-live ${firebaseConfigured ? '' : 'mode-off'}`}><span className="live-dot" /> {firebaseConfigured ? 'CONFIGURED' : 'SETUP REQUIRED'}</span></div><p>Choose how to run the model for your next question.</p><div className="mode-options"><ModeOption selected={mode === 'hybrid'} onClick={() => setMode('hybrid')} icon={Activity} title="Hybrid" detail="Prefer on-device, then cloud" /><ModeOption selected={mode === 'on-device'} onClick={() => setMode('on-device')} icon={ShieldCheck} title="On-device only" detail="On-device only · Chrome 139+" /><ModeOption selected={mode === 'cloud'} onClick={() => setMode('cloud')} icon={Cloud} title="Cloud only" detail="Use cloud inference only" /></div>{!firebaseConfigured && <div className="setup-callout"><span><CircleHelp size={15} /></span><div><b>Connect Firebase to use AI</b><p>Add Firebase configuration and enable Firebase AI Logic. The inference source will be shown with each response.</p></div></div>}<div className="mode-note"><ShieldCheck size={14} /><span>The displayed answer source reflects the actual inference result.</span></div></div>
      <div className="panel business-context"><span className="eyebrow">DATA USED</span><h2>Shop health</h2><div className="context-row"><span className="context-icon mint"><Boxes size={16} /></span><span><b>{data.products.length} products</b><small>{outOfStock.length} out of stock · {lowStock.length} low on stock</small></span><Link to="/inventory"><ArrowRight size={15} /></Link></div><div className="context-row"><span className="context-icon peach"><Wallet size={16} /></span><span><b>{formatCurrency(totalRevenue(data.transactions))}</b><small>Revenue recorded today</small></span></div><div className="context-row"><span className="context-icon lilac-bg"><TrendingUp size={16} /></span><span><b>{formatCurrency(totalProfit(data.transactions))}</b><small>Estimated profit today</small></span></div><Link to="/sales" className="text-link context-link">Update sales data <ArrowRight size={14} /></Link></div></aside></section>
  </>
}

function ModeOption({ selected, onClick, icon: Icon, title, detail }: { selected: boolean; onClick: () => void; icon: typeof Activity; title: string; detail: string }) {
  return <button className={`mode-option ${selected ? 'mode-selected' : ''}`} onClick={onClick} type="button"><span className="mode-icon"><Icon size={16} /></span><span><b>{title}</b><small>{detail}</small></span><span className="radio-check">{selected && <i />}</span></button>
}

function Modal({ open, onClose, title, subtitle, children, variant }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: string; children: ReactNode; variant?: 'help' }) {
  useEffect(() => {
    if (!open) return
    function handleEscape(event: KeyboardEvent) { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [open, onClose])

  return <AnimatePresence>{open && <motion.div className={`modal-backdrop ${variant === 'help' ? 'help-modal-backdrop' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><motion.div role="dialog" aria-modal="true" aria-labelledby="modal-title" className={`modal-card ${variant === 'help' ? 'help-modal-card' : ''}`} initial={{ opacity: 0, y: 12, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}><div className="modal-scroll"><div className="modal-heading"><div><h2 id="modal-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div></div>{children}</div><button className="icon-button modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button></motion.div></motion.div>}</AnimatePresence>
}

export default App
