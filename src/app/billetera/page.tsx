"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { motion, AnimatePresence, Reorder, useDragControls } from "framer-motion";
import Navbar from "@/components/Navbar";
import { useTheme } from "@/context/ThemeContext";
import { useHaptics } from "@/hooks/useHaptics";
import Footer from "@/components/Footer";
import Link from "next/link";
import BilleteraTutorial from "@/components/BilleteraTutorial";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

import { useUser } from "@clerk/nextjs";
import { db } from "@/lib/firebase";
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  increment,
  writeBatch,
  setDoc,
} from "firebase/firestore";

// ==========================================
// 📚 CATÁLOGOS BASE DE LA APP
// ==========================================
const EXPENSE_CATEGORIES = [
  { id: "comida", icon: "🍔", label: "Comida" },
  { id: "transporte", icon: "🚌", label: "Transporte" },
  { id: "suscripciones", icon: "📱", label: "Suscripciones" },
  { id: "servicios", icon: "💡", label: "Servicios" },
  { id: "compras", icon: "🛍️", label: "Compras" },
  { id: "ocio", icon: "🍿", label: "Ocio" },
  { id: "salud", icon: "💊", label: "Salud" },
  { id: "educacion", icon: "📚", label: "Educación" },
];

const INCOME_CATEGORIES = [
  { id: "nomina", icon: "💰", label: "Nómina" },
  { id: "transferencia", icon: "🏦", label: "Transferencias" },
  { id: "ventas", icon: "🤝", label: "Ventas" },
  { id: "ahorros", icon: "🐖", label: "Rendimientos" },
];

const POCKET_COLORS = [
  { id: "zinc", bg: "bg-white dark:bg-zinc-900", border: "border-zinc-200 dark:border-zinc-800", text: "text-zinc-900 dark:text-white" },
  { id: "blue", bg: "bg-blue-50 dark:bg-blue-900/10", border: "border-blue-200 dark:border-blue-800/30", text: "text-blue-900 dark:text-blue-100" },
  { id: "purple", bg: "bg-purple-50 dark:bg-purple-900/10", border: "border-purple-200 dark:border-purple-800/30", text: "text-purple-900 dark:text-purple-100" },
  { id: "emerald", bg: "bg-emerald-50 dark:bg-emerald-900/10", border: "border-emerald-200 dark:border-emerald-800/30", text: "text-emerald-900 dark:text-emerald-100" },
  { id: "amber", bg: "bg-amber-50 dark:bg-amber-900/10", border: "border-amber-200 dark:border-amber-800/30", text: "text-amber-900 dark:text-amber-100" },
  { id: "rose", bg: "bg-rose-50 dark:bg-rose-900/10", border: "border-rose-200 dark:border-rose-800/30", text: "text-rose-900 dark:text-rose-100" },
];

const CHART_COLORS = [
  "#3b82f6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#f97316",
];

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

type FlowPeriod = "WEEK" | "MONTH" | "QUARTER" | "SEMESTER" | "YEAR";

const FLOW_PERIODS: { id: FlowPeriod; label: string; title: string }[] = [
  { id: "WEEK", label: "Semana", title: "Flujo de la Semana" },
  { id: "MONTH", label: "Mes", title: "Flujo del Mes" },
  { id: "QUARTER", label: "Trimestral", title: "Flujo Trimestral" },
  { id: "SEMESTER", label: "Semestral", title: "Flujo Semestral" },
  { id: "YEAR", label: "Anual", title: "Flujo Anual" },
];

const formatMoneyAxis = (value: number) => {
  if (value >= 1000000) return `$${(value / 1000000).toFixed(1).replace(".0", "")}M`;
  if (value >= 1000) return `$${(value / 1000).toFixed(0)}k`;
  return `$${value}`;
};

