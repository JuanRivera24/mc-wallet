
"use client";

import { useEffect, useState } from "react";

import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
} from "recharts";

import { useTheme } from "@/context/ThemeContext";

// =========================
// 🔧 FORMATOS
// =========================
const formatMoneyAxis = (value: number) => {
  if (value >= 1000000)
    return `$${(value / 1000000).toFixed(1).replace(".0", "")}M`;

  if (value >= 1000) return `$${(value / 1000).toFixed(0)}k`;

  return `$${value}`;
};

const formatHoursAxis = (value: number) => `${Math.round(value)}h`;

// =========================
// 💾 CONFIGURACIÓN LOCAL
// =========================
const ANNUAL_CHART_STORAGE_KEY = "mcwallet_annual_chart_visibility";

// =========================
// 🔥 HAPTIC (premium touch)
// =========================
const triggerHaptic = () => {
  if (typeof window !== "undefined" && "vibrate" in navigator) {
    navigator.vibrate(10);
  }
};

// =========================
// 💬 TOOLTIPS
// =========================
const CustomTooltipAnnual = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl px-4 py-3 shadow-2xl">
      <p className="text-[10px] font-black uppercase text-gray-400 dark:text-gray-500 mb-2">
        {label}
      </p>

      {payload.map((item: any, i: number) => {
        const isHours =
          item.dataKey === "hoursValue" || item.name === "Horas";

        return (
          <p
            key={i}
            className="text-sm text-gray-700 dark:text-gray-200 font-bold"
          >
            {item.name}:{" "}
            <span
              className="font-black"
              style={{ color: isHours ? "#f59e0b" : "#3b82f6" }}
            >
              {isHours
                ? `${Number(item.value).toFixed(1)} h`
                : `$${Math.round(item.value).toLocaleString("es-CO")}`}
            </span>
          </p>
        );
      })}
    </div>
  );
};

const CustomTooltipMoney = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl px-4 py-3 shadow-2xl">
      <p className="text-[10px] font-black uppercase text-gray-400 dark:text-gray-500 mb-2">
        {label}
      </p>

      {payload.map((item: any, i: number) => (
        <p
          key={i}
          className="text-sm text-gray-700 dark:text-gray-200 font-bold"
        >
          {item.name}:{" "}
          <span className="font-black" style={{ color: item.color }}>
            ${Math.round(item.value).toLocaleString()}
          </span>
        </p>
      ))}
    </div>
  );
};

const CustomTooltipHours = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;

  return (
    <div className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl px-4 py-3 shadow-2xl">
      <p className="text-[10px] font-black uppercase text-gray-400 dark:text-gray-500 mb-2">
        {label}
      </p>

      {payload.map((item: any, i: number) => (
        <p
          key={i}
          className="text-sm text-gray-700 dark:text-gray-200 font-bold"
        >
          {item.name}:{" "}
          <span className="font-black" style={{ color: item.color }}>
            {Number(item.value).toFixed(1)} h
          </span>
        </p>
      ))}
    </div>
  );
};

