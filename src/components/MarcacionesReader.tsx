"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useHaptics } from "@/hooks/useHaptics";
import { useTheme } from "@/context/ThemeContext";
import { useUser } from "@clerk/nextjs";
import { db } from "@/lib/firebase";
import { collection, query, where, getDocs, setDoc, doc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { calculateShift } from "@/lib/calculator";
import * as XLSX from "xlsx";

const mesesFull = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

type AuditMode = 'COMPLETA' | 'PARCIAL';
type InputMode = 'FILE' | 'TEXT';
type MismatchSeverity = 'LEVE' | 'MODERADO' | 'GRAVE';

type DiffResult = {
  date: string;
  status: 'MATCH' | 'MISMATCH' | 'MISSING_IN_FILE' | 'MISSING_IN_APP' | 'INCOMPLETE';
  severity?: MismatchSeverity;
  savedShift?: any;
  inputShift?: any;
  differences?: string[];
  anomalies?: string[];
  canSync?: boolean;
};

export default function MarcacionesReader() {
  const theme = useTheme?.();
  const role = theme?.role ?? "CREW";
  const themeColor = theme?.themeColor ?? "blue";
  const { hapticLight, hapticSuccess, hapticWarning, hapticError } = useHaptics();
  const { user } = useUser();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Configuración
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedQuincena, setSelectedQuincena] = useState<1 | 2>(new Date().getDate() <= 15 ? 1 : 2);
  const [auditMode, setAuditMode] = useState<AuditMode>('COMPLETA');
  
  // Input Data
  const [inputMode, setInputMode] = useState<InputMode>('FILE');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileObj, setFileObj] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  
  // Búsqueda Inteligente & Recordar Empleado
  const [searchQuery, setSearchQuery] = useState("");
  const [rememberEmployee, setRememberEmployee] = useState(false);
  const [candidates, setCandidates] = useState<{id: string, name: string}[]>([]);

  // Motor de Auditoría
  const [isProcessing, setIsProcessing] = useState(false);
  const [auditResults, setAuditResults] = useState<DiffResult[]>([]);
  const [selectedResultDates, setSelectedResultDates] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [employeeName, setEmployeeName] = useState("");

  const activeBg = themeColor === "blue" ? "bg-blue-600 hover:bg-blue-700" : "bg-red-600 hover:bg-red-700";
  const glowShadow = themeColor === "blue" 
    ? "border-blue-500/40 shadow-[0_0_20px_rgba(59,130,246,0.18)] dark:shadow-[0_0_25px_rgba(59,130,246,0.12)]" 
    : "border-red-500/40 shadow-[0_0_20px_rgba(239,68,68,0.18)] dark:shadow-[0_0_25px_rgba(239,68,68,0.12)]";

  // Cargar preferencia guardada de empleado
  useEffect(() => {
    const saved = localStorage.getItem("mc_audit_saved_employee");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.searchQuery) setSearchQuery(parsed.searchQuery);
        setRememberEmployee(true);
      } catch (e) {
        console.error(e);
      }
    }
  }, []);

  // --- PARSERS Y UTILIDADES DE TIEMPO ---
  const addMinutesToTime = (timeStr: string, minsToAdd: number): string => {
    const [h, m] = timeStr.split(":").map(Number);
    let total = (h * 60 + m + minsToAdd) % 1440;
    if (total < 0) total += 1440;
    const nh = Math.floor(total / 60).toString().padStart(2, "0");
    const nm = (total % 60).toString().padStart(2, "0");
    return `${nh}:${nm}`;
  };

  const parseDate = (d: any): string | null => {
    if (!d) return null;
    if (typeof d === 'number') {
      const date = new Date(Math.round((d - 25569) * 86400 * 1000));
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    }
    let str = String(d).trim();
    if (str.includes(" ")) str = str.split(" ")[0]; 
    if (str.includes("-")) {
      const parts = str.split("-");
      if (parts[2]?.length === 4) return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      return str; 
    }
    if (str.includes("/")) {
      const parts = str.split("/"); 
      if (parts[2] && parts[2].length >= 2) {
        const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
        return `${y}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
    return str;
  };

  const parseTime = (t: any): string | null => {
    if (t === undefined || t === null || t === "") return null;
    if (typeof t === 'number') {
      if (t < 0 || t >= 1) return null;
      const totalMins = Math.round(t * 24 * 60);
      const h = Math.floor(totalMins / 60).toString().padStart(2, '0');
      const m = (totalMins % 60).toString().padStart(2, '0');
      return `${h}:${m}`;
    }
    const str = String(t).trim();
    const match = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match) return null;
    const hNum = parseInt(match[1], 10);
    const mNum = parseInt(match[2], 10);
    if (hNum > 23 || mNum > 59) return null;
    return `${String(hNum).padStart(2, '0')}:${String(mNum).padStart(2, '0')}`;
  };

  // --- ANALIZADOR DE INTEGRIDAD SEGÚN REGLAS DEL EXCEL ---
  const inspectShiftHealth = (input: any, saved?: any) => {
    const missingParts: string[] = [];
    const anomalies: string[] = [];

    if (!input.startTime) missingParts.push("entrada de turno");
    if (!input.endTime) missingParts.push("salida de turno");

    const isIncomplete = missingParts.length > 0;

    let resolvedBreakStart: string = input.breakStart || "";
    let resolvedBreakEnd: string = input.breakEnd || "";
    let resolvedHasBreak = false;
    let isPartialBreak = false;
    let isNoBreakInExcel = false;

    // Regla de breaks del Excel:
    // - Si viene 1 sola marca -> completa la otra a 30 mins
    // - Si faltan ambas -> se guarda sin break y se reporta novedad
    // - Si vienen ambas -> se respeta exactamente lo que dice el Excel
    if (input.breakStart && !input.breakEnd) {
      isPartialBreak = true;
      resolvedBreakStart = input.breakStart;
      resolvedBreakEnd = addMinutesToTime(input.breakStart, 30);
      resolvedHasBreak = true;
      anomalies.push(`Faltó marcar regreso de break (${input.breakStart}). Se completó a 30 min (${resolvedBreakStart} - ${resolvedBreakEnd}) para guardar, pero reporta la novedad.`);
    } else if (!input.breakStart && input.breakEnd) {
      isPartialBreak = true;
      resolvedBreakStart = addMinutesToTime(input.breakEnd, -30);
      resolvedBreakEnd = input.breakEnd;
      resolvedHasBreak = true;
      anomalies.push(`Faltó marcar salida a break (${input.breakEnd}). Se completó a 30 min (${resolvedBreakStart} - ${resolvedBreakEnd}) para guardar, pero reporta la novedad.`);
    } else if (input.breakStart && input.breakEnd) {
      resolvedHasBreak = true;
    } else {
      isNoBreakInExcel = true;
      resolvedHasBreak = false;
    }

    if (!isIncomplete) {
      const [sh, sm] = input.startTime.split(":").map(Number);
      const [eh, em] = input.endTime.split(":").map(Number);
      const sMins = sh * 60 + sm;
      let eMins = eh * 60 + em;
      if (eMins <= sMins) eMins += 1440;

      const totalShiftMins = eMins - sMins;
      let breakMins = 0;

      // Si faltan ambas marcas de break en el Excel, pero el turno es de 5h30m+ o en la app tenía break -> dar novedad
      if (isNoBreakInExcel && (totalShiftMins >= 330 || Boolean(saved?.hasBreak))) {
        const tH = Math.floor(totalShiftMins / 60);
        const tM = totalShiftMins % 60;
        anomalies.push(`Turno sin break en el reporte (${tH}h ${tM}m). Se guardará sin break como indica el Excel; revisa si fue turno corrido o si faltó marcarlo.`);
      }

      if (resolvedHasBreak && resolvedBreakStart && resolvedBreakEnd) {
        const [bsh, bsm] = resolvedBreakStart.split(":").map(Number);
        const [beh, bem] = resolvedBreakEnd.split(":").map(Number);
        const bsMins = bsh * 60 + bsm;
        let beMins = beh * 60 + bem;
        if (beMins <= bsMins) beMins += 1440;
        breakMins = beMins - bsMins;

        if (breakMins >= totalShiftMins) {
          resolvedBreakEnd = addMinutesToTime(resolvedBreakStart, 30);
          breakMins = 30;
          anomalies.push(`Break invertido en reporte. Se ajustó a 30 min (${resolvedBreakStart} - ${resolvedBreakEnd}) para poder calcular, pero pide corrección.`);
        } else if (breakMins > 90) {
          const bH = Math.floor(breakMins / 60);
          const bM = breakMins % 60;
          anomalies.push(`Break excesivo (${bH}h ${bM}m). Se guardará así como dice el Excel, pero pide corrección.`);
        }
      }

      const netWorkedMins = totalShiftMins - breakMins;

      if (netWorkedMins <= 120) {
        const wH = Math.floor(Math.max(0, netWorkedMins) / 60);
        const wM = Math.max(0, netWorkedMins) % 60;
        anomalies.push(`Tiempo trabajado muy bajo (${wH}h ${wM}m). Se guardará así como dice el Excel, pero pide corrección.`);
      } else if (totalShiftMins > 840) {
        const tH = Math.floor(totalShiftMins / 60);
        const tM = totalShiftMins % 60;
        anomalies.push(`Turno inusualmente largo (${tH}h ${tM}m). Verifica si faltó una salida.`);
      }
    }

    return {
      isIncomplete,
      missingParts,
      anomalies,
      isPartialBreak,
      isNoBreakInExcel,
      resolvedHasBreak,
      resolvedBreakStart,
      resolvedBreakEnd,
    };
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    hapticLight();
    setCandidates([]);
    if (e.target.files?.[0]) {
      setFileName(e.target.files[0].name);
      setFileObj(e.target.files[0]);
    }
  };

  // --- MOTOR DE AUDITORÍA (DIFF) ---
  const processAudit = async (forcedTarget?: {id: string, name: string}) => {
    if (!user) return;
    if (inputMode === 'FILE' && !fileObj) return alert("Sube un archivo primero.");
    if (inputMode === 'TEXT' && !pastedText) return alert("Pega el texto de tus marcaciones.");

    hapticLight();
    setIsProcessing(true);
    setStatusMsg("Mapeando el archivo...");
    setEmployeeName("");

    try {
      let rawRows: any[][] = [];

      // 1. Extraer Datos Crudos
      if (inputMode === 'FILE') {
        const buffer = await fileObj!.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });
      } else {
        const lines = pastedText.trim().split('\n');
        rawRows = lines.map(line => line.split('\t').map(c => c.trim()));
      }

      // 2. Escaneo de Candidatos
      const uniqueEmployees = new Map<string, {id: string, name: string}>();

      for (const row of rawRows) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const dateIdx = row.findIndex(cell => {
          const str = String(cell).trim();
          return /^\d{4}-\d{2}-\d{2}$/.test(str) || /^\d{2}\/\d{2}\/\d{4}$/.test(str) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(str);
        });

        if (dateIdx === -1) continue;

        const cId = dateIdx >= 3 ? String(row[dateIdx - 3]).trim() : "";
        const cApellido = dateIdx >= 2 ? String(row[dateIdx - 2]).trim() : "";
        const cNombre = dateIdx >= 1 ? String(row[dateIdx - 1]).trim() : "";
        const fullName = `${cNombre} ${cApellido}`.trim();

        if (fullName) {
          const key = `${cId}-${fullName}`;
          if (!uniqueEmployees.has(key)) uniqueEmployees.set(key, { id: cId, name: fullName });
        }
      }

      let target = forcedTarget;

      if (!target) {
        let matches = Array.from(uniqueEmployees.values());
        
        if (searchQuery) {
          const q = searchQuery.toLowerCase();
          matches = matches.filter(e => e.id.includes(q) || e.name.toLowerCase().includes(q));
        }

        if (matches.length === 0) {
          throw new Error("No se encontró a nadie en este archivo con ese nombre o identificación.");
        }
        
        if (matches.length > 1) {
          setCandidates(matches);
          setIsProcessing(false);
          hapticLight();
          return;
        }
        
        target = matches[0];
      }

      if (rememberEmployee && target) {
        localStorage.setItem("mc_audit_saved_employee", JSON.stringify({ 
          id: target.id, 
          name: target.name, 
          searchQuery: searchQuery || target.name 
        }));
      } else if (!rememberEmployee) {
        localStorage.removeItem("mc_audit_saved_employee");
      }

      setCandidates([]);
      setEmployeeName(target.name);
      setStatusMsg(`Analizando turnos de ${target.name}...`);

      const inputShifts: any[] = [];

      for (const row of rawRows) {
        if (!Array.isArray(row) || row.length < 5) continue; 

        const dateIdx = row.findIndex(cell => {
          const str = String(cell).trim();
          return /^\d{4}-\d{2}-\d{2}$/.test(str) || /^\d{2}\/\d{2}\/\d{4}$/.test(str) || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(str);
        });

        if (dateIdx === -1) continue; 

        const cId = dateIdx >= 3 ? String(row[dateIdx - 3]).trim() : "";
        const cApellido = dateIdx >= 2 ? String(row[dateIdx - 2]).trim() : "";
        const cNombre = dateIdx >= 1 ? String(row[dateIdx - 1]).trim() : "";
        const fullName = `${cNombre} ${cApellido}`.trim();

        if (fullName !== target.name || cId !== target.id) continue;

        const cDate = parseDate(row[dateIdx]);
        if (!cDate) continue;

        const cEntrada = parseTime(row[dateIdx + 1]);
        const cSalidaBreak = parseTime(row[dateIdx + 2]);
        const cEntradaBreak = parseTime(row[dateIdx + 3]);
        const cSalida = parseTime(row[dateIdx + 5]);

        const monthIndex = parseInt(cDate.split("-")[1], 10) - 1;
        const day = parseInt(cDate.split("-")[2], 10);
        
        if (monthIndex !== selectedMonth) continue;
        if (selectedQuincena === 1 && day > 15) continue;
        if (selectedQuincena === 2 && day <= 15) continue;

        inputShifts.push({
          date: cDate,
          startTime: cEntrada,
          endTime: cSalida,
          breakStart: cSalidaBreak,
          breakEnd: cEntradaBreak,
        });
      }

      if (inputShifts.length === 0) {
        throw new Error("Se encontró tu usuario, pero no tienes marcaciones válidas para el mes y quincena seleccionados.");
      }

      setStatusMsg("Obteniendo tus turnos guardados...");
      const q = query(collection(db, "shifts"), where("userId", "==", user.id), where("month", "==", mesesFull[selectedMonth]));
      const snap = await getDocs(q);
      const allSaved = snap.docs.map(d => ({ id: d.id, ...d.data() })) as any[];

      const savedShifts = allSaved.filter(s => {
        if (s.id.includes('_split') || s.isOff || s.type !== 'SHIFT') return false;
        const d = parseInt(s.date.split('-')[2], 10);
        return selectedQuincena === 1 ? d <= 15 : d > 15;
      });

      setStatusMsg("Cruzando datos y detectando novedades...");
      const results: DiffResult[] = [];
      
      const inputDates = inputShifts.map(s => s.date);
      const savedDates = savedShifts.map(s => s.date);
      const allUniqueDates = Array.from(new Set([...inputDates, ...(auditMode === 'COMPLETA' ? savedDates : [])])).sort();

      allUniqueDates.forEach(dateStr => {
        const input = inputShifts.find(s => s.date === dateStr);
        const saved = savedShifts.find(s => s.date === dateStr);

        if (input) {
          const health = inspectShiftHealth(input, saved);

          // CASO A: Faltan entrada o salida de turno en el Excel -> Apartado (no sincronizable)
          if (health.isIncomplete) {
            const diffs: string[] = [
              `Falta ${health.missingParts.join(" y ")} en el reporte.`,
              `Reporte: ${input.startTime || "Sin entrada"} ➔ ${input.endTime || "Sin salida"}`,
            ];
            if (saved) {
              diffs.push(`Tu turno en app se conserva intacto (${saved.startTime} - ${saved.endTime}).`);
            }

            results.push({
              date: dateStr,
              status: 'INCOMPLETE',
              severity: 'GRAVE',
              savedShift: saved,
              inputShift: input,
              differences: diffs,
              anomalies: health.anomalies,
              canSync: false,
            });
            return;
          }

          const enrichedInput = {
            ...input,
            isNoBreakInExcel: health.isNoBreakInExcel,
            resolvedHasBreak: health.resolvedHasBreak,
            resolvedBreakStart: health.resolvedBreakStart,
            resolvedBreakEnd: health.resolvedBreakEnd,
          };

          // CASO B: Tiene entrada y salida válidas -> Siempre se puede guardar como diga el Excel
          if (saved) {
            const diffs: string[] = [];
            let hasTimeMismatch = false;
            let hasBreakMismatch = false;

            if (saved.startTime !== input.startTime) {
              hasTimeMismatch = true;
              diffs.push(`Entrada: ${saved.startTime || '--'} ➔ ${input.startTime || '--'}`);
            }
            if (saved.endTime !== input.endTime) {
              hasTimeMismatch = true;
              diffs.push(`Salida: ${saved.endTime || '--'} ➔ ${input.endTime || '--'}`);
            }

            if (health.resolvedHasBreak && saved.breakStart && saved.breakEnd) {
              if (saved.breakStart !== health.resolvedBreakStart || saved.breakEnd !== health.resolvedBreakEnd) {
                hasBreakMismatch = true;
                diffs.push(`Break: ${saved.breakStart}-${saved.breakEnd} ➔ ${health.resolvedBreakStart}-${health.resolvedBreakEnd}`);
              }
            } else if (health.resolvedHasBreak && !saved.breakStart) {
              hasBreakMismatch = true;
              diffs.push(`Break agregado: ${health.resolvedBreakStart}-${health.resolvedBreakEnd}`);
            } else if (!health.resolvedHasBreak && saved.breakStart) {
              hasBreakMismatch = true;
              diffs.push(`Sin break en Excel vs app (${saved.breakStart}-${saved.breakEnd})`);
            }

            if (diffs.length > 0 || health.anomalies.length > 0) {
              let severity: MismatchSeverity = 'LEVE';
              if (hasTimeMismatch || health.anomalies.length > 0) severity = 'MODERADO';
              else if (hasBreakMismatch) severity = 'LEVE';

              results.push({
                date: dateStr,
                status: 'MISMATCH',
                severity,
                savedShift: saved,
                inputShift: enrichedInput,
                differences: diffs,
                anomalies: health.anomalies,
                canSync: true,
              });
            } else {
              results.push({
                date: dateStr,
                status: 'MATCH',
                savedShift: saved,
                inputShift: enrichedInput,
                canSync: false,
              });
            }
          } else {
            results.push({
              date: dateStr,
              status: 'MISSING_IN_APP',
              severity: health.anomalies.length > 0 ? 'MODERADO' : 'GRAVE',
              inputShift: enrichedInput,
              anomalies: health.anomalies,
              canSync: true,
            });
          }
        } else if (saved && !input) {
          results.push({
            date: dateStr,
            status: 'MISSING_IN_FILE',
            severity: 'GRAVE',
            savedShift: saved,
            canSync: false,
          });
        }
      });

      const syncableDiscrepants = results
        .filter(r => r.status === 'MISMATCH' || r.status === 'MISSING_IN_APP')
        .sort((a, b) => a.date.localeCompare(b.date));
      const nonSyncableDiscrepants = results
        .filter(r => r.status === 'INCOMPLETE' || r.status === 'MISSING_IN_FILE')
        .sort((a, b) => a.date.localeCompare(b.date));
      const matches = results
        .filter(r => r.status === 'MATCH')
        .sort((a, b) => a.date.localeCompare(b.date));

      const sortedResults = [...syncableDiscrepants, ...nonSyncableDiscrepants, ...matches];

      setAuditResults(sortedResults);
      setSelectedResultDates(syncableDiscrepants.map(r => r.date));

      hapticSuccess();
      setStep(3);

    } catch (error: any) {
      console.error(error);
      hapticError();
      alert(`⚠️ ${error.message}`);
    } finally {
      setIsProcessing(false);
      setStatusMsg("");
    }
  };

  // --- SELECCIÓN Y COPIADO LIMPIO PARA EL GERENTE ---
  const toggleSelectDate = (date: string) => {
    hapticLight();
    setSelectedResultDates(prev => 
      prev.includes(date) ? prev.filter(d => d !== date) : [...prev, date]
    );
  };

  const toggleSelectAllDiscrepancies = () => {
    hapticLight();
    const allDiscrepantDates = auditResults.filter(r => r.status !== 'MATCH').map(r => r.date);
    if (selectedResultDates.length === allDiscrepantDates.length) {
      setSelectedResultDates([]);
    } else {
      setSelectedResultDates(allDiscrepantDates);
    }
  };

  const handleCopySelectedDiscrepancies = () => {
    const itemsToCopy = auditResults
      .filter(r => selectedResultDates.includes(r.date) && r.status !== 'MATCH')
      .sort((a, b) => a.date.localeCompare(b.date));

    if (itemsToCopy.length === 0) {
      return alert("Selecciona al menos una marcación para copiar.");
    }

    const formattedText = itemsToCopy.map(r => {
      const [y, m, d] = r.date.split('-');
      const dateFormatted = `${d}/${m}/${y}`;
      const saved = r.savedShift;
      const input = r.inputShift;
      const corrections: string[] = [];

      // 1. El turno estaba guardado en la app pero no apareció en el Excel
      if (r.status === 'MISSING_IN_FILE' && saved) {
        const sStart = saved.originalStartTime || saved.startTime || "--:--";
        const sEnd = saved.originalEndTime || saved.endTime || "--:--";
        const sBreak = saved.hasBreak && saved.breakStart && saved.breakEnd
          ? `${saved.breakStart} - ${saved.breakEnd}`
          : "Sin break";
        return `${dateFormatted}\nPor favor corregir turno completo:\nEntrada: ${sStart}\nBreak: ${sBreak}\nSalida: ${sEnd}`;
      }

      // 2. Faltó entrada o salida de turno en el Excel
      if (r.status === 'INCOMPLETE' && input) {
        if (!input.startTime) {
          const expectedStart = saved?.originalStartTime || saved?.startTime || "--:--";
          corrections.push(`Por favor corregir entrada de turno: ${expectedStart}`);
        }
        if (!input.endTime) {
          const expectedEnd = saved?.originalEndTime || saved?.endTime || "--:--";
          corrections.push(`Por favor corregir salida de turno: ${expectedEnd}`);
        }
      }

      // 3. Diferencias de entrada o salida entre lo guardado y el Excel
      if (r.status === 'MISMATCH' && saved && input) {
        const expectedStart = saved.originalStartTime || saved.startTime;
        const expectedEnd = saved.originalEndTime || saved.endTime;

        if (expectedStart && input.startTime && expectedStart !== input.startTime) {
          corrections.push(`Por favor corregir entrada de turno: ${expectedStart}`);
        }
        if (expectedEnd && input.endTime && expectedEnd !== input.endTime) {
          corrections.push(`Por favor corregir salida de turno: ${expectedEnd}`);
        }
      }

      // 4. Novedades de break (1 marca faltante, sin ambas marcas en turno largo, o break distinto/excesivo)
      if (input) {
        if (input.breakStart && !input.breakEnd) {
          const expectedBreakEnd = saved?.breakEnd || input.resolvedBreakEnd || addMinutesToTime(input.breakStart, 30);
          corrections.push(`Por favor corregir regreso de break: ${expectedBreakEnd}`);
        } else if (!input.breakStart && input.breakEnd) {
          const expectedBreakStart = saved?.breakStart || input.resolvedBreakStart || addMinutesToTime(input.breakEnd, -30);
          corrections.push(`Por favor corregir salida a break: ${expectedBreakStart}`);
        } else if (input.isNoBreakInExcel && saved?.hasBreak && saved?.breakStart && saved?.breakEnd) {
          corrections.push(`Por favor corregir break: ${saved.breakStart} - ${saved.breakEnd}`);
        } else if (r.anomalies && r.anomalies.length > 0 && input.breakStart && input.breakEnd) {
          const expectedBreak = saved?.hasBreak && saved?.breakStart && saved?.breakEnd
            ? `${saved.breakStart} - ${saved.breakEnd}`
            : `${input.breakStart} - ${addMinutesToTime(input.breakStart, 30)}`;
          corrections.push(`Por favor corregir break: ${expectedBreak}`);
        } else if (r.status === 'MISMATCH' && saved) {
          const inBStart = input.resolvedBreakStart || "";
          const inBEnd = input.resolvedBreakEnd || "";
          const svBStart = saved.breakStart || "";
          const svBEnd = saved.breakEnd || "";

          if (inBStart !== svBStart || inBEnd !== svBEnd) {
            const expectedBreak = saved.hasBreak && svBStart && svBEnd
              ? `${svBStart} - ${svBEnd}`
              : "Sin break";
            corrections.push(`Por favor corregir break: ${expectedBreak}`);
          }
        }
      }

      if (corrections.length > 0) {
        return `${dateFormatted}\n${corrections.join("\n")}`;
      }

      const s = saved || input;
      const startTimeStr = s?.originalStartTime || s?.startTime || "--:--";
      const endTimeStr = s?.originalEndTime || s?.endTime || "--:--";
      const bStart = s?.resolvedBreakStart || s?.breakStart;
      const bEnd = s?.resolvedBreakEnd || s?.breakEnd;
      const breakStr = bStart && bEnd ? `Break: ${bStart} - ${bEnd}` : "Break: Sin break";

      return `${dateFormatted}\nEntrada: ${startTimeStr}\n${breakStr}\nSalida: ${endTimeStr}`;
    }).join("\n\n");

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(formattedText).catch(() => {});
    }

    hapticLight();
    alert(itemsToCopy.length === 1 ? "¡Copiado al portapapeles!" : `¡${itemsToCopy.length} registros copiados al portapapeles!`);
  };

  // --- SINCRONIZACIÓN OFICIAL SELECTIVA BLINDADA ---
  const handleSyncToOfficial = async () => {
    if (!user) return;

    const toSync = auditResults.filter(
      r => r.canSync && r.inputShift?.startTime && r.inputShift?.endTime && selectedResultDates.includes(r.date)
    );

    const skippedIncomplete = auditResults.filter(
      r => !r.canSync && selectedResultDates.includes(r.date)
    );

    if (toSync.length === 0) {
      return alert(
        skippedIncomplete.length > 0
          ? "Los días seleccionados tienen datos faltantes en el reporte y no se pueden guardar automáticamente. Puedes copiarlos para reportarlos al gerente."
          : "Selecciona al menos un turno válido para sincronizar."
      );
    }

    hapticWarning();
    const confirmMsg = skippedIncomplete.length > 0
      ? `¿Sincronizar ${toSync.length} turno(s) válido(s)?\n\nNota: ${skippedIncomplete.length} día(s) con datos faltantes o ausentes en el archivo se dejarán aparte sin modificar.`
      : `¿Reemplazar ${toSync.length} turno(s) seleccionado(s) con las marcaciones oficiales?`;

    if (!confirm(confirmMsg)) return;

    setIsProcessing(true);
    setStatusMsg("Sincronizando nómina oficial...");

    let syncedCount = 0;
    const failedDates: string[] = [];

    try {
      for (const res of toSync) {
        const input = res.inputShift;
        const baseDocId = `${user.id}_${input.date}`;

        const hasValidBreak = Boolean(input.resolvedHasBreak && input.resolvedBreakStart && input.resolvedBreakEnd);
        const breakPayload = hasValidBreak
          ? { start: input.resolvedBreakStart, end: input.resolvedBreakEnd }
          : undefined;

        const calcs = calculateShift(
          input.date,
          input.startTime,
          input.endTime,
          breakPayload,
          role,
          hasValidBreak
        );

        const calcArray = (Array.isArray(calcs) ? calcs : [calcs]).filter(Boolean);

        if (calcArray.length === 0) {
          failedDates.push(input.date);
          continue;
        }

        if (res.status === 'MISMATCH' && res.savedShift) {
          const baseId = res.savedShift.id.replace(/_split.*/, '');
          await deleteDoc(doc(db, "shifts", baseId));
          await deleteDoc(doc(db, "shifts", `${baseId}_split`));
          await deleteDoc(doc(db, "shifts", `${baseId}_split_2`));
        }

        await deleteDoc(doc(db, "shifts", baseDocId));
        await deleteDoc(doc(db, "shifts", `${baseDocId}_split`));
        await deleteDoc(doc(db, "shifts", `${baseDocId}_split_2`));

        await Promise.all(calcArray.map(async (calc: any, i: number) => {
          const idToSave = i === 0 ? baseDocId : i === 1 ? `${baseDocId}_split` : `${baseDocId}_split_${i}`;
          
          const dateParts = calc.date.split('-');
          const calcYear = parseInt(dateParts[0], 10);
          const calcMonthVal = mesesFull[parseInt(dateParts[1], 10) - 1];

          const payload = {
            userId: user.id, 
            type: 'SHIFT',
            startTime: input.startTime, 
            endTime: input.endTime,
            hasBreak: hasValidBreak, 
            isManualBreak: hasValidBreak, 
            breakStart: hasValidBreak ? input.resolvedBreakStart : "", 
            breakEnd: hasValidBreak ? input.resolvedBreakEnd : "",
            ...calc, 
            isOff: false, 
            month: calcMonthVal,
            year: calcYear,
            timestamp: serverTimestamp()
          };
          
          await setDoc(doc(db, "shifts", idToSave), payload, { merge: true });
        }));

        syncedCount++;
      }

      hapticSuccess();
      const summaryParts = [`✨ ¡Se sincronizaron ${syncedCount} turno(s) exitosamente!`];
      if (skippedIncomplete.length > 0) {
        summaryParts.push(`📌 ${skippedIncomplete.length} novedad(es) con datos faltantes se dejaron aparte sin borrar tus turnos.`);
      }
      if (failedDates.length > 0) {
        summaryParts.push(`⚠️ No se pudieron procesar: ${failedDates.join(", ")}.`);
      }

      alert(summaryParts.join("\n\n"));
      window.location.reload();

    } catch (error) {
      console.error(error);
      hapticError();
      alert("Error sincronizando los turnos.");
    } finally {
      setIsProcessing(false);
    }
  };

  const incompleteItems = auditResults.filter(r => r.status === 'INCOMPLETE');
  const syncableSelectedCount = auditResults.filter(r => r.canSync && selectedResultDates.includes(r.date)).length;

  return (
    <div className="w-full max-w-4xl mx-auto space-y-8 bg-zinc-50 dark:bg-[#0a0a0a] min-h-[60vh] rounded-[3rem] p-6 md:p-10 shadow-xl border border-zinc-200 dark:border-zinc-800 transition-colors">
      
      {/* HEADER STEPS */}
      <div className="flex items-center justify-between mb-8 relative">
        <div className="absolute top-1/2 left-0 w-full h-1 bg-zinc-200 dark:bg-zinc-800 -z-10 rounded-full overflow-hidden">
          <motion.div className={`h-full ${activeBg}`} initial={{ width: "33%" }} animate={{ width: step === 1 ? "33%" : step === 2 ? "66%" : "100%" }} transition={{ duration: 0.5 }} />
        </div>
        {[1, 2, 3].map((s) => (
          <div key={s} className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm transition-all duration-300 ${step >= s ? `${activeBg} text-white shadow-lg scale-110` : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-400'}`}>
            {s}
          </div>
        ))}
      </div>

      <AnimatePresence mode="wait">
        
        {/* PASO 1: CONFIGURACIÓN */}
        {step === 1 && (
          <motion.div key="step1" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-6">
            <div className="text-center mb-8">
              <h2 className="text-3xl font-black italic uppercase tracking-tighter text-zinc-900 dark:text-white">Marcaciones</h2>
              <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400 mt-2">Cruza tus registros con el archivo proporcionado por tu gerente.</p>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1">Periodo a revisar</label>
                <div className="flex gap-2 mt-2">
                  <select value={selectedMonth} onChange={(e) => setSelectedMonth(parseInt(e.target.value))} className="flex-1 p-3 bg-zinc-50 dark:bg-[#0a0a0a] border border-zinc-200 dark:border-zinc-800 rounded-xl font-bold text-xs uppercase text-zinc-700 dark:text-zinc-200 outline-none">
                    {mesesFull.map((m, i) => <option key={i} value={i}>{m}</option>)}
                  </select>
                  <select value={selectedQuincena} onChange={(e) => setSelectedQuincena(parseInt(e.target.value) as 1|2)} className="w-24 p-3 bg-zinc-50 dark:bg-[#0a0a0a] border border-zinc-200 dark:border-zinc-800 rounded-xl font-bold text-xs uppercase text-zinc-700 dark:text-zinc-200 outline-none">
                    <option value={1}>Q1</option>
                    <option value={2}>Q2</option>
                  </select>
                </div>
              </div>

              {/* Casilla Modo de Análisis con Iluminación Destacada */}
              <div className={`bg-white dark:bg-zinc-900 p-5 rounded-3xl border transition-all ${glowShadow}`}>
                <label className="text-[10px] font-black text-zinc-400 dark:text-zinc-400 uppercase tracking-widest ml-1 flex items-center justify-between">
                  <span>Modo de Análisis</span>
                  <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
                </label>
                <div className="flex bg-zinc-100 dark:bg-[#0a0a0a] p-1 rounded-xl mt-2 border border-zinc-200/50 dark:border-zinc-800/80">
                  <button onClick={() => setAuditMode('COMPLETA')} className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${auditMode === 'COMPLETA' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-400'}`}>Completa</button>
                  <button onClick={() => setAuditMode('PARCIAL')} className={`flex-1 py-2 text-[10px] font-black uppercase tracking-widest rounded-lg transition-all ${auditMode === 'PARCIAL' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-400'}`}>Parcial</button>
                </div>
                <p className="text-[9px] font-bold text-zinc-400 mt-2 text-center leading-tight">
                  {auditMode === 'COMPLETA' ? 'Revisa toda la quincena. Alerta si faltan días que tenías guardados.' : 'Ignora los días que no vengan en el archivo (Ideal para adelantos).'}
                </p>
              </div>
            </div>

            <button onClick={() => { hapticLight(); setStep(2); }} className={`w-full py-4 rounded-2xl font-black text-white uppercase tracking-widest shadow-lg transition-transform active:scale-95 mt-6 ${activeBg}`}>Continuar</button>
          </motion.div>
        )}

        {/* PASO 2: INGRESO DE DATOS */}
        {step === 2 && (
          <motion.div key="step2" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-6">
            <div className="flex items-center justify-between mb-4">
              <button onClick={() => { hapticLight(); setStep(1); }} className="text-xs font-black text-zinc-400 uppercase">← Volver</button>
              <h2 className="text-xl font-black italic uppercase text-zinc-900 dark:text-white">Cargar Datos</h2>
            </div>

            <div className="bg-white dark:bg-zinc-900 p-5 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm relative overflow-hidden">
              <label className="text-[10px] font-black text-zinc-400 uppercase tracking-widest ml-1 flex items-center justify-between">
                <span>Buscar Empleado</span>
                <span className="text-[8px] bg-zinc-100 dark:bg-zinc-800 text-zinc-500 px-2 py-0.5 rounded-full">Nombre o CC</span>
              </label>
              
              <input 
                type="text" 
                value={searchQuery} 
                onChange={e => { setSearchQuery(e.target.value); setCandidates([]); }} 
                placeholder="Ej. Raul o 1000123456" 
                className="w-full mt-2 p-3.5 bg-zinc-50 dark:bg-[#0a0a0a] border border-zinc-200 dark:border-zinc-800 rounded-xl font-black text-sm text-zinc-800 dark:text-zinc-200 outline-none focus:ring-2 focus:ring-blue-500 transition-all" 
              />
              
              {/* Switch discreto para recordar empleado */}
              <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800/80">
                <span className="text-[10px] font-bold text-zinc-400">Recordar este empleado para próximos archivos</span>
                <button
                  type="button"
                  onClick={() => {
                    hapticLight();
                    const next = !rememberEmployee;
                    setRememberEmployee(next);
                    if (!next) localStorage.removeItem("mc_audit_saved_employee");
                  }}
                  className={`w-8 h-4.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${rememberEmployee ? 'bg-blue-600' : 'bg-zinc-200 dark:bg-zinc-700'}`}
                >
                  <div className={`w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform ${rememberEmployee ? 'translate-x-3.5' : 'translate-x-0'}`} />
                </button>
              </div>

              <AnimatePresence>
                {candidates.length > 0 && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <p className="text-[10px] font-black uppercase text-orange-500 mb-2 ml-1">⚠️ Se encontraron varias personas, selecciona la tuya:</p>
                    <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                      {candidates.map((c, i) => (
                        <button key={i} onClick={() => processAudit(c)} className="w-full flex justify-between items-center p-3 bg-zinc-50 dark:bg-[#0a0a0a] hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl transition-all">
                          <span className="text-xs font-black text-zinc-800 dark:text-zinc-200">{c.name}</span>
                          {c.id && <span className="text-[10px] font-bold text-zinc-400">CC: {c.id}</span>}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="bg-white dark:bg-zinc-900 p-2 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
              <div className="flex bg-zinc-100 dark:bg-[#0a0a0a] p-1 rounded-2xl mb-4">
                <button onClick={() => { hapticLight(); setInputMode('FILE'); }} className={`flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${inputMode === 'FILE' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-400'}`}>Subir Archivo</button>
                <button onClick={() => { hapticLight(); setInputMode('TEXT'); }} className={`flex-1 py-3 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${inputMode === 'TEXT' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm' : 'text-zinc-400'}`}>Pegar Texto</button>
              </div>

              {inputMode === 'FILE' ? (
                <div className={`relative border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer ${fileName ? 'border-green-400 bg-green-50/20 dark:bg-green-900/10' : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'}`}>
                  <input type="file" accept=".xlsx, .xls, .csv" onChange={handleFileChange} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" />
                  <div className="text-4xl mb-3">{fileName ? "✅" : "📊"}</div>
                  <p className="text-xs font-bold text-zinc-500">{fileName || "Toca para subir el reporte de McDonald's"}</p>
                </div>
              ) : (
                <textarea 
                  value={pastedText} 
                  onChange={e => { setPastedText(e.target.value); setCandidates([]); }} 
                  placeholder="Pega las filas aquí. No importa si omites los encabezados, la IA encontrará la columna de fecha y deducirá los horarios automáticamente..." 
                  className="w-full h-32 p-4 bg-zinc-50 dark:bg-[#0a0a0a] border border-zinc-200 dark:border-zinc-800 rounded-2xl font-mono text-[10px] text-zinc-700 dark:text-zinc-300 outline-none resize-none focus:ring-2 focus:ring-blue-500"
                />
              )}
            </div>

            <button onClick={() => processAudit()} disabled={isProcessing || candidates.length > 0} className={`w-full py-4 rounded-2xl font-black text-white uppercase tracking-widest shadow-lg transition-transform active:scale-95 disabled:opacity-50 flex justify-center items-center gap-2 ${activeBg}`}>
              {isProcessing ? <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> {statusMsg}</> : "Iniciar Auditoría"}
            </button>
          </motion.div>
        )}

        {/* PASO 3: RESULTADOS DE LA AUDITORÍA */}
        {step === 3 && (
          <motion.div key="step3" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="space-y-6">
            <div className="flex items-center justify-between mb-4">
              <button onClick={() => { hapticLight(); setStep(2); }} className="text-xs font-black text-zinc-400 uppercase">← Reintentar</button>
              <h2 className="text-xl font-black italic uppercase text-zinc-900 dark:text-white">Diagnóstico</h2>
            </div>

            {employeeName && (
              <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-3xl border border-blue-200 dark:border-blue-800/50 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-blue-200 dark:bg-blue-800/50 flex items-center justify-center text-xl shrink-0 shadow-sm">👤</div>
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">Auditoría a nombre de</p>
                    <p className="text-sm font-black text-zinc-900 dark:text-white leading-tight mt-0.5">{employeeName}</p>
                  </div>
                </div>
                {auditResults.some(r => r.status !== 'MATCH') && (
                  <button 
                    onClick={toggleSelectAllDiscrepancies}
                    className="text-[10px] font-black uppercase bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-sm hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-all"
                  >
                    {selectedResultDates.length === auditResults.filter(r => r.status !== 'MATCH').length ? 'Deseleccionar' : 'Seleccionar Todo'}
                  </button>
                )}
              </div>
            )}

            {/* Banner apartado cuando el reporte del gerente trae días incompletos */}
            {incompleteItems.length > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-800/60 p-4 rounded-3xl space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-base">📌</span>
                  <p className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    {incompleteItems.length} día(s) con datos faltantes en el archivo
                  </p>
                </div>
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400 leading-relaxed">
                  Al reporte le falta entrada o salida en{" "}
                  <span className="font-black">
                    {incompleteItems.map(i => i.date.split("-").reverse().slice(0, 2).join("/")).join(", ")}
                  </span>
                  . Se dejaron aparte para no dañar tu nómina; puedes sincronizar el resto normalmente y copiar estas novedades para reportarlas.
                </p>
              </div>
            )}

            {/* Resumen de Tarjetas */}
            <div className="grid grid-cols-4 gap-2 md:gap-3">
              <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800/50 p-3 md:p-4 rounded-2xl md:rounded-3xl text-center">
                <p className="text-xl md:text-2xl font-black text-green-600 dark:text-green-400">{auditResults.filter(r => r.status === 'MATCH').length}</p>
                <p className="text-[8px] md:text-[9px] font-black uppercase text-green-700 dark:text-green-500 mt-1">Perfectos</p>
              </div>
              <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800/50 p-3 md:p-4 rounded-2xl md:rounded-3xl text-center">
                <p className="text-xl md:text-2xl font-black text-yellow-600 dark:text-yellow-400">{auditResults.filter(r => r.severity === 'LEVE').length}</p>
                <p className="text-[8px] md:text-[9px] font-black uppercase text-yellow-700 dark:text-yellow-500 mt-1">Leves</p>
              </div>
              <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800/50 p-3 md:p-4 rounded-2xl md:rounded-3xl text-center">
                <p className="text-xl md:text-2xl font-black text-orange-600 dark:text-orange-400">{auditResults.filter(r => r.severity === 'MODERADO').length}</p>
                <p className="text-[8px] md:text-[9px] font-black uppercase text-orange-700 dark:text-orange-500 mt-1">Medios / Raros</p>
              </div>
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 p-3 md:p-4 rounded-2xl md:rounded-3xl text-center">
                <p className="text-xl md:text-2xl font-black text-red-600 dark:text-red-400">{auditResults.filter(r => r.severity === 'GRAVE').length}</p>
                <p className="text-[8px] md:text-[9px] font-black uppercase text-red-700 dark:text-red-500 mt-1">Graves / Falt.</p>
              </div>
            </div>

            {/* Lista Detallada */}
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-4 max-h-80 overflow-y-auto space-y-3">
              {auditResults.length === 0 ? (
                <p className="text-center text-xs font-bold text-zinc-400 py-6">No se encontraron datos para auditar.</p>
              ) : (
                auditResults.map((res, i) => {
                  const isSelected = selectedResultDates.includes(res.date);
                  const isDiscrepant = res.status !== 'MATCH';

                  return (
                    <div 
                      key={i} 
                      onClick={() => isDiscrepant && toggleSelectDate(res.date)}
                      className={`p-4 rounded-2xl border transition-all ${isDiscrepant ? 'cursor-pointer select-none' : ''} ${
                        isSelected ? 'ring-1 ring-blue-500 shadow-sm' : ''
                      } ${
                        res.status === 'MATCH' ? 'bg-green-50/50 border-green-100 dark:bg-green-900/10 dark:border-green-800/30' :
                        res.status === 'INCOMPLETE' ? 'bg-amber-50/60 border-amber-200 dark:bg-amber-950/20 dark:border-amber-800/50' :
                        res.severity === 'LEVE' ? 'bg-yellow-50/50 border-yellow-200 dark:bg-yellow-900/10 dark:border-yellow-800/50' :
                        res.severity === 'MODERADO' ? 'bg-orange-50/50 border-orange-200 dark:bg-orange-900/10 dark:border-orange-800/50' :
                        'bg-red-50/50 border-red-200 dark:bg-red-900/10 dark:border-red-800/50'
                      }`}
                    >
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex items-center gap-2">
                          {isDiscrepant && (
                            <input 
                              type="checkbox" 
                              checked={isSelected} 
                              onChange={() => toggleSelectDate(res.date)}
                              onClick={(e) => e.stopPropagation()}
                              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          )}
                          <span className="font-black text-sm text-zinc-800 dark:text-zinc-200">{res.date.split("-").reverse().join("/")}</span>
                          {res.status === 'INCOMPLETE' && (
                            <span className="text-[8px] font-black uppercase px-2 py-0.5 rounded bg-amber-200/70 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                              Solo copiar / No sincronizable
                            </span>
                          )}
                        </div>

                        <span className={`text-[8px] font-black uppercase px-2 py-1 rounded-md tracking-widest shadow-sm ${
                          res.status === 'MATCH' ? 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-400' :
                          res.status === 'INCOMPLETE' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300' :
                          res.severity === 'LEVE' ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/50 dark:text-yellow-400' :
                          res.severity === 'MODERADO' ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-400' :
                          'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-400'
                        }`}>
                          {res.status === 'MATCH' ? '✓ Perfecto' : res.status === 'INCOMPLETE' ? '⚠️ Incompleto' : res.severity === 'LEVE' ? '⚠️ Leve' : res.severity === 'MODERADO' ? '⚠️ Medio' : '❌ Grave'}
                        </span>
                      </div>

                      {(res.status === 'MISMATCH' || res.status === 'INCOMPLETE') && res.differences && res.differences.length > 0 && (
                        <div className={`space-y-1 mt-3 border-t pt-2 ${
                          res.status === 'INCOMPLETE' ? 'border-amber-200/60 dark:border-amber-800/50' :
                          res.severity === 'LEVE' ? 'border-yellow-200/50 dark:border-yellow-800/50' :
                          res.severity === 'MODERADO' ? 'border-orange-200/50 dark:border-orange-800/50' :
                          'border-red-200/50 dark:border-red-800/50'
                        }`}>
                          {res.differences.map((diff, idx) => (
                            <p key={idx} className={`text-[11px] font-bold ${
                              res.status === 'INCOMPLETE' ? 'text-amber-800 dark:text-amber-300' :
                              res.severity === 'LEVE' ? 'text-yellow-800 dark:text-yellow-300' :
                              res.severity === 'MODERADO' ? 'text-orange-800 dark:text-orange-300' :
                              'text-red-800 dark:text-red-300'
                            }`}>
                              <span className="mr-1 opacity-70">•</span> {diff}
                            </p>
                          ))}
                        </div>
                      )}
                      
                      {res.status === 'MISSING_IN_FILE' && (
                        <p className="text-[10px] font-bold text-red-600 dark:text-red-400 mt-1">Este turno está en tu app pero NO aparece en el reporte oficial.</p>
                      )}
                      
                      {res.status === 'MISSING_IN_APP' && (
                        <p className="text-[10px] font-bold text-red-600 dark:text-red-400 mt-1">Turno faltante en tu app: ({res.inputShift.startTime} - {res.inputShift.endTime}).</p>
                      )}

                      {/* Avisos de novedades (break a 30m, turno sin break, break excesivo, etc.) */}
                      {res.anomalies && res.anomalies.length > 0 && (
                        <div className="mt-2.5 p-2.5 rounded-xl bg-amber-100/70 dark:bg-amber-950/50 border border-amber-300/60 dark:border-amber-800/60 space-y-1">
                          {res.anomalies.map((warn, wIdx) => (
                            <p key={wIdx} className="text-[10px] font-black text-amber-900 dark:text-amber-300 leading-snug">
                              ⚠️ {warn}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Acciones Finales */}
            {auditResults.some(r => r.status !== 'MATCH') && (
              <div className="pt-2 space-y-3">
                <button 
                  onClick={handleSyncToOfficial} 
                  disabled={isProcessing || syncableSelectedCount === 0} 
                  className="w-full py-4 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg transition-transform active:scale-95 bg-zinc-900 hover:bg-black text-white dark:bg-zinc-100 dark:text-black dark:hover:bg-white disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isProcessing ? (
                    <><span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" /> Sincronizando...</>
                  ) : (
                    `Sincronizar Válidos (${syncableSelectedCount})`
                  )}
                </button>

                <div className="flex justify-center">
                  <button 
                    onClick={handleCopySelectedDiscrepancies} 
                    disabled={selectedResultDates.length === 0}
                    className="py-2 px-4 rounded-xl font-bold text-[10px] uppercase tracking-wider transition-all border border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-200 disabled:opacity-40 flex items-center gap-1.5"
                  >
                    📋 Copiar Novedades ({selectedResultDates.length})
                  </button>
                </div>

                <p className="text-[9px] font-bold text-zinc-400 text-center">
                  Sincroniza los turnos completos seleccionados o copia cualquier novedad (incluidas las incompletas) para reportarlas.
                </p>
              </div>
            )}
          </motion.div>
        )}

      </AnimatePresence>
    </div>
  );
}