// ==========================================
// ✋ COMPONENTE INDIVIDUAL DE BOLSILLO DRAGGABLE
// ==========================================
function DraggablePocket({ pocket, formatCurrency, openModal, handleLiquidateGoal, hapticLight }: any) {
  const controls = useDragControls();
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const colorConfig = POCKET_COLORS.find(c => c.id === (pocket.color || "zinc")) || POCKET_COLORS[0];

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== undefined) return;

    timerRef.current = setTimeout(() => {
      controls.start(e);
      hapticLight();
    }, 250);
  };

  const handlePointerCancelOrUp = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return (
    <Reorder.Item
      value={pocket}
      dragListener={false}
      dragControls={controls}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerCancelOrUp}
      onPointerCancel={handlePointerCancelOrUp}
      onPointerLeave={handlePointerCancelOrUp}
      style={{ WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
      className={`select-none p-4 rounded-2xl border shadow-sm relative overflow-hidden transition-all hover:shadow-md cursor-grab active:cursor-grabbing ${colorConfig.bg} ${colorConfig.border}`}
    >
      <div className="flex justify-between items-center mb-1 pointer-events-none">
        <span className={`text-sm font-bold flex items-center gap-2 truncate pr-2 ${colorConfig.text}`}>
          <span className="text-xl shrink-0">{pocket.icon}</span> <span className="truncate">{pocket.title}</span>
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-sm sm:text-base font-black ${colorConfig.text}`}>
            {formatCurrency(pocket.currentAmount)}
          </span>
          <span className="text-black/10 dark:text-white/10 px-1 hidden sm:block">⠿</span>
        </div>
      </div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="grid grid-cols-4 gap-1.5 items-center mt-3 pt-3 border-t border-black/5 dark:border-white/5 w-full"
      >
        <button onClick={() => openModal("FUND_POCKET", "", pocket)} className="text-[8px] sm:text-[9px] font-black text-green-700 dark:text-green-400 bg-green-500/10 py-2 rounded-lg hover:bg-green-500/20 transition-colors shadow-sm active:scale-95 px-0.5 truncate text-center">
          + CARGAR
        </button>
        <button onClick={() => openModal("TRANSFER_POCKET", "", pocket)} className="text-[8px] sm:text-[9px] font-black text-blue-700 dark:text-blue-400 bg-blue-500/10 py-2 rounded-lg hover:bg-blue-500/20 transition-colors shadow-sm active:scale-95 px-0.5 truncate text-center">
          ⇄ PASAR
        </button>
        <button onClick={() => openModal("WITHDRAW_POCKET", "comida", pocket)} className="text-[8px] sm:text-[9px] font-black text-red-700 dark:text-red-400 bg-red-500/10 py-2 rounded-lg hover:bg-red-500/20 transition-colors shadow-sm active:scale-95 px-0.5 truncate text-center">
          - GASTAR
        </button>
        <button onClick={() => handleLiquidateGoal(pocket)} className="flex items-center justify-center text-zinc-500 bg-black/5 dark:bg-white/5 hover:text-red-500 hover:bg-red-500/20 rounded-lg transition-colors py-2 text-center text-xs font-bold">
          ✕
        </button>
      </div>
    </Reorder.Item>
  );
}

export default function BilleteraPage() {
  const theme = useTheme?.();
  const themeColor = theme?.themeColor ?? "blue";
  const isDarkMode = theme?.isDarkMode ?? false;
  const { hapticLight, hapticSuccess, hapticError, hapticWarning } = useHaptics();
  const { user } = useUser();

  // ==========================================
  // 🗄️ ESTADOS GLOBALES (Base de Datos)
  // ==========================================
  const [transactions, setTransactions] = useState<any[]>([]);
  const [metas, setMetas] = useState<any[]>([]);
  const [customCategories, setCustomCategories] = useState<any[]>([]);
  const [recurringConfigs, setRecurringConfigs] = useState<any[]>([]);

  // ==========================================
  // 🎮 ESTADOS DE INTERFAZ & PREFERENCIAS EN MEMORIA
  // ==========================================
  const [showBalances, setShowBalances] = useState(true);
  const [cashLabel, setCashLabel] = useState("Cash Disponible");
  const [isEditingCashLabel, setIsEditingCashLabel] = useState(false);
  const [tempCashLabel, setTempCashLabel] = useState("");

  const [flowPeriod, setFlowPeriod] = useState<FlowPeriod>("MONTH");
  const [showPeriodMenu, setShowPeriodMenu] = useState(false);
  const [showStats, setShowStats] = useState(false);

  const [historyFilter, setHistoryFilter] = useState<"ALL" | "INCOME" | "EXPENSE" | "INTERNAL">("ALL");
  const [showSubscriptionsPanel, setShowSubscriptionsPanel] = useState(false);

  const [txModalType, setTxModalType] = useState<"INCOME" | "EXPENSE" | "SAVE_GOAL" | "PAY_DEBT" | "FUND_POCKET" | "WITHDRAW_POCKET" | "TRANSFER_POCKET" | null>(null);
  const [pocketFundSource, setPocketFundSource] = useState<"CASH" | "DIRECT">("CASH");
  const [transferDestination, setTransferDestination] = useState<string>("CASH");
  const [showMetaModal, setShowMetaModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showHistoryLimit, setShowHistoryLimit] = useState(5);
  const [activeTarget, setActiveTarget] = useState<any | null>(null);
  const [expandedTxId, setExpandedTxId] = useState<string | null>(null);
  const [payrollPreview, setPayrollPreview] = useState<number | null>(null);

  // Reordenamiento local de bolsillos
  const [localPockets, setLocalPockets] = useState<any[]>([]);

  // ==========================================
  // 📝 ESTADOS DE FORMULARIOS & CATEGORÍAS
  // ==========================================
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");

  // Estados para Recurrencia
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringDay, setRecurringDay] = useState<number>(new Date().getDate());

  const [isSaving, setIsSaving] = useState(false);

  // Gestión de categorías (Crear, Editar, Eliminar)
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatIcon, setNewCatIcon] = useState("📌");

  const [isEditingCategories, setIsEditingCategories] = useState(false);
  const [editingCat, setEditingCat] = useState<any | null>(null);
  const [editCatName, setEditCatName] = useState("");
  const [editCatIcon, setEditCatIcon] = useState("");
  const [catOverrides, setCatOverrides] = useState<Record<string, { icon: string; label: string }>>({});
  const [hiddenCats, setHiddenCats] = useState<string[]>([]);

  const [metaTitle, setMetaTitle] = useState("");
  const [metaTarget, setMetaTarget] = useState("");
  const [metaType, setMetaType] = useState<"GOAL" | "DEBT" | "POCKET">("POCKET");
  const [pocketColor, setPocketColor] = useState("zinc");

  const [importMonth, setImportMonth] = useState(MESES[new Date().getMonth()]);
  const [importQuincena, setImportQuincena] = useState(new Date().getDate() <= 15 ? 1 : 2);

  const activeBg = themeColor === "blue" ? "bg-blue-600" : "bg-red-600";
  const activeText = themeColor === "blue" ? "text-blue-500" : "text-red-500";

  const currentMonthNum = new Date().getMonth();
  const currentYearNum = new Date().getFullYear();
  const currentDate = new Date().getDate();

  // ==========================================
  // 💾 CARGAR PREFERENCIAS GUARDADAS EN MEMORIA
  // ==========================================
  useEffect(() => {
    try {
      const savedBalancesVis = localStorage.getItem("mc_wallet_show_balances");
      if (savedBalancesVis !== null) setShowBalances(savedBalancesVis === "true");

      const savedCashLabel = localStorage.getItem("mc_wallet_cash_label");
      if (savedCashLabel) setCashLabel(savedCashLabel);

      const savedFlowPeriod = localStorage.getItem("mc_wallet_flow_period") as FlowPeriod | null;
      if (savedFlowPeriod && FLOW_PERIODS.some(p => p.id === savedFlowPeriod)) {
        setFlowPeriod(savedFlowPeriod);
      }

      const savedOverrides = localStorage.getItem("mc_wallet_cat_overrides");
      if (savedOverrides) setCatOverrides(JSON.parse(savedOverrides));

      const savedHidden = localStorage.getItem("mc_wallet_hidden_cats");
      if (savedHidden) setHiddenCats(JSON.parse(savedHidden));
    } catch (e) {
      console.error("Error leyendo preferencias locales", e);
    }
  }, []);

  const toggleShowBalances = () => {
    hapticLight();
    setShowBalances(prev => {
      const next = !prev;
      try {
        localStorage.setItem("mc_wallet_show_balances", String(next));
      } catch (e) {}
      return next;
    });
  };

  const handleSelectFlowPeriod = (period: FlowPeriod) => {
    hapticLight();
    setFlowPeriod(period);
    setShowPeriodMenu(false);
    try {
      localStorage.setItem("mc_wallet_flow_period", period);
    } catch (e) {}
  };

  const handleSaveCashLabel = async () => {
    const clean = tempCashLabel.trim() || "Cash Disponible";
    setCashLabel(clean);
    setIsEditingCashLabel(false);
    hapticSuccess();
    try {
      localStorage.setItem("mc_wallet_cash_label", clean);
      if (user) {
        await setDoc(doc(db, "wallet_settings", user.id), { cashLabel: clean, updatedAt: serverTimestamp() }, { merge: true });
      }
    } catch (e) {}
  };

  // ==========================================
  // 📡 CONEXIÓN A FIREBASE Y AUTO-COBRO
  // ==========================================
  useEffect(() => {
    if (!user) return;

    const qTx = query(collection(db, "wallet_transactions"), where("userId", "==", user.id), where("deleted", "==", false));
    const unsubTx = onSnapshot(qTx, (snap) => {
      const txs = snap.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as any))
        .sort((a, b) => (b.timestamp?.toMillis() || Date.now()) - (a.timestamp?.toMillis() || Date.now()));
      setTransactions(txs);
    });

    const qGoals = query(collection(db, "wallet_goals"), where("userId", "==", user.id));
    const unsubGoals = onSnapshot(qGoals, (snap) => {
      const goalsData = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      goalsData.sort((a, b) => {
        if (a.type === "POCKET" && b.type === "POCKET") return (a.order || 0) - (b.order || 0);

        const aCompleted = a.targetAmount > 0 && a.currentAmount >= a.targetAmount;
        const bCompleted = b.targetAmount > 0 && b.currentAmount >= b.targetAmount;
        if (aCompleted === bCompleted) return (b.timestamp?.toMillis() || 0) - (a.timestamp?.toMillis() || 0);
        return aCompleted ? 1 : -1;
      });
      setMetas(goalsData);
    });

    const qCats = query(collection(db, "wallet_categories"), where("userId", "==", user.id));
    const unsubCats = onSnapshot(qCats, (snap) => {
      setCustomCategories(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any)));
    });

    const qRecurring = query(collection(db, "wallet_recurring"), where("userId", "==", user.id), where("active", "==", true));
    const unsubRecurring = onSnapshot(qRecurring, (snap) => {
      setRecurringConfigs(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any)));
    });

    const unsubSettings = onSnapshot(doc(db, "wallet_settings", user.id), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.cashLabel) {
          setCashLabel(data.cashLabel);
          try { localStorage.setItem("mc_wallet_cash_label", data.cashLabel); } catch (e) {}
        }
        if (data.catOverrides) {
          setCatOverrides(data.catOverrides);
          try { localStorage.setItem("mc_wallet_cat_overrides", JSON.stringify(data.catOverrides)); } catch (e) {}
        }
        if (data.hiddenCats) {
          setHiddenCats(data.hiddenCats);
          try { localStorage.setItem("mc_wallet_hidden_cats", JSON.stringify(data.hiddenCats)); } catch (e) {}
        }
      }
    });

    return () => {
      unsubTx();
      unsubGoals();
      unsubCats();
      unsubRecurring();
      unsubSettings();
    };
  }, [user]);

  useEffect(() => {
    setLocalPockets(metas.filter(m => m.type === "POCKET"));
  }, [metas]);

  // 🤖 CRON-JOB: Verifica cobros recurrentes
  useEffect(() => {
    if (!user || recurringConfigs.length === 0) return;

    const checkRecurringTransactions = async () => {
      const batch = writeBatch(db);
      let needsCommit = false;

      for (const config of recurringConfigs) {
        if (currentDate >= config.chargeDay) {
          const thisMonthKey = `${currentYearNum}-${currentMonthNum}`;

          if (config.lastProcessedMonth !== thisMonthKey) {
            const txRef = doc(collection(db, "wallet_transactions"));
            batch.set(txRef, {
              userId: user.id,
              type: config.type,
              amount: config.amount,
              category: config.category,
              icon: config.icon,
              description: `Cobro Automático (${config.description || config.category})`,
              isRecurring: true,
              isAutoGenerated: true,
              timestamp: serverTimestamp(),
              targetId: config.targetId || null,
              targetName: config.targetName || null,
              deleted: false,
            });

            const configRef = doc(db, "wallet_recurring", config.id);
            batch.update(configRef, { lastProcessedMonth: thisMonthKey });

            if (config.type === "WITHDRAW_POCKET" && config.targetId) {
              const goalRef = doc(db, "wallet_goals", config.targetId);
              batch.update(goalRef, { currentAmount: increment(-config.amount) });
            }

            needsCommit = true;
          }
        }
      }

      if (needsCommit) {
        try { await batch.commit(); } catch (error) { console.error(error); }
      }
    };

    checkRecurringTransactions();
  }, [recurringConfigs, user, currentMonthNum, currentYearNum, currentDate]);

  // ==========================================
  // 🧠 CEREBRO FINANCIERO ATÓMICO CON PERIODOS & ESTADÍSTICAS
  // ==========================================
  const analytics = useMemo(() => {
    const now = new Date();
    let periodStart: Date;
    let periodProgress = 1;

    if (flowPeriod === "WEEK") {
      const dayOfWeek = (now.getDay() + 6) % 7; // Lunes = 0 ... Domingo = 6
      periodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
      periodProgress = (dayOfWeek + 1) / 7;
    } else if (flowPeriod === "MONTH") {
      periodStart = new Date(currentYearNum, currentMonthNum, 1);
      const daysInMonth = new Date(currentYearNum, currentMonthNum + 1, 0).getDate();
      periodProgress = currentDate / daysInMonth;
    } else if (flowPeriod === "QUARTER") {
      periodStart = new Date(currentYearNum, currentMonthNum - 2, 1);
      periodProgress = 1;
    } else if (flowPeriod === "SEMESTER") {
      periodStart = new Date(currentYearNum, currentMonthNum - 5, 1);
      periodProgress = 1;
    } else {
      periodStart = new Date(currentYearNum, 0, 1);
      periodProgress = (currentMonthNum + 1) / 12;
    }

    let cash = 0;
    let incomePeriod = 0;
    let expensePeriod = 0;
    let recurringExpensesPeriod = 0;
    const expensesByCategory: Record<string, { label: string; amount: number; icon: string }> = {};
    const periodTxs: any[] = [];

    transactions.forEach(tx => {
      const txDate = tx.timestamp ? tx.timestamp.toDate() : new Date();
      const isInPeriod = txDate >= periodStart;
      const amt = Number(tx.amount) || 0;

      // Balance global de Cash Disponible (nunca depende del filtro de periodo)
      if (tx.type === "INCOME" || tx.type === "GOAL_REDEMPTION" || tx.type === "POCKET_TO_CASH") {
        cash += amt;
      } else if (tx.type === "EXPENSE" || tx.type === "SAVE_GOAL" || tx.type === "PAY_DEBT" || tx.type === "FUND_POCKET") {
        cash -= amt;
      }
      // Nota: DIRECT_FUND_POCKET, WITHDRAW_POCKET y POCKET_TRANSFER no modifican cash disponible

      // Flujo del periodo seleccionado
      if (isInPeriod) {
        periodTxs.push({ ...tx, _date: txDate });

        if (tx.type === "INCOME" || tx.type === "DIRECT_FUND_POCKET") {
          incomePeriod += amt;
        } else if (tx.type === "EXPENSE" || tx.type === "WITHDRAW_POCKET") {
          expensePeriod += amt;
          if (tx.isRecurring) recurringExpensesPeriod += amt;

          const cat = tx.category || "Otros";
          if (!expensesByCategory[cat]) {
            expensesByCategory[cat] = { label: cat, amount: 0, icon: tx.icon || "💸" };
          }
          expensesByCategory[cat].amount += amt;
        }
      }
    });

    let savedInGoals = 0;
    let pendingDebts = 0;
    let savedInPockets = 0;

    metas.forEach(m => {
      if (m.type === "GOAL") savedInGoals += m.currentAmount;
      if (m.type === "DEBT") pendingDebts += m.targetAmount - m.currentAmount;
      if (m.type === "POCKET") savedInPockets += m.currentAmount;
    });

    const allCategoryExpenses = Object.values(expensesByCategory).sort((a, b) => b.amount - a.amount);
    const topExpenses = allCategoryExpenses.slice(0, 3);

    // Datos para gráfico de evolución (Ingresos vs Gastos)
    const seriesMap = new Map<string, { name: string; ingresos: number; gastos: number }>();

    if (flowPeriod === "WEEK") {
      const dayLabels = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
      dayLabels.forEach(d => seriesMap.set(d, { name: d, ingresos: 0, gastos: 0 }));
      periodTxs.forEach(tx => {
        const idx = (tx._date.getDay() + 6) % 7;
        const key = dayLabels[idx];
        const entry = seriesMap.get(key)!;
        if (tx.type === "INCOME" || tx.type === "DIRECT_FUND_POCKET") entry.ingresos += Number(tx.amount) || 0;
        if (tx.type === "EXPENSE" || tx.type === "WITHDRAW_POCKET") entry.gastos += Number(tx.amount) || 0;
      });
    } else if (flowPeriod === "MONTH") {
      const weeks = ["Sem 1", "Sem 2", "Sem 3", "Sem 4", "Sem 5"];
      weeks.forEach(w => seriesMap.set(w, { name: w, ingresos: 0, gastos: 0 }));
      periodTxs.forEach(tx => {
        const wIdx = Math.min(Math.floor((tx._date.getDate() - 1) / 7), 4);
        const key = weeks[wIdx];
        const entry = seriesMap.get(key)!;
        if (tx.type === "INCOME" || tx.type === "DIRECT_FUND_POCKET") entry.ingresos += Number(tx.amount) || 0;
        if (tx.type === "EXPENSE" || tx.type === "WITHDRAW_POCKET") entry.gastos += Number(tx.amount) || 0;
      });
    } else {
      const monthsCount = flowPeriod === "QUARTER" ? 3 : flowPeriod === "SEMESTER" ? 6 : 12;
      for (let i = monthsCount - 1; i >= 0; i--) {
        const d = flowPeriod === "YEAR"
          ? new Date(currentYearNum, 11 - i, 1)
          : new Date(currentYearNum, currentMonthNum - i, 1);
        const key = `${d.getFullYear()}-${d.getMonth()}`;
        seriesMap.set(key, { name: MESES_CORTOS[d.getMonth()], ingresos: 0, gastos: 0 });
      }
      periodTxs.forEach(tx => {
        const key = `${tx._date.getFullYear()}-${tx._date.getMonth()}`;
        const entry = seriesMap.get(key);
        if (entry) {
          if (tx.type === "INCOME" || tx.type === "DIRECT_FUND_POCKET") entry.ingresos += Number(tx.amount) || 0;
          if (tx.type === "EXPENSE" || tx.type === "WITHDRAW_POCKET") entry.gastos += Number(tx.amount) || 0;
        }
      });
    }

    const evolutionSeries = Array.from(seriesMap.values());

    // Insights & Diagnóstico (Lo que está bien, lo que está mal, recomendaciones)
    const insights: { type: "danger" | "warning" | "success" | "info"; icon: string; text: string }[] = [];
    const goodPoints: string[] = [];
    const badPoints: string[] = [];
    const recommendations: string[] = [];

    const periodNoun =
      flowPeriod === "WEEK" ? "esta semana" :
      flowPeriod === "MONTH" ? "este mes" :
      flowPeriod === "QUARTER" ? "este trimestre" :
      flowPeriod === "SEMESTER" ? "este semestre" : "este año";

    const expensePace = incomePeriod > 0 ? expensePeriod / incomePeriod : 0;
    const savingsRate = incomePeriod > 0 ? ((incomePeriod - expensePeriod) / incomePeriod) * 100 : 0;
    const recurringRatio = expensePeriod > 0 ? (recurringExpensesPeriod / expensePeriod) * 100 : 0;

    if (expensePeriod > incomePeriod && incomePeriod > 0) {
      insights.push({
        type: "danger",
        icon: "🚨",
        text: `¡Déficit! Has gastado $${(expensePeriod - incomePeriod).toLocaleString("es-CO")} más de lo que ingresó ${periodNoun}.`,
      });
      badPoints.push(`Gastos superiores a ingresos por $${(expensePeriod - incomePeriod).toLocaleString("es-CO")} ${periodNoun}.`);
    } else if (incomePeriod > 0 && (flowPeriod === "WEEK" || flowPeriod === "MONTH") && expensePace > periodProgress + 0.20) {
      insights.push({
        type: "warning",
        icon: "⏱️",
        text: `Ritmo acelerado: Llevas el ${Math.round(periodProgress * 100)}% del periodo, pero ya gastaste el ${Math.round(expensePace * 100)}% de tus ingresos.`,
      });
      badPoints.push(`Consumo acelerado (${Math.round(expensePace * 100)}% del ingreso gastado al ${Math.round(periodProgress * 100)}% del tiempo).`);
    } else if (savingsRate >= 20 && incomePeriod > 0) {
      insights.push({
        type: "success",
        icon: "🌟",
        text: `¡Salud Financiera Óptima! Estás reteniendo el ${savingsRate.toFixed(1)}% de tus ingresos ${periodNoun}.`,
      });
      goodPoints.push(`Tasa de ahorro sobresaliente del ${savingsRate.toFixed(1)}% ${periodNoun}.`);
    } else if (incomePeriod > expensePeriod && incomePeriod > 0) {
      goodPoints.push(`Balance positivo: conservas $${(incomePeriod - expensePeriod).toLocaleString("es-CO")} a favor ${periodNoun}.`);
    }

    if (savedInPockets + savedInGoals > 0) {
      goodPoints.push(`Tienes $${(savedInPockets + savedInGoals).toLocaleString("es-CO")} protegidos entre bolsillos y metas.`);
    }

    if (topExpenses.length > 0 && expensePeriod > 0) {
      const highest = topExpenses[0];
      const percent = Math.round((highest.amount / expensePeriod) * 100);
      if (percent >= 45) {
        insights.push({
          type: "warning",
          icon: "🎯",
          text: `Atención: El ${percent}% de tus salidas van solo a "${highest.label}". Intenta equilibrar.`,
        });
        badPoints.push(`Alta concentración de gasto en "${highest.label}" (${percent}% del total).`);
        recommendations.push(`Recortar un 15% en "${highest.label}" liberaría $${Math.round(highest.amount * 0.15).toLocaleString("es-CO")} para tus bolsillos.`);
      } else {
        goodPoints.push(`Gastos bien distribuidos: ninguna categoría supera el 45% (mayor: "${highest.label}" con ${percent}%).`);
      }
    }

    if (recurringRatio > 55 && expensePeriod > 0) {
      insights.push({
        type: "warning",
        icon: "🔁",
        text: `Tus compromisos fijos representan el ${recurringRatio.toFixed(0)}% de tus gastos. Tu margen libre es bajo.`,
      });
      badPoints.push(`Carga fija alta: ${recurringRatio.toFixed(0)}% de tus salidas son suscripciones/pagos fijos.`);
      recommendations.push(`Revisa tus ${recurringConfigs.length} suscripción(es) activa(s) en el Libro Contable para cancelar las que no uses.`);
    } else if (expensePeriod > 0) {
      goodPoints.push(`Gastos fijos controlados (${recurringRatio.toFixed(0)}% de tus salidas).`);
    }

    if (pendingDebts > 0) {
      badPoints.push(`Mantienes obligaciones pendientes por $${pendingDebts.toLocaleString("es-CO")}.`);
      recommendations.push(`Destina al menos el 10% de cada ingreso a abonar tus obligaciones activas.`);
    }

    if (incomePeriod > 0 && savingsRate < 20) {
      const targetSave = Math.round(incomePeriod * 0.2);
      recommendations.push(`Meta sugerida 20%: intenta apartar $${targetSave.toLocaleString("es-CO")} ${periodNoun} apenas recibas tu pago.`);
    }

    if (goodPoints.length === 0) {
      goodPoints.push("Tienes tu billetera organizada y lista para registrar movimientos.");
    }
    if (badPoints.length === 0) {
      badPoints.push("Sin alertas críticas detectadas en este periodo.");
    }
    if (recommendations.length === 0) {
      recommendations.push("Mantén tu ritmo actual y mueve tus excedentes de Disponible a un bolsillo de ahorro.");
    }

    if (insights.length === 0) {
      if (expensePeriod > 0) {
        insights.push({ type: "info", icon: "💡", text: `Flujo estable. "${topExpenses[0]?.label}" es tu categoría dominante ${periodNoun}.` });
      } else {
        insights.push({ type: "success", icon: "🌱", text: `Sin gastos ${periodNoun}. ¡Registra tus movimientos para activar el análisis!` });
      }
    }

    const priority: Record<string, number> = { danger: 3, warning: 2, success: 1, info: 0 };
    insights.sort((a, b) => priority[b.type] - priority[a.type]);
    const smartInsight = insights[0];

    return {
      cashBalance: cash,
      goalBalance: savedInGoals,
      pocketBalance: savedInPockets,
      debtBalance: pendingDebts,
      netWorth: cash + savedInGoals + savedInPockets - pendingDebts,
      incomePeriod,
      expensePeriod,
      topExpenses,
      allCategoryExpenses,
      evolutionSeries,
      smartInsight,
      goodPoints,
      badPoints,
      recommendations,
    };
  }, [transactions, metas, recurringConfigs.length, flowPeriod, currentMonthNum, currentYearNum, currentDate]);

  // ==========================================
  // 🏷️ CATEGORÍAS COMBINADAS (BASE + OVERRIDES + CUSTOM)
  // ==========================================
  const currentCategories = useMemo(() => {
    const base = txModalType === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const processedBase = base
      .filter(c => !hiddenCats.includes(c.id))
      .map(c => ({
        ...c,
        icon: catOverrides[c.id]?.icon || c.icon,
        label: catOverrides[c.id]?.label || c.label,
        isCustom: false,
      }));

    const targetType = txModalType === "WITHDRAW_POCKET" ? "EXPENSE" : txModalType;
    const custom = customCategories
      .filter(c => c.type === targetType)
      .map(c => ({ ...c, isCustom: true }));

    return [...processedBase, ...custom];
  }, [txModalType, customCategories, catOverrides, hiddenCats]);

  const filteredTransactions = useMemo(() => {
    if (historyFilter === "ALL") return transactions;
    if (historyFilter === "INCOME") return transactions.filter(t => t.type === "INCOME" || t.type === "DIRECT_FUND_POCKET");
    if (historyFilter === "EXPENSE") return transactions.filter(t => t.type === "EXPENSE" || t.type === "WITHDRAW_POCKET");
    if (historyFilter === "INTERNAL") return transactions.filter(t => ["SAVE_GOAL", "PAY_DEBT", "GOAL_REDEMPTION", "FUND_POCKET", "POCKET_TO_CASH", "POCKET_TRANSFER"].includes(t.type));
    return transactions.filter(t => t.type === historyFilter);
  }, [transactions, historyFilter]);

  const goalsList = metas.filter(m => m.type === "GOAL");
  const debtsList = metas.filter(m => m.type === "DEBT");

  const formatCurrency = (val: number) => (showBalances ? `$${val.toLocaleString("es-CO")}` : "••••••");

  const isSpecialTx = ["SAVE_GOAL", "PAY_DEBT", "FUND_POCKET", "WITHDRAW_POCKET", "TRANSFER_POCKET"].includes(txModalType as string);
  const showCategorySelector = ["INCOME", "EXPENSE", "WITHDRAW_POCKET"].includes(txModalType as string);

  const openModal = useCallback((type: any, defaultCat: string = "", target: any = null) => {
    hapticLight();
    setAmount("");
    setDesc("");
    setIsRecurring(false);
    setRecurringDay(new Date().getDate());
    setShowAddCategory(false);
    setIsEditingCategories(false);
    setEditingCat(null);
    setPocketFundSource("CASH");
    setActiveTarget(target);
    setSelectedCategory(defaultCat);
    setTransferDestination("CASH");
    setTxModalType(type);
  }, [hapticLight]);

  // ==========================================
  // ⚡ ACCIONES DE CATEGORÍAS (CREAR / EDITAR / ELIMINAR)
  // ==========================================
  const handleSaveCustomCategory = async () => {
    if (!newCatName.trim() || !user || !txModalType) return hapticError();
    const catTypeToSave = txModalType === "WITHDRAW_POCKET" ? "EXPENSE" : txModalType;
    try {
      const newCatRef = doc(collection(db, "wallet_categories"));
      await setDoc(newCatRef, {
        userId: user.id,
        id: newCatRef.id,
        type: catTypeToSave,
        icon: newCatIcon.trim() || "📌",
        label: newCatName.trim(),
        timestamp: serverTimestamp(),
      });
      hapticSuccess();
      setNewCatName("");
      setNewCatIcon("📌");
      setShowAddCategory(false);
      setSelectedCategory(newCatRef.id);
    } catch (e) {
      hapticError();
    }
  };

  const startEditingCategory = (cat: any) => {
    hapticLight();
    setEditingCat(cat);
    setEditCatIcon(cat.icon);
    setEditCatName(cat.label);
  };

  const handleUpdateCategory = async () => {
    if (!editingCat || !editCatName.trim() || !user) return hapticError();
    const cleanIcon = editCatIcon.trim() || "📌";
    const cleanLabel = editCatName.trim();
    const oldLabel = editingCat.label;
    const oldIcon = editingCat.icon;

    const validTypes = txModalType === "INCOME" ? ["INCOME"] : ["EXPENSE", "WITHDRAW_POCKET"];

    try {
      if (editingCat.isCustom) {
        await updateDoc(doc(db, "wallet_categories", editingCat.id), {
          icon: cleanIcon,
          label: cleanLabel,
        });
      } else {
        const nextOverrides = {
          ...catOverrides,
          [editingCat.id]: { icon: cleanIcon, label: cleanLabel },
        };
        setCatOverrides(nextOverrides);
        try { localStorage.setItem("mc_wallet_cat_overrides", JSON.stringify(nextOverrides)); } catch (e) {}
        await setDoc(doc(db, "wallet_settings", user.id), { catOverrides: nextOverrides }, { merge: true });
      }

      if (oldLabel !== cleanLabel || oldIcon !== cleanIcon) {
        const txsToUpdate = transactions.filter(
          t => validTypes.includes(t.type) && t.category === oldLabel
        );
        const recurringToUpdate = recurringConfigs.filter(
          r => validTypes.includes(r.type) && r.category === oldLabel
        );

        const updates: { ref: any; data: any }[] = [
          ...txsToUpdate.map(t => ({
            ref: doc(db, "wallet_transactions", t.id),
            data: { category: cleanLabel, icon: cleanIcon },
          })),
          ...recurringToUpdate.map(r => ({
            ref: doc(db, "wallet_recurring", r.id),
            data: { category: cleanLabel, icon: cleanIcon },
          })),
        ];

        for (let i = 0; i < updates.length; i += 450) {
          const batch = writeBatch(db);
          updates.slice(i, i + 450).forEach(u => batch.update(u.ref, u.data));
          await batch.commit();
        }
      }

      hapticSuccess();
      setEditingCat(null);
    } catch (e) {
      hapticError();
    }
  };

  const handleDeleteCategory = async () => {
    if (!editingCat || !user) return;
    if (!confirm(`¿Eliminar la categoría "${editingCat.label}"?`)) return;
    hapticWarning();

    try {
      if (editingCat.isCustom) {
        await deleteDoc(doc(db, "wallet_categories", editingCat.id));
      } else {
        const nextHidden = Array.from(new Set([...hiddenCats, editingCat.id]));
        setHiddenCats(nextHidden);
        try { localStorage.setItem("mc_wallet_hidden_cats", JSON.stringify(nextHidden)); } catch (e) {}
        await setDoc(doc(db, "wallet_settings", user.id), { hiddenCats: nextHidden }, { merge: true });
      }
      if (selectedCategory === editingCat.id) setSelectedCategory("");
      setEditingCat(null);
      hapticSuccess();
    } catch (e) {
      hapticError();
    }
  };

  // ==========================================
  // ⚡ ACCIONES CORE DE ESCRITURA
  // ==========================================
  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);

    if (isNaN(numAmount) || numAmount <= 0 || !user) {
      hapticError();
      alert("Por favor ingresa un monto válido mayor a cero.");
      return;
    }

    setIsSaving(true);
    const categoryData = currentCategories.find(c => c.id === selectedCategory);

    if (isSpecialTx && activeTarget) {
      if (txModalType === "SAVE_GOAL" || txModalType === "PAY_DEBT") {
        const pending = activeTarget.targetAmount - activeTarget.currentAmount;
        if (numAmount > pending) {
          hapticWarning();
          if (!confirm(`El abono supera el saldo pendiente ($${pending.toLocaleString("es-CO")}). ¿Guardar de todas formas?`)) {
            setIsSaving(false);
            return;
          }
        }
      }
      if (txModalType === "WITHDRAW_POCKET" || txModalType === "TRANSFER_POCKET") {
        if (numAmount > activeTarget.currentAmount) {
          hapticWarning();
          alert(`No puedes disponer de más saldo del que hay en el bolsillo ($${activeTarget.currentAmount.toLocaleString("es-CO")}).`);
          setIsSaving(false);
          return;
        }
      }
    }

    const batch = writeBatch(db);
    const txRef = doc(collection(db, "wallet_transactions"));

    let txCat = categoryData?.label || "Otros";
    let txIcon = categoryData?.icon || "💵";
    let finalTxType = txModalType as string;
    let targetToId: string | null = null;
    let targetToName: string | null = null;

    if (isSpecialTx && activeTarget) {
      if (txModalType !== "WITHDRAW_POCKET" && txModalType !== "TRANSFER_POCKET") txIcon = activeTarget.icon;
      if (txModalType === "SAVE_GOAL") txCat = `Ahorro: ${activeTarget.title}`;
      if (txModalType === "PAY_DEBT") txCat = `Abono: ${activeTarget.title}`;
      if (txModalType === "FUND_POCKET") {
        if (pocketFundSource === "DIRECT") {
          finalTxType = "DIRECT_FUND_POCKET";
          txCat = `Nuevo fondo: ${activeTarget.title}`;
        } else {
          finalTxType = "FUND_POCKET";
          txCat = `Ingreso a Bolsillo: ${activeTarget.title}`;
        }
      }

      if (txModalType === "TRANSFER_POCKET") {
        if (transferDestination === "CASH") {
          finalTxType = "POCKET_TO_CASH";
          txCat = `Traspaso a ${cashLabel}: ${activeTarget.title}`;
          txIcon = "💵";
          targetToId = "CASH";
          targetToName = cashLabel;
        } else {
          const destPocket = localPockets.find(p => p.id === transferDestination);
          if (!destPocket) {
            hapticError();
            alert("Bolsillo destino no válido.");
            setIsSaving(false);
            return;
          }
          finalTxType = "POCKET_TRANSFER";
          txCat = `Traspaso: ${activeTarget.title} ➔ ${destPocket.title}`;
          txIcon = "⇄";
          targetToId = destPocket.id;
          targetToName = destPocket.title;
        }
      }
    }

    try {
      batch.set(txRef, {
        userId: user.id,
        type: finalTxType,
        amount: numAmount,
        category: txCat,
        icon: txIcon,
        description: desc.trim(),
        isRecurring: isRecurring,
        timestamp: serverTimestamp(),
        targetId: isSpecialTx ? activeTarget.id : null,
        targetName: isSpecialTx ? activeTarget.title : null,
        toTargetId: targetToId,
        toTargetName: targetToName,
        deleted: false,
      });

      if (isRecurring && showCategorySelector) {
        const recurringRef = doc(collection(db, "wallet_recurring"));
        batch.set(recurringRef, {
          userId: user.id,
          type: finalTxType,
          amount: numAmount,
          category: txCat,
          icon: txIcon,
          description: desc.trim() || "Suscripción Creada Manualmente",
          chargeDay: recurringDay,
          targetId: isSpecialTx ? activeTarget.id : null,
          targetName: isSpecialTx ? activeTarget.title : null,
          active: true,
          lastProcessedMonth: `${currentYearNum}-${currentMonthNum}`,
          createdAt: serverTimestamp(),
        });
      }

      if (isSpecialTx && activeTarget) {
        const originRef = doc(db, "wallet_goals", activeTarget.id);

        if (txModalType === "TRANSFER_POCKET") {
          batch.update(originRef, { currentAmount: increment(-numAmount) });
          if (transferDestination !== "CASH") {
            const destRef = doc(db, "wallet_goals", transferDestination);
            batch.update(destRef, { currentAmount: increment(numAmount) });
          }
        } else {
          const amountChange = txModalType === "WITHDRAW_POCKET" ? -numAmount : numAmount;
          batch.update(originRef, { currentAmount: increment(amountChange) });
        }
      }

      await batch.commit();
      hapticSuccess();
      setTxModalType(null);
    } catch (e) {
      hapticError();
      alert("Error contable de red.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    const numTarget = metaType === "POCKET" ? 0 : parseFloat(metaTarget);

    if ((metaType !== "POCKET" && (isNaN(numTarget) || numTarget <= 0)) || !metaTitle || !user) return hapticError();
    setIsSaving(true);
    try {
      await addDoc(collection(db, "wallet_goals"), {
        userId: user.id,
        title: metaTitle.trim(),
        targetAmount: numTarget,
        currentAmount: 0,
        type: metaType,
        icon: metaType === "GOAL" ? "🎯" : metaType === "POCKET" ? "👛" : "💸",
        color: metaType === "POCKET" ? pocketColor : "zinc",
        order: localPockets.length,
        timestamp: serverTimestamp(),
      });
      hapticSuccess();
      setShowMetaModal(false);
      setMetaTitle("");
      setMetaTarget("");
      setPocketColor("zinc");
    } catch (e) {
      hapticError();
    } finally {
      setIsSaving(false);
    }
  };

  const handleReorderPockets = async (newOrder: any[]) => {
    setLocalPockets(newOrder);
    hapticLight();
    const batch = writeBatch(db);
    newOrder.forEach((pocket, index) => {
      const ref = doc(db, "wallet_goals", pocket.id);
      batch.update(ref, { order: index });
    });
    try { await batch.commit(); } catch (e) { console.error("Error reordenando"); }
  };

  const handleLiquidateGoal = async (goal: any) => {
    if (!user) return;
    const isGoal = goal.type === "GOAL";
    const isPocket = goal.type === "POCKET";

    let confirmMsg = "";
    if (isGoal) confirmMsg = `¿Liquidar meta? Los ahorros ($${goal.currentAmount.toLocaleString("es-CO")}) se devolverán a ${cashLabel}.`;
    else if (isPocket) confirmMsg = `¿Eliminar bolsillo? El saldo ($${goal.currentAmount.toLocaleString("es-CO")}) se devolverá a ${cashLabel}.`;
    else confirmMsg = `¿Eliminar registro de esta Deuda permanentemente?`;

    if (!confirm(confirmMsg)) return;
    hapticWarning();

    const batch = writeBatch(db);
    try {
      if ((isGoal || isPocket) && goal.currentAmount > 0) {
        const txRef = doc(collection(db, "wallet_transactions"));
        batch.set(txRef, {
          userId: user.id,
          type: "GOAL_REDEMPTION",
          amount: goal.currentAmount,
          category: isPocket ? `Cierre de Bolsillo: ${goal.title}` : `Retiro de Meta: ${goal.title}`,
          icon: isPocket ? "👛" : "🎉",
          description: "Liquidación y retorno de dinero",
          timestamp: serverTimestamp(),
          deleted: false,
        });
      }

      const goalRef = doc(db, "wallet_goals", goal.id);
      batch.delete(goalRef);

      await batch.commit();
      hapticSuccess();
      if (isGoal && goal.currentAmount >= goal.targetAmount && goal.targetAmount > 0) {
        alert("¡Felicidades! Meta cumplida y dinero liberado a tu cuenta.");
      }
    } catch (e) {
      hapticError();
      alert("Fallo al procesar la liquidación.");
    }
  };

  const handleCancelSubscription = async (config: any) => {
    if (!user || !config?.id) return;
    if (!confirm(`¿Cancelar la suscripción fija "${config.description || config.category}" ($${Number(config.amount).toLocaleString("es-CO")}/mes)? Ya no se volverá a cobrar automáticamente.`)) return;
    hapticWarning();
    try {
      await updateDoc(doc(db, "wallet_recurring", config.id), {
        active: false,
        canceledAt: serverTimestamp(),
      });
      hapticSuccess();
    } catch (e) {
      hapticError();
      alert("No se pudo cancelar la suscripción.");
    }
  };

  const deleteTransaction = async (tx: any) => {
    if (!user || !tx.id) return;

    const txTime = tx.timestamp ? tx.timestamp.toMillis() : Date.now();
    const hoursSinceCreation = (Date.now() - txTime) / (1000 * 60 * 60);

    if (hoursSinceCreation > 24) {
      hapticError();
      alert("Operación denegada. Registros mayores a 24 horas están sellados por seguridad contable.");
      return;
    }

    if (!confirm("¿Cancelar movimiento? El impacto en tus saldos se revertirá.")) return;
    hapticWarning();

    const batch = writeBatch(db);
    try {
      if (["SAVE_GOAL", "PAY_DEBT", "FUND_POCKET", "DIRECT_FUND_POCKET", "WITHDRAW_POCKET"].includes(tx.type) && tx.targetId) {
        const targetGoal = metas.find(m => m.id === tx.targetId);
        if (targetGoal) {
          const goalRef = doc(db, "wallet_goals", tx.targetId);
          const amountChange = tx.type === "WITHDRAW_POCKET" ? tx.amount : -tx.amount;
          batch.update(goalRef, { currentAmount: increment(amountChange) });
        }
      } else if (tx.type === "POCKET_TO_CASH" && tx.targetId) {
        const originRef = doc(db, "wallet_goals", tx.targetId);
        batch.update(originRef, { currentAmount: increment(tx.amount) });
      } else if (tx.type === "POCKET_TRANSFER" && tx.targetId && tx.toTargetId) {
        const originRef = doc(db, "wallet_goals", tx.targetId);
        const destRef = doc(db, "wallet_goals", tx.toTargetId);
        batch.update(originRef, { currentAmount: increment(tx.amount) });
        batch.update(destRef, { currentAmount: increment(-tx.amount) });
      }

      const txRef = doc(db, "wallet_transactions", tx.id);
      batch.update(txRef, { deleted: true, deletedAt: serverTimestamp(), deleteReason: "Reversión de usuario" });

      await batch.commit();
      setExpandedTxId(null);
      hapticSuccess();
    } catch (e) {
      hapticError();
      alert("No se pudo revertir.");
    }
  };

  const previewPayroll = async () => {
    if (!user) return;
    let grandTotal = 0;
    const qShifts = query(collection(db, "shifts"), where("userId", "==", user.id), where("month", "==", importMonth), where("year", "==", currentYearNum));
    const snapShifts = await getDocs(qShifts);
    snapShifts.forEach(doc => {
      const data = doc.data();
      if (!data.date) return;
      const dayNumber = parseInt(data.date.split("-")[2], 10);
      const shiftQ = dayNumber <= 15 ? 1 : 2;
      if (shiftQ === importQuincena) grandTotal += Number(data.netPay) || 0;
    });

    const qBV = query(collection(db, "bigVentas"), where("userId", "==", user.id), where("month", "==", importMonth), where("quincena", "==", importQuincena), where("year", "==", currentYearNum));
    const snapBV = await getDocs(qBV);
    snapBV.forEach(doc => { grandTotal += (Number(doc.data().value) || 0) * 0.92; });

    const qPrima = query(collection(db, "primas"), where("userId", "==", user.id), where("month", "==", importMonth), where("quincena", "==", importQuincena), where("year", "==", currentYearNum));
    const snapPrima = await getDocs(qPrima);
    snapPrima.forEach(doc => { grandTotal += Number(doc.data().value) || 0; });

    const qED = query(collection(db, "extraDeductions"), where("userId", "==", user.id), where("month", "==", importMonth), where("quincena", "==", importQuincena), where("year", "==", currentYearNum));
    const snapED = await getDocs(qED);
    snapED.forEach(doc => { grandTotal -= Number(doc.data().value) || 0; });

    setPayrollPreview(grandTotal > 0 ? grandTotal : 0);
  };

  const importFromPayroll = async () => {
    if (!user || payrollPreview === null || payrollPreview <= 0) return hapticError();
    setIsSaving(true);
    hapticLight();

    const uniqueRef = `payroll_${currentYearNum}_${importMonth}_Q${importQuincena}`;
    const importDescription = `Liquidación Nómina ${importMonth.toUpperCase()} Q${importQuincena}`;

    try {
      const txCheckQuery = query(collection(db, "wallet_transactions"), where("userId", "==", user.id), where("payrollRef", "==", uniqueRef), where("deleted", "==", false));
      const duplicateSnap = await getDocs(txCheckQuery);

      if (!duplicateSnap.empty) {
        hapticError();
        alert("Ya has extraído el saldo de esta quincena.");
        setIsSaving(false);
        return;
      }

      await addDoc(collection(db, "wallet_transactions"), {
        userId: user.id,
        type: "INCOME",
        amount: payrollPreview,
        category: "Nómina Quincenal",
        icon: "💳",
        description: importDescription,
        payrollRef: uniqueRef,
        timestamp: serverTimestamp(),
        deleted: false,
      });

      hapticSuccess();
      alert(`¡Éxito! Se inyectaron $${payrollPreview.toLocaleString("es-CO")} a ${cashLabel}.`);
      setShowImportModal(false);
      setPayrollPreview(null);
    } catch (e) {
      hapticError();
    } finally {
      setIsSaving(false);
    }
  };

  const getModalTitle = () => {
    switch (txModalType) {
      case "SAVE_GOAL": return `Ahorrar en ${activeTarget?.title}`;
      case "PAY_DEBT": return `Pagar ${activeTarget?.title}`;
      case "FUND_POCKET": return `Ingresar a ${activeTarget?.title}`;
      case "WITHDRAW_POCKET": return `Gastar desde ${activeTarget?.title}`;
      case "TRANSFER_POCKET": return `Transferir desde ${activeTarget?.title}`;
      case "INCOME": return "Registrar Ingreso";
      case "EXPENSE": return "Registrar Gasto";
      default: return "";
    }
  };

  const insightStyles = {
    danger: "bg-red-50 dark:bg-red-950/20 border-red-100 dark:border-red-900/30 text-red-800 dark:text-red-300",
    warning: "bg-orange-50 dark:bg-orange-950/20 border-orange-100 dark:border-orange-900/30 text-orange-800 dark:text-orange-300",
    success: "bg-green-50 dark:bg-green-950/20 border-green-100 dark:border-green-900/30 text-green-800 dark:text-green-300",
    info: "bg-blue-50 dark:bg-blue-950/20 border-blue-100 dark:border-blue-900/30 text-blue-800 dark:text-blue-300",
  }[analytics.smartInsight.type];

  const currentFlowConfig = FLOW_PERIODS.find(p => p.id === flowPeriod) || FLOW_PERIODS[1];
  const closeTxModal = () => setTxModalType(null);

  return (
    <main className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950 transition-colors text-zinc-900 dark:text-zinc-100 font-sans">
      <Navbar />

      <div className="flex-1 pt-6 px-4 max-w-2xl w-full mx-auto space-y-6 pb-12">
        <div className="flex items-center -mb-2">
          <Link
            href="/servicios"
            onClick={() => hapticLight()}
            className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white bg-zinc-200/50 dark:bg-zinc-800/50 hover:bg-zinc-200 dark:hover:bg-zinc-800 px-3 py-1.5 rounded-xl transition-all active:scale-95"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-3 h-3">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
            </svg>
            Servicios
          </Link>
        </div>

        {/* ========================================================= */}
        {/* 1. DASHBOARD ESTRATÉGICO */}
        {/* ========================================================= */}
        <div id="wallet-dashboard" className="space-y-3 scroll-mt-24">
          <div className={`p-6 rounded-[2rem] bg-gradient-to-br ${themeColor === "blue" ? "from-blue-600 to-blue-500" : "from-red-600 to-red-500"} text-white shadow-xl relative overflow-hidden`}>
            <div className="absolute -top-10 -right-10 w-32 h-32 bg-white opacity-10 rounded-full blur-2xl pointer-events-none"></div>

            <div className="flex justify-between items-start relative z-10">
              <div className="w-full">
                {isEditingCashLabel ? (
                  <div className="flex items-center gap-1.5 max-w-xs">
                    <input
                      type="text"
                      value={tempCashLabel}
                      onChange={e => setTempCashLabel(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && handleSaveCashLabel()}
                      placeholder="Ej. BBVA, Efectivo..."
                      maxLength={24}
                      autoFocus
                      className="bg-black/25 text-white placeholder-white/60 text-xs font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg outline-none border border-white/30 w-full"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCashLabel}
                      className="bg-white text-zinc-900 text-[10px] font-black px-2.5 py-1.5 rounded-lg shadow-sm active:scale-95"
                    >
                      ✓
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingCashLabel(false)}
                      className="bg-black/20 text-white text-[10px] font-black px-2 py-1.5 rounded-lg"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <span className="text-[10px] font-black uppercase tracking-widest opacity-90 flex items-center gap-1.5 flex-wrap">
                    <span>{cashLabel}</span>
                    <button
                      type="button"
                      onClick={() => {
                        hapticLight();
                        setTempCashLabel(cashLabel);
                        setIsEditingCashLabel(true);
                      }}
                      title="Cambiar nombre"
                      className="bg-black/10 hover:bg-black/20 p-1.5 rounded-md backdrop-blur-md transition-colors text-[10px] leading-none"
                    >
                      ✏️
                    </button>
                    <button
                      type="button"
                      onClick={toggleShowBalances}
                      title={showBalances ? "Ocultar saldos" : "Mostrar saldos"}
                      className="bg-black/10 hover:bg-black/20 p-1.5 rounded-md backdrop-blur-md transition-colors text-[10px] leading-none"
                    >
                      {showBalances ? "👁️" : "🙈"}
                    </button>
                  </span>
                )}
                <h2 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tighter mt-1 truncate w-full">
                  {formatCurrency(analytics.cashBalance)}
                </h2>
              </div>
            </div>

            <div className="flex gap-2 mt-6 relative z-10">
              <button onClick={() => openModal("INCOME", "nomina")} className="flex-1 bg-white/20 hover:bg-white/30 py-3.5 rounded-xl text-[10px] sm:text-[11px] font-black uppercase tracking-wider backdrop-blur-sm transition-all active:scale-95">+ Ingreso</button>
              <button onClick={() => openModal("EXPENSE", "comida")} className="flex-1 bg-black/20 hover:bg-black/30 py-3.5 rounded-xl text-[10px] sm:text-[11px] font-black uppercase tracking-wider backdrop-blur-sm transition-all active:scale-95">- Gasto</button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-3xl border border-zinc-100 dark:border-zinc-800 shadow-sm flex flex-col justify-center transition-all overflow-hidden">
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-zinc-400">Patrimonio Neto</span>
              <span className="text-sm sm:text-lg font-black mt-1 truncate">{formatCurrency(analytics.netWorth)}</span>
            </div>
            <div className="grid grid-rows-3 gap-2">
              <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 p-2.5 rounded-2xl flex justify-between items-center overflow-hidden">
                <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-500">Bolsillos</span>
                <span className="text-[10px] sm:text-xs font-black text-blue-700 dark:text-blue-400 truncate pl-2">{formatCurrency(analytics.pocketBalance)}</span>
              </div>
              <div className="bg-green-50 dark:bg-green-950/30 border border-green-100 dark:border-green-900/50 p-2.5 rounded-2xl flex justify-between items-center overflow-hidden">
                <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-green-600 dark:text-green-500">Metas</span>
                <span className="text-[10px] sm:text-xs font-black text-green-700 dark:text-green-400 truncate pl-2">{formatCurrency(analytics.goalBalance)}</span>
              </div>
              <div className="bg-red-50 dark:bg-red-950/30 border border-red-100 dark:border-red-900/50 p-2.5 rounded-2xl flex justify-between items-center overflow-hidden">
                <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-red-600 dark:text-red-500">Deudas</span>
                <span className="text-[10px] sm:text-xs font-black text-red-700 dark:text-red-400 truncate pl-2">{showBalances ? `-${formatCurrency(analytics.debtBalance)}` : "••••••"}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* 2. CEREBRO FINANCIERO + SELECTOR DE PERIODO + ESTADÍSTICAS */}
        {/* ========================================================= */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500 opacity-5 blur-3xl rounded-full pointer-events-none"></div>

          <header className="flex justify-between items-start relative z-10 flex-col sm:flex-row gap-3 sm:gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  hapticLight();
                  setShowPeriodMenu(!showPeriodMenu);
                }}
                className="flex items-center gap-1.5 text-left group"
              >
                <h3 className="text-sm font-black text-zinc-900 dark:text-white group-hover:opacity-80 transition-opacity">
                  {currentFlowConfig.title}
                </h3>
                <span className="w-5 h-5 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-[10px] font-black text-zinc-500 dark:text-zinc-400 transition-transform">
                  {showPeriodMenu ? "▴" : "▾"}
                </span>
              </button>
              <p className="text-[9px] sm:text-[10px] uppercase font-bold text-zinc-400 tracking-wider mt-0.5">
                Asesor en tiempo real • {currentFlowConfig.label}
              </p>

              {/* Selector desplegable de periodo */}
              <AnimatePresence>
                {showPeriodMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={{ duration: 0.15 }}
                    className="mt-2 flex flex-wrap gap-1.5 p-1.5 bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-lg"
                  >
                    {FLOW_PERIODS.map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectFlowPeriod(p.id)}
                        className={`px-2.5 py-1.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all ${
                          flowPeriod === p.id
                            ? `${activeBg} text-white shadow-sm`
                            : "text-zinc-500 dark:text-zinc-400 hover:bg-white dark:hover:bg-zinc-900"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Botones apilados: Traer Nómina y debajo Estadísticas */}
            <div className="flex flex-col gap-1.5 w-full sm:w-auto sm:items-end shrink-0">
              <button
                id="wallet-import-btn"
                onClick={() => {
                  setShowImportModal(true);
                  setPayrollPreview(null);
                }}
                className={`w-full sm:w-auto text-[10px] font-black uppercase bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 px-3 py-2 sm:py-1.5 rounded-lg transition-colors shadow-sm ${activeText} active:scale-95`}
              >
                📥 Traer Nómina
              </button>

              <button
                type="button"
                onClick={() => {
                  hapticLight();
                  setShowStats(!showStats);
                }}
                className={`w-full sm:w-auto text-[10px] font-black uppercase px-3 py-2 sm:py-1.5 rounded-lg transition-all shadow-sm active:scale-95 flex items-center justify-center gap-1.5 ${
                  showStats
                    ? `${activeBg} text-white`
                    : "bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300"
                }`}
              >
                <span>📊 Estadísticas</span>
                <span className="text-[9px]">{showStats ? "▴" : "▾"}</span>
              </button>
            </div>
          </header>

          <div className={`border p-3.5 rounded-2xl flex items-start gap-3 relative z-10 transition-colors ${insightStyles}`}>
            <span className="text-xl shrink-0 leading-none">{analytics.smartInsight.icon}</span>
            <p className="text-[10px] sm:text-[11px] font-bold leading-relaxed">{analytics.smartInsight.text}</p>
          </div>

          {showBalances && (
            <div className="space-y-1.5 relative z-10 mt-2">
              <div className="flex justify-between text-[10px] sm:text-[11px] font-black">
                <span className="text-green-500 truncate pr-2">In: ${analytics.incomePeriod.toLocaleString("es-CO")}</span>
                <span className="text-red-500 truncate pl-2">Out: ${analytics.expensePeriod.toLocaleString("es-CO")}</span>
              </div>
              <div className="w-full h-2.5 flex rounded-full overflow-hidden bg-zinc-100 dark:bg-zinc-800 shadow-inner">
                <div
                  className="bg-green-500 h-full transition-all duration-1000"
                  style={{
                    width: `${
                      analytics.incomePeriod + analytics.expensePeriod === 0
                        ? 0
                        : (analytics.incomePeriod / (analytics.incomePeriod + analytics.expensePeriod)) * 100
                    }%`,
                  }}
                ></div>
                <div
                  className="bg-red-500 h-full transition-all duration-1000"
                  style={{
                    width: `${
                      analytics.incomePeriod + analytics.expensePeriod === 0
                        ? 0
                        : (analytics.expensePeriod / (analytics.incomePeriod + analytics.expensePeriod)) * 100
                    }%`,
                  }}
                ></div>
              </div>
            </div>
          )}

          {/* 📊 PANEL DESPLEGABLE DE ESTADÍSTICAS Y DIAGNÓSTICO */}
          <AnimatePresence>
            {showStats && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="overflow-hidden border-t border-zinc-100 dark:border-zinc-800 pt-4 space-y-5 relative z-10"
              >
                {/* 1. Gráfico de Barras: Ingresos vs Gastos */}
                <div className="bg-zinc-50 dark:bg-zinc-950/60 p-4 rounded-2xl border border-zinc-100 dark:border-zinc-800/80">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                      Ingresos vs Gastos ({currentFlowConfig.label})
                    </p>
                    <div className="flex items-center gap-3 text-[9px] font-black">
                      <span className="flex items-center gap-1 text-emerald-500">
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span> In
                      </span>
                      <span className="flex items-center gap-1 text-rose-500">
                        <span className="w-2 h-2 rounded-full bg-rose-500"></span> Out
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-48" style={{ WebkitTapHighlightColor: "transparent" }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.evolutionSeries} margin={{ top: 8, right: 6, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="walletInGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
                            <stop offset="100%" stopColor="#10b981" stopOpacity={0.25} />
                          </linearGradient>
                          <linearGradient id="walletOutGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#ef4444" stopOpacity={0.95} />
                            <stop offset="100%" stopColor="#ef4444" stopOpacity={0.25} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke={isDarkMode ? "#27272a" : "#e4e4e7"}
                        />
                        <XAxis
                          dataKey="name"
                          stroke={isDarkMode ? "#71717a" : "#a1a1aa"}
                          tick={{ fontSize: 10, fontWeight: 800 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          stroke={isDarkMode ? "#71717a" : "#a1a1aa"}
                          tickFormatter={val => (showBalances ? formatMoneyAxis(val) : "••")}
                          tick={{ fontSize: 9, fontWeight: 800 }}
                          axisLine={false}
                          tickLine={false}
                          width={46}
                        />
                        <Tooltip
                          cursor={{ fill: isDarkMode ? "#18181b" : "#f4f4f5" }}
                          content={({ active, payload, label }) => {
                            if (!active || !payload?.length) return null;
                            return (
                              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl px-3.5 py-2.5 shadow-xl">
                                <p className="text-[9px] font-black uppercase text-zinc-400 mb-1">{label}</p>
                                {payload.map((item: any, idx: number) => (
                                  <p key={idx} className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                                    {item.name}:{" "}
                                    <span className="font-black" style={{ color: item.dataKey === "ingresos" ? "#10b981" : "#ef4444" }}>
                                      {showBalances ? `$${Math.round(item.value).toLocaleString("es-CO")}` : "••••••"}
                                    </span>
                                  </p>
                                ))}
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="ingresos" name="Ingresos" fill="url(#walletInGrad)" radius={[6, 6, 0, 0]} />
                        <Bar dataKey="gastos" name="Gastos" fill="url(#walletOutGrad)" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* 2. Diagrama Circular de Gastos por Categoría */}
                <div className="bg-zinc-50 dark:bg-zinc-950/60 p-4 rounded-2xl border border-zinc-100 dark:border-zinc-800/80 space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                    Distribución de Gastos por Categoría
                  </p>

                  {analytics.allCategoryExpenses.length === 0 ? (
                    <p className="text-[11px] font-bold text-zinc-400 text-center py-4">
                      Sin gastos registrados en este periodo para graficar.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                      <div className="w-full h-40">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={analytics.allCategoryExpenses}
                              dataKey="amount"
                              nameKey="label"
                              cx="50%"
                              cy="50%"
                              innerRadius={38}
                              outerRadius={62}
                              paddingAngle={3}
                            >
                              {analytics.allCategoryExpenses.map((_, index) => (
                                <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} stroke="none" />
                              ))}
                            </Pie>
                            <Tooltip
                              content={({ active, payload }) => {
                                if (!active || !payload?.length) return null;
                                const d = payload[0].payload;
                                const pct = analytics.expensePeriod > 0 ? Math.round((d.amount / analytics.expensePeriod) * 100) : 0;
                                return (
                                  <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 shadow-xl">
                                    <p className="text-xs font-black text-zinc-900 dark:text-white">
                                      {d.icon} {d.label} ({pct}%)
                                    </p>
                                    <p className="text-xs font-bold text-rose-500">
                                      {formatCurrency(d.amount)}
                                    </p>
                                  </div>
                                );
                              }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>

                      <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                        {analytics.allCategoryExpenses.map((cat, idx) => {
                          const pct = analytics.expensePeriod > 0 ? Math.round((cat.amount / analytics.expensePeriod) * 100) : 0;
                          return (
                            <div key={cat.label} className="space-y-1">
                              <div className="flex justify-between items-center text-[10px] font-bold">
                                <span className="flex items-center gap-1.5 truncate pr-2">
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                                  />
                                  <span>{cat.icon}</span>
                                  <span className="truncate">{cat.label}</span>
                                </span>
                                <span className="font-black shrink-0 text-zinc-700 dark:text-zinc-300">
                                  {pct}% • {formatCurrency(cat.amount)}
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor: CHART_COLORS[idx % CHART_COLORS.length],
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Diagnóstico: Lo que está bien, Lo que está mal y Recomendaciones */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40 p-3.5 rounded-2xl space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      ✅ Lo que está bien
                    </p>
                    <ul className="space-y-1.5">
                      {analytics.goodPoints.map((pt, i) => (
                        <li key={i} className="text-[10px] font-bold text-emerald-900 dark:text-emerald-200 leading-snug flex gap-1.5">
                          <span className="shrink-0">•</span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-900/40 p-3.5 rounded-2xl space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-400">
                      ⚠️ Lo que está mal
                    </p>
                    <ul className="space-y-1.5">
                      {analytics.badPoints.map((pt, i) => (
                        <li key={i} className="text-[10px] font-bold text-rose-900 dark:text-rose-200 leading-snug flex gap-1.5">
                          <span className="shrink-0">•</span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-900/40 p-3.5 rounded-2xl space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-400">
                    💡 Recomendaciones
                  </p>
                  <ul className="space-y-1.5">
                    {analytics.recommendations.map((rec, i) => (
                      <li key={i} className="text-[10px] font-bold text-blue-900 dark:text-blue-200 leading-snug flex gap-1.5">
                        <span className="shrink-0">→</span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ========================================================= */}
        {/* 3. BOLSILLOS (POCKETS) DRAG & DROP Y COLORES */}
        {/* ========================================================= */}
        <section id="wallet-pockets" className="space-y-3 pt-2 scroll-mt-24">
          <div className="flex flex-row justify-between items-center px-2 gap-2">
            <div className="shrink-0">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Bolsillos 👛</h3>
              <p className="text-[8px] text-zinc-400 mt-0.5 hidden sm:block">Mantén presionado para reordenar</p>
            </div>
            <button onClick={() => { setMetaType("POCKET"); setShowMetaModal(true); setPocketColor("zinc"); }} className="text-[9px] sm:text-[10px] font-black uppercase text-blue-500 hover:text-blue-600 bg-blue-50 dark:bg-blue-950/30 px-3 py-1.5 rounded-lg active:scale-95 transition-all truncate">
              + Crear Bolsillo
            </button>
          </div>

          {localPockets.length === 0 ? (
            <div className="bg-transparent border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 text-center">
              <p className="text-[10px] sm:text-xs text-zinc-400 font-bold">No tienes bolsillos. Úsalos para separar efectivo, Nequi o ahorros libres.</p>
            </div>
          ) : (
            <Reorder.Group axis="y" values={localPockets} onReorder={handleReorderPockets} className="flex flex-col gap-3">
              {localPockets.map(pocket => (
                <DraggablePocket
                  key={pocket.id}
                  pocket={pocket}
                  formatCurrency={formatCurrency}
                  openModal={openModal}
                  handleLiquidateGoal={handleLiquidateGoal}
                  hapticLight={hapticLight}
                />
              ))}
            </Reorder.Group>
          )}
        </section>

        {/* ========================================================= */}
        {/* 4. METAS (GOALS) */}
        {/* ========================================================= */}
        <section id="wallet-goals" className="space-y-3 pt-2 scroll-mt-24">
          <div className="flex flex-row justify-between items-center px-2 gap-2">
            <div className="shrink-0">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Metas 🎯</h3>
            </div>
            <button onClick={() => { setMetaType("GOAL"); setShowMetaModal(true); }} className="text-[9px] sm:text-[10px] font-black uppercase text-green-500 hover:text-green-600 bg-green-50 dark:bg-green-950/30 px-3 py-1.5 rounded-lg active:scale-95 transition-all truncate">
              + Crear Meta
            </button>
          </div>

          {goalsList.length === 0 ? (
            <div className="bg-transparent border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 text-center">
              <p className="text-[10px] sm:text-xs text-zinc-400 font-bold">No tienes metas con objetivo. Úsalos para compras futuras.</p>
            </div>
          ) : (
            <div className="grid gap-3">
              {goalsList.map(meta => {
                const percentage = Math.min((meta.currentAmount / meta.targetAmount) * 100, 100);
                const isCompleted = percentage >= 100;
                return (
                  <div key={meta.id} className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-100 dark:border-zinc-800 shadow-sm relative overflow-hidden transition-all hover:shadow-md">
                    <div className="flex justify-between mb-3 items-center relative z-10 gap-2">
                      <span className="text-xs font-bold text-zinc-900 dark:text-white truncate flex items-center gap-2">
                        <span className="text-base shrink-0">{meta.icon}</span> <span className="truncate">{meta.title}</span>
                      </span>
                      <div className="flex gap-2 items-center shrink-0">
                        {!isCompleted ? (
                          <button onClick={() => openModal("SAVE_GOAL", "", meta)} className="text-[8px] sm:text-[9px] font-black text-green-600 bg-green-50 dark:bg-green-900/20 px-3 py-1.5 rounded-md hover:bg-green-100 transition-colors shadow-sm active:scale-95">
                            ABONAR
                          </button>
                        ) : (
                          <span className="text-[8px] sm:text-[9px] font-black text-green-600 bg-green-50 dark:bg-green-900/20 px-2 py-1.5 rounded-md">✨ CUMPLIDA</span>
                        )}
                        <button onClick={() => handleLiquidateGoal(meta)} className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-zinc-400 bg-zinc-50 dark:bg-zinc-800 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors">
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="w-full h-2.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden relative z-10">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${percentage}%` }} className="h-full bg-green-500 rounded-full" />
                    </div>
                    <div className="flex justify-between mt-2 text-[9px] sm:text-[10px] font-black uppercase tracking-wider relative z-10">
                      <span className="text-green-500">{formatCurrency(meta.currentAmount)}</span>
                      <span className="text-zinc-400 truncate pl-2">Meta: {formatCurrency(meta.targetAmount)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ========================================================= */}
        {/* 5. DEUDAS */}
        {/* ========================================================= */}
        <section id="wallet-debts" className="space-y-3 pt-2 scroll-mt-24">
          <div className="flex flex-row justify-between items-center px-2 gap-2">
            <div className="shrink-0">
              <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Obligaciones 💸</h3>
            </div>
            <button onClick={() => { setMetaType("DEBT"); setShowMetaModal(true); }} className="text-[9px] sm:text-[10px] font-black uppercase text-red-500 hover:text-red-600 bg-red-50 dark:bg-red-950/30 px-3 py-1.5 rounded-lg active:scale-95 transition-all truncate">
              + Registrar Deuda
            </button>
          </div>

          {debtsList.length === 0 ? (
            <div className="bg-transparent border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 text-center">
              <p className="text-[10px] sm:text-xs text-zinc-400 font-bold">Excelente, no tienes deudas pendientes.</p>
            </div>
          ) : (
            <div className="grid gap-3">
              {debtsList.map(meta => {
                const percentage = Math.min((meta.currentAmount / meta.targetAmount) * 100, 100);
                const isCompleted = percentage >= 100;
                return (
                  <div key={meta.id} className={`bg-white dark:bg-zinc-900 p-4 rounded-2xl border transition-all shadow-sm ${isCompleted ? "border-zinc-200 dark:border-zinc-800 opacity-60" : "border-red-100 dark:border-red-900/30"}`}>
                    <div className="flex justify-between mb-3 items-center gap-2">
                      <span className="text-xs font-bold text-zinc-900 dark:text-white truncate flex items-center gap-2">
                        <span className="text-base shrink-0">{meta.icon}</span> <span className="truncate">{meta.title}</span>
                      </span>
                      <div className="flex gap-2 items-center shrink-0">
                        {!isCompleted ? (
                          <button onClick={() => openModal("PAY_DEBT", "", meta)} className="text-[8px] sm:text-[9px] font-black text-red-600 bg-red-50 dark:bg-red-900/20 px-3 py-1.5 rounded-md hover:bg-red-100 transition-colors shadow-sm active:scale-95">
                            PAGAR
                          </button>
                        ) : (
                          <span className="text-[8px] sm:text-[9px] font-black text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2 py-1.5 rounded-md">✓ SALDADA</span>
                        )}
                        <button onClick={() => handleLiquidateGoal(meta)} className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-zinc-400 bg-zinc-50 dark:bg-zinc-800 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors">
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="w-full h-2.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${percentage}%` }} className={`h-full rounded-full ${isCompleted ? "bg-zinc-400" : "bg-red-500"}`} />
                    </div>
                    <div className="flex justify-between mt-2 text-[9px] sm:text-[10px] font-black uppercase tracking-wider">
                      <span className={isCompleted ? "text-zinc-500" : "text-red-500"}>Abonado: {formatCurrency(meta.currentAmount)}</span>
                      <span className="text-zinc-400 truncate pl-2">Deuda: {formatCurrency(meta.targetAmount)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ========================================================= */}
        {/* 6. HISTORIAL BLINDADO + SUSCRIPCIONES ACTIVAS */}
        {/* ========================================================= */}
        <section id="wallet-ledger" className="space-y-3 pb-8 pt-4 scroll-mt-24">
          <div className="flex justify-between items-center px-2 flex-wrap gap-2">
            <div>
              <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Libro Contable</h3>
              <p className="text-[8px] text-zinc-400 mt-0.5">Auditoría con bloqueo 24h</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  hapticLight();
                  setShowSubscriptionsPanel(!showSubscriptionsPanel);
                }}
                className={`text-[9px] sm:text-[10px] font-black uppercase tracking-wider py-2 px-3 rounded-xl border transition-all flex items-center gap-1.5 ${
                  showSubscriptionsPanel
                    ? `${activeBg} text-white border-transparent shadow-sm`
                    : "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/50 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/40"
                }`}
              >
                <span>🔁 Fijos</span>
                <span className={`px-1.5 py-0.5 rounded-md text-[8px] ${showSubscriptionsPanel ? "bg-white/20 text-white" : "bg-blue-500/15 text-blue-700 dark:text-blue-300"}`}>
                  {recurringConfigs.length}
                </span>
              </button>

              <select
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value as any)}
                className="bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-zinc-600 dark:text-zinc-400 py-2 px-3 rounded-xl outline-none cursor-pointer max-w-[130px] sm:max-w-none"
              >
                <option value="ALL">Todo</option>
                <option value="INCOME">Ingresos</option>
                <option value="EXPENSE">Gastos</option>
                <option value="INTERNAL">Internos</option>
              </select>
            </div>
          </div>

          {/* 🔁 PANEL DE SUSCRIPCIONES / COBROS FIJOS ACTIVOS */}
          <AnimatePresence>
            {showSubscriptionsPanel && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="bg-white dark:bg-zinc-900 border border-blue-200/80 dark:border-blue-900/40 rounded-3xl p-4 space-y-3 shadow-sm">
                  <div className="flex justify-between items-center">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                        Suscripciones y Cobros Fijos Activos
                      </p>
                      <p className="text-[9px] text-zinc-400 font-medium">
                        Se ejecutan automáticamente el día configurado cada mes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSubscriptionsPanel(false)}
                      className="text-xs font-bold text-zinc-400 hover:text-zinc-600 px-2 py-1"
                    >
                      ✕
                    </button>
                  </div>

                  {recurringConfigs.length === 0 ? (
                    <p className="text-[11px] font-bold text-zinc-400 text-center py-4 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
                      No tienes suscripciones automáticas activas.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {recurringConfigs.map(cfg => (
                        <div
                          key={cfg.id}
                          className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-100 dark:border-zinc-800"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-lg shrink-0">{cfg.icon || "🔁"}</span>
                            <div className="min-w-0">
                              <p className="text-xs font-black text-zinc-900 dark:text-white truncate">
                                {cfg.description || cfg.category}
                              </p>
                              <p className="text-[9px] font-bold text-zinc-400 uppercase tracking-wider">
                                Día {cfg.chargeDay} de cada mes • {cfg.category}
                                {cfg.targetName ? ` (${cfg.targetName})` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-xs font-black text-zinc-800 dark:text-zinc-200">
                              {formatCurrency(Number(cfg.amount) || 0)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCancelSubscription(cfg)}
                              className="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 text-[9px] font-black uppercase tracking-wider transition-colors active:scale-95"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="space-y-2">
            {filteredTransactions.slice(0, showHistoryLimit).map(tx => {
              const isExpanded = expandedTxId === tx.id;
              const txTime = tx.timestamp ? tx.timestamp.toMillis() : Date.now();
              const hoursSinceCreation = (Date.now() - txTime) / (1000 * 60 * 60);
              const isDeletable = hoursSinceCreation <= 24;

              // 🎨 LÓGICA DE COLORES DEL HISTORIAL
              const isIncome = tx.type === "INCOME" || tx.type === "GOAL_REDEMPTION" || tx.type === "POCKET_TO_CASH" || tx.type === "DIRECT_FUND_POCKET";
              const isExpense = tx.type === "EXPENSE" || tx.type === "WITHDRAW_POCKET";
              const isTransfer = tx.type === "SAVE_GOAL" || tx.type === "PAY_DEBT" || tx.type === "FUND_POCKET" || tx.type === "POCKET_TRANSFER";

              const amountColor = isIncome ? "text-green-500" : isExpense ? "text-red-500" : isTransfer ? "text-blue-500" : "text-zinc-900 dark:text-white";

              // Buscar si existe una suscripción activa asociada a este registro
              const matchingActiveSub = tx.isRecurring
                ? recurringConfigs.find(c => c.category === tx.category && Number(c.amount) === Number(tx.amount))
                : null;

              return (
                <div key={tx.id} className="bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm transition-all hover:border-zinc-300 dark:hover:border-zinc-700">
                  <button onClick={() => { hapticLight(); setExpandedTxId(isExpanded ? null : tx.id); }} className="w-full flex justify-between items-center p-3 sm:p-4 outline-none">
                    <div className="flex items-center gap-2 sm:gap-3 overflow-hidden">
                      <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-base sm:text-lg shrink-0 ${isTransfer ? "bg-blue-50 dark:bg-blue-950/50" : "bg-zinc-50 dark:bg-zinc-800"}`}>
                        {tx.icon}
                      </div>
                      <div className="text-left truncate pr-2">
                        <p className="text-[11px] sm:text-xs font-bold text-zinc-900 dark:text-white truncate flex items-center flex-wrap gap-1">
                          {tx.category}
                          {(tx.type === "WITHDRAW_POCKET" || tx.type === "DIRECT_FUND_POCKET") && (
                            <span className="text-[7px] sm:text-[8px] bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300 px-1.5 py-0.5 rounded font-black tracking-widest">
                              {tx.targetName?.toUpperCase() || "BOLSILLO"}
                            </span>
                          )}
                          {tx.isAutoGenerated && <span className="text-[7px] sm:text-[8px] bg-orange-100 text-orange-600 px-1 py-0.5 rounded">🤖 AUTO</span>}
                          {tx.isRecurring && !tx.isAutoGenerated && <span className="text-[7px] sm:text-[8px] bg-blue-100 text-blue-600 px-1 py-0.5 rounded">FIJO</span>}
                        </p>
                        <p className="text-[8px] sm:text-[9px] text-zinc-400 mt-0.5 font-bold uppercase tracking-wider">
                          {tx.timestamp ? tx.timestamp.toDate().toLocaleDateString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Reciente"}
                        </p>
                      </div>
                    </div>
                    <span className={`text-xs sm:text-sm font-black shrink-0 pl-2 ${amountColor}`}>
                      {isIncome ? "+" : isExpense ? "-" : "⇄ "}
                      {formatCurrency(tx.amount)}
                    </span>
                  </button>

                  <AnimatePresence mode="wait">
                    {isExpanded && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="bg-zinc-50/50 dark:bg-black/20 border-t border-zinc-100 dark:border-zinc-800 p-3 sm:p-4 space-y-3 sm:space-y-4">
                        {tx.description ? (
                          <p className="text-[10px] sm:text-[11px] font-medium text-zinc-500 dark:text-zinc-400 italic px-1">📝 "{tx.description}"</p>
                        ) : (
                          <p className="text-[10px] sm:text-[11px] font-medium text-zinc-400 dark:text-zinc-600 italic px-1">Sin detalles adicionales.</p>
                        )}

                        {matchingActiveSub && (
                          <button
                            type="button"
                            onClick={() => handleCancelSubscription(matchingActiveSub)}
                            className="w-full py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800/50 font-black text-[9px] sm:text-[10px] uppercase tracking-widest hover:bg-amber-100 transition-colors"
                          >
                            🔁 Cancelar Suscripción Fija Activa
                          </button>
                        )}

                        {isDeletable ? (
                          <button onClick={() => deleteTransaction(tx)} className="w-full py-3 sm:py-3.5 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 font-black text-[9px] sm:text-[10px] uppercase tracking-widest hover:bg-red-100 transition-colors shadow-sm">
                            Deshacer Movimiento
                          </button>
                        ) : (
                          <div className="w-full py-2.5 sm:py-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-400 font-black text-[9px] sm:text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 cursor-not-allowed border border-dashed border-zinc-300 dark:border-zinc-700">
                            🔒 Registro Sellado (+24h)
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}

            {filteredTransactions.length === 0 && (
              <div className="p-6 text-center text-xs font-bold text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
                No hay movimientos con este filtro.
              </div>
            )}

            {filteredTransactions.length > showHistoryLimit && (
              <button onClick={() => setShowHistoryLimit(prev => prev + 10)} className="w-full py-4 text-[10px] font-black uppercase tracking-widest text-zinc-500 bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 rounded-2xl active:scale-95 transition-all">
                Cargar Más Movimientos
              </button>
            )}
          </div>
        </section>
      </div>

      {/* ============================================================== */}
      {/* 🟢 MODAL: NUEVA TRANSACCIÓN / TRASPASO */}
      {/* ============================================================== */}
      <AnimatePresence mode="wait">
        {txModalType && (
          <motion.div
            key="tx-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[1000] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              key="tx-modal-content"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-white dark:bg-zinc-950 w-full max-w-md rounded-t-[2.5rem] sm:rounded-[2.5rem] p-5 sm:p-6 space-y-5 shadow-2xl pb-safe flex flex-col max-h-[90vh]"
            >
              <div className="flex justify-between items-center border-b border-zinc-100 dark:border-zinc-800 pb-3 sm:pb-4 shrink-0">
                <h3 className="font-black text-base sm:text-lg text-zinc-900 dark:text-white truncate pr-2">
                  {getModalTitle()}
                </h3>
                <button onClick={closeTxModal} className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 font-bold hover:bg-zinc-200 transition-colors flex items-center justify-center shrink-0">✕</button>
              </div>

              <div className="overflow-y-auto custom-scrollbar flex-1 space-y-5 pr-1">
                <form id="tx-form" onSubmit={handleSaveTransaction} className="space-y-5">
                  <div className="relative flex items-center justify-center py-2">
                    <span className="absolute left-2 sm:left-4 text-2xl sm:text-3xl font-black text-zinc-300 dark:text-zinc-700">$</span>
                    <input type="number" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" className="w-full text-4xl sm:text-5xl font-black text-center bg-transparent outline-none py-2 text-zinc-900 dark:text-white" autoFocus />
                  </div>

                  {/* 👛 ORIGEN DEL DINERO AL CARGAR BOLSILLO */}
                  {txModalType === "FUND_POCKET" && (
                    <div className="space-y-2">
                      <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">
                        Origen del Dinero
                      </label>
                      <div className="grid grid-cols-1 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            hapticLight();
                            setPocketFundSource("CASH");
                          }}
                          className={`p-3.5 rounded-2xl border text-left flex items-center justify-between transition-all ${
                            pocketFundSource === "CASH"
                              ? "border-blue-500 bg-blue-50/50 dark:bg-blue-900/20 text-blue-900 dark:text-blue-100 font-bold shadow-sm"
                              : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="text-xl">⇄</span>
                            <div>
                              <p className="text-xs font-black">Mover desde {cashLabel}</p>
                              <p className="text-[9px] text-zinc-400">Descuenta de tu disponible actual</p>
                            </div>
                          </div>
                          {pocketFundSource === "CASH" && <span className="text-blue-500 font-black text-xs">✓</span>}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            hapticLight();
                            setPocketFundSource("DIRECT");
                          }}
                          className={`p-3.5 rounded-2xl border text-left flex items-center justify-between transition-all ${
                            pocketFundSource === "DIRECT"
                              ? "border-green-500 bg-green-50/50 dark:bg-green-900/20 text-green-900 dark:text-green-100 font-bold shadow-sm"
                              : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="text-xl">✨</span>
                            <div>
                              <p className="text-xs font-black">Nuevo Fondo (Ingreso Directo)</p>
                              <p className="text-[9px] text-zinc-400">Dinero externo en mano, no toca {cashLabel}</p>
                            </div>
                          </div>
                          {pocketFundSource === "DIRECT" && <span className="text-green-500 font-black text-xs">✓</span>}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* ⇄ SELECCIÓN DE DESTINO PARA TRANSFERENCIAS */}
                  {txModalType === "TRANSFER_POCKET" && (
                    <div className="space-y-2">
                      <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">
                        Destino del Dinero
                      </label>
                      <div className="grid grid-cols-1 gap-2">
                        <button
                          type="button"
                          onClick={() => setTransferDestination("CASH")}
                          className={`p-3.5 rounded-2xl border text-left flex items-center justify-between transition-all ${
                            transferDestination === "CASH"
                              ? "border-blue-500 bg-blue-50/50 dark:bg-blue-900/20 text-blue-900 dark:text-blue-100 font-bold shadow-sm"
                              : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="text-xl">💵</span>
                            <div>
                              <p className="text-xs font-black">{cashLabel}</p>
                              <p className="text-[9px] text-zinc-400">Volver a tu disponible general</p>
                            </div>
                          </div>
                          {transferDestination === "CASH" && <span className="text-blue-500 font-black text-xs">✓</span>}
                        </button>

                        {localPockets.filter(p => p.id !== activeTarget?.id).map(targetPocket => (
                          <button
                            key={targetPocket.id}
                            type="button"
                            onClick={() => setTransferDestination(targetPocket.id)}
                            className={`p-3.5 rounded-2xl border text-left flex items-center justify-between transition-all ${
                              transferDestination === targetPocket.id
                                ? "border-blue-500 bg-blue-50/50 dark:bg-blue-900/20 text-blue-900 dark:text-blue-100 font-bold shadow-sm"
                                : "border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300"
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="text-xl">{targetPocket.icon}</span>
                              <div>
                                <p className="text-xs font-black">{targetPocket.title}</p>
                                <p className="text-[9px] text-zinc-400">Saldo: ${targetPocket.currentAmount.toLocaleString("es-CO")}</p>
                              </div>
                            </div>
                            {transferDestination === targetPocket.id && <span className="text-blue-500 font-black text-xs">✓</span>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showCategorySelector && (
                    <div className="space-y-2">
                      <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1 flex justify-between items-center">
                        <span>{isEditingCategories ? "Toca una categoría para editarla" : "Categoría"}</span>
                      </label>
                      <div className="flex flex-wrap gap-1.5 sm:gap-2 p-1">
                        {currentCategories.map(cat => {
                          const isBeingEdited = editingCat?.id === cat.id;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => {
                                if (isEditingCategories) {
                                  startEditingCategory(cat);
                                } else {
                                  setSelectedCategory(cat.id);
                                }
                              }}
                              className={`px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl text-[10px] sm:text-[11px] font-bold border transition-all flex items-center gap-1 sm:gap-1.5 ${
                                isBeingEdited
                                  ? "bg-amber-500 text-white border-transparent shadow-md scale-105"
                                  : isEditingCategories
                                  ? "bg-amber-50/60 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800 text-zinc-800 dark:text-zinc-200"
                                  : selectedCategory === cat.id
                                  ? `${activeBg} text-white border-transparent shadow-md scale-105`
                                  : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                              }`}
                            >
                              <span>{cat.icon}</span> {cat.label}
                              {isEditingCategories && <span className="text-[9px] opacity-75 ml-0.5">✎</span>}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingCategories(false);
                            setEditingCat(null);
                            setShowAddCategory(!showAddCategory);
                          }}
                          className={`px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl text-[9px] sm:text-[10px] font-black uppercase border border-dashed transition-colors flex items-center gap-1 ${
                            showAddCategory
                              ? "bg-zinc-100 dark:bg-zinc-800 border-transparent text-zinc-800 dark:text-zinc-200"
                              : "border-zinc-300 dark:border-zinc-700 text-zinc-500 hover:border-zinc-400"
                          }`}
                        >
                          {showAddCategory ? "✕ Cancelar" : "+ Nueva"}
                        </button>

                        {/* ✏️ Botón de editar categorías al lado de + Nueva */}
                        <button
                          type="button"
                          onClick={() => {
                            hapticLight();
                            setShowAddCategory(false);
                            const next = !isEditingCategories;
                            setIsEditingCategories(next);
                            if (!next) setEditingCat(null);
                          }}
                          title="Editar o eliminar categorías"
                          className={`px-2.5 py-2 sm:py-2.5 rounded-xl text-[10px] font-black border transition-colors flex items-center gap-1 ${
                            isEditingCategories
                              ? "bg-amber-500 text-white border-transparent shadow-sm"
                              : "bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                          }`}
                        >
                          <span>✏️</span>
                          {isEditingCategories && <span className="text-[9px] uppercase">Listo</span>}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Barra para CREAR nueva categoría */}
                  <AnimatePresence mode="wait">
                    {showAddCategory && showCategorySelector && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="flex gap-2 overflow-hidden bg-zinc-50 dark:bg-zinc-900/50 p-2 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                        <input value={newCatIcon} onChange={e => setNewCatIcon(e.target.value)} placeholder="🎨" className="w-10 sm:w-12 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-center text-base sm:text-lg outline-none focus:border-blue-500 shrink-0" maxLength={2} />
                        <input value={newCatName} onChange={e => setNewCatName(e.target.value)} placeholder="Nombre..." className="flex-1 min-w-0 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 sm:px-4 text-[11px] sm:text-xs font-bold text-zinc-900 dark:text-white outline-none focus:border-blue-500" />
                        <button type="button" onClick={handleSaveCustomCategory} disabled={!newCatName} className={`px-3 sm:px-4 rounded-xl font-black text-white transition-opacity disabled:opacity-50 shrink-0 ${activeBg}`}>✓</button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Barra para EDITAR o ELIMINAR categoría seleccionada */}
                  <AnimatePresence mode="wait">
                    {isEditingCategories && editingCat && showCategorySelector && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden bg-amber-50/70 dark:bg-amber-950/20 p-2.5 rounded-2xl border border-amber-200 dark:border-amber-800/50 space-y-2"
                      >
                        <div className="flex justify-between items-center px-1">
                          <span className="text-[9px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                            Editando categoría
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingCat(null)}
                            className="text-[10px] font-bold text-zinc-400 hover:text-zinc-600"
                          >
                            ✕
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <input
                            value={editCatIcon}
                            onChange={e => setEditCatIcon(e.target.value)}
                            placeholder="📌"
                            className="w-11 bg-white dark:bg-zinc-800 border border-amber-200 dark:border-amber-700 rounded-xl text-center text-base outline-none focus:border-amber-500 shrink-0"
                            maxLength={2}
                          />
                          <input
                            value={editCatName}
                            onChange={e => setEditCatName(e.target.value)}
                            placeholder="Nuevo nombre..."
                            className="flex-1 min-w-0 bg-white dark:bg-zinc-800 border border-amber-200 dark:border-amber-700 rounded-xl px-3 py-2 text-xs font-bold text-zinc-900 dark:text-white outline-none focus:border-amber-500"
                          />
                          <button
                            type="button"
                            onClick={handleUpdateCategory}
                            disabled={!editCatName.trim()}
                            className="px-3 rounded-xl font-black text-white bg-amber-500 hover:bg-amber-600 disabled:opacity-50 shrink-0"
                          >
                            ✓
                          </button>
                          <button
                            type="button"
                            onClick={handleDeleteCategory}
                            title="Eliminar categoría"
                            className="px-3 rounded-xl font-black text-red-600 bg-red-100 dark:bg-red-950/60 hover:bg-red-200 shrink-0 text-xs"
                          >
                            🗑️
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">Detalles Adicionales</label>
                      <input type="text" value={desc} onChange={e => setDesc(e.target.value)} placeholder="Opcional: Descripción..." className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 py-3 sm:py-3.5 px-3 sm:px-4 rounded-2xl text-[11px] sm:text-xs font-bold outline-none text-zinc-900 dark:text-white" />
                    </div>

                    {showCategorySelector && (
                      <div className="space-y-2">
                        <label className={`flex items-center gap-3 p-3 border rounded-2xl cursor-pointer transition-colors ${isRecurring ? "bg-blue-50/50 dark:bg-blue-900/10 border-blue-200 dark:border-blue-800/50" : "bg-zinc-50 dark:bg-zinc-900/50 border-zinc-100 dark:border-zinc-800"}`}>
                          <input type="checkbox" checked={isRecurring} onChange={(e) => setIsRecurring(e.target.checked)} className="w-4 h-4 sm:w-5 sm:h-5 rounded-md border-zinc-300 text-blue-600 focus:ring-blue-500 shrink-0" />
                          <div>
                            <p className={`text-[11px] sm:text-xs font-bold ${isRecurring ? "text-blue-700 dark:text-blue-400" : "text-zinc-900 dark:text-white"}`}>Suscripción Automática (Fija)</p>
                            <p className="text-[8px] sm:text-[9px] text-zinc-400 font-medium">Se descontará de tu saldo cada mes.</p>
                          </div>
                        </label>

                        <AnimatePresence mode="wait">
                          {isRecurring && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                              <div className="flex items-center justify-between p-3 mt-1 bg-white dark:bg-zinc-900 border border-blue-200 dark:border-blue-800/50 rounded-2xl shadow-sm">
                                <span className="text-[10px] sm:text-[11px] font-bold text-zinc-700 dark:text-zinc-300">Día de cobro en el mes:</span>
                                <input type="number" min="1" max="31" value={recurringDay} onChange={e => setRecurringDay(parseInt(e.target.value) || 1)} className="w-16 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 py-1.5 px-2 rounded-lg text-center text-xs font-black text-blue-600 dark:text-blue-400 outline-none focus:ring-2 focus:ring-blue-500" />
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                </form>
              </div>

              <div className="pt-2 shrink-0 border-t border-zinc-100 dark:border-zinc-800 mt-2">
                <button
                  type="submit"
                  form="tx-form"
                  disabled={isSaving || !amount || (showCategorySelector && !selectedCategory)}
                  className={`w-full py-3.5 sm:py-4 rounded-2xl text-white font-black uppercase text-[10px] sm:text-xs tracking-widest shadow-md transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 ${
                    txModalType === "WITHDRAW_POCKET"
                      ? "bg-red-600"
                      : txModalType === "TRANSFER_POCKET"
                      ? "bg-blue-600"
                      : txModalType === "FUND_POCKET" && pocketFundSource === "DIRECT"
                      ? "bg-green-600"
                      : activeBg
                  }`}
                >
                  {isSaving ? "Registrando..." : "Confirmar Movimiento"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ============================================================== */}
      {/* 🎯 MODAL: NUEVA META, DEUDA O BOLSILLO */}
      {/* ============================================================== */}
      <AnimatePresence mode="wait">
        {showMetaModal && (
          <motion.div
            key="meta-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[1000] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              key="meta-modal-content"
              layout
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-white dark:bg-zinc-950 w-full max-w-sm rounded-t-[2.5rem] sm:rounded-[2rem] p-5 sm:p-6 space-y-5 shadow-2xl border border-zinc-100 dark:border-zinc-800 pb-safe"
            >
              <div className="flex gap-1.5 p-1.5 bg-zinc-100 dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-x-auto hide-scrollbar">
                <button onClick={() => setMetaType("POCKET")} className={`flex-1 min-w-[80px] py-2.5 rounded-xl text-[9px] sm:text-[10px] font-black uppercase transition-all ${metaType === "POCKET" ? "bg-white dark:bg-zinc-800 shadow-sm text-zinc-900 dark:text-white" : "text-zinc-400 hover:text-zinc-500"}`}>👛 Bolsillo</button>
                <button onClick={() => setMetaType("GOAL")} className={`flex-1 min-w-[80px] py-2.5 rounded-xl text-[9px] sm:text-[10px] font-black uppercase transition-all ${metaType === "GOAL" ? "bg-white dark:bg-zinc-800 shadow-sm text-zinc-900 dark:text-white" : "text-zinc-400 hover:text-zinc-500"}`}>🎯 Meta</button>
                <button onClick={() => setMetaType("DEBT")} className={`flex-1 min-w-[80px] py-2.5 rounded-xl text-[9px] sm:text-[10px] font-black uppercase transition-all ${metaType === "DEBT" ? "bg-white dark:bg-zinc-800 shadow-sm text-zinc-900 dark:text-white" : "text-zinc-400 hover:text-zinc-500"}`}>💸 Deuda</button>
              </div>

              <form onSubmit={handleSaveMeta} className="space-y-4">
                <motion.div layout className="space-y-1.5">
                  <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">Título del Objetivo</label>
                  <input autoComplete="off" name="meta-title-no-autofill" value={metaTitle} onChange={e => setMetaTitle(e.target.value)} placeholder={metaType === "POCKET" ? "Ej: Efectivo, Nequi..." : "Ej: Enganche moto..."} className="w-full p-3.5 sm:p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] sm:text-xs font-bold outline-none text-zinc-900 dark:text-white focus:border-blue-500 transition-colors" />
                </motion.div>

                {metaType === "POCKET" && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-2 pt-1">
                    <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">Color del Bolsillo</label>
                    <div className="flex justify-between items-center bg-zinc-50 dark:bg-zinc-900/50 p-2.5 rounded-2xl border border-zinc-100 dark:border-zinc-800">
                      {POCKET_COLORS.map(c => (
                        <button key={c.id} type="button" onClick={() => setPocketColor(c.id)} className={`w-8 h-8 rounded-full ${c.bg} ${c.border} border-2 transition-all ${pocketColor === c.id ? "scale-125 shadow-md border-zinc-400 dark:border-zinc-500" : "opacity-60 hover:opacity-100"}`} />
                      ))}
                    </div>
                  </motion.div>
                )}

                <AnimatePresence mode="popLayout">
                  {metaType !== "POCKET" && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ opacity: { duration: 0.2 } }}
                      className="overflow-hidden"
                    >
                      <div className="space-y-1.5 pt-2">
                        <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">Monto a alcanzar</label>
                        <div className="relative">
                          <span className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 font-black text-zinc-400">$</span>
                          <input autoComplete="off" name="meta-target-no-autofill" type="number" step="0.01" value={metaTarget} onChange={e => setMetaTarget(e.target.value)} placeholder="0" className="w-full p-3.5 sm:p-4 pl-7 sm:pl-8 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm font-black outline-none text-zinc-900 dark:text-white focus:border-blue-500 transition-colors" />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <motion.div layout className="pt-2 sm:pt-4 space-y-2.5 sm:space-y-3 flex flex-col">
                  <button type="submit" disabled={isSaving || !metaTitle || (metaType !== "POCKET" && !metaTarget)} className={`w-full py-3.5 sm:py-4 rounded-2xl text-white font-black uppercase text-[10px] sm:text-xs tracking-widest shadow-md transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 ${metaType === "POCKET" ? "bg-blue-600" : metaType === "GOAL" ? "bg-green-600" : "bg-red-600"}`}>
                    Crear {metaType === "POCKET" ? "Bolsillo" : "Objetivo"}
                  </button>
                  <button type="button" onClick={() => setShowMetaModal(false)} className="w-full py-2.5 sm:py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-zinc-500 font-black text-[9px] sm:text-[10px] uppercase tracking-widest hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors">
                    Cancelar
                  </button>
                </motion.div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ============================================================== */}
      {/* 🤖 MODAL: IMPORTADOR DE NÓMINA SEGURO */}
      {/* ============================================================== */}
      <AnimatePresence mode="wait">
        {showImportModal && (
          <motion.div
            key="import-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[1000] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              key="import-modal-content"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-white dark:bg-zinc-950 w-full max-w-sm rounded-t-[2.5rem] sm:rounded-[2rem] p-5 sm:p-6 space-y-5 shadow-2xl border border-zinc-100 dark:border-zinc-800 pb-safe"
            >
              <div className="text-center space-y-1">
                <div className="w-10 h-10 sm:w-12 sm:h-12 bg-blue-100 dark:bg-blue-900/30 text-blue-500 rounded-full flex items-center justify-center text-xl sm:text-2xl mx-auto mb-2 sm:mb-3">📥</div>
                <h3 className="font-black text-lg sm:text-xl text-zinc-900 dark:text-white">Importar Nómina</h3>
                <p className="text-[9px] sm:text-[10px] text-zinc-500 font-bold uppercase tracking-widest px-2 sm:px-4">Convierte los turnos en saldo disponible.</p>
              </div>

              <div className="space-y-4 sm:space-y-5">
                <div className="space-y-1.5">
                  <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">Mes del turno</label>
                  <select value={importMonth} onChange={e => { setImportMonth(e.target.value); setPayrollPreview(null); }} className="w-full p-3.5 sm:p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] sm:text-xs font-black uppercase tracking-wider outline-none text-center text-zinc-900 dark:text-white appearance-none">
                    {MESES.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-zinc-400 pl-1">Quincena a liquidar</label>
                  <div className="flex gap-2">
                    <button onClick={() => { setImportQuincena(1); setPayrollPreview(null); }} className={`flex-1 py-3 sm:py-3.5 rounded-xl font-black uppercase text-[10px] sm:text-xs tracking-widest border transition-all ${importQuincena === 1 ? `${activeBg} text-white shadow-md border-transparent` : "bg-zinc-50 dark:bg-zinc-900 text-zinc-500 border-zinc-200 dark:border-zinc-800"}`}>Q1 (1-15)</button>
                    <button onClick={() => { setImportQuincena(2); setPayrollPreview(null); }} className={`flex-1 py-3 sm:py-3.5 rounded-xl font-black uppercase text-[10px] sm:text-xs tracking-widest border transition-all ${importQuincena === 2 ? `${activeBg} text-white shadow-md border-transparent` : "bg-zinc-50 dark:bg-zinc-900 text-zinc-500 border-zinc-200 dark:border-zinc-800"}`}>Q2 (16-31)</button>
                  </div>
                </div>

                <div className="pt-2 space-y-2.5 sm:space-y-3">
                  {payrollPreview === null ? (
                    <button onClick={previewPayroll} className={`w-full py-3.5 sm:py-4 rounded-2xl text-white font-black uppercase text-[10px] sm:text-xs tracking-widest shadow-md transition-all active:scale-95 ${activeBg}`}>Analizar Turnos</button>
                  ) : (
                    <div className="bg-blue-50 dark:bg-blue-900/20 p-3 sm:p-4 rounded-2xl text-center border border-blue-100 dark:border-blue-900/50">
                      <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-blue-500 mb-1">Total Neto A Recibir</p>
                      <p className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400">${payrollPreview.toLocaleString("es-CO")}</p>
                      <button onClick={importFromPayroll} disabled={isSaving || payrollPreview <= 0} className={`mt-3 w-full py-2.5 sm:py-3 rounded-xl text-white font-black uppercase text-[9px] sm:text-[10px] tracking-widest shadow-md disabled:opacity-50 ${activeBg}`}>
                        {isSaving ? "Sincronizando..." : `Ingresar a ${cashLabel}`}
                      </button>
                    </div>
                  )}
                  <button onClick={() => setShowImportModal(false)} className="w-full py-2.5 sm:py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-zinc-500 font-black text-[9px] sm:text-[10px] uppercase tracking-widest hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors">Cancelar</button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <BilleteraTutorial />

      <div className="w-full border-t border-zinc-200 dark:border-zinc-800 pt-8 mt-auto"><Footer /></div>
    </main>
  );
}