// =========================
// 📊 ANUAL (DINERO + HORAS)
// =========================
export function AnnualChart({ data }: { data: any[] }) {
  const { isDarkMode } = useTheme();

  // =========================
  // 👁️ VISIBILIDAD DE SERIES
  // =========================
  const [showNet, setShowNet] = useState(true);
  const [showHours, setShowHours] = useState(true);

  const [preferencesLoaded, setPreferencesLoaded] = useState(false);

  // =========================
  // 📥 CARGAR PREFERENCIAS
  // =========================
  useEffect(() => {
    try {
      const savedPreferences = localStorage.getItem(
        ANNUAL_CHART_STORAGE_KEY
      );

      if (savedPreferences) {
        const parsed = JSON.parse(savedPreferences);

        if (typeof parsed.showNet === "boolean") {
          setShowNet(parsed.showNet);
        }

        if (typeof parsed.showHours === "boolean") {
          setShowHours(parsed.showHours);
        }
      }
    } catch (error) {
      console.error(
        "Error al cargar las preferencias del gráfico anual:",
        error
      );
    } finally {
      setPreferencesLoaded(true);
    }
  }, []);

  // =========================
  // 💾 GUARDAR PREFERENCIAS
  // =========================
  useEffect(() => {
    if (!preferencesLoaded) return;

    try {
      localStorage.setItem(
        ANNUAL_CHART_STORAGE_KEY,
        JSON.stringify({
          showNet,
          showHours,
        })
      );
    } catch (error) {
      console.error(
        "Error al guardar las preferencias del gráfico anual:",
        error
      );
    }
  }, [showNet, showHours, preferencesLoaded]);

  // =========================
  // 📊 NORMALIZAR DATOS
  // =========================
  const normalizedData = (data || []).map((item) => ({
    ...item,
    netValue: Number(item.net ?? 0),
    hoursValue: Number(
      item.hours ?? item.totalHours ?? item.workedHours ?? 0
    ),
  }));

  return (
    <div
      className="bg-white dark:bg-gray-900 p-6 md:p-8 rounded-[2.5rem] shadow-sm border border-gray-50 dark:border-gray-800 transition-colors focus:outline-none active:outline-none"
      style={{ WebkitTapHighlightColor: "transparent", outline: "none" }}
    >
      <div className="flex flex-col items-center justify-center gap-2 mb-6">
        <p className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase tracking-[0.2em] text-center">
          Resumen Anual
        </p>

        {/* =========================
            🎛️ CONTROLES INTERACTIVOS
           ========================= */}
        <div className="flex flex-wrap items-center justify-center gap-4 text-[10px] font-black uppercase tracking-wider">

          {/* BOTÓN TOTAL NETO */}
          <button
            type="button"
            onClick={() => setShowNet((previous) => !previous)}
            aria-pressed={showNet}
            title={
              showNet
                ? "Ocultar Total Neto"
                : "Mostrar Total Neto"
            }
            className={`
              flex items-center gap-1.5
              transition-all duration-200
              cursor-pointer select-none
              rounded-lg px-1.5 py-1
              focus-visible:outline-none
              focus-visible:ring-2
              focus-visible:ring-blue-500
              ${
                showNet
                  ? "text-blue-600 dark:text-blue-400 opacity-100"
                  : "text-gray-400 dark:text-gray-600 opacity-60"
              }
            `}
          >
            <span
              className={`
                w-2.5 h-2.5 rounded-sm inline-block
                transition-all duration-200
                ${
                  showNet
                    ? "bg-blue-500 scale-100"
                    : "bg-gray-400 dark:bg-gray-600 scale-90"
                }
              `}
            />

            <span>Total Neto</span>
          </button>

          {/* BOTÓN HORAS TRABAJADAS */}
          <button
            type="button"
            onClick={() => setShowHours((previous) => !previous)}
            aria-pressed={showHours}
            title={
              showHours
                ? "Ocultar Horas Trabajadas"
                : "Mostrar Horas Trabajadas"
            }
            className={`
              flex items-center gap-1.5
              transition-all duration-200
              cursor-pointer select-none
              rounded-lg px-1.5 py-1
              focus-visible:outline-none
              focus-visible:ring-2
              focus-visible:ring-amber-500
              ${
                showHours
                  ? "text-amber-500/80 opacity-100"
                  : "text-gray-400 dark:text-gray-600 opacity-60"
              }
            `}
          >
            <span
              className={`
                w-2 h-2 rounded-full inline-block
                transition-all duration-200
                ${
                  showHours
                    ? "bg-amber-500/80 scale-100"
                    : "bg-gray-400 dark:bg-gray-600 scale-90"
                }
              `}
            />

            <span>Horas Trabajadas</span>
          </button>
        </div>
      </div>

      {/* =========================
          📈 GRÁFICO ANUAL
         ========================= */}
      <ResponsiveContainer
        width="100%"
        height={260}
        className="focus:outline-none active:outline-none"
      >
        <ComposedChart
          data={normalizedData}
          margin={{ top: 10, right: 0, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id="barMoney" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={isDarkMode ? "#3b82f6" : "#2563eb"}
                stopOpacity={0.9}
              />

              <stop
                offset="100%"
                stopColor={isDarkMode ? "#3b82f6" : "#2563eb"}
                stopOpacity={0.2}
              />
            </linearGradient>
          </defs>

          {/* GRID: UNA LÍNEA POR DIVISIÓN DEL EJE */}
          <CartesianGrid
            yAxisId="money"
            strokeDasharray="3 3"
            vertical={false}
            stroke={isDarkMode ? "#374151" : "#d1d5db"}
            strokeOpacity={0.45}
          />

          <XAxis
            dataKey="month"
            stroke={isDarkMode ? "#6b7280" : "#9ca3af"}
            tick={{ fontSize: 10, fontWeight: 800 }}
            axisLine={false}
            tickLine={false}
          />

          {/* EJE IZQUIERDO: DINERO */}
          <YAxis
            yAxisId="money"
            orientation="left"
            stroke={isDarkMode ? "#6b7280" : "#9ca3af"}
            tickFormatter={formatMoneyAxis}
            tick={{ fontSize: 10, fontWeight: 800 }}
            axisLine={false}
            tickLine={false}
            width={45}
          />

          {/* EJE DERECHO: HORAS */}
          <YAxis
            yAxisId="hours"
            orientation="right"
            stroke="rgba(245, 158, 11, 0.5)"
            tickFormatter={formatHoursAxis}
            tick={{
              fontSize: 10,
              fontWeight: 800,
              fill: "rgba(245, 158, 11, 0.75)",
            }}
            axisLine={false}
            tickLine={false}
            width={38}
          />

          <Tooltip
            content={<CustomTooltipAnnual />}
            cursor={{ fill: isDarkMode ? "#1f2937" : "#f9fafb" }}
            wrapperStyle={{ outline: "none" }}
          />

          {/* =========================
              💰 BARRAS TOTAL NETO
             ========================= */}
          {showNet && (
            <Bar
              yAxisId="money"
              dataKey="netValue"
              name="Total Neto"
              fill="url(#barMoney)"
              radius={[8, 8, 0, 0]}
              animationDuration={1000}
              onClick={triggerHaptic}
            />
          )}

          {/* =========================
              ⏱️ LÍNEA HORAS TRABAJADAS
             ========================= */}
          {showHours && (
            <Line
              yAxisId="hours"
              type="monotone"
              dataKey="hoursValue"
              name="Horas"
              stroke="#f59e0b"
              strokeOpacity={0.5}
              strokeWidth={2}
              dot={{
                r: 3.5,
                fill: "#f59e0b",
                fillOpacity: 0.7,
                stroke: isDarkMode ? "#111827" : "#ffffff",
                strokeOpacity: 0.5,
                strokeWidth: 1.5,
              }}
              activeDot={{
                r: 6,
                fill: "#f59e0b",
                fillOpacity: 0.6,
                strokeWidth: 0,
              }}
              animationDuration={1000}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// =========================
// 📊 QUINCENAS
// =========================
export function QuincenaCharts({ data }: { data: any }) {
  const { isDarkMode } = useTheme();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">

      {/* 💰 DINERO */}
      <div
        className="bg-white dark:bg-gray-900 p-6 md:p-8 rounded-[2.5rem] shadow-sm border border-gray-50 dark:border-gray-800 transition-colors focus:outline-none active:outline-none"
        style={{ WebkitTapHighlightColor: "transparent", outline: "none" }}
      >
        <p className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase mb-6 tracking-[0.2em] text-center">
          Ingresos Q1 vs Q2
        </p>

        <ResponsiveContainer
          width="100%"
          height={240}
          className="focus:outline-none active:outline-none"
        >
          <BarChart
            data={data.moneyData}
            barSize={60}
            margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id="qMoney" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity={0.9} />
                <stop offset="100%" stopColor="#10b981" stopOpacity={0.2} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke={isDarkMode ? "#1f2937" : "#f3f4f6"}
            />

            <XAxis
              dataKey="name"
              stroke={isDarkMode ? "#6b7280" : "#9ca3af"}
              tick={{ fontSize: 12, fontWeight: 900 }}
              axisLine={false}
              tickLine={false}
            />

            <YAxis
              stroke={isDarkMode ? "#6b7280" : "#9ca3af"}
              tickFormatter={formatMoneyAxis}
              tick={{ fontSize: 10, fontWeight: 800 }}
              axisLine={false}
              tickLine={false}
              width={45}
            />

            <Tooltip
              content={<CustomTooltipMoney />}
              cursor={{ fill: isDarkMode ? "#1f2937" : "#f9fafb" }}
              wrapperStyle={{ outline: "none" }}
            />

            <Bar
              dataKey="value"
              name="Ingresos"
              fill="url(#qMoney)"
              radius={[12, 12, 0, 0]}
              animationDuration={1000}
              onClick={triggerHaptic}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* ⏱️ HORAS */}
      <div
        className="bg-white dark:bg-gray-900 p-6 md:p-8 rounded-[2.5rem] shadow-sm border border-gray-50 dark:border-gray-800 transition-colors focus:outline-none active:outline-none"
        style={{ WebkitTapHighlightColor: "transparent", outline: "none" }}
      >
        <p className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase mb-6 tracking-[0.2em] text-center">
          Tendencia Horas Q1 vs Q2
        </p>

        <ResponsiveContainer
          width="100%"
          height={240}
          className="focus:outline-none active:outline-none"
        >
          <AreaChart
            data={data.hoursData}
            margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
          >
            <defs>
              <linearGradient id="hoursGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.6} />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity={0} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke={isDarkMode ? "#1f2937" : "#f3f4f6"}
            />

            <XAxis
              dataKey="name"
              stroke={isDarkMode ? "#6b7280" : "#9ca3af"}
              tick={{ fontSize: 12, fontWeight: 900 }}
              axisLine={false}
              tickLine={false}
            />

            <YAxis
              stroke={isDarkMode ? "#6b7280" : "#9ca3af"}
              tick={{ fontSize: 10, fontWeight: 800 }}
              axisLine={false}
              tickLine={false}
            />

            <Tooltip
              content={<CustomTooltipHours />}
              wrapperStyle={{ outline: "none" }}
            />

            <Area
              type="monotone"
              dataKey="value"
              name="Horas"
              stroke="#f59e0b"
              fill="url(#hoursGrad)"
              strokeWidth={4}
              activeDot={{ r: 8, strokeWidth: 0, fill: "#f59e0b" }}
              animationDuration={1000}
              onClick={triggerHaptic}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
