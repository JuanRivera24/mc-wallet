"use client";

import { useState, useEffect, useRef } from "react";
import { calculateShift } from "@/lib/calculator";
import { useTheme } from "@/context/ThemeContext";
import { useUser } from "@clerk/nextjs";
import { db } from "@/lib/firebase";
import { doc, serverTimestamp, getDoc, writeBatch } from "firebase/firestore";
import { useHaptics } from "@/hooks/useHaptics";

type CalcFragment = {
  netPay: number;
  salaryBase: number;
  transportAux: number;
  deductions: number;
  date: string;
  [key: string]: any;
};

type ShiftResult = {
  netPay: number;
  salaryBase: number;
  transportAux: number;
  deductions: number;
  raw: CalcFragment[];
};

const getTodayLocal = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().split("T")[0];
};

const getShiftDurationMinutes = (start: string, end: string) => {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 1440;
  return diff;
};

export default function ShiftCalculator() {
  const theme = useTheme?.();
  const role = theme?.role ?? "CREW";
  const colors = theme?.colors ?? { primary: "text-blue-600", secondary: "bg-blue-600" };

  const { user } = useUser();
  const menuRef = useRef<HTMLDivElement>(null);
  const { hapticLight, hapticSuccess, hapticError, hapticWarning } = useHaptics();

  const [mounted, setMounted] = useState(false);
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("13:00");
  const [endTime, setEndTime] = useState("20:00");

  const [hasBreak, setHasBreak] = useState(true);
  const [isManualBreak, setIsManualBreak] = useState(false);
  const [breakStart, setBreakStart] = useState("16:15");
  const [breakEnd, setBreakEnd] = useState("16:45");
  const [breakTouched, setBreakTouched] = useState(false);
  const [breakError, setBreakError] = useState<string | null>(null);

  const [result, setResult] = useState<ShiftResult | null>(null);
  const [notification, setNotification] = useState<{ msg: string; type: "success" | "error" | "info" } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showOverwriteConfirm, setShowOverwriteConfirm] = useState(false);
  const [isCalculated, setIsCalculated] = useState(false);

  const mesesFull = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const isShortShift = getShiftDurationMinutes(startTime, endTime) < 330;

  useEffect(() => {
    setMounted(true);
    setDate(getTodayLocal());

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setIsMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isManualBreak) setBreakTouched(false);
  }, [startTime, endTime, isManualBreak]);

  useEffect(() => {
    setResult(null);
    setShowOverwriteConfirm(false);
  }, [date, startTime, endTime, hasBreak, isManualBreak, breakStart, breakEnd]);

  // Break automático al punto medio
  useEffect(() => {
    if (isManualBreak || breakTouched || !startTime || !endTime) return;
    const toMin = (t: string) => {
      const [h, m] = t.split(":").map(Number);
      return h * 60 + m;
    };
    const s = toMin(startTime);
    let e = toMin(endTime);
    if (e <= s) e += 1440;
    const mid = Math.floor((s + e) / 2);

    const format = (mins: number) => {
      const normalized = ((mins % 1440) + 1440) % 1440;
      const h = Math.floor(normalized / 60).toString().padStart(2, "0");
      const m = (normalized % 60).toString().padStart(2, "0");
      return `${h}:${m}`;
    };

    setBreakStart(format(mid - 15));
    setBreakEnd(format(mid + 15));
  }, [startTime, endTime, isManualBreak, breakTouched]);

  // Validación de break manual
  useEffect(() => {
    if (!hasBreak || !isManualBreak) {
      setBreakError(null);
      return;
    }
    const toMin = (t: string) => {
      const [h, m] = t.split(":").map(Number);
      return h * 60 + m;
    };
    const s = toMin(startTime);
    let e = toMin(endTime);
    if (e <= s) e += 1440;

    let bs = toMin(breakStart);
    let be = toMin(breakEnd);
    if (bs < s && e > 1440) bs += 1440;
    if (be < s && e > 1440) be += 1440;

    if (bs < s || be > e) setBreakError("Break fuera del turno");
    else if (be <= bs) setBreakError("Fin de break inválido");
    else setBreakError(null);
  }, [startTime, endTime, breakStart, breakEnd, hasBreak, isManualBreak]);

  const handleTimeChange = (newStart: string, newEnd: string) => {
    const prevMins = getShiftDurationMinutes(startTime, endTime);
    const nextMins = getShiftDurationMinutes(newStart, newEnd);

    setStartTime(newStart);
    setEndTime(newEnd);

    if (nextMins < 330) {
      setHasBreak(false);
      setIsManualBreak(false);
      setBreakTouched(false);
    } else if (prevMins < 330 && nextMins >= 330) {
      setHasBreak(true);
    }
  };

  const toggleHasBreak = () => {
    hapticLight();
    if (hasBreak) {
      setHasBreak(false);
      setIsManualBreak(false);
      setBreakTouched(false);
    } else {
      setHasBreak(true);
      if (isShortShift) {
        setIsManualBreak(true);
      }
    }
  };

  const toggleManualBreak = () => {
    hapticLight();
    if (isManualBreak && isShortShift) {
      setIsManualBreak(false);
      setHasBreak(false);
      setBreakTouched(false);
    } else {
      setIsManualBreak(!isManualBreak);
    }
  };

  const handleCopy = (isCut = false) => {
    const shiftData = {
      startTime,
      endTime,
      hasBreak,
      isManualBreak,
      breakStart,
      breakEnd,
      type: "SHIFT",
    };
    localStorage.setItem("mc_shift_clipboard", JSON.stringify(shiftData));
    if (!isCut) {
      hapticSuccess();
      setNotification({ msg: "Copiado 📋", type: "success" });
    }
    setIsMenuOpen(false);
  };

  const handleCut = () => {
    handleCopy(true);
    handleReset(true);
    hapticSuccess();
    setNotification({ msg: "Cortado ✂️", type: "success" });
  };

  const handlePaste = () => {
    const raw = localStorage.getItem("mc_shift_clipboard");
    if (!raw) {
      hapticError();
      return setNotification({ msg: "Nada que pegar", type: "error" });
    }
    try {
      const data = JSON.parse(raw);
      const pastedStart = data.startTime || data.start || "13:00";
      const pastedEnd = data.endTime || data.end || "20:00";
      const shortPasted = getShiftDurationMinutes(pastedStart, pastedEnd) < 330;
      const pastedHasBreak = data.hasBreak ?? !shortPasted;
      const pastedManual = shortPasted && pastedHasBreak ? true : (data.isManualBreak ?? false);

      setStartTime(pastedStart);
      setEndTime(pastedEnd);
      setHasBreak(pastedHasBreak);
      setIsManualBreak(pastedManual);
      setBreakStart(data.breakStart || "16:15");
      setBreakEnd(data.breakEnd || "16:45");
      setBreakTouched(Boolean(pastedManual));
      setIsCalculated(false);
      hapticSuccess();
      setNotification({ msg: "Pegado ⚡", type: "success" });
    } catch {
      hapticError();
      setNotification({ msg: "Error al pegar", type: "error" });
    }
    setIsMenuOpen(false);
  };

  const handleReset = (silent = false) => {
    if (!silent) hapticLight();
    setStartTime("13:00");
    setEndTime("20:00");
    setHasBreak(true);
    setIsManualBreak(false);
    setBreakTouched(false);
    setNotification(null);
    setResult(null);
    setIsCalculated(false);
    setIsMenuOpen(false);
  };

  const handleCalculate = () => {
    if (!date || !startTime || !endTime || breakError) {
      hapticError();
      return;
    }
    const manual = isManualBreak && hasBreak ? { start: breakStart, end: breakEnd } : undefined;
    const calcs = calculateShift(date, startTime, endTime, manual, role, hasBreak);
    if (!calcs) {
      hapticError();
      return setResult(null);
    }
    const fragments = Array.isArray(calcs) ? calcs : [calcs];
    setResult({
      netPay: fragments.reduce((a, b) => a + (b?.netPay || 0), 0),
      salaryBase: fragments.reduce((a, b) => a + (b?.salaryBase || 0), 0),
      transportAux: fragments.reduce((a, b) => a + (b?.transportAux || 0), 0),
      deductions: fragments.reduce((a, b) => a + (b?.deductions || 0), 0),
      raw: fragments,
    });
    setIsCalculated(true);
    setNotification(null);
    hapticLight();
  };

  const handleSave = async (forceOverwrite = false) => {
    if (!user || !result || !date || isSaving) {
      hapticError();
      return;
    }

    setIsSaving(true);
    const baseDocId = `${user.id}_${date}`;

    try {
      if (!forceOverwrite) {
        const docSnap = await getDoc(doc(db, "shifts", baseDocId));
        if (docSnap.exists()) {
          hapticWarning();
          setShowOverwriteConfirm(true);
          setIsSaving(false);
          return;
        }
      }

      setShowOverwriteConfirm(false);

      const batch = writeBatch(db);
      batch.delete(doc(db, "shifts", `${baseDocId}_split`));

      result.raw.forEach((calc, i) => {
        const idToSave = i === 0 ? baseDocId : `${baseDocId}_split`;
        const dateParts = calc.date.split("-");
        const shiftMonthVal = mesesFull[parseInt(dateParts[1], 10) - 1];

        const payload = {
          userId: user.id,
          type: "SHIFT",
          startTime,
          endTime,
          hasBreak,
          isManualBreak,
          breakStart: hasBreak ? breakStart : "",
          breakEnd: hasBreak ? breakEnd : "",
          ...calc,
          isOff: false,
          month: shiftMonthVal,
          year: parseInt(dateParts[0], 10),
          timestamp: serverTimestamp(),
        };

        batch.set(doc(db, "shifts", idToSave), payload);
      });

      await batch.commit();
      hapticSuccess();
      setNotification({ msg: "Guardado en la Nómina ✅", type: "success" });
    } catch {
      hapticError();
      setNotification({ msg: "Error al guardar", type: "error" });
    } finally {
      setIsSaving(false);
    }
  };

  const changeDateByDays = (days: number) => {
    hapticLight();
    const baseDate = date || getTodayLocal();
    const currentD = new Date(`${baseDate}T12:00:00`);
    if (Number.isNaN(currentD.getTime())) {
      setDate(getTodayLocal());
      return;
    }
    currentD.setDate(currentD.getDate() + days);
    setDate(currentD.toISOString().split("T")[0]);
    setShowOverwriteConfirm(false);
  };

  if (!mounted) return null;

  return (
    <div className="relative w-full max-w-lg bg-white dark:bg-gray-900 rounded-[2.5rem] shadow-[0_10px_0_#d1d5db,0_15px_20px_rgba(0,0,0,0.1)] dark:shadow-[0_10px_0_#374151,0_15px_20px_rgba(0,0,0,0.3)] border border-gray-200 dark:border-gray-800 overflow-hidden mx-auto transition-all duration-500 mb-3">
      {/* HEADER CON MENÚ ⋮ */}
      <div className={`${colors.secondary} p-6 text-white text-center relative`}>
        <h2 className="text-xl font-black uppercase italic tracking-tighter">Calculadora Rápida</h2>
        <p className="text-[10px] opacity-80 font-black tracking-widest uppercase">Rol: {role}</p>

        <div className="absolute top-6 right-6" ref={menuRef}>
          <button
            onClick={() => {
              hapticLight();
              setIsMenuOpen(!isMenuOpen);
            }}
            className="w-8 h-8 flex items-center justify-center bg-black/10 hover:bg-black/20 rounded-full transition-colors text-xl font-bold"
          >
            ⋮
          </button>
          {isMenuOpen && (
            <div className="absolute top-10 right-0 w-40 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 z-50 text-left animate-in fade-in zoom-in-95">
              <button onClick={() => handleCopy()} className="w-full px-4 py-2 text-xs font-black text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-2 italic"><span>📋</span> COPIAR</button>
              <button onClick={handleCut} className="w-full px-4 py-2 text-xs font-black text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-2 italic"><span>✂️</span> CORTAR</button>
              <button onClick={handlePaste} className="w-full px-4 py-2 text-xs font-black text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center gap-2 italic"><span>⚡</span> PEGAR</button>
              <div className="h-px bg-gray-100 dark:bg-gray-700 my-1" />
              <button onClick={() => handleReset()} className="w-full px-4 py-2 text-xs font-black text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2 italic"><span>♻️</span> RESETEAR</button>
            </div>
          )}
        </div>
      </div>

      <div className="p-6 sm:p-8 space-y-5">
        <div className="space-y-4">
          {/* FECHA CON NAVEGACIÓN */}
          <div>
            <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-2 italic">Fecha del Turno</label>
            <div className="flex items-center gap-2 mt-1">
              <button onClick={() => changeDateByDays(-1)} className="p-4 bg-gray-50 dark:bg-gray-800 rounded-2xl text-gray-400 hover:text-black dark:hover:text-white transition-colors font-black">‹</button>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="flex-1 p-4 bg-gray-50 dark:bg-gray-800 rounded-2xl border-none font-bold text-gray-700 dark:text-white outline-none text-center"
              />
              <button onClick={() => changeDateByDays(1)} className="p-4 bg-gray-50 dark:bg-gray-800 rounded-2xl text-gray-400 hover:text-black dark:hover:text-white transition-colors font-black">›</button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-2 italic">Entrada</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => handleTimeChange(e.target.value, endTime)}
                className="w-full mt-1 p-4 bg-gray-50 dark:bg-gray-800 rounded-2xl border-none font-bold text-gray-700 dark:text-white outline-none text-center"
              />
            </div>
            <div>
              <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-2 italic">Salida</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => handleTimeChange(startTime, e.target.value)}
                className="w-full mt-1 p-4 bg-gray-50 dark:bg-gray-800 rounded-2xl border-none font-bold text-gray-700 dark:text-white outline-none text-center"
              />
            </div>
          </div>

          {/* BREAKS */}
          <div className="space-y-3">
            <div className={`p-4 rounded-2xl border-2 transition-colors ${hasBreak ? "border-blue-100 dark:border-blue-900/30 bg-blue-50/20 dark:bg-blue-900/5" : "border-gray-100 dark:border-gray-800"}`}>
              <div className="flex items-center justify-between">
                <div>
                  <span className={`text-[10px] font-black uppercase tracking-widest block ${hasBreak ? "text-gray-700 dark:text-gray-300" : "text-gray-400"}`}>
                    ¿Turno con Break?
                  </span>
                  {isShortShift && !hasBreak && (
                    <span className="text-[9px] font-bold text-gray-400 block mt-0.5">
                      Apagado automáticamente (&lt; 5h 30m)
                    </span>
                  )}
                </div>
                <button
                  onClick={toggleHasBreak}
                  className={`w-12 h-6 rounded-full relative transition-all shrink-0 ${hasBreak ? colors.secondary : "bg-gray-200 dark:bg-gray-700"}`}
                >
                  <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${hasBreak ? "left-7" : "left-1"}`} />
                </button>
              </div>
            </div>

            {hasBreak && (
              <div className="p-4 rounded-2xl border-2 border-dashed border-gray-100 dark:border-gray-800 animate-in fade-in">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest italic">¿Break Manual?</span>
                  <div className="flex items-center gap-2">
                    {breakTouched && !isShortShift && (
                      <button
                        onClick={() => {
                          hapticLight();
                          setBreakTouched(false);
                        }}
                        className="text-[8px] font-bold text-blue-500 hover:underline uppercase"
                      >
                        Auto-reset
                      </button>
                    )}
                    <button
                      onClick={toggleManualBreak}
                      className={`w-12 h-6 rounded-full relative transition-all ${isManualBreak ? colors.secondary : "bg-gray-200 dark:bg-gray-700"}`}
                    >
                      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow-sm ${isManualBreak ? "left-7" : "left-1"}`} />
                    </button>
                  </div>
                </div>
                {isManualBreak && (
                  <div className="grid grid-cols-2 gap-4 animate-in slide-in-from-top-2">
                    <input
                      type="time"
                      value={breakStart}
                      onChange={(e) => {
                        setBreakTouched(true);
                        setBreakStart(e.target.value);
                      }}
                      className={`p-2 bg-white dark:bg-gray-800 dark:text-white rounded-lg font-bold border text-center transition-all ${breakError ? "border-red-400" : "border-gray-100 dark:border-gray-700"}`}
                    />
                    <input
                      type="time"
                      value={breakEnd}
                      onChange={(e) => {
                        setBreakTouched(true);
                        setBreakEnd(e.target.value);
                      }}
                      className={`p-2 bg-white dark:bg-gray-800 dark:text-white rounded-lg font-bold border text-center transition-all ${breakError ? "border-red-400" : "border-gray-100 dark:border-gray-700"}`}
                    />
                  </div>
                )}
                {isShortShift && isManualBreak && !breakError && (
                  <p className="text-[9px] font-bold text-blue-500 mt-2">
                    Turno menor a 5h 30m: se descontará el break manual indicado.
                  </p>
                )}
                {breakError && <p className="text-[10px] font-bold text-red-500 mt-2 italic">{breakError}</p>}
              </div>
            )}
          </div>
        </div>

        <button
          onClick={handleCalculate}
          disabled={!!breakError || !date}
          className={`w-full py-4 rounded-2xl font-black text-lg shadow-lg transition-all text-white ${breakError || !date ? "bg-gray-400 cursor-not-allowed grayscale" : `${colors.secondary} hover:brightness-110 active:scale-95 shadow-blue-500/20`}`}
        >
          {breakError ? "CORRIGE EL BREAK ⚠️" : isCalculated && !result ? "CALCULAR 🔁" : "CALCULAR 💰"}
        </button>

        {result && !breakError && (
          <div className="mt-6 pt-6 border-t-2 border-gray-50 dark:border-gray-800 animate-in zoom-in-95">
            <div className="text-center mb-6">
              <span className="text-gray-400 dark:text-gray-500 font-bold uppercase text-[10px] tracking-[0.2em] italic">Neto Estimado</span>
              <p className={`text-4xl font-black tracking-tighter ${colors.primary}`}>
                <span className="text-2xl mr-1 opacity-70">$</span>
                {(result.netPay ?? 0).toLocaleString("es-CO")}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center mb-6">
              <div className="bg-blue-50 dark:bg-blue-900/20 p-2 rounded-xl border border-blue-100/50 dark:border-blue-800/30">
                <p className="text-[9px] font-black text-blue-400 uppercase">Base</p>
                <p className="font-bold text-xs text-gray-800 dark:text-gray-300">${(result.salaryBase ?? 0).toLocaleString("es-CO")}</p>
              </div>
              <div className="bg-green-50 dark:bg-green-900/20 p-2 rounded-xl border border-green-100/50 dark:border-green-800/30">
                <p className="text-[9px] font-black text-green-400 uppercase">Auxilio</p>
                <p className="font-bold text-xs text-gray-800 dark:text-gray-300">+${(result.transportAux ?? 0).toLocaleString("es-CO")}</p>
              </div>
              <div className="bg-red-50 dark:bg-red-900/20 p-2 rounded-xl border border-red-100/50 dark:border-red-800/30">
                <p className="text-[9px] font-black text-red-400 uppercase">Deduc</p>
                <p className="font-bold text-xs text-gray-800 dark:text-gray-300">-${(result.deductions ?? 0).toLocaleString("es-CO")}</p>
              </div>
            </div>

            {user && (
              <div className="space-y-4">
                {showOverwriteConfirm ? (
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-2xl border-2 border-yellow-200 dark:border-yellow-800 animate-in slide-in-from-top-2">
                    <p className="text-[10px] font-black text-yellow-700 dark:text-yellow-400 uppercase tracking-widest text-center mb-3">⚠️ Ya existe un turno en esta fecha</p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => {
                          hapticLight();
                          setShowOverwriteConfirm(false);
                        }}
                        className="flex-1 py-3 bg-gray-100 dark:bg-gray-800 text-gray-500 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-gray-200 transition-all"
                      >
                        Cancelar
                      </button>
                      <button onClick={() => handleSave(true)} className="flex-1 py-3 bg-yellow-500 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-yellow-600 shadow-lg transition-all">
                        Reemplazar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => handleSave()}
                    disabled={isSaving}
                    className={`w-full py-4 rounded-2xl font-black text-[10px] uppercase tracking-widest text-white shadow-xl transition-all ${isSaving ? "bg-gray-400 cursor-not-allowed animate-pulse" : "bg-green-500 hover:bg-green-600 active:scale-95 shadow-green-500/20"}`}
                  >
                    {isSaving ? "Guardando..." : "💾 GUARDAR EN MI NÓMINA"}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {notification && (
          <p className={`text-center text-[10px] font-black uppercase tracking-widest animate-pulse ${notification.type === "error" ? "text-red-500" : "text-green-500"}`}>
            {notification.msg}
          </p>
        )}
      </div>
    </div>
  );
}