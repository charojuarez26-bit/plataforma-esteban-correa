import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRestTimer } from '../../hooks/useRestTimer';
import BrandLogo, { MotivationalSlogan } from '../common/BrandLogo';
import { 
  Dumbbell, 
  TrendingUp, 
  CreditCard, 
  MessageSquare, 
  LogOut, 
  CheckCircle2, 
  Clock, 
  Flame, 
  ArrowLeft,
  ChevronRight,
  Info,
  Scale,
  Ruler,
  ExternalLink,
  Calendar,
  Play,
  Pause,
  Video,
  AlertTriangle,
  Sparkles,
  Copy,
  Check,
  Building2,
  MessageCircle,
  Receipt,
  Lock,
  HeartPulse,
  Timer,
  X,
  Share2,
  Download,
  Loader2,
  FileDown,
  Zap,
  Award,
  Lightbulb,
  XCircle,
  Link2,
  Plus,
  TrendingDown
} from 'lucide-react';
import { toPng, toBlob } from 'html-to-image';
import WorkoutShareStory from './WorkoutShareStory';
import { generateWorkoutSummaryImage } from '../../utils/workoutShareCard';
import { exportRoutineToPdf } from '../../utils/routinePdfExporter';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer 
} from 'recharts';
import {
  dataService,
  isExerciseLogCompleted,
  parseSessionFeedback,
  parseSessionMeta,
  getDifficultyBadgeConfig,
  normalizeExerciseLookupKey,
  buildLastExerciseMarksMap
} from '../../services/dataService';
import {
  groupExercisesBySuperset,
  parseOptionalWeight,
  parseOptionalInt,
  normalizeSessionExerciseLogs,
  computeSetVolumeWithDrops
} from '../../utils/routineGroupUtils';
import { supabase } from '../../lib/supabaseClient';
import { 
  calcularEstadoPago, 
  getEstadoPagoConfig, 
  formatearFechaPago, 
  diasRestantesParaVencimiento, 
  normalizarFechaLocal,
  DEFAULT_BANK_DETAILS 
} from '../../utils/paymentUtils';
import ExerciseTechniqueModal from '../exercises/ExerciseTechniqueModal';
import ClientAvatar from '../common/ClientAvatar';
import StaticGif from '../common/StaticGif';
import AboutModal from '../AboutModal';
import CoachProfileModal from './CoachProfileModal';
import MedicalRecordModal from '../medical/MedicalRecordModal';
import MedicalRecordViewOnly from '../medical/MedicalRecordViewOnly';

// Parsea YYYY-MM-DD en horario local (evita desfasaje de 1 día en zonas horarias UTC-3)
function parseLocalStartDate(dateStr) {
  if (!dateStr) return null;
  const isoDay = String(dateStr).split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDay)) {
    const [y, m, d] = isoDay.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  const parsed = new Date(dateStr);
  if (isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 0, 0, 0, 0);
}

// Función para calcular la semana activa del alumno según la fecha de inicio de su rutina
function calculateCurrentWeekNumber(startDateStr, totalWeeks = 1) {
  if (!startDateStr || totalWeeks <= 1) return 1;
  try {
    const start = parseLocalStartDate(startDateStr);
    if (!start) return 1;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const diffTime = today.getTime() - start.getTime();
    if (diffTime < 0) return 1;
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const week = Math.floor(diffDays / 7) + 1;
    return Math.min(Math.max(1, week), totalWeeks);
  } catch {
    return 1;
  }
}

function normalizeMatchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getLocalDateKey(dateInput) {
  if (!dateInput) return '';
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput).split('T')[0];
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentCalendarWeekRange(refDate = new Date()) {
  const d = new Date(refDate);
  const day = d.getDay(); // 0=Dom, 1=Lun..6=Sáb
  const diffToMonday = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.getFullYear(), d.getMonth(), diffToMonday, 0, 0, 0, 0);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);
  return { startMs: monday.getTime(), endMs: sunday.getTime() };
}

function inferWeekNumberFromDate(dateInput, startDateStr, totalWeeks = 1) {
  if (!dateInput || !startDateStr || totalWeeks <= 1) return 1;
  try {
    const start = parseLocalStartDate(startDateStr);
    const targetRaw = new Date(dateInput);
    if (!start || isNaN(targetRaw.getTime())) return null;
    const targetDay = new Date(targetRaw.getFullYear(), targetRaw.getMonth(), targetRaw.getDate(), 0, 0, 0, 0);
    const diffDays = Math.floor((targetDay.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return null;
    const week = Math.floor(diffDays / 7) + 1;
    return week >= 1 && week <= totalWeeks ? week : null;
  } catch {
    return null;
  }
}

function formatSessionCompletedDate(dateInput) {
  if (!dateInput) return '';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput).split('T')[0];
    return d.toLocaleDateString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
  } catch {
    return String(dateInput).split('T')[0];
  }
}

export default function StudentPortal({ student, onLogout }) {
  const authContext = useAuth ? useAuth() : null;
  const authUser = authContext?.user || null;
  const user = authContext?.user || student || null;
  const [currentStudent, setCurrentStudent] = useState(student || authUser);

  useEffect(() => {
    if (student) {
      setCurrentStudent(student);
    } else if (authUser) {
      setCurrentStudent(authUser);
    }
  }, [student, authUser]);

  const activeStudent = currentStudent || student || authUser || {};
  const userName = activeStudent?.nombre_completo || activeStudent?.nombre || authUser?.nombre_completo || authUser?.user_metadata?.nombre_completo || authUser?.email || 'Atleta';
  const firstName = userName ? userName.split(' ')[0] : 'Atleta';
  const accessCode = activeStudent?.access_code || 'ACTIVO';

  const [currentPlan, setCurrentPlan] = useState(null);
  const [activeSection, setActiveSection] = useState('home'); // 'home' | 'routine' | 'progress' | 'plan' | 'salud'
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isCoachModalOpen, setIsCoachModalOpen] = useState(false);
  const [coachProfile, setCoachProfile] = useState(() => {
    try {
      const pub = localStorage.getItem('coach_public_profile');
      if (pub) {
        const parsed = JSON.parse(pub);
        if (parsed && parsed.role !== 'student' && !parsed.access_code) {
          return parsed;
        }
      }
      const ses = localStorage.getItem('ec_trainer_auth_session');
      if (ses) {
        const p = JSON.parse(ses);
        if (p?.user?.role === 'coach') return p.user;
        if (p?.role === 'coach') return p;
      }
    } catch {}
    return null;
  });
  const [routine, setRoutine] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [payments, setPayments] = useState([]);
  const [ultimoPago, setUltimoPago] = useState(null);
  const [ultimoMontoPagado, setUltimoMontoPagado] = useState(null);
  const [montoRealPagado, setMontoRealPagado] = useState(null);
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [completedSets, setCompletedSets] = useState({});
  const [exerciseLogs, setExerciseLogs] = useState({});
  const [dropSets, setDropSets] = useState({}); // { [`${exKey}-${sIdx}`]: [{ id, peso, reps }] }
  const [trainingSessions, setTrainingSessions] = useState([]);
  const [studentSessionLogs, setStudentSessionLogs] = useState([]);
  const [hasLoadedSessionLogs, setHasLoadedSessionLogs] = useState(false);
  const [lastExerciseMarks, setLastExerciseMarks] = useState({});
  const [selectedExerciseForModal, setSelectedExerciseForModal] = useState(null);

  // Ficha Médica y de Salud
  const [medicalRecord, setMedicalRecord] = useState(null);
  const [showMedicalModal, setShowMedicalModal] = useState(false);
  const [isMedicalMandatory, setIsMedicalMandatory] = useState(false);

  // Datos bancarios del coach y estado de copia
  const [bankDetails, setBankDetails] = useState(DEFAULT_BANK_DETAILS);
  const [coachPhone, setCoachPhone] = useState(() => {
    try {
      return localStorage.getItem('coach_phone') || null;
    } catch {
      return null;
    }
  });
  const [copiedKey, setCopiedKey] = useState(null);

  // Seguimiento de Rutina: Fecha de inicio
  const [startDate, setStartDate] = useState(null);
  const [showStartDateModal, setShowStartDateModal] = useState(false);
  const [chosenStartDate, setChosenStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [isSavingStartDate, setIsSavingStartDate] = useState(false);

  // Seguimiento de Rutina: Finalizar entreno
  const [showFinishConfirmModal, setShowFinishConfirmModal] = useState(false);
  const [showIncompleteWarningModal, setShowIncompleteWarningModal] = useState(false);
  const [showFinishSuccessModal, setShowFinishSuccessModal] = useState(false);
  const [isFinishingWorkout, setIsFinishingWorkout] = useState(false);
  const [completedSessionsToday, setCompletedSessionsToday] = useState([]);
  const [entrenamientosDeHoy, setEntrenamientosDeHoy] = useState([]);
  const [sessionComments, setSessionComments] = useState('');
  const [sessionDifficulty, setSessionDifficulty] = useState(''); // 'suave' | 'normal' | 'duro' | ''

  // Persistencia de borrador en localStorage (anti-pérdida al cambiar de app en celular)
  const workoutStateRef = useRef({
    completedSets: {},
    exerciseLogs: {},
    dropSets: {},
    sessionComments: '',
    sessionDifficulty: ''
  });
  const loadedDraftKeyRef = useRef(null);
  const restoredActiveSessionRef = useRef(false);

  // Modal de Resumen y Compartir en Stories (HTML5 Canvas / html-to-image 9:16)
  const [showShareModal, setShowShareModal] = useState(false);
  const [isGeneratingShareImage, setIsGeneratingShareImage] = useState(false);
  const [shareImageData, setShareImageData] = useState(null); // { blob, file, dataUrl }
  const [shareFeedback, setShareFeedback] = useState(null);
  const [shareWorkoutData, setShareWorkoutData] = useState(null);
  const storyCardRef = useRef(null);

  // Exportación / Descarga de Rutina a PDF (A4)
  const [isExportingRoutinePdf, setIsExportingRoutinePdf] = useState(false);
  const [showRoutinePdfModal, setShowRoutinePdfModal] = useState(false);
  const [pdfRoutineFeedback, setPdfRoutineFeedback] = useState(null);

  // Auto-Rest Timer basado en timestamps del sistema (Date.now) con Feedback Nativo (Vibración y Sonido)
  const audioCtxRef = useRef(null);

  const unlockTimerAudio = useCallback(() => {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioContextClass();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
    } catch {}
  }, []);

  // Función de audio sintético Web Audio API (cero dependencias externas y sin error 404)
  const playTimerAlertSound = useCallback(() => {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        const ctx = (audioCtxRef.current && audioCtxRef.current.state !== 'closed')
          ? audioCtxRef.current
          : new AudioContextClass();
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        const playTone = (freq, startTime, duration) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, ctx.currentTime + startTime);
          gain.gain.setValueAtTime(0.35, ctx.currentTime + startTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startTime + duration);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + startTime);
          osc.stop(ctx.currentTime + startTime + duration);
        };

        // Secuencia deportiva: 3 beeps de finalización (800Hz -> 800Hz -> 1200Hz)
        playTone(800, 0, 0.12);
        playTone(800, 0.18, 0.12);
        playTone(1200, 0.36, 0.35);
        return;
      }
    } catch (err) {
      console.warn('Web Audio API no inicializada:', err);
    }

    try {
      const audio = new Audio('/sounds/beep.mp3');
      audio.play().catch(e => console.warn('Autoplay de audio bloqueado por el navegador:', e));
    } catch (error) {
      console.warn('Error reproduciendo sonido:', error);
    }
  }, []);

  const handleRestTimerComplete = useCallback(() => {
    // API de Vibración (Patrón: vibra, pausa, vibra)
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([500, 200, 500]);
      } catch (e) {
        console.warn('Vibrate API no permitida por el dispositivo/navegador:', e);
      }
    }

    // Sonido (Beep)
    playTimerAlertSound();
  }, [playTimerAlertSound]);

  const restTimerStorageKey = `ec_rest_timer_${activeStudent?.id || student?.id || 'default'}`;

  const {
    secondsLeft: restTimer,
    isActive: isTimerActive,
    isPaused: isTimerPaused,
    start: startRestTimer,
    togglePause: togglePauseRestTimer,
    adjustSeconds: adjustRestTimer,
    stop: stopRestTimer
  } = useRestTimer({
    storageKey: restTimerStorageKey,
    onComplete: handleRestTimerComplete
  });

  useEffect(() => {
    loadStudentData();
  }, [student, authUser]);

  // 2. Fetch OBLIGATORIO del último pago en client_payments con esquema exacto
  const fetchUltimoPago = async (alumnoId) => {
    if (!alumnoId) return;
    try {
      const { data, error } = await supabase
        .from('client_payments')
        .select('monto')
        .eq('client_id', alumnoId) // Usando la columna correcta 'client_id'
        .order('fecha_pago', { ascending: false }) // Usando la columna correcta 'fecha_pago'
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error("Error al traer el pago:", error.message);
      } else if (data) {
        setMontoRealPagado(data.monto);
      }
    } catch (err) {
      console.error("Excepción en fetchUltimoPago:", err);
    }
  };

  useEffect(() => {
    const alumnoId = user?.id || student?.id || currentStudent?.id || (typeof window !== 'undefined' ? localStorage.getItem('active_student_id') : null);
    if (alumnoId) {
      fetchUltimoPago(alumnoId);
    }
  }, [user?.id, student?.id, currentStudent?.id]);

  // Consulta reactiva a Supabase para cargar el perfil del Coach
  useEffect(() => {
    let isMounted = true;
    async function fetchCoach() {
      try {
        const { data, error } = await supabase
          .from('coaches')
          .select('*')
          .limit(1)
          .maybeSingle();

        if (error) {
          console.error("Error de Supabase al traer coach:", error);
        } else if (data) {
          console.log("Coach data obtenida:", data);
          if (isMounted) {
            setCoachProfile(data);
            if (data.telefono) {
              setCoachPhone(data.telefono);
              try { localStorage.setItem('coach_phone', data.telefono); } catch {}
            }
            try { localStorage.setItem('coach_public_profile', JSON.stringify(data)); } catch {}
          }
        } else {
          console.warn("No se encontró ningún coach. Verifica las políticas RLS en Supabase.");
        }
      } catch (err) {
        console.error("Error de Supabase al traer coach:", err);
      }
    }

    fetchCoach();
    return () => { isMounted = false; };
  }, [currentStudent?.coach_id, student?.coach_id, authUser?.coach_id]);

  const loadStudentData = async () => {
    let target = currentStudent || student || authUser;
    if (!target?.id) {
      try {
        const stored = localStorage.getItem('alumno_session');
        if (stored) target = JSON.parse(stored);
      } catch {}
    }
    const studentId = target?.id || (typeof window !== 'undefined' ? localStorage.getItem('active_student_id') : null);
    if (!studentId) return;

    // Obligar a buscar el último pago en client_payments
    fetchUltimoPago(studentId);

    const r = await dataService.getRoutineForClient(studentId);
    const ev = await dataService.getEvaluations(studentId);
    const p = await dataService.getPayments(studentId);
    let studentPayments = (Array.isArray(p) ? p : []).filter(item => !item.client_id || item.client_id === studentId || item.client_name === target?.nombre_completo);

    // Rastrear el último pago real desde client_payments (Opción B)
    let latestPayment = null;
    try {
      const { data: payRows, error: payErr } = await supabase
        .from('client_payments')
        .select('*')
        .eq('client_id', studentId)
        .order('fecha_pago', { ascending: false })
        .limit(1);

      if (!payErr && Array.isArray(payRows) && payRows.length > 0) {
        latestPayment = payRows[0];
      } else if (payErr) {
        const { data: fallbackRows } = await supabase
          .from('client_payments')
          .select('*')
          .eq('client_id', studentId)
          .limit(5);

        if (Array.isArray(fallbackRows) && fallbackRows.length > 0) {
          fallbackRows.sort((a, b) => new Date(b.fecha_pago || b.fecha || b.created_at || 0) - new Date(a.fecha_pago || a.fecha || a.created_at || 0));
          latestPayment = fallbackRows[0];
        }
      }
    } catch (e) {
      console.warn('Error al obtener último pago de client_payments:', e);
    }

    if (!latestPayment && studentPayments.length > 0) {
      latestPayment = studentPayments[0];
    }

    if (!latestPayment) {
      try {
        const localPays = JSON.parse(localStorage.getItem(`ec_payments_${studentId}`) || '[]');
        if (Array.isArray(localPays) && localPays.length > 0) {
          latestPayment = localPays[0];
          if (studentPayments.length === 0) {
            studentPayments = localPays;
          }
        }
      } catch {}
    }

    setRoutine(r);
    setEvaluations(ev);
    setPayments(studentPayments);
    if (latestPayment) {
      setUltimoPago(latestPayment);
      if (latestPayment.monto != null) {
        const pMonto = Number(latestPayment.monto);
        if (!isNaN(pMonto) && pMonto > 0) {
          setUltimoMontoPagado(pMonto);
          setMontoRealPagado(pMonto);
        }
      }
    }

    try {
      const allPlans = await dataService.getMembershipPlans();
      if (Array.isArray(allPlans) && allPlans.length > 0) {
        const studentPlanId = target.plan_id || target.membership_plan_id;
        const studentPlanName = target.plan_actual || target.plan_nombre || target.plan_name || target.plan_type;
        const matched = allPlans.find(pl => 
          (studentPlanId && pl.id === studentPlanId) ||
          (studentPlanName && (
            String(pl.nombre || '').toLowerCase() === String(studentPlanName).toLowerCase() ||
            String(pl.tipo || '').toLowerCase() === String(studentPlanName).toLowerCase()
          ))
        );
        if (matched) {
          setCurrentPlan(matched);
        }
      }
    } catch (errPlan) {
      console.warn('Error cargando plan de membresía del alumno:', errPlan);
    }

    try {
      const sLogs = await dataService.getClientSessionLogs(studentId);
      setStudentSessionLogs(sLogs || []);
    } catch (errLogs) {
      console.warn('Error cargando historial de sesiones del alumno:', errLogs);
    } finally {
      setHasLoadedSessionLogs(true);
    }

    // Cargar ficha médica directamente desde Supabase sin confiar en flags ficticios
    try {
      if (studentId) {
        const cleanStudentId = String(studentId).trim();
        const { data: fichaReal, error: fichaError } = await supabase
          .from('medical_records')
          .select('*')
          .eq('client_id', cleanStudentId)
          .maybeSingle();

        if (fichaError) {
          console.warn('Error consultando ficha médica en Supabase:', fichaError);
        }

        const estaRealmenteCompleta = Boolean(
          fichaReal && (fichaReal.completada === true || fichaReal.declaracion_jurada === true)
        );

        if (estaRealmenteCompleta) {
          setMedicalRecord(fichaReal);
          setIsMedicalMandatory(false);
          setShowMedicalModal(false);
        } else {
          // La base de datos no tiene ficha completada para este alumno
          setMedicalRecord(fichaReal || null);
          setIsMedicalMandatory(true);
          setShowMedicalModal(true);
        }
      }
    } catch (e) {
      console.warn('Error cargando ficha médica en StudentPortal:', e);
      setIsMedicalMandatory(true);
      setShowMedicalModal(true);
    }

    const banks = dataService.getBankDetails();
    setBankDetails(banks);

    // Cargar dinámicamente los datos del coach desde Supabase
    try {
      const { data, error } = await supabase
        .from('coaches')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error("Error de Supabase al traer coach:", error);
      } else if (data) {
        console.log("Coach data obtenida:", data);
        setCoachProfile(data);
        try { localStorage.setItem('coach_public_profile', JSON.stringify(data)); } catch {}
        const fetchedPhone = data.telefono || data.whatsapp || data.phone || data.bank_details?.telefono;
        if (fetchedPhone) {
          setCoachPhone(fetchedPhone);
          try {
            localStorage.setItem('coach_phone', fetchedPhone);
            localStorage.setItem('coach_whatsapp', fetchedPhone);
          } catch {}
        }
        if (data.bank_details) {
          setBankDetails(prev => ({ ...prev, ...data.bank_details }));
        }
      } else {
        console.warn("No se encontró ningún coach. Verifica las políticas RLS en Supabase.");
        try {
          const cached = localStorage.getItem('coach_public_profile');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.role !== 'student' && !parsed.access_code) {
              setCoachProfile(parsed);
              if (parsed.telefono) setCoachPhone(parsed.telefono);
            }
          }
        } catch {}
      }
    } catch (coachErr) {
      console.error("Error de Supabase al traer coach:", coachErr);
    }

    // 1. Verificar si el campo fecha_inicio / fecha_inicio_rutina ya está definido
    let sDate = target.fecha_inicio || target.fecha_inicio_rutina;

    // Si no está en el prop, consultar en Supabase
    if (!sDate) {
      try {
        const { data: dbClient } = await supabase
          .from('clients')
          .select('fecha_inicio, fecha_inicio_rutina')
          .eq('id', studentId)
          .maybeSingle();

        if (dbClient) {
          sDate = dbClient.fecha_inicio || dbClient.fecha_inicio_rutina || null;
        }
      } catch (e) {
        console.warn('Error consultando fecha_inicio en clients:', e);
      }
    }

    if (!sDate) {
      sDate = await dataService.getRoutineStartDate(studentId);
    }
    if (!sDate) {
      try {
        const alumnoRaw = localStorage.getItem('alumno_session');
        if (alumnoRaw) {
          const parsed = JSON.parse(alumnoRaw);
          sDate = parsed.fecha_inicio || parsed.fecha_inicio_rutina || null;
        }
      } catch {}
    }
    if (!sDate) {
      sDate = localStorage.getItem(`ec_routine_start_${studentId}`);
    }

    if (sDate) {
      const normalized = String(sDate).split('T')[0];
      setStartDate(normalized);
      if (student) {
        student.fecha_inicio = normalized;
        student.fecha_inicio_rutina = normalized;
      }
      setShowStartDateModal(false);

      // Sincronizar alumno_session para que no se pierda al recargar
      try {
        const alumnoRaw = localStorage.getItem('alumno_session');
        if (alumnoRaw) {
          const parsed = JSON.parse(alumnoRaw);
          if (!parsed.fecha_inicio || !parsed.fecha_inicio_rutina) {
            parsed.fecha_inicio = normalized;
            parsed.fecha_inicio_rutina = normalized;
            localStorage.setItem('alumno_session', JSON.stringify(parsed));
          }
        }
      } catch {}
    } else {
      setStartDate(null);
      // Solo mostrar modal si hay una rutina asignada pendiente de inicio
      if (r) {
        setShowStartDateModal(true);
      } else {
        setShowStartDateModal(false);
      }
    }

    // 2. Consulta al historial del alumno para bloqueo diario basado en el tiempo (Bucle Semanal / Microciclo)
    try {
      // Obtener inicio del día actual (local)
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const todayDateStr = new Date().toISOString().split('T')[0];

      let logsHoy = [];
      try {
        const { data: entrenamientosDeHoyData, error: errSessions } = await supabase
          .from('training_sessions')
          .select('*')
          .eq('client_id', studentId)
          .gte('created_at', hoy.toISOString());

        if (!errSessions && Array.isArray(entrenamientosDeHoyData)) {
          logsHoy = entrenamientosDeHoyData;
        }
      } catch (errSupabase) {
        console.warn('Error consultando historial de hoy en Supabase:', errSupabase);
      }

      // Cargar sesiones históricas generales (incluye almacenamiento local y remoto)
      const allSessions = await dataService.getTrainingSessionsForClient(studentId);
      setTrainingSessions(allSessions || []);

      // Si por conectividad o caché local existen sesiones de hoy en allSessions, consolidarlas
      if (logsHoy.length === 0 && Array.isArray(allSessions)) {
        logsHoy = allSessions.filter(s => {
          const sDate = (s.fecha || s.created_at || '').split('T')[0];
          return sDate === todayDateStr && (s.completada === true || s.completada === undefined);
        });
      }

      setEntrenamientosDeHoy(logsHoy);

      const todayDone = logsHoy.map(s => s.routine_day_id || s.nombre_dia || s.dia_rutina).filter(Boolean);
      setCompletedSessionsToday(todayDone);
    } catch (e) {
      console.warn('Error cargando sesiones de hoy:', e);
    }
  };

  const handleConfirmStartDate = async () => {
    const activeStudentId = activeStudent.id || student?.id || currentStudent?.id || authUser?.id;
    if (!chosenStartDate || !activeStudentId) return;
    setIsSavingStartDate(true);
    try {
      // 1. Formato ISO estricto YYYY-MM-DD
      let isoDate;
      try {
        if (typeof chosenStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(chosenStartDate.trim())) {
          isoDate = chosenStartDate.trim();
        } else {
          const d = new Date(chosenStartDate);
          isoDate = !isNaN(d.getTime()) ? d.toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
        }
      } catch {
        isoDate = new Date().toISOString().split('T')[0];
      }

      // 2. Actualizar ambas columnas por compatibilidad en Supabase
      const { error } = await supabase
        .from('clients')
        .update({
          fecha_inicio: isoDate,
          fecha_inicio_rutina: isoDate
        })
        .eq('id', activeStudentId);

      // Si falla por columna no existente en schema cache (PGRST204), intentar individualmente
      if (error && (error.code === 'PGRST204' || error.message?.includes('column'))) {
        try {
          await supabase.from('clients').update({ fecha_inicio: isoDate }).eq('id', activeStudentId);
        } catch {}
        try {
          await supabase.from('clients').update({ fecha_inicio_rutina: isoDate }).eq('id', activeStudentId);
        } catch {}
      }

      // 3. Cuando no haya error (o tras guardar), actualizar estado local y cerrar modal de inmediato
      setShowStartDateModal(false);
      setStartDate(isoDate);

      // 4. Actualizar referencias en memoria
      if (student) {
        student.fecha_inicio = isoDate;
        student.fecha_inicio_rutina = isoDate;
      }
      setCurrentStudent(prev => prev ? { ...prev, fecha_inicio: isoDate, fecha_inicio_rutina: isoDate } : prev);

      // 5. Persistir en dataService y almacenamiento local para que no vuelva a abrir al recargar
      await dataService.updateRoutineStartDate(activeStudentId, isoDate);

      try {
        localStorage.setItem(`ec_routine_start_${activeStudentId}`, isoDate);
        const alumnoRaw = localStorage.getItem('alumno_session');
        const sessionObj = alumnoRaw ? JSON.parse(alumnoRaw) : (student || {});
        sessionObj.fecha_inicio = isoDate;
        sessionObj.fecha_inicio_rutina = isoDate;
        localStorage.setItem('alumno_session', JSON.stringify(sessionObj));
      } catch (e) {
        console.warn('Error guardando alumno_session:', e);
      }
    } catch (err) {
      console.error('Error guardando fecha de inicio:', err);
      // Garantizar que no quede bloqueado
      setShowStartDateModal(false);
    } finally {
      setIsSavingStartDate(false);
    }
  };

  const hasRoutine = Boolean(routine && routine.dias && routine.dias.length > 0);
  const totalWeeks = routine?.total_weeks || 1;

  const currentWeekDays = useMemo(() => {
    if (!hasRoutine) return [];
    if (totalWeeks <= 1) return routine.dias;
    const filtered = routine.dias.filter(d => (d.week_number || 1) === selectedWeek);
    return filtered.length > 0 ? filtered : routine.dias;
  }, [hasRoutine, routine, totalWeeks, selectedWeek]);

  const currentDay = hasRoutine && currentWeekDays[selectedDayIndex] ? currentWeekDays[selectedDayIndex] : (currentWeekDays[0] || null);

  // Clave única por alumno, rutina y día para persistencia automática en localStorage
  const activeStudentId = student?.id || currentStudent?.id || authUser?.id;
  const activeRoutineId = routine?.id;
  const activeDayKey = currentDay
    ? (totalWeeks > 1
        ? `w${selectedWeek}_${currentDay.id || selectedDayIndex}`
        : (currentDay.id || `day_${selectedDayIndex}`))
    : null;
  const workoutDraftKey = (activeStudentId && activeRoutineId && activeDayKey)
    ? `workout_draft_${activeStudentId}_${activeRoutineId}_${activeDayKey}`
    : null;
  const activeSessionResumeKey = (activeStudentId && activeRoutineId)
    ? `workout_active_session_${activeStudentId}_${activeRoutineId}`
    : null;

  // Semana actual en curso del ciclo de la rutina
  const currentActiveWeek = useMemo(
    () => calculateCurrentWeekNumber(startDate, totalWeeks),
    [startDate, totalWeeks]
  );

  // b) El alumno está visualizando una semana anterior a la semana actual en curso
  const isPastWeek = totalWeeks > 1 && selectedWeek < currentActiveWeek;

  // Identificador único y estable por ejercicio (evita colisiones si item.id falta o se repite)
  const getExerciseKey = (item, itemIdx) =>
    item?.id ? String(item.id) : `ex-${itemIdx}-${item?.exercise_id || item?.exercise?.id || itemIdx}`;

  // Al seleccionar un día o navegar por las semanas de la rutina, consultar session_logs en Supabase
  // para verificar en tiempo real si ese día de esa semana ya fue finalizado por el alumno.
  useEffect(() => {
    if (!activeStudentId || activeSection !== 'routine') return;
    let isCancelled = false;

    const refreshSessionLogs = async () => {
      try {
        const freshLogs = await dataService.getClientSessionLogs(activeStudentId);
        if (!isCancelled && Array.isArray(freshLogs)) {
          setStudentSessionLogs(freshLogs);
        }
      } catch (err) {
        console.warn('[StudentPortal] Error verificando session_logs del día/semana:', err);
      } finally {
        if (!isCancelled) {
          setHasLoadedSessionLogs(true);
        }
      }
    };

    refreshSessionLogs();
    return () => {
      isCancelled = true;
    };
  }, [activeStudentId, activeSection, selectedWeek, selectedDayIndex]);

  // Busca en session_logs si un día específico de una semana específica ya fue finalizado
  const findCompletedSessionForDay = useCallback((dia, dayIndex, targetWeek) => {
    if (!dia || !Array.isArray(studentSessionLogs) || studentSessionLogs.length === 0) {
      return null;
    }

    const weekDaysList = totalWeeks > 1
      ? (routine?.dias || []).filter(d => (d.week_number || 1) === targetWeek)
      : (routine?.dias || []);
    const activeWeekDays = weekDaysList.length > 0 ? weekDaysList : (routine?.dias || []);

    const dayId = dia.id ? String(dia.id) : null;
    const fallbackDayId = `dia-${dayIndex + 1}`;
    const dayNameNorm = normalizeMatchText(dia.dia || `Día ${dayIndex + 1}`);
    const dayLabelNorm = normalizeMatchText(`Día ${dayIndex + 1}`);
    const dayWeekRaw = dia.dia_semana || (dia.dia?.includes('(') ? dia.dia.split('(')[1].split(')')[0] : dia.dia?.split(':')[0]) || '';
    const dayWeekNorm = normalizeMatchText(dayWeekRaw);

    const matchesDayLabel = (rawLabel) => {
      const norm = normalizeMatchText(rawLabel);
      if (!norm) return false;
      return (
        norm === normalizeMatchText(dayId) ||
        norm === normalizeMatchText(fallbackDayId) ||
        norm === dayNameNorm ||
        norm === dayLabelNorm ||
        (dayWeekNorm && norm === dayWeekNorm) ||
        (dayNameNorm && norm.includes(dayNameNorm)) ||
        (dayLabelNorm && norm.includes(dayLabelNorm))
      );
    };

    const currentWeekRange = totalWeeks <= 1 ? getCurrentCalendarWeekRange() : null;

    // Precalcular set de nombres de ejercicios para emparejamiento legado si faltan columnas de día
    const dayExerciseSets = activeWeekDays.map((d) => new Set(
      (d?.ejercicios || [])
        .map(ex => normalizeMatchText(ex?.exercise?.nombre || ex?.nombre))
        .filter(Boolean)
    ));
    const thisDayExSet = dayExerciseSets[dayIndex] || new Set();

    for (const sess of studentSessionLogs) {
      if (!sess || !sess.fecha) continue;
      const meta = parseSessionMeta(sess);

      // 1. Si el log pertenece explícitamente a otra rutina, omitir
      if (meta.routineId && activeRoutineId && String(meta.routineId) !== String(activeRoutineId)) {
        continue;
      }

      // 2. Filtrar por semana
      if (totalWeeks > 1) {
        let sessWeek = meta.weekNumber;
        // En registros legados sin metadatos de día/rutina, week_number=1 puede ser el DEFAULT de la BD:
        // inferir semana real a partir de fecha vs startDate cuando esté disponible
        if ((!meta.hasExplicitMeta && (!sessWeek || sessWeek === 1)) && startDate) {
          const inferred = inferWeekNumberFromDate(sess.fecha, startDate, totalWeeks);
          if (inferred !== null) {
            sessWeek = inferred;
          }
        }
        if ((sessWeek || 1) !== targetWeek) {
          continue;
        }
      } else {
        // Rutina semanal (1 semana): una sesión bloquea su día dentro de la semana calendario actual (Lun-Dom)
        const sessMs = new Date(sess.fecha).getTime();
        if (isNaN(sessMs) || sessMs < currentWeekRange.startMs || sessMs > currentWeekRange.endMs) {
          continue;
        }
      }

      // 3. Emparejamiento exacto (Nivel 1: columnas o [Meta:...] explícitos)
      if (meta.routineDayId) {
        if (meta.routineDayId === dayId || meta.routineDayId === fallbackDayId) {
          return sess;
        }
        continue;
      }

      if (meta.dayName) {
        if (matchesDayLabel(meta.dayName)) {
          return sess;
        }
        continue;
      }

      // 4. Emparejamiento legado (Nivel 2: para sesiones anteriores a la migración de metadatos)
      const sessDateKey = getLocalDateKey(sess.fecha);
      const sameDateTrainingLogs = (trainingSessions || []).filter((ts) => {
        if (!ts || (ts.completada === false)) return false;
        if (totalWeeks > 1 && ts.week_number && Number(ts.week_number) !== targetWeek) return false;
        return getLocalDateKey(ts.fecha || ts.created_at) === sessDateKey;
      });

      if (sameDateTrainingLogs.length > 0) {
        const matchedTs = sameDateTrainingLogs.some((ts) => {
          if (ts.routine_day_id && (ts.routine_day_id === dayId || ts.routine_day_id === fallbackDayId)) {
            return true;
          }
          return matchesDayLabel(ts.nombre_dia || ts.dia_rutina);
        });
        if (matchedTs) {
          return sess;
        }
        // Si en esa fecha hay training_sessions para OTRO día explícito, no asignar a este día
        const belongsToOtherDay = sameDateTrainingLogs.some((ts) =>
          Boolean(ts.routine_day_id || ts.nombre_dia || ts.dia_rutina)
        );
        if (belongsToOtherDay) {
          continue;
        }
      }

      // Respaldo final legado: superposición de nombres de ejercicios con los días de esa semana
      const loggedExNames = Array.from(new Set(
        normalizeSessionExerciseLogs(sess.session_exercise_logs || [])
          .map(l => normalizeMatchText(l.exercise_name))
          .filter(Boolean)
      ));

      if (loggedExNames.length > 0 && thisDayExSet.size > 0) {
        const scores = dayExerciseSets.map((exSet) => {
          if (exSet.size === 0) return 0;
          const hits = loggedExNames.filter(name => exSet.has(name)).length;
          return hits / loggedExNames.length;
        });
        const thisScore = scores[dayIndex] || 0;
        const maxScore = Math.max(...scores);
        const bestCount = scores.filter(s => s === maxScore && s > 0).length;
        if (thisScore >= 0.6 && thisScore === maxScore && bestCount === 1) {
          return sess;
        }
      }
    }

    return null;
  }, [studentSessionLogs, trainingSessions, routine, totalWeeks, activeRoutineId, startDate]);

  // a) Existe un registro finalizado en session_logs para este día y semana
  const matchedSessionLog = useMemo(() => {
    if (!currentDay) return null;
    return findCompletedSessionForDay(currentDay, selectedDayIndex, selectedWeek);
  }, [currentDay, selectedDayIndex, selectedWeek, findCompletedSessionForDay]);

  const isSessionCompleted = Boolean(matchedSessionLog);

  // Modo Solo Lectura estricto: sesión ya finalizada en session_logs O semana anterior a la actual
  const isReadOnly = isSessionCompleted || isPastWeek;

  // Normalizar los session_exercise_logs de la sesión finalizada para mostrar datos reales y "No realizado"
  const normalizedMatchedSessionLogs = useMemo(() => {
    if (!matchedSessionLog?.session_exercise_logs) return [];
    return normalizeSessionExerciseLogs(matchedSessionLog.session_exercise_logs);
  }, [matchedSessionLog]);

  const readOnlyExerciseDataByKey = useMemo(() => {
    if (!matchedSessionLog || !currentDay?.ejercicios) return null;

    const queueByName = new Map();
    normalizedMatchedSessionLogs.forEach((row) => {
      const key = normalizeMatchText(row.exercise_name);
      if (!key) return;
      if (!queueByName.has(key)) queueByName.set(key, []);
      queueByName.get(key).push(row);
    });

    const result = {};
    (currentDay.ejercicios || []).forEach((item, itemIdx) => {
      const exKey = getExerciseKey(item, itemIdx);
      const totalSets = Math.max(1, parseInt(item.series, 10) || 1);
      const exNameNorm = normalizeMatchText(item.exercise?.nombre || item.nombre);
      const availableRows = queueByName.get(exNameNorm) || [];
      const consumedRows = availableRows.splice(0, totalSets);
      const completedRows = consumedRows.filter(isExerciseLogCompleted);

      const setsByIdx = {};
      consumedRows.forEach((row, idx) => {
        const targetIdx = (
          typeof row.set_number === 'number' &&
          row.set_number >= 1 &&
          row.set_number <= totalSets &&
          !setsByIdx[row.set_number - 1]
        ) ? (row.set_number - 1) : idx;
        setsByIdx[targetIdx] = row;
      });

      const savedIntensity = completedRows.find(r => r.actual_intensity)?.actual_intensity || '';

      result[exKey] = {
        isExerciseDone: completedRows.length > 0,
        completedSetsCount: completedRows.length,
        totalSets,
        setsByIdx,
        actualIntensity: savedIntensity
      };
    });

    return result;
  }, [matchedSessionLog, normalizedMatchedSessionLogs, currentDay]);

  // Cerrar modales de finalización automáticamente si la vista entra en Modo Solo Lectura
  useEffect(() => {
    if (isReadOnly) {
      setShowFinishConfirmModal(false);
      setShowIncompleteWarningModal(false);
    }
  }, [isReadOnly]);

  // Nombres únicos de los ejercicios del día actual (clave estable para evitar re-fetches innecesarios)
  const dayExerciseNames = useMemo(() => {
    const list = currentDay?.ejercicios || [];
    return Array.from(
      new Set(
        list
          .map(item => String(item?.exercise?.nombre || item?.nombre || '').trim())
          .filter(Boolean)
      )
    );
  }, [currentDay]);

  const dayExerciseNamesKey = dayExerciseNames.join('||');

  // Consulta optimizada en UNA sola llamada (session_exercise_logs con .in) para la última marca de cada ejercicio
  // Solo se ejecuta cuando el día NO está en modo solo lectura
  useEffect(() => {
    if (activeSection !== 'routine' || isReadOnly || !activeStudentId || dayExerciseNames.length === 0) {
      if (isReadOnly) setLastExerciseMarks({});
      return;
    }

    let isCancelled = false;

    const fetchPreviousMarks = async () => {
      try {
        const marks = await dataService.getLastExerciseMarks(activeStudentId, dayExerciseNames);
        if (!isCancelled) {
          setLastExerciseMarks(marks || {});
        }
      } catch (err) {
        console.warn('[StudentPortal] Error cargando última marca por ejercicio:', err);
      }
    };

    fetchPreviousMarks();
    return () => {
      isCancelled = true;
    };
  }, [activeSection, isReadOnly, activeStudentId, dayExerciseNamesKey]);

  // Combina la consulta optimizada con cualquier coincidencia insensible a mayúsculas ya presente en studentSessionLogs
  const effectiveLastExerciseMarks = useMemo(() => {
    if (isReadOnly || dayExerciseNames.length === 0) return {};
    const targetNormSet = new Set(dayExerciseNames.map(normalizeExerciseLookupKey));
    const fallbackMarks = Array.isArray(studentSessionLogs) && studentSessionLogs.length > 0
      ? buildLastExerciseMarksMap(studentSessionLogs, targetNormSet)
      : {};
    return {
      ...fallbackMarks,
      ...lastExerciseMarks
    };
  }, [isReadOnly, dayExerciseNames, studentSessionLogs, lastExerciseMarks]);

  useEffect(() => {
    if (routine) {
      const totWeeks = routine.total_weeks || 1;
      const activeW = (totWeeks > 1 && startDate)
        ? calculateCurrentWeekNumber(startDate, totWeeks)
        : 1;

      // Si existe un borrador de entrenamiento activo sin finalizar (y NO pertenece a una semana pasada), restaurar semana y día
      if (activeSessionResumeKey && !restoredActiveSessionRef.current) {
        restoredActiveSessionRef.current = true;
        try {
          const raw = localStorage.getItem(activeSessionResumeKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            const draftWeek = typeof parsed?.selectedWeek === 'number' ? parsed.selectedWeek : 1;
            const isDraftFromPastWeek = totWeeks > 1 && draftWeek < activeW;
            if (!isDraftFromPastWeek && parsed?.draftKey && localStorage.getItem(parsed.draftKey)) {
              if (typeof parsed.selectedWeek === 'number' && parsed.selectedWeek >= 1) {
                setSelectedWeek(parsed.selectedWeek);
              }
              if (typeof parsed.selectedDayIndex === 'number' && parsed.selectedDayIndex >= 0) {
                setSelectedDayIndex(parsed.selectedDayIndex);
              }
              setActiveSection('routine');
              return;
            }
          }
        } catch {}
      }

      setSelectedWeek(activeW);
    }
  }, [routine, startDate, activeSessionResumeKey]);

  // Restaurar borrador desde localStorage al montar o al cambiar de día/semana
  // REGLA ESTRICTA: cuando isReadOnly === true, NO leer ni escribir borradores en localStorage
  useEffect(() => {
    if (!workoutDraftKey || !hasLoadedSessionLogs) return;

    if (isReadOnly) {
      loadedDraftKeyRef.current = null;
      setCompletedSets({});
      setExerciseLogs({});
      setDropSets({});
      setSessionComments('');
      setSessionDifficulty('');
      workoutStateRef.current = {
        completedSets: {},
        exerciseLogs: {},
        dropSets: {},
        sessionComments: '',
        sessionDifficulty: ''
      };
      return;
    }

    if (loadedDraftKeyRef.current === workoutDraftKey) return;

    try {
      const savedRaw = localStorage.getItem(workoutDraftKey);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        const restoredSets = (parsed?.completedSets && typeof parsed.completedSets === 'object') ? parsed.completedSets : {};
        const restoredLogs = (parsed?.exerciseLogs && typeof parsed.exerciseLogs === 'object') ? parsed.exerciseLogs : {};
        const restoredDrops = (parsed?.dropSets && typeof parsed.dropSets === 'object') ? parsed.dropSets : {};
        const restoredComments = typeof parsed?.sessionComments === 'string' ? parsed.sessionComments : '';
        const restoredDifficulty = typeof parsed?.sessionDifficulty === 'string' ? parsed.sessionDifficulty : '';
        setCompletedSets(restoredSets);
        setExerciseLogs(restoredLogs);
        setDropSets(restoredDrops);
        setSessionComments(restoredComments);
        setSessionDifficulty(restoredDifficulty);
        workoutStateRef.current = {
          completedSets: restoredSets,
          exerciseLogs: restoredLogs,
          dropSets: restoredDrops,
          sessionComments: restoredComments,
          sessionDifficulty: restoredDifficulty
        };
      } else {
        setCompletedSets({});
        setExerciseLogs({});
        setDropSets({});
        setSessionComments('');
        setSessionDifficulty('');
        workoutStateRef.current = {
          completedSets: {},
          exerciseLogs: {},
          dropSets: {},
          sessionComments: '',
          sessionDifficulty: ''
        };
      }
    } catch (err) {
      console.warn('[StudentPortal] Error restaurando borrador de entrenamiento:', err);
      setCompletedSets({});
      setExerciseLogs({});
      setDropSets({});
      setSessionComments('');
      setSessionDifficulty('');
      workoutStateRef.current = {
        completedSets: {},
        exerciseLogs: {},
        dropSets: {},
        sessionComments: '',
        sessionDifficulty: ''
      };
    }

    loadedDraftKeyRef.current = workoutDraftKey;
  }, [workoutDraftKey, isReadOnly, hasLoadedSessionLogs]);

  // Guardar borrador inmediatamente en localStorage en cada interacción del alumno
  const saveWorkoutDraftImmediate = (nextPartial = {}) => {
    if (!workoutDraftKey || isReadOnly || isSessionCompleted || isPastWeek) return;
    const merged = {
      completedSets: nextPartial.completedSets !== undefined ? nextPartial.completedSets : workoutStateRef.current.completedSets,
      exerciseLogs: nextPartial.exerciseLogs !== undefined ? nextPartial.exerciseLogs : workoutStateRef.current.exerciseLogs,
      dropSets: nextPartial.dropSets !== undefined ? nextPartial.dropSets : workoutStateRef.current.dropSets,
      sessionComments: nextPartial.sessionComments !== undefined ? nextPartial.sessionComments : workoutStateRef.current.sessionComments,
      sessionDifficulty: nextPartial.sessionDifficulty !== undefined ? nextPartial.sessionDifficulty : workoutStateRef.current.sessionDifficulty,
      updatedAt: new Date().toISOString()
    };
    workoutStateRef.current = {
      completedSets: merged.completedSets,
      exerciseLogs: merged.exerciseLogs,
      dropSets: merged.dropSets,
      sessionComments: merged.sessionComments,
      sessionDifficulty: merged.sessionDifficulty
    };
    try {
      localStorage.setItem(workoutDraftKey, JSON.stringify(merged));
      if (activeSessionResumeKey) {
        localStorage.setItem(activeSessionResumeKey, JSON.stringify({
          draftKey: workoutDraftKey,
          selectedWeek,
          selectedDayIndex,
          updatedAt: merged.updatedAt
        }));
      }
    } catch (e) {
      console.warn('[StudentPortal] Error guardando borrador de entrenamiento en localStorage:', e);
    }
  };

  const updateExerciseLogField = (fieldKey, value) => {
    if (isReadOnly) return;
    const nextLogs = {
      ...workoutStateRef.current.exerciseLogs,
      [fieldKey]: value
    };
    setExerciseLogs(nextLogs);
    saveWorkoutDraftImmediate({ exerciseLogs: nextLogs });
  };

  const handleAddDropSet = (exKey, setIdx) => {
    if (isReadOnly) return;
    const key = `${exKey}-${setIdx}`;
    const currentDrops = workoutStateRef.current.dropSets[key] || [];
    const newDrop = {
      id: `drop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      peso: '',
      reps: ''
    };
    const nextDropSets = {
      ...workoutStateRef.current.dropSets,
      [key]: [...currentDrops, newDrop]
    };
    setDropSets(nextDropSets);
    saveWorkoutDraftImmediate({ dropSets: nextDropSets });
  };

  const handleUpdateDropSet = (exKey, setIdx, dropIdx, field, rawValue) => {
    if (isReadOnly) return;
    const sanitized = field === 'peso'
      ? String(rawValue).replace(/[^0-9.,]/g, '')
      : String(rawValue).replace(/[^0-9]/g, '');
    const key = `${exKey}-${setIdx}`;
    const currentDrops = workoutStateRef.current.dropSets[key] || [];
    const updatedList = currentDrops.map((d, idx) =>
      idx === dropIdx ? { ...d, [field]: sanitized } : d
    );
    const nextDropSets = {
      ...workoutStateRef.current.dropSets,
      [key]: updatedList
    };
    setDropSets(nextDropSets);
    saveWorkoutDraftImmediate({ dropSets: nextDropSets });
  };

  const handleRemoveDropSet = (exKey, setIdx, dropIdx) => {
    if (isReadOnly) return;
    const key = `${exKey}-${setIdx}`;
    const currentDrops = workoutStateRef.current.dropSets[key] || [];
    const updatedList = currentDrops.filter((_, idx) => idx !== dropIdx);
    const nextDropSets = {
      ...workoutStateRef.current.dropSets,
      [key]: updatedList
    };
    setDropSets(nextDropSets);
    saveWorkoutDraftImmediate({ dropSets: nextDropSets });
  };

  const updateSessionComments = (value) => {
    if (isReadOnly) return;
    setSessionComments(value);
    saveWorkoutDraftImmediate({ sessionComments: value });
  };

  const updateSessionDifficulty = (value) => {
    if (isReadOnly) return;
    setSessionDifficulty(value);
    saveWorkoutDraftImmediate({ sessionDifficulty: value });
  };

  const toggleSetCompleted = (exerciseId, setIdx, restParam = 90, shouldStartTimer = true) => {
    if (isReadOnly) return;
    const key = `${exerciseId}-${setIdx}`;
    const willBeDone = !workoutStateRef.current.completedSets[key];
    const nextCompleted = {
      ...workoutStateRef.current.completedSets,
      [key]: willBeDone
    };

    setCompletedSets(nextCompleted);
    saveWorkoutDraftImmediate({ completedSets: nextCompleted });

    // Auto-Rest Timer: iniciar al marcar la serie como completada (en superseries, solo en el último ejercicio del bloque)
    if (willBeDone && shouldStartTimer) {
      const rawSec = typeof restParam === 'number'
        ? restParam
        : (parseInt(String(restParam || '').replace(/\D/g, ''), 10) || 90);
      const descansoSugerido = rawSec > 0 ? rawSec : 90;
      unlockTimerAudio();
      startRestTimer(descansoSugerido);
    }
  };

  // Estadísticas en tiempo real de ejercicios/series completados del día actual
  const exerciseCompletionStats = useMemo(() => {
    const list = currentDay?.ejercicios || [];
    let fullyCompletedExercises = 0;
    let partialExercises = 0;
    let unstartedExercises = 0;
    let totalSetsAll = 0;
    let completedSetsAll = 0;
    const incompleteExercisesList = [];

    list.forEach((item, itemIdx) => {
      const exKey = getExerciseKey(item, itemIdx);
      const totalSets = Math.max(1, parseInt(item.series, 10) || 1);
      totalSetsAll += totalSets;
      let doneCount = 0;
      for (let sIdx = 0; sIdx < totalSets; sIdx++) {
        if (completedSets[`${exKey}-${sIdx}`]) doneCount++;
      }
      completedSetsAll += doneCount;
      if (doneCount === totalSets) {
        fullyCompletedExercises++;
      } else {
        if (doneCount > 0) partialExercises++;
        else unstartedExercises++;
        incompleteExercisesList.push({
          name: item.exercise?.nombre || `Ejercicio ${itemIdx + 1}`,
          doneSets: doneCount,
          totalSets
        });
      }
    });

    const incompleteExercisesCount = list.length - fullyCompletedExercises;
    const startedExercisesCount = fullyCompletedExercises + partialExercises;
    return {
      totalExercises: list.length,
      fullyCompletedExercises,
      partialExercises,
      unstartedExercises,
      startedExercisesCount,
      incompleteExercisesCount,
      incompleteExercisesList,
      totalSetsAll,
      completedSetsAll,
      missingSetsCount: totalSetsAll - completedSetsAll
    };
  }, [currentDay, completedSets]);

  // Validación previa al tocar "Finalizar y Guardar Sesión"
  const handleRequestFinishWorkout = () => {
    if (!currentDay || isReadOnly || isSessionCompleted || isPastWeek || isFinishingWorkout) return;
    if (exerciseCompletionStats.completedSetsAll === 0 || exerciseCompletionStats.incompleteExercisesCount > 0) {
      setShowIncompleteWarningModal(true);
    } else {
      setShowFinishConfirmModal(true);
    }
  };

  const handleConfirmFinishWorkout = async () => {
    // Doble seguridad: imposible repetir o reenviar una sesión finalizada o de semana anterior
    if (!currentDay || isReadOnly || isSessionCompleted || isPastWeek || isFinishingWorkout) return;

    // 1. Filtrar estrictamente: SOLO incluir las series/ejercicios que el alumno marcó como completados
    const exercisesForLog = [];

    (currentDay.ejercicios || []).forEach((item, itemIdx) => {
      const exKey = getExerciseKey(item, itemIdx);
      const totalSets = Math.max(1, parseInt(item.series, 10) || 1);

      for (let sIdx = 0; sIdx < totalSets; sIdx++) {
        const isDone = Boolean(completedSets[`${exKey}-${sIdx}`]);
        if (!isDone) continue;

        // Buscar valores específicos ingresados para esta serie (preservando null si queda vacío, nunca forzar 0)
        const setPesoInput = exerciseLogs[`${exKey}_set_${sIdx}_peso`];
        const setRepsInput = exerciseLogs[`${exKey}_set_${sIdx}_reps`];

        const rawWeightSource = (setPesoInput !== undefined && String(setPesoInput).trim() !== '')
          ? setPesoInput
          : ((exerciseLogs[`${exKey}_peso`] !== undefined && String(exerciseLogs[`${exKey}_peso`]).trim() !== '')
            ? exerciseLogs[`${exKey}_peso`]
            : item.peso_sugerido);
        const actualWeight = parseOptionalWeight(rawWeightSource);

        const actualReps = (setRepsInput !== undefined && String(setRepsInput).trim() !== '')
          ? setRepsInput
          : ((exerciseLogs[`${exKey}_reps`] !== undefined && String(exerciseLogs[`${exKey}_reps`]).trim() !== '')
            ? exerciseLogs[`${exKey}_reps`]
            : (item.repeticiones || 10));

        const actualIntensity = (
          exerciseLogs[`${exKey}_actual_intensity`] !== undefined && exerciseLogs[`${exKey}_actual_intensity`] !== ''
        ) ? exerciseLogs[`${exKey}_actual_intensity`] : (exerciseLogs[`${exKey}_intensity`] || '');

        const recommendedIntensity = item.recommended_intensity || item.intensidad_recomendada || '';

        // Bajadas (Drop Sets) cargadas por el alumno para esta serie
        const rawDrops = dropSets[`${exKey}-${sIdx}`] || [];
        const cleanBajadas = rawDrops
          .map(d => ({
            peso: parseOptionalWeight(d.peso),
            reps: parseOptionalInt(d.reps)
          }))
          .filter(d => d.peso !== null || d.reps !== null);

        exercisesForLog.push({
          exercise_name: item.exercise?.nombre || 'Ejercicio',
          prescribed_sets: totalSets,
          prescribed_reps: item.repeticiones,
          prescribed_weight: item.peso_sugerido,
          actual_sets: 1,
          actual_reps: actualReps,
          actual_weight: actualWeight,
          recommended_intensity: recommendedIntensity,
          actual_intensity: actualIntensity,
          set_number: sIdx + 1,
          bajadas: cleanBajadas,
          completado: true,
          is_completed: true
        });
      }
    });

    // Bloqueo de seguridad: nunca enviar un entrenamiento con 0 ejercicios/series marcados
    if (exercisesForLog.length === 0) {
      setShowFinishConfirmModal(false);
      setShowIncompleteWarningModal(true);
      return;
    }

    setIsFinishingWorkout(true);
    const dayLabel = `Día ${selectedDayIndex + 1}`;
    const today = new Date().toISOString().split('T')[0];
    const dayId = currentDay.id || `dia-${selectedDayIndex + 1}`;
    const studentId = student?.id || currentStudent?.id;

    try {
      // 2. Guardar en session_logs y session_exercise_logs ÚNICAMENTE lo marcado como completado
      const saveRes = await dataService.saveWorkoutSession({
        clientId: studentId,
        routineId: activeRoutineId,
        routineDayId: dayId,
        dayName: currentDay.dia || dayLabel,
        weekNumber: selectedWeek,
        comentarios: sessionComments,
        dificultad: sessionDifficulty,
        exercises: exercisesForLog
      });

      if (saveRes?.error) {
        throw saveRes.error;
      }

      if (saveRes?.data) {
        setStudentSessionLogs(prev => [saveRes.data, ...prev]);
      }

      // 3. Registrar en training_sessions para preservar estadísticas de asistencia y calendario
      const recorded = await dataService.recordTrainingSession({
        clientId: studentId,
        nombreDia: dayLabel,
        diaRutina: dayLabel,
        dayId: dayId,
        routineDayId: dayId,
        weekNumber: selectedWeek,
        fecha: today,
        completada: true
      });

      if (recorded) {
        setTrainingSessions(prev => [recorded, ...prev]);
        setEntrenamientosDeHoy(prev => [recorded, ...prev]);
      }

      // 4. Eliminar borrador de localStorage ÚNICAMENTE cuando se guardó con éxito en Supabase
      try {
        if (workoutDraftKey) {
          localStorage.removeItem(workoutDraftKey);
        }
        if (activeSessionResumeKey) {
          localStorage.removeItem(activeSessionResumeKey);
        }
      } catch (e) {
        console.warn('[StudentPortal] No se pudo limpiar el borrador tras guardar:', e);
      }
      stopRestTimer();

      setCompletedSessionsToday(prev => [...prev, dayId, dayLabel, currentDay.dia].filter(Boolean));
      setSessionComments('');
      setSessionDifficulty('');
      workoutStateRef.current.sessionComments = '';
      workoutStateRef.current.sessionDifficulty = '';
      setShowFinishConfirmModal(false);
      setShowIncompleteWarningModal(false);
      // Abrir modal de celebración con la tarjeta personalizada para Stories (solo ejercicios realizados)
      handleOpenShareSummaryModal(saveRes?.data);
    } catch (err) {
      console.error('Error al registrar finalización de entreno:', err);
      alert('Hubo un error al guardar el entreno en el servidor. Tu progreso sigue guardado en este dispositivo para que puedas reintentar.');
    } finally {
      setIsFinishingWorkout(false);
    }
  };

  const handleOpenShareSummaryModal = async (savedSessionOverride = null) => {
    if (!currentDay) return;
    setShowShareModal(true);
    setIsGeneratingShareImage(true);
    setShareFeedback(null);

    try {
      // Helper robusto para calcular reps limpias (evita multiplicar "10-12" como 1012 reps)
      const parseCleanReps = (val) => {
        if (typeof val === 'number') {
          return isNaN(val) ? 10 : Math.max(0, Math.min(150, Math.round(val)));
        }
        if (!val) return 0;
        const matches = String(val).match(/\d+/g);
        if (!matches || matches.length === 0) return 0;
        const nums = matches.map(n => parseInt(n, 10)).filter(n => !isNaN(n) && n > 0 && n <= 150);
        if (nums.length === 0) return 0;
        return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
      };

      // Helper robusto para calcular peso limpio en kg
      const parseCleanWeight = (val) => {
        if (typeof val === 'number') {
          return isNaN(val) ? 0 : Math.max(0, Math.min(1000, val));
        }
        if (!val) return 0;
        const match = String(val).replace(',', '.').match(/[-+]?[0-9]*\.?[0-9]+/);
        if (!match) return 0;
        const num = parseFloat(match[0]);
        return isNaN(num) ? 0 : Math.max(0, Math.min(1000, num));
      };

      const rawPersistedSource = savedSessionOverride?.session_exercise_logs
        || (normalizedMatchedSessionLogs.length > 0 ? normalizedMatchedSessionLogs : null);
      const persistedLogsSource = rawPersistedSource ? normalizeSessionExerciseLogs(rawPersistedSource) : null;

      // 1. Mapear SOLO datos realmente ejecutados (incluyendo volumen de bajadas/drop sets)
      let totalCompletedSetsCount = 0;
      let totalCalculatedVolume = 0;
      let totalCalculatedReps = 0;
      let completedExercisesNum = 0;
      const exercisesSummary = [];

      if (persistedLogsSource && Array.isArray(persistedLogsSource) && persistedLogsSource.length > 0) {
        const grouped = new Map();
        persistedLogsSource.forEach((log) => {
          if (!isExerciseLogCompleted(log)) return;
          const name = log.exercise_name || 'Ejercicio';
          if (!grouped.has(name)) grouped.set(name, []);
          grouped.get(name).push(log);
        });

        grouped.forEach((setsArr, exName) => {
          let maxWeight = 0;
          let lastReps = 0;
          setsArr.forEach(s => {
            totalCompletedSetsCount += (parseInt(s.actual_sets, 10) || 1);
            const w = parseCleanWeight(s.actual_weight);
            const r = parseCleanReps(s.actual_reps);
            if (w > maxWeight) maxWeight = w;
            totalCalculatedVolume += computeSetVolumeWithDrops(s);
            if (r > 0) {
              lastReps = r;
              totalCalculatedReps += r;
            }
            (s.bajadas || []).forEach(b => {
              const br = parseCleanReps(b.reps);
              if (br > 0) totalCalculatedReps += br;
            });
          });
          completedExercisesNum++;
          exercisesSummary.push({
            name: exName,
            muscleGroup: '',
            totalSets: setsArr.length,
            reps: lastReps || '-',
            weight: maxWeight > 0 ? maxWeight : null
          });
        });
      } else {
        (currentDay.ejercicios || []).forEach((item, itemIdx) => {
          const exKey = getExerciseKey(item, itemIdx);
          const itemSets = Math.max(1, parseInt(item.series, 10) || 1);
          let completedInThisExercise = 0;
          let maxWeight = 0;
          let lastReps = 0;

          for (let sIdx = 0; sIdx < itemSets; sIdx++) {
            const isDone = Boolean(completedSets[`${exKey}-${sIdx}`]);
            if (isDone) {
              completedInThisExercise++;
              totalCompletedSetsCount++;

              const setPesoInput = exerciseLogs[`${exKey}_set_${sIdx}_peso`];
              const setRepsInput = exerciseLogs[`${exKey}_set_${sIdx}_reps`];
              const weightVal = (setPesoInput !== undefined && setPesoInput !== '')
                ? parseCleanWeight(setPesoInput)
                : ((exerciseLogs[`${exKey}_peso`] !== undefined && exerciseLogs[`${exKey}_peso`] !== '')
                  ? parseCleanWeight(exerciseLogs[`${exKey}_peso`])
                  : parseCleanWeight(item.peso_sugerido));

              const repsVal = (setRepsInput !== undefined && setRepsInput !== '')
                ? parseCleanReps(setRepsInput)
                : ((exerciseLogs[`${exKey}_reps`] !== undefined && exerciseLogs[`${exKey}_reps`] !== '')
                  ? parseCleanReps(exerciseLogs[`${exKey}_reps`])
                  : parseCleanReps(item.repeticiones || 10));

              if (weightVal > 0 && repsVal > 0) {
                if (weightVal > maxWeight) maxWeight = weightVal;
                totalCalculatedVolume += (weightVal * repsVal);
              }
              if (repsVal > 0) {
                lastReps = repsVal;
                totalCalculatedReps += repsVal;
              }

              // Sumar volumen y repeticiones de las bajadas (drop sets) de esta serie
              (dropSets[`${exKey}-${sIdx}`] || []).forEach(b => {
                const bw = parseOptionalWeight(b.peso);
                const br = parseOptionalInt(b.reps);
                if (bw !== null && bw > 0 && br !== null && br > 0) {
                  totalCalculatedVolume += (bw * br);
                }
                if (br !== null && br > 0) {
                  totalCalculatedReps += br;
                }
              });
            }
          }

          if (completedInThisExercise > 0) {
            completedExercisesNum++;
            exercisesSummary.push({
              name: item.exercise?.nombre || 'Ejercicio',
              muscleGroup: item.exercise?.grupo_muscular || '',
              totalSets: completedInThisExercise,
              reps: lastReps > 0 ? lastReps : (item.repeticiones || '10-12'),
              weight: maxWeight > 0 ? maxWeight : (item.peso_sugerido || null)
            });
          }
        });
      }

      const workoutSummaryData = {
        studentName: currentStudent?.nombre_completo || student?.nombre_completo || userName || 'Atleta',
        routineName: routine?.nombre || 'Rutina Personalizada',
        dayName: currentDay.dia || `Día ${selectedDayIndex + 1}`,
        weekNumber: routine?.total_weeks > 1 ? selectedWeek : null,
        exercises: exercisesSummary,
        totalSets: totalCompletedSetsCount,
        completedExercisesCount: completedExercisesNum,
        totalExercisesCount: currentDay.ejercicios?.length || 0,
        totalVolumeKg: Math.round(totalCalculatedVolume),
        totalReps: totalCalculatedReps
      };

      setShareWorkoutData(workoutSummaryData);

      // Esperar brevemente a que el DOM monte WorkoutShareStory con los datos
      await new Promise(resolve => setTimeout(resolve, 250));

      let generated = null;

      // 2. Intentar generar imagen con html-to-image desde el componente WorkoutShareStory
      if (storyCardRef.current) {
        try {
          const dataUrl = await toPng(storyCardRef.current, {
            cacheBust: true,
            pixelRatio: 1,
            width: 1080,
            height: 1920
          });

          const blob = await toBlob(storyCardRef.current, {
            cacheBust: true,
            pixelRatio: 1,
            width: 1080,
            height: 1920
          });

          if (blob && dataUrl) {
            const file = new File([blob], `entrenamiento-${new Date().toISOString().slice(0, 10)}.png`, {
              type: 'image/png'
            });
            generated = { blob, file, dataUrl };
          }
        } catch (storyRenderErr) {
          console.warn('html-to-image falló al renderizar componente, usando canvas de respaldo:', storyRenderErr);
        }
      }

      // Si html-to-image no estuviese disponible o fallara, usar canvas fallback
      if (!generated) {
        generated = await generateWorkoutSummaryImage(workoutSummaryData);
      }

      setShareImageData(generated);
    } catch (err) {
      console.error('Error generando tarjeta de entrenamiento:', err);
      setShareFeedback('No se pudo generar la imagen. Inténtalo nuevamente.');
    } finally {
      setIsGeneratingShareImage(false);
    }
  };

  const handleNativeShare = async () => {
    if (!shareImageData?.file) return;

    try {
      if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [shareImageData.file] })) {
        await navigator.share({
          files: [shareImageData.file],
          title: 'Entrenamiento Completado - Esteban Correa Trainer',
          text: `¡Entrenamiento completado hoy con Esteban Correa Personal Trainer! 💪🔥`
        });
        setShareFeedback('¡Compartido con éxito!');
        setTimeout(() => setShareFeedback(null), 3000);
      } else {
        // Fallback: descargar directamente si el navegador no soporta Web Share API con archivos
        handleDownloadImage();
        setShareFeedback('Tu navegador no soporta compartir directo. ¡Imagen descargada para que la subas a Stories!');
        setTimeout(() => setShareFeedback(null), 4000);
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.warn('Error en navigator.share:', err);
        handleDownloadImage();
      }
    }
  };

  const handleDownloadImage = () => {
    if (!shareImageData?.dataUrl) return;

    try {
      const link = document.createElement('a');
      link.href = shareImageData.dataUrl;
      link.download = `entrenamiento-esteban-correa-${new Date().toISOString().split('T')[0]}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setShareFeedback('¡Imagen descargada con éxito!');
      setTimeout(() => setShareFeedback(null), 3000);
    } catch (err) {
      console.error('Error descargando imagen:', err);
    }
  };

  const handleDownloadRoutinePdf = async (exportAll = true) => {
    if (!routine) return;
    try {
      setIsExportingRoutinePdf(true);
      setPdfRoutineFeedback('Generando PDF de tu rutina...');
      const studentName = currentStudent?.nombre_completo || student?.nombre_completo || 'Alumno';

      await exportRoutineToPdf(routine, {
        studentName,
        selectedWeek: selectedWeek || 1,
        exportAllWeeks: exportAll
      });

      setPdfRoutineFeedback('¡PDF descargado con éxito!');
      setTimeout(() => setPdfRoutineFeedback(null), 3000);
      setShowRoutinePdfModal(false);
    } catch (err) {
      console.error('Error generando PDF de rutina:', err);
      setPdfRoutineFeedback('No se pudo generar el PDF.');
      setTimeout(() => setPdfRoutineFeedback(null), 3500);
    } finally {
      setIsExportingRoutineRoutinePdfSafe();
    }
  };

  const setIsExportingRoutineRoutinePdfSafe = () => {
    setIsExportingRoutinePdf(false);
  };

  const handleOpenPdfOptionsOrDownload = () => {
    if (!routine) return;
    if (totalWeeks > 1) {
      setShowRoutinePdfModal(true);
    } else {
      handleDownloadRoutinePdf(true);
    }
  };

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const estadoPago = calcularEstadoPago(activeStudent);
  const configPago = getEstadoPagoConfig(estadoPago, activeStudent);
  const diffDias = diasRestantesParaVencimiento(activeStudent?.fecha_vencimiento);

  // Verificación estricta de cuota activa y vigente con normalización local
  const hoyFecha = normalizarFechaLocal(new Date().toISOString().split('T')[0]);
  const vencFecha = normalizarFechaLocal(activeStudent?.fecha_vencimiento);
  const tieneAccesoActivo = Boolean(vencFecha && vencFecha.getTime() >= hoyFecha.getTime());

  // Sanitización universal del teléfono del coach para WhatsApp
  const rawCoachPhone = coachProfile?.telefono || coachProfile?.whatsapp || coachProfile?.phone || coachPhone || bankDetails?.telefono || (typeof window !== 'undefined' ? (localStorage.getItem('coach_phone') || localStorage.getItem('coach_whatsapp')) : null);
  const rawPhone = rawCoachPhone || '';
  let cleanCoachPhone = rawPhone.replace(/\D/g, '');
  if (cleanCoachPhone && cleanCoachPhone.length === 10 && !cleanCoachPhone.startsWith('54')) {
    cleanCoachPhone = `549${cleanCoachPhone}`;
  }

  const whatsappUrl = cleanCoachPhone ? `https://wa.me/${cleanCoachPhone}?text=Hola%20Esteban,%20soy%20${encodeURIComponent(userName)}%20(C%C3%B3digo:%20${accessCode}).%20Te%20escribo%20por%20mi%20entrenamiento!` : '#';
  const msgComprobante = `¡Hola Esteban! Ya realicé la transferencia de mi cuota de ${activeStudent?.plan_actual || 'entrenamiento'}. Te adjunto el comprobante por acá. Alumno: ${userName}`;
  const comprobanteWhatsAppUrl = cleanCoachPhone ? `https://wa.me/${cleanCoachPhone}?text=${encodeURIComponent(msgComprobante)}` : '#';

  const studentProfile = activeStudent;

  // Nombre y descripción dinámicos del plan de membresía del alumno
  const studentPlanName = studentProfile?.plan_name || studentProfile?.plan_actual || studentProfile?.plan_nombre || studentProfile?.plan_type || currentPlan?.nombre || 'Plan no asignado';
  const studentPlanDescription = studentProfile?.modalidad
    ? `Modalidad: ${studentProfile.modalidad} con seguimiento personalizado`
    : (studentProfile?.plan_description || studentProfile?.plan_descripcion || currentPlan?.descripcion || 'Modalidad: Presencial con seguimiento personalizado');

  // Modelo 100% personalizado: lógica binaria estricta
  // - Si hay monto real pagado en client_payments, mostrar ese monto.
  // - Si no hay pago registrado, mostrar null ("A convenir").
  // Nunca intentar leer precios originales ni de planes ni del perfil.
  const montoMostrar = useMemo(() => {
    // 1. Estado explícito del monto real pagado (consulta directa a client_payments)
    if (montoRealPagado != null && montoRealPagado !== '') {
      const parsed = Number(montoRealPagado);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }

    if (ultimoMontoPagado != null && ultimoMontoPagado !== '') {
      const parsed = Number(ultimoMontoPagado);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }

    // 2. Monto del último pago registrado en client_payments
    if (ultimoPago?.monto != null && ultimoPago?.monto !== '') {
      const parsed = Number(ultimoPago.monto);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    if (Array.isArray(payments) && payments.length > 0 && payments[0]?.monto != null && payments[0]?.monto !== '') {
      const parsed = Number(payments[0].monto);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }

    // Sin pago registrado en client_payments: no existe precio alternativo
    return null;
  }, [montoRealPagado, ultimoMontoPagado, ultimoPago, payments]);

  const planPrice = montoMostrar;

  return (
    <div className="min-h-screen bg-dark-950 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-red-900/10 via-transparent to-transparent text-gray-100 flex flex-col justify-between max-w-md mx-auto relative border-x border-dark-800 shadow-2xl overflow-x-hidden">
      
      {/* HEADER MÓVIL DEL ALUMNO */}
      <header className="sticky top-0 z-40 bg-dark-900/95 backdrop-blur-md border-b border-dark-700/80 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {activeSection !== 'home' ? (
            <button
              onClick={() => setActiveSection('home')}
              className="p-1.5 rounded-lg bg-dark-800 text-gray-300 hover:text-white min-h-[38px] min-w-[38px] flex items-center justify-center"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <BrandLogo size="sm" />
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCoachModalOpen(true)}
            title="Perfil de mi Entrenador"
            className="p-1.5 rounded-lg text-gray-400 hover:text-amber-400 hover:bg-dark-800 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center border border-transparent hover:border-dark-700 active:scale-95"
          >
            <Award className="w-4 h-4 text-amber-400" />
          </button>
          <button
            type="button"
            onClick={() => setIsAboutModalOpen(true)}
            title="Acerca de la app / Soporte"
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-dark-800 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center border border-transparent hover:border-dark-700 active:scale-95"
          >
            <Info className="w-4 h-4 text-brand-light" />
          </button>
          <span className="text-[11px] font-mono font-bold px-2 py-1 rounded bg-brand/20 text-brand-light border border-brand/30">
            {accessCode}
          </span>
          <button
            onClick={onLogout}
            title="Cerrar sesión"
            className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-dark-800 transition-all min-h-[38px] min-w-[38px] flex items-center justify-center active:scale-95"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* CONTENIDO PRINCIPAL */}
      <main className="flex-1 p-4 space-y-4">
        
        {/* VISTA 1: HOME (PORTAL PRINCIPAL CON 4 ACCESOS) */}
        {activeSection === 'home' && (
          <>
            {/* Banner de Bienvenida con Slogan y Avatar */}
            <div className="relative rounded-2xl bg-gradient-to-br from-brand-dark via-dark-850 to-dark-900 border border-brand/30 p-4 sm:p-5 overflow-hidden shadow-glow-red/20">
              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-widest text-brand-light bg-brand/20 px-2.5 py-0.5 rounded-full border border-brand/40 mb-1.5">
                    <Flame className="w-3.5 h-3.5" /> Atleta EC
                  </span>
                  <h1 className="text-xl sm:text-2xl font-black text-white">
                    ¡Hola, {firstName}!
                  </h1>
                  <MotivationalSlogan className="mt-1" />
                </div>
                <ClientAvatar
                  client={activeStudent}
                  size="xl"
                  showStatus={true}
                  status={activeStudent.estado || 'Activo'}
                  className="shrink-0 border-2 border-brand/60 shadow-glow-red/30"
                />
              </div>

              <div className="mt-3.5 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs text-gray-300">
                <span className="truncate max-w-[65%] inline-flex items-center">
                  <Dumbbell className="w-3.5 h-3.5 mr-1.5 text-brand-light shrink-0" />
                  <span className="truncate">{activeStudent.objetivo || 'Acondicionamiento Físico'}</span>
                </span>
                <span className="text-emerald-400 font-bold shrink-0">{activeStudent.estado || 'Activo'}</span>
              </div>

              {/* Acceso al Perfil del Coach */}
              <button
                type="button"
                onClick={() => setIsCoachModalOpen(true)}
                className="mt-3 w-full flex items-center justify-between px-3 py-2 rounded-xl bg-dark-950/60 hover:bg-dark-950/90 border border-brand/25 hover:border-brand/50 text-xs text-gray-300 hover:text-white transition-all group active:scale-[0.99]"
              >
                <div className="flex items-center gap-2 truncate">
                  <div className="w-5 h-5 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                    <Award className="w-3 h-3" />
                  </div>
                  <span className="font-bold text-white text-xs truncate">Coach {coachProfile?.full_name || coachProfile?.nombre || 'Esteban Correa'}</span>
                  <span className="text-[10px] text-gray-400 hidden sm:inline">• Perfil y certificaciones</span>
                </div>
                <span className="text-[11px] font-semibold text-brand-light flex items-center gap-1 shrink-0 ml-2">
                  Ver perfil <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </button>
            </div>

            {/* ACCESOS PRINCIPALES ESTILO CUADRÍCULA (Mobile-First) */}
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-2.5 px-1">
                Mi Espacio de Entrenamiento
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
                
                {/* 1. Mi Rutina */}
                <button
                  onClick={() => setActiveSection('routine')}
                  className="card-dark rounded-2xl p-3.5 sm:p-4 card-dark-hover text-left flex flex-col justify-between min-h-[120px] sm:min-h-[136px] group relative overflow-hidden active:scale-[0.98] transition-transform"
                >
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-brand/20 border border-brand/40 flex items-center justify-center text-brand-light group-hover:scale-105 transition-transform shrink-0">
                    <Dumbbell className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="mt-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-xs sm:text-sm font-black text-white group-hover:text-brand-light transition-colors line-clamp-1">
                        Mi Rutina
                      </h3>
                      {!hasRoutine && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          Próximamente
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-gray-400 mt-0.5 line-clamp-1">
                      {hasRoutine ? 'Series, repes y técnica' : 'En planificación'}
                    </p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-500 absolute top-3.5 right-3.5 group-hover:translate-x-1 transition-transform" />
                </button>

                {/* 2. Mi Progreso */}
                <button
                  onClick={() => setActiveSection('progress')}
                  className="card-dark rounded-2xl p-3.5 sm:p-4 card-dark-hover text-left flex flex-col justify-between min-h-[120px] sm:min-h-[136px] group relative overflow-hidden active:scale-[0.98] transition-transform"
                >
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-500/20 border border-blue-500/40 flex items-center justify-center text-blue-400 group-hover:scale-105 transition-transform shrink-0">
                    <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="mt-2">
                    <h3 className="text-xs sm:text-sm font-black text-white group-hover:text-blue-400 transition-colors line-clamp-1">
                      Mi Progreso
                    </h3>
                    <p className="text-[10px] sm:text-[11px] text-gray-400 mt-0.5 line-clamp-1">Peso y medidas</p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-500 absolute top-3.5 right-3.5 group-hover:translate-x-1 transition-transform" />
                </button>

                {/* 3. Mi Plan */}
                <button
                  onClick={() => setActiveSection('plan')}
                  className="card-dark rounded-2xl p-3.5 sm:p-4 card-dark-hover text-left flex flex-col justify-between min-h-[120px] sm:min-h-[136px] group relative overflow-hidden active:scale-[0.98] transition-transform"
                >
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform shrink-0">
                    <CreditCard className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="mt-2">
                    <h3 className="text-xs sm:text-sm font-black text-white group-hover:text-emerald-400 transition-colors line-clamp-1">
                      Mi Plan
                    </h3>
                    <p className="text-[10px] sm:text-[11px] text-gray-400 mt-0.5 line-clamp-1">Vencimiento y cuota</p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-500 absolute top-3.5 right-3.5 group-hover:translate-x-1 transition-transform" />
                </button>

                {/* 4. Mi Ficha de Salud */}
                <button
                  onClick={() => setActiveSection('salud')}
                  className="card-dark rounded-2xl p-3.5 sm:p-4 card-dark-hover text-left flex flex-col justify-between min-h-[120px] sm:min-h-[136px] group relative overflow-hidden active:scale-[0.98] transition-transform"
                >
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 group-hover:scale-105 transition-transform shrink-0">
                    <HeartPulse className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="mt-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-xs sm:text-sm font-black text-white group-hover:text-red-400 transition-colors line-clamp-1">
                        Ficha Médica
                      </h3>
                      {medicalRecord?.completada ? (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          Al día
                        </span>
                      ) : (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          Pendiente
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-gray-400 mt-0.5 line-clamp-1">Lesiones y salud</p>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-500 absolute top-3.5 right-3.5 group-hover:translate-x-1 transition-transform" />
                </button>

              </div>
            </div>

            {/* ========================================================== */}
            {/* CARD DESTACADA: MI MEMBRESÍA Y VENCIMIENTO (HOME) */}
            {/* ========================================================== */}
            <div 
              onClick={() => setActiveSection('plan')}
              className="bg-gray-900 border border-gray-800 rounded-2xl p-5 shadow-xl relative overflow-hidden space-y-4 cursor-pointer hover:border-gray-700 active:scale-[0.99] transition-all"
            >
              {/* Encabezado: Nombre del Plan y Badge de Estado */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-brand/20 border border-brand/40 flex items-center justify-center text-brand-light shrink-0 shadow-inner">
                    <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                      Mi Membresía
                    </span>
                    <h3 className="text-base sm:text-lg font-black text-white truncate">
                      {studentPlanName}
                    </h3>
                  </div>
                </div>

                {/* Badge de Estado: Verde 'Al día', Naranja 'Por vencer', Rojo 'Vencido' */}
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black tracking-wide shrink-0 ${configPago.badgeClass}`}>
                  <span className={`w-2 h-2 rounded-full ${configPago.dotClass}`}></span>
                  {configPago.label}
                </span>
              </div>

              {/* Precio que abona por su plan */}
              <div className="pt-1">
                <span className="text-[10px] font-bold uppercase text-gray-400 tracking-wider block">
                  Valor mensual del plan
                </span>
                <div className="text-3xl font-bold mt-1">
                  {(montoRealPagado || montoMostrar) ? (
                    <>
                      ${(montoRealPagado || montoMostrar).toLocaleString('es-AR')} <span className="text-sm font-normal">/ mes</span>
                    </>
                  ) : (
                    <span className="text-xl font-medium text-gray-400">A convenir</span>
                  )}
                </div>
              </div>

              {/* Grid de 2 columnas con fechas: Inicio y Vencimiento */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-800/90">
                
                {/* Columna Izquierda: Fecha de Inicio */}
                <div className="bg-gray-950/80 rounded-xl p-3 border border-gray-800/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
                    Fecha de Inicio
                  </span>
                  <span className="text-xs sm:text-sm font-extrabold text-white block">
                    {(currentStudent.fecha_inicio_rutina || currentStudent.creado_el || currentStudent.created_at)
                      ? formatearFechaPago(currentStudent.fecha_inicio_rutina || currentStudent.creado_el || currentStudent.created_at)
                      : 'Sin registrar'}
                  </span>
                </div>

                {/* Columna Derecha: Fecha de Vencimiento */}
                <div className="bg-gray-950/80 rounded-xl p-3 border border-gray-800/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-0.5">
                    Fecha de Vencimiento
                  </span>
                  <span className={`text-xs sm:text-sm font-extrabold block ${
                    estadoPago === 'al_dia' ? 'text-emerald-400' :
                    estadoPago === 'por_vencer' ? 'text-amber-400' :
                    estadoPago === 'vencido' ? 'text-red-400' : 'text-gray-300'
                  }`}>
                    {currentStudent.fecha_vencimiento ? formatearFechaPago(currentStudent.fecha_vencimiento) : 'Sin definir'}
                  </span>
                </div>

              </div>

              {/* Días restantes (Texto secundario) */}
              <div className="flex items-center justify-between text-xs pt-0.5 text-gray-300">
                <span className="font-semibold text-[11px] sm:text-xs">
                  {currentStudent.fecha_vencimiento ? (
                    diffDias > 0 ? (
                      <span className={diffDias <= 5 ? 'text-amber-400 font-bold' : 'text-gray-300'}>
                        Tu cuota vence en {diffDias} día{diffDias > 1 ? 's' : ''}
                      </span>
                    ) : diffDias === 0 ? (
                      <span className="text-amber-400 font-black">Tu cuota vence hoy</span>
                    ) : (
                      <span className="text-red-400 font-bold">
                        Tu cuota venció hace {Math.abs(diffDias)} día{Math.abs(diffDias) > 1 ? 's' : ''}
                      </span>
                    )
                  ) : (
                    <span className="text-gray-400">Toca para ver datos de pago</span>
                  )}
                </span>
                
                <span className="text-[11px] text-brand-light font-bold flex items-center gap-0.5">
                  Ver detalle <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>

              {/* Barra indicadora inferior */}
              <div className={`absolute bottom-0 left-0 right-0 h-1.5 ${
                configPago.color === 'emerald' ? 'bg-emerald-500' :
                configPago.color === 'amber' ? 'bg-amber-500' :
                configPago.color === 'red' ? 'bg-brand' : 'bg-gray-600'
              }`}></div>
            </div>

            {/* Tarjeta Motivacional */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-dark-900 border border-dark-700/80 text-center space-y-1">
              <p className="text-xs font-bold text-gray-300">
                "No busques motivación todos los días. Construí la disciplina que te lleve cuando no haya ganas."
              </p>
              <p className="text-[11px] text-brand-light font-semibold">— Esteban Correa</p>
            </div>
          </>
        )}

        {/* VISTA 2: MI RUTINA DETALLADA */}
        {activeSection === 'routine' && (
          !medicalRecord?.completada ? (
            /* PANTALLA DE BLOQUEO POR FICHA MÉDICA INCOMPLETA */
            <div className="card-dark rounded-2xl p-6 sm:p-8 text-center space-y-5 border border-red-900/40 shadow-2xl max-w-lg mx-auto my-4 animate-scale">
              <div className="w-16 h-16 rounded-2xl bg-red-950/70 border-2 border-red-500/50 flex items-center justify-center text-brand-light mx-auto shadow-lg shadow-red-950/60">
                <HeartPulse className="w-8 h-8 text-brand-light" />
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-red-500/15 text-red-400 border border-red-500/30 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  Paso Obligatorio de Salud
                </span>

                <h3 className="text-xl sm:text-2xl font-black text-white mt-2">
                  Ficha Médica Requerida
                </h3>

                <p className="text-xs sm:text-sm text-gray-300 leading-relaxed max-w-sm mx-auto font-medium">
                  Para cuidar tu salud y adaptar los ejercicios a tu anatomía, debes completar tu Ficha Médica Inicial antes de acceder a tu rutina.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsMedicalMandatory(true);
                  setShowMedicalModal(true);
                }}
                className="w-full py-3.5 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white font-black text-xs uppercase tracking-wider transition-all shadow-glow-red flex items-center justify-center gap-2"
              >
                <HeartPulse className="w-4 h-4" />
                <span>Completar Ficha Médica Ahora</span>
              </button>
            </div>
          ) : !tieneAccesoActivo ? (
            /* PANTALLA DE BLOQUEO (PAYWALL) SI NO TIENE PAGO VIGENTE */
            <div className="card-dark rounded-2xl p-6 sm:p-8 text-center space-y-5 border border-red-900/40 shadow-2xl max-w-lg mx-auto my-4 animate-scale">
              {/* Ícono central de candado con círculo rojo oscuro/borde ámbar */}
              <div className="w-16 h-16 rounded-2xl bg-red-950/70 border-2 border-amber-500/50 flex items-center justify-center text-red-400 mx-auto shadow-lg shadow-red-950/60">
                <Lock className="w-8 h-8 text-amber-400" />
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-red-500/15 text-red-400 border border-red-500/30 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  Membresía Requerida
                </span>

                <h3 className="text-xl sm:text-2xl font-black text-white mt-2">
                  Rutina no disponible
                </h3>

                <p className="text-xs sm:text-sm text-gray-300 leading-relaxed max-w-sm mx-auto font-medium">
                  Tu membresía no registra un pago activo o se encuentra vencida. Para acceder a tus entrenamientos, regulariza tu cuota con tu entrenador.
                </p>
              </div>

              {/* Tarjeta con los datos de cobro de Esteban */}
              <div className="bg-dark-900/90 rounded-2xl p-4 border border-dark-750 text-left space-y-3 shadow-inner">
                <div className="flex items-center justify-between border-b border-dark-800 pb-2">
                  <span className="text-[10px] uppercase font-bold text-gray-400 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-brand-light" /> Datos de Transferencia
                  </span>
                  <span className="text-xs font-bold text-white">{bankDetails?.banco || 'Mercado Pago'}</span>
                </div>

                {/* Alias */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] text-gray-400 block">Alias:</span>
                    <span className="text-xs sm:text-sm font-mono font-bold text-emerald-400 truncate block">
                      {bankDetails?.alias || 'ESTEBAN.TRAINER.MP'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(bankDetails?.alias, 'alias_paywall')}
                    className="p-1.5 rounded-lg bg-dark-800 hover:bg-dark-750 text-gray-300 hover:text-white border border-dark-700 text-xs shrink-0"
                    title="Copiar Alias"
                  >
                    {copiedKey === 'alias_paywall' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                {/* CBU */}
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] text-gray-400 block">CBU:</span>
                    <span className="text-xs font-mono text-gray-300 truncate block">
                      {bankDetails?.cbu || '0000003100012345678901'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(bankDetails?.cbu, 'cbu_paywall')}
                    className="p-1.5 rounded-lg bg-dark-800 hover:bg-dark-750 text-gray-300 hover:text-white border border-dark-700 text-xs shrink-0"
                    title="Copiar CBU"
                  >
                    {copiedKey === 'cbu_paywall' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                {/* Titular */}
                <div className="text-[11px] text-gray-400 pt-1 border-t border-dark-800/80 flex justify-between">
                  <span>Titular:</span>
                  <span className="text-white font-medium">{bankDetails?.titular || 'Esteban Correa'}</span>
                </div>
              </div>

              {/* Botón Destacado: Avisar que pagué / Enviar comprobante */}
              <a
                href={comprobanteWhatsAppUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 active:scale-[0.98] transition-all"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Avisar que pagué / Enviar comprobante</span>
              </a>

              <button
                type="button"
                onClick={() => setActiveSection('home')}
                className="w-full py-2.5 px-4 rounded-xl bg-dark-850 hover:bg-dark-800 text-gray-400 hover:text-white font-semibold text-xs border border-dark-700 transition-all"
              >
                Volver al Menú Principal
              </button>
            </div>
          ) : !hasRoutine ? (
            /* EMPTY STATE AMIGABLE: PLAN EN CONSTRUCCIÓN (SIN SCROLL VERTICAL) */
            <div className="card-dark rounded-2xl p-6 sm:p-8 text-center space-y-4 border border-white/5 shadow-xl max-w-md mx-auto my-6 animate-scale">
              <div className="w-16 h-16 rounded-2xl bg-brand/15 border border-brand/30 flex items-center justify-center text-brand-light mx-auto shadow-inner">
                <Dumbbell className="w-8 h-8" />
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-brand/15 text-brand-light border border-brand/30 inline-flex items-center gap-1.5">
                  <Clock className="w-3 h-3" />
                  Plan en construcción
                </span>

                <h3 className="text-lg sm:text-xl font-black text-white mt-1">
                  Plan en construcción
                </h3>

                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-sm mx-auto font-medium">
                  Tu entrenador está preparando tu rutina personalizada. Te avisaremos cuando esté lista.
                </p>
              </div>

              {/* Ficha informativa del esquema acordado */}
              <div className="pt-3 border-t border-dark-700/80 text-left bg-dark-900/70 p-3.5 rounded-xl border border-dark-750 space-y-2">
                <span className="text-[10px] uppercase font-bold text-zinc-400 block">
                  Tu Esquema Acordado:
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs text-zinc-300">
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Frecuencia:</span>
                    <span className="font-bold text-white">{activeStudent.dias_por_semana || 3} días por semana</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Planificación:</span>
                    <span className="font-bold text-white">{activeStudent.tipo_planificacion || 'Semanal'}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Duración:</span>
                    <span className="font-bold text-white">{activeStudent.duracion_sesion_min || 60} min por sesión</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px]">Objetivo:</span>
                    <span className="font-bold text-brand-light truncate block">{activeStudent.objetivo || 'Acondicionamiento'}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveSection('home')}
                className="w-full py-3 px-4 rounded-xl bg-dark-850 hover:bg-dark-800 text-white font-bold text-xs border border-dark-700 transition-all min-h-[44px]"
              >
                Volver al Menú Principal
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-black text-white flex items-center gap-2">
                    <Dumbbell className="w-5 h-5 text-brand" />
                    {routine.nombre}
                  </h2>
                  <p className="text-xs text-gray-400 mt-0.5">{routine.objetivo || routine.descripcion || 'Sin descripción adicional'}</p>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    disabled={isExportingRoutinePdf}
                    onClick={handleOpenPdfOptionsOrDownload}
                    className="px-3.5 py-2 rounded-xl bg-dark-900 hover:bg-dark-800 border border-dark-700 hover:border-brand/40 text-gray-200 hover:text-white font-bold text-xs flex items-center gap-2 transition-all cursor-pointer shadow-md active:scale-95 disabled:opacity-50"
                    title="Descargar rutina en formato PDF (A4) lista para imprimir"
                  >
                    {isExportingRoutinePdf ? (
                      <Loader2 className="w-4 h-4 text-brand animate-spin" />
                    ) : (
                      <FileDown className="w-4 h-4 text-brand-light" />
                    )}
                    <span>{isExportingRoutinePdf ? 'Generando...' : 'Descargar PDF'}</span>
                  </button>
                </div>
              </div>

              {pdfRoutineFeedback && (
                <div className="text-xs font-semibold text-brand-light bg-brand/10 border border-brand/20 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-brand" />
                  <span>{pdfRoutineFeedback}</span>
                </div>
              )}

              {/* Ficha del Esquema Semanal / Mensual del Alumno */}
              <div className="p-3.5 rounded-xl bg-dark-900 border border-dark-700/80 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center text-brand-light shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-gray-400 block">Esquema Pactado</span>
                    <p className="font-bold text-white text-xs">
                      {routine.duration_type === 'quarterly'
                        ? 'Plan Trimestral (12 sem)'
                        : (routine.duration_type === 'monthly' || totalWeeks === 4)
                          ? 'Plan Mensual (4 sem)'
                          : `Plan ${activeStudent.tipo_planificacion || 'Semanal'}`} • {currentWeekDays.length} días de entreno
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-brand/15 text-brand-light font-bold text-[11px] border border-brand/20 shrink-0">
                  ⏱️ {activeStudent.duracion_sesion_min || 60} min
                </span>
              </div>

              {/* SELECTOR DE SEMANAS (Si la rutina tiene más de 1 semana) */}
              {totalWeeks > 1 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400">
                      Semanas del Ciclo ({totalWeeks} semanas):
                    </span>
                    <span className="text-[10px] font-bold text-brand-light">
                      Semana en curso: Sem {currentActiveWeek}
                    </span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                    {Array.from({ length: totalWeeks }, (_, i) => i + 1).map((w) => {
                      const isCurrentActiveWeek = currentActiveWeek === w;
                      const isWeekInPast = w < currentActiveWeek;
                      const isSelected = selectedWeek === w;
                      const weekExercises = (routine?.dias || [])
                        .filter(d => (d.week_number || 1) === w)
                        .reduce((acc, d) => acc + (d.ejercicios?.length || 0), 0);
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() => {
                            setSelectedWeek(w);
                            setSelectedDayIndex(0);
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all flex items-center gap-1.5 border ${
                            isSelected
                              ? 'bg-brand text-white border-brand shadow-glow-red scale-[1.02]'
                              : isWeekInPast
                                ? 'bg-dark-900/70 text-gray-400 hover:text-gray-200 border-dark-700/80'
                                : 'bg-dark-900 text-gray-400 hover:text-white border-dark-700'
                          }`}
                        >
                          {isWeekInPast && <Lock className="w-3 h-3 opacity-75 shrink-0" />}
                          <span>Semana {w}</span>
                          {isCurrentActiveWeek ? (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-brand/20 text-brand-light border border-brand/30'
                            }`}>
                              Actual
                            </span>
                          ) : isWeekInPast ? (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-dark-800 text-zinc-400 border border-dark-700'
                            }`}>
                              Anterior
                            </span>
                          ) : weekExercises > 0 ? (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-dark-800 text-zinc-400'
                            }`}>
                              {weekExercises} ej.
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selector de Días Asignados de la Rutina */}
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400 px-1">
                  Selecciona el día de entrenamiento {totalWeeks > 1 ? `(Semana ${selectedWeek})` : ''}:
                </span>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {currentWeekDays.map((d, index) => {
                    const dayLabel = d.dia_semana || (d.dia.includes('(') ? d.dia.split('(')[1].split(')')[0] : d.dia.split(':')[0]);
                    const isActive = selectedDayIndex === index;
                    const dayCompletedSession = findCompletedSessionForDay(d, index, selectedWeek);
                    const isDayDone = Boolean(dayCompletedSession);
                    const count = d.ejercicios?.length || 0;
                    return (
                      <button
                        key={d.id || `day-tab-${index}`}
                        onClick={() => setSelectedDayIndex(index)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition-all flex items-center gap-2 ${
                          isActive
                            ? 'bg-brand text-white shadow-glow-red scale-[1.02]'
                            : isDayDone
                              ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-500/40 hover:border-emerald-500/70'
                              : 'bg-dark-900 text-gray-400 hover:text-white border border-dark-700'
                        }`}
                      >
                        {isDayDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 font-black" />}
                        <span>{dayLabel}</span>
                        {isDayDone ? (
                          <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold border ${
                            isActive
                              ? 'bg-white/20 text-white border-white/30'
                              : 'bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                          }`}>
                            Finalizado
                          </span>
                        ) : (
                          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                            isActive 
                              ? 'bg-black/40 text-white' 
                              : 'bg-dark-800 text-zinc-300'
                          }`}>
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

            {/* Banner Discreto de Modo Solo Lectura (Sesión Finalizada o Semana Anterior) */}
            {isReadOnly && (
              isSessionCompleted ? (
                (() => {
                  const completedDateLabel = formatSessionCompletedDate(matchedSessionLog?.fecha);
                  const { difficulty: matchedDiff } = parseSessionFeedback(matchedSessionLog);
                  const matchedDiffBadge = getDifficultyBadgeConfig(matchedDiff);
                  return (
                    <div className="bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 px-3.5 py-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm font-medium">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="leading-snug">
                          ✅ Entrenamiento finalizado el <strong className="font-bold text-emerald-300">{completedDateLabel}</strong> — Solo lectura
                        </span>
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                        {matchedDiffBadge && (
                          <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold ${matchedDiffBadge.badgeClass}`}>
                            <span>{matchedDiffBadge.emoji}</span>
                            <span>{matchedDiffBadge.label}</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenShareSummaryModal(matchedSessionLog)}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-sm transition-all active:scale-95 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Compartir</span>
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="bg-amber-500/10 border border-amber-500/25 text-amber-200 px-3.5 py-3 rounded-xl flex items-center justify-between gap-2.5 text-xs sm:text-sm font-medium">
                  <span className="leading-snug">
                    📅 Semana anterior — Solo lectura
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300 uppercase tracking-wider shrink-0">
                    <Lock className="w-3 h-3" />
                    Bloqueado
                  </span>
                </div>
              )
            )}

            {/* Nombre y Enfoque del Día Seleccionado */}
            <div className="p-3 rounded-xl bg-dark-900 border border-dark-700 flex items-center justify-between">
              <span className="text-xs font-bold text-brand-light flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-brand" />
                {currentDay?.dia || 'Sesión de Entrenamiento'}
              </span>
              <span className="text-[11px] text-gray-400 font-medium">
                {currentDay?.ejercicios?.length || 0} ejercicios
              </span>
            </div>

            {/* Lista de Ejercicios del Día (con soporte de Superseries y Drop Sets) */}
            {currentDay?.ejercicios && currentDay.ejercicios.length > 0 ? (
              <div className="space-y-3">
                {(() => {
                  const blocks = groupExercisesBySuperset(currentDay.ejercicios || []);

                  const renderStudentExerciseBody = (item, itemIdx, { isInSuperset = false, isLastInSuperset = true, supersetRestSec = null } = {}) => {
                    const exKey = getExerciseKey(item, itemIdx);
                    const isDropSetExercise = Boolean(item.es_descendente);
                    const hasIntensity = Boolean(item.recommended_intensity || item.intensidad_recomendada);
                    const restParamForSet = isInSuperset ? (supersetRestSec || item.descanso_seg || item.descanso || 90) : (item.descanso_seg || item.descanso || 90);
                    const shouldTriggerRestOnSet = !isInSuperset || isLastInSuperset;
                    const readOnlyEx = (isSessionCompleted && readOnlyExerciseDataByKey)
                      ? readOnlyExerciseDataByKey[exKey]
                      : null;
                    const isSkippedExercise = Boolean(isSessionCompleted && readOnlyEx && !readOnlyEx.isExerciseDone);
                    const intensityValue = isReadOnly
                      ? (isSessionCompleted ? (readOnlyEx?.actualIntensity || '') : '')
                      : (exerciseLogs[`${exKey}_actual_intensity`] ?? exerciseLogs[`${exKey}_intensity`] ?? '');

                    // Última marca registrada de este ejercicio en una sesión anterior (solo si NO está en modo solo lectura)
                    const exLookupKey = normalizeExerciseLookupKey(item.exercise?.nombre || item.nombre);
                    const prevMark = (!isReadOnly && exLookupKey)
                      ? (effectiveLastExerciseMarks[exLookupKey] || null)
                      : null;
                    const prevDateLabel = prevMark?.dateShort
                      ? prevMark.dateShort.replace(/^0/, '').replace(/\/0/, '/')
                      : '';

                    // Columnas de parámetros: en superseries el descanso se muestra UNA sola vez al final del bloque
                    const paramGridCols = isInSuperset
                      ? (hasIntensity ? 'grid-cols-3' : 'grid-cols-2')
                      : (hasIntensity ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3');

                    return (
                      <div key={exKey} className={`space-y-3 ${isSkippedExercise ? 'opacity-70' : ''}`}>
                        <div className="flex items-start gap-3">
                          <div className="w-16 h-16 rounded-xl bg-white p-1 border border-dark-700 shrink-0 flex items-center justify-center overflow-hidden">
                            <StaticGif
                              src={item.exercise?.gif_url || item.exercise?.imagen_url}
                              alt={item.exercise?.nombre || 'Ejercicio'}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand/20 text-brand-light">
                                {item.exercise?.grupo_muscular || 'General'}
                              </span>
                              {isDropSetExercise && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-500/40 text-orange-300 uppercase tracking-wider">
                                  <TrendingDown className="w-3 h-3" />
                                  DROP
                                </span>
                              )}
                              {isSkippedExercise && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/35 text-red-300 uppercase tracking-wider">
                                  <XCircle className="w-3 h-3" />
                                  No realizado
                                </span>
                              )}
                            </div>
                            <h4 className="text-sm font-bold text-white mt-1 break-words">
                              {item.exercise?.nombre || 'Ejercicio'}
                            </h4>
                            {item.exercise?.instrucciones && (
                              <p className="text-[11px] text-gray-400 mt-0.5 line-clamp-2">
                                {item.exercise.instrucciones}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Botón accesible para ver video de técnica y errores a evitar */}
                        <button
                          type="button"
                          onClick={() => setSelectedExerciseForModal(item.exercise)}
                          className="w-full py-2.5 px-3 rounded-xl bg-dark-900 hover:bg-dark-850 text-brand-light hover:text-white border border-brand/30 hover:border-brand/60 transition-all flex items-center justify-between text-xs font-bold shadow-sm active:scale-[0.99] min-h-[44px]"
                        >
                          <span className="flex items-center gap-2">
                            <Play className="w-3.5 h-3.5 fill-current text-brand" />
                            <span>Ver Técnica / Video & Errores</span>
                          </span>
                          <ChevronRight className="w-4 h-4 text-brand" />
                        </button>

                        {/* Parámetros de Carga & Intensidad Recomendada */}
                        <div className={`grid ${paramGridCols} gap-2 text-center text-xs`}>
                          <div className="p-2 rounded-xl bg-dark-900 border border-dark-700">
                            <span className="text-[10px] text-gray-400 block">Series x Reps</span>
                            <span className="font-bold text-white">{item.series} x {item.repeticiones}</span>
                          </div>
                          <div className="p-2 rounded-xl bg-dark-900 border border-dark-700">
                            <span className="text-[10px] text-gray-400 block">Carga Sugerida</span>
                            <span className="font-bold text-brand-light">{item.peso_sugerido || 'Libre'}</span>
                          </div>
                          {!isInSuperset && (
                            <div className="p-2 rounded-xl bg-dark-900 border border-dark-700">
                              <span className="text-[10px] text-gray-400 block">Descanso</span>
                              <span className="font-bold text-white">{item.descanso_seg}s</span>
                            </div>
                          )}
                          {hasIntensity && (
                            <div className="p-2 rounded-xl bg-dark-900 border border-amber-500/30">
                              <span className="text-[10px] tracking-tight text-amber-400 font-bold block">Intensidad</span>
                              <span className="font-black text-amber-300">{item.recommended_intensity || item.intensidad_recomendada}</span>
                            </div>
                          )}
                        </div>

                        {/* Consejos Técnicos / Observaciones del Entrenador */}
                        {Boolean(item.observaciones && item.observaciones.trim()) && (
                          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs shadow-sm">
                            <div className="w-6 h-6 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center shrink-0 text-amber-400 mt-0.5">
                              <Lightbulb className="w-3.5 h-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className="text-[10px] uppercase font-bold text-amber-400 tracking-wider block mb-0.5">
                                Consejo del Entrenador
                              </span>
                              <p className="italic text-zinc-200 text-xs leading-relaxed break-words font-medium">
                                "{item.observaciones.trim()}"
                              </p>
                            </div>
                          </div>
                        )}

                        {/* REGISTRO DETALLADO SERIE POR SERIE */}
                        <div className="space-y-2 pt-2 border-t border-dark-700/60">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-gray-300 px-1">
                            <span className="uppercase tracking-wider flex items-center gap-1.5 text-brand-light">
                              <Dumbbell className="w-3.5 h-3.5 shrink-0" />
                              <span>Registro Serie por Serie</span>
                            </span>
                            <span className="text-[10px] text-zinc-400 font-medium flex items-center gap-1 shrink-0">
                              {isReadOnly ? (
                                <>
                                  <Lock className="w-3 h-3 text-gray-500" />
                                  <span>Solo lectura</span>
                                </>
                              ) : prevMark && prevMark.sets?.length > 0 && prevDateLabel ? (
                                <>
                                  <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                                  <span>Última vez: {prevDateLabel}</span>
                                </>
                              ) : (
                                <span className="text-gray-400 font-normal">Toca "Listo" al terminar cada serie</span>
                              )}
                            </span>
                          </div>

                          {/* Header de columnas */}
                          <div className="grid grid-cols-12 gap-1.5 sm:gap-2 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 text-center">
                            <div className="col-span-4 sm:col-span-3 text-left pl-1">Serie</div>
                            <div className="col-span-3">Peso (kg)</div>
                            <div className="col-span-2 sm:col-span-3">Reps</div>
                            <div className="col-span-3">Estado</div>
                          </div>

                          {/* Filas independientes por cada serie (+ bajadas si es Drop Set) */}
                          <div className="space-y-2">
                            {Array.from({ length: Math.max(1, parseInt(item.series, 10) || 1) }).map((_, sIdx) => {
                              let isDone = false;
                              let setPeso = '';
                              let setReps = '';
                              let currentSetDrops = [];

                              if (isReadOnly) {
                                const savedSetRow = isSessionCompleted ? readOnlyEx?.setsByIdx?.[sIdx] : null;
                                if (savedSetRow && isExerciseLogCompleted(savedSetRow)) {
                                  isDone = true;
                                  setPeso = (savedSetRow.actual_weight !== null && savedSetRow.actual_weight !== undefined)
                                    ? String(savedSetRow.actual_weight)
                                    : '';
                                  setReps = (savedSetRow.actual_reps !== null && savedSetRow.actual_reps !== undefined)
                                    ? String(savedSetRow.actual_reps)
                                    : '';
                                  currentSetDrops = Array.isArray(savedSetRow.bajadas) ? savedSetRow.bajadas : [];
                                } else {
                                  isDone = false;
                                  setPeso = '';
                                  setReps = '';
                                  currentSetDrops = [];
                                }
                              } else {
                                isDone = Boolean(completedSets[`${exKey}-${sIdx}`]);
                                setPeso = exerciseLogs[`${exKey}_set_${sIdx}_peso`] ?? '';
                                setReps = exerciseLogs[`${exKey}_set_${sIdx}_reps`] ?? '';
                                currentSetDrops = dropSets[`${exKey}-${sIdx}`] || [];
                              }

                              const prevSetMark = !isReadOnly ? (prevMark?.sets?.[sIdx] || null) : null;
                              const prevHasDrops = Boolean(prevSetMark?.bajadas && prevSetMark.bajadas.length > 0);
                              const prevWeightLabel = (prevSetMark && prevSetMark.weight !== null && prevSetMark.weight !== undefined)
                                ? `${prevSetMark.weight}kg`
                                : '- kg';
                              const prevRepsLabel = (prevSetMark && prevSetMark.reps !== null && prevSetMark.reps !== undefined)
                                ? String(prevSetMark.reps)
                                : null;
                              const prevLineText = prevSetMark
                                ? (prevRepsLabel !== null ? `Ant: ${prevWeightLabel} × ${prevRepsLabel}` : `Ant: ${prevWeightLabel}`)
                                : '';
                              const prevDropsTooltip = prevHasDrops
                                ? ` · Drops: ${prevSetMark.bajadas.map(b => `${b.peso !== null && b.peso !== undefined ? `${b.peso}kg` : '- kg'}${b.reps !== null && b.reps !== undefined ? `×${b.reps}` : ''}`).join(', ')}`
                                : '';

                              const weightPlaceholder = isReadOnly
                                ? '—'
                                : (prevSetMark && prevSetMark.weight !== null && prevSetMark.weight !== undefined
                                    ? String(prevSetMark.weight)
                                    : (item.peso_sugerido ? `${item.peso_sugerido}` : 'kg'));
                              const repsPlaceholder = isReadOnly
                                ? '—'
                                : (prevSetMark && prevSetMark.reps !== null && prevSetMark.reps !== undefined
                                    ? String(prevSetMark.reps)
                                    : (item.repeticiones ? `${item.repeticiones}` : 'reps'));

                              return (
                                <div key={sIdx} className="space-y-1.5">
                                  <div
                                    className={`grid grid-cols-12 gap-1.5 sm:gap-2 items-center p-2 rounded-xl border transition-all ${
                                      isDone
                                        ? 'bg-emerald-950/30 border-emerald-500/40 shadow-sm'
                                        : isReadOnly
                                          ? 'bg-dark-950/50 border-dark-800/80 opacity-65'
                                          : 'bg-dark-900 border-dark-700/80 hover:border-dark-600'
                                    }`}
                                  >
                                    {/* Columna 1: Número de Serie, Objetivo y Marca Anterior */}
                                    <div className="col-span-4 sm:col-span-3 flex flex-col gap-0.5 pl-0.5 min-w-0">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-lg flex items-center justify-center text-[11px] sm:text-xs font-black shrink-0 ${
                                          isDone 
                                            ? 'bg-emerald-500 text-white shadow-sm' 
                                            : 'bg-dark-800 text-gray-300 border border-dark-700'
                                        }`}>
                                          {sIdx + 1}
                                        </span>
                                        <div className="leading-tight min-w-0">
                                          <span className="text-[11px] font-bold text-white block truncate">Serie {sIdx + 1}</span>
                                          <span className="text-[9px] text-gray-500 block truncate" title={`Obj: ${item.repeticiones} reps @ ${item.peso_sugerido || '-'} kg`}>
                                            Obj: {item.repeticiones}r
                                          </span>
                                        </div>
                                      </div>
                                      {prevSetMark && (
                                        <span
                                          className="text-[11px] text-zinc-400 leading-tight whitespace-nowrap truncate"
                                          title={`${prevLineText}${prevDropsTooltip}`}
                                        >
                                          {prevLineText}
                                          {prevHasDrops && (
                                            <span className="text-orange-400/90 ml-1">(+drop)</span>
                                          )}
                                        </span>
                                      )}
                                    </div>

                                    {/* Columna 2: Input Peso Real (kg) */}
                                    <div className="col-span-3">
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        autoComplete="off"
                                        disabled={isReadOnly}
                                        readOnly={isReadOnly}
                                        value={setPeso}
                                        onChange={(e) => updateExerciseLogField(`${exKey}_set_${sIdx}_peso`, e.target.value.replace(/[^0-9.,]/g, ''))}
                                        placeholder={weightPlaceholder}
                                        className="w-full bg-dark-950 border border-dark-700 focus:border-brand rounded-lg px-1.5 sm:px-2 py-1.5 text-xs text-white text-center font-bold placeholder-gray-500 focus:outline-none disabled:opacity-65 disabled:bg-dark-950/60 disabled:border-dark-800 disabled:text-gray-200 disabled:cursor-not-allowed transition-colors min-h-[38px]"
                                      />
                                    </div>

                                    {/* Columna 3: Input Reps Reales */}
                                    <div className="col-span-2 sm:col-span-3">
                                      <input
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete="off"
                                        disabled={isReadOnly}
                                        readOnly={isReadOnly}
                                        value={setReps}
                                        onChange={(e) => updateExerciseLogField(`${exKey}_set_${sIdx}_reps`, e.target.value.replace(/[^0-9]/g, ''))}
                                        placeholder={repsPlaceholder}
                                        className="w-full bg-dark-950 border border-dark-700 focus:border-brand rounded-lg px-1 sm:px-2 py-1.5 text-xs text-white text-center font-bold placeholder-gray-500 focus:outline-none disabled:opacity-65 disabled:bg-dark-950/60 disabled:border-dark-800 disabled:text-gray-200 disabled:cursor-not-allowed transition-colors min-h-[38px]"
                                      />
                                    </div>

                                    {/* Columna 4: Botón o Estado Completada */}
                                    <div className="col-span-3">
                                      <button
                                        type="button"
                                        disabled={isReadOnly}
                                        onClick={() => toggleSetCompleted(exKey, sIdx, restParamForSet, shouldTriggerRestOnSet)}
                                        className={`w-full min-h-[38px] px-1.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 border select-none ${
                                          isDone
                                            ? isReadOnly
                                              ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/30 cursor-not-allowed'
                                              : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500 shadow-md shadow-emerald-950/50 active:scale-95'
                                            : isReadOnly
                                              ? isSessionCompleted
                                                ? 'bg-red-950/30 text-red-400/80 border-red-900/40 cursor-not-allowed'
                                                : 'bg-dark-900/70 text-gray-500 border-dark-800 cursor-not-allowed'
                                              : 'bg-dark-800 hover:bg-dark-750 text-gray-300 border-dark-700 hover:border-gray-500 hover:text-white active:scale-95'
                                        }`}
                                      >
                                        {isReadOnly && !isDone ? (
                                          isSessionCompleted ? (
                                            <XCircle className="w-3.5 h-3.5 text-red-400/80" />
                                          ) : (
                                            <Lock className="w-3 h-3 text-gray-500" />
                                          )
                                        ) : (
                                          <CheckCircle2 className={`w-3.5 h-3.5 ${isDone ? (isReadOnly ? 'text-emerald-400' : 'text-white') : 'text-gray-500'}`} />
                                        )}
                                        <span className="truncate">
                                          {isDone
                                            ? 'Hecha'
                                            : isReadOnly
                                              ? (isSessionCompleted ? 'Omitida' : 'Sin reg.')
                                              : 'Listo'}
                                        </span>
                                      </button>
                                    </div>
                                  </div>

                                  {/* Sub-filas indentadas de Bajadas (Drop Sets) */}
                                  {currentSetDrops.length > 0 && (
                                    <div className="ml-4 pl-2.5 border-l-2 border-orange-500/50 space-y-1.5">
                                      {currentSetDrops.map((drop, dIdx) => (
                                        <div
                                          key={drop.id || `drop-${sIdx}-${dIdx}`}
                                          className="grid grid-cols-12 gap-2 items-center p-1.5 rounded-xl bg-orange-950/20 border border-orange-500/30"
                                        >
                                          <div className="col-span-3 flex items-center gap-1 pl-1">
                                            <span className="text-[10px] font-black text-orange-400 uppercase tracking-tight truncate">
                                              ↳ Drop {dIdx + 1}
                                            </span>
                                          </div>
                                          <div className="col-span-3">
                                            <input
                                              type="text"
                                              inputMode="decimal"
                                              autoComplete="off"
                                              disabled={isReadOnly}
                                              readOnly={isReadOnly}
                                              value={drop.peso ?? ''}
                                              onChange={(e) => handleUpdateDropSet(exKey, sIdx, dIdx, 'peso', e.target.value)}
                                              placeholder={isReadOnly ? '—' : 'kg'}
                                              className="w-full bg-dark-950 border border-orange-500/30 focus:border-orange-400 rounded-lg px-2 py-1 text-xs text-orange-200 text-center font-bold placeholder-gray-600 focus:outline-none disabled:opacity-65 disabled:cursor-not-allowed min-h-[34px]"
                                            />
                                          </div>
                                          <div className="col-span-3">
                                            <input
                                              type="text"
                                              inputMode="numeric"
                                              autoComplete="off"
                                              disabled={isReadOnly}
                                              readOnly={isReadOnly}
                                              value={drop.reps ?? ''}
                                              onChange={(e) => handleUpdateDropSet(exKey, sIdx, dIdx, 'reps', e.target.value)}
                                              placeholder={isReadOnly ? '—' : 'reps'}
                                              className="w-full bg-dark-950 border border-orange-500/30 focus:border-orange-400 rounded-lg px-2 py-1 text-xs text-white text-center font-bold placeholder-gray-600 focus:outline-none disabled:opacity-65 disabled:cursor-not-allowed min-h-[34px]"
                                            />
                                          </div>
                                          <div className="col-span-3 flex justify-center">
                                            {!isReadOnly && (
                                              <button
                                                type="button"
                                                onClick={() => handleRemoveDropSet(exKey, sIdx, dIdx)}
                                                className="w-full min-h-[34px] rounded-lg bg-dark-900 hover:bg-red-950/50 border border-dark-700 hover:border-red-500/40 text-gray-400 hover:text-red-400 flex items-center justify-center transition-colors active:scale-95"
                                                title="Eliminar bajada"
                                                aria-label="Eliminar bajada"
                                              >
                                                <X className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Botón compacto "+ Bajada" cuando el ejercicio es Drop Set (oculto en solo lectura) */}
                                  {isDropSetExercise && !isReadOnly && (
                                    <div className="flex justify-end pr-1">
                                      <button
                                        type="button"
                                        onClick={() => handleAddDropSet(exKey, sIdx)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/35 text-orange-300 text-[10px] font-bold transition-all active:scale-95"
                                      >
                                        <Plus className="w-3 h-3" />
                                        <span>Bajada</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Registro de Intensidad Real (RPE / RIR) del Alumno */}
                          <div className="mt-2.5 pt-2.5 border-t border-dark-700/60 flex items-center justify-between gap-3 bg-dark-950/70 p-2.5 rounded-xl border border-dark-750">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                                <Zap className="w-3.5 h-3.5 text-amber-400" />
                              </div>
                              <div className="min-w-0">
                                <span className="text-[11px] font-bold text-white block leading-tight">
                                  Intensidad Real
                                </span>
                                <span className="text-[10px] text-gray-400 block truncate">
                                  {(item.recommended_intensity || item.intensidad_recomendada)
                                    ? `Recomendada: ${item.recommended_intensity || item.intensidad_recomendada}`
                                    : 'RPE / RIR percibido en este ejercicio'}
                                </span>
                              </div>
                            </div>

                            <div className="shrink-0 w-32 sm:w-36">
                              <input
                                type="text"
                                disabled={isReadOnly}
                                readOnly={isReadOnly}
                                value={intensityValue}
                                onChange={(e) => updateExerciseLogField(`${exKey}_actual_intensity`, e.target.value)}
                                placeholder={isReadOnly ? '—' : ((item.recommended_intensity || item.intensidad_recomendada) || 'Ej: RPE 8')}
                                className="w-full bg-dark-900 border border-dark-700 focus:border-amber-400 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 font-bold text-center placeholder-gray-600 focus:outline-none disabled:opacity-60 disabled:bg-dark-950/60 disabled:cursor-not-allowed transition-colors min-h-[36px]"
                              />
                            </div>
                          </div>
                        </div>

                        {item.notas && (
                          <p className="text-[11px] text-amber-300/90 italic bg-amber-950/20 p-2 rounded-lg border border-amber-900/30">
                            💡 Nota del Coach: {item.notas}
                          </p>
                        )}
                      </div>
                    );
                  };

                  return blocks.map((block, bIdx) => {
                    if (!block.isGroup) {
                      const { item, index } = block.items[0];
                      return (
                        <div
                          key={getExerciseKey(item, index)}
                          className="card-dark rounded-2xl p-4 border border-white/5 shadow-md"
                        >
                          {renderStudentExerciseBody(item, index)}
                        </div>
                      );
                    }

                    // Descanso único del bloque (toma el descanso del último ejercicio del grupo o el primero disponible)
                    const lastEx = block.items[block.items.length - 1]?.item;
                    const blockRestSec = lastEx?.descanso_seg || lastEx?.descanso || block.items[0]?.item?.descanso_seg || 90;

                    return (
                      <div
                        key={`student-superset-${block.grupo_id}-${bIdx}`}
                        className="card-dark rounded-2xl border border-violet-500/35 border-l-4 border-l-violet-500 shadow-lg overflow-hidden"
                      >
                        {/* Cabecera destacada del bloque de Superserie / Triserie / Circuito */}
                        <div className="px-4 py-2.5 bg-violet-950/40 border-b border-violet-500/25 flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/25 border border-violet-400/40 text-violet-200 text-[10px] font-black uppercase tracking-wider">
                              <Link2 className="w-3 h-3" />
                              {block.label}
                            </span>
                            <span className="text-[11px] font-semibold text-violet-200/90">
                              Hacer seguidos sin descanso
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-violet-300/80">
                            {block.items.length} ejercicios
                          </span>
                        </div>

                        {/* Ejercicios del bloque con registros independientes */}
                        <div className="p-4 divide-y divide-violet-500/20 space-y-5">
                          {block.items.map(({ item, index }, posInBlock) => (
                            <div key={getExerciseKey(item, index)} className={posInBlock > 0 ? 'pt-5' : ''}>
                              {renderStudentExerciseBody(item, index, {
                                isInSuperset: true,
                                isLastInSuperset: posInBlock === block.items.length - 1,
                                supersetRestSec: blockRestSec
                              })}
                            </div>
                          ))}
                        </div>

                        {/* Descanso único al final del bloque */}
                        <div className="px-4 py-2.5 bg-dark-950/80 border-t border-violet-500/25 flex items-center justify-between text-xs">
                          <span className="text-violet-300 font-bold flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-violet-400" />
                            <span>Descanso al completar el bloque</span>
                          </span>
                          <span className="font-mono font-black text-white bg-violet-500/20 border border-violet-500/35 px-2.5 py-0.5 rounded-lg">
                            {blockRestSec}s
                          </span>
                        </div>
                      </div>
                    );
                  });
                })()}

                {/* BOTÓN FINALIZAR Y GUARDAR SESIÓN — Oculto por completo en Modo Solo Lectura */}
                {!isReadOnly && (
                  <div className="pt-3 space-y-2">
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-dark-900/80 border border-dark-700/80 text-[11px]">
                      <span className="text-gray-400 font-medium">Progreso del día:</span>
                      <span className={`font-bold ${
                        exerciseCompletionStats.incompleteExercisesCount === 0 && exerciseCompletionStats.totalSetsAll > 0
                          ? 'text-emerald-400'
                          : exerciseCompletionStats.completedSetsAll > 0
                            ? 'text-amber-400'
                            : 'text-gray-400'
                      }`}>
                        {exerciseCompletionStats.completedSetsAll}/{exerciseCompletionStats.totalSetsAll} series · {exerciseCompletionStats.startedExercisesCount}/{exerciseCompletionStats.totalExercises} ejercicios
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestFinishWorkout}
                      disabled={isFinishingWorkout}
                      className="bg-red-600 hover:bg-red-500 active:scale-[0.98] w-full p-4 rounded-xl text-base sm:text-lg font-bold text-white flex items-center justify-center gap-2 shadow-glow-red hover:shadow-lg transition-all cursor-pointer"
                    >
                      <Flame className="w-6 h-6 text-amber-300" />
                      <span>Finalizar y Guardar Sesión</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="card-dark rounded-2xl p-8 text-center space-y-2 border border-dashed border-dark-700">
                <Flame className="w-8 h-8 text-brand-light mx-auto" />
                <h3 className="text-sm font-bold text-white">Día de Recuperación o Sin Ejercicios</h3>
                <p className="text-xs text-gray-400">
                  Aprovecha para descansar, hidratarte y respetar los tiempos biológicos de recuperación.
                </p>
              </div>
            )}
          </div>
          )
        )}

        {/* VISTA 3: MI PROGRESO */}
        {activeSection === 'progress' && (
          <div className="space-y-4">
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-brand" />
              Mi Evolución Física
            </h2>

            {/* Gráfico de Peso */}
            <div className="card-dark rounded-2xl p-4">
              <span className="text-xs font-bold text-gray-300 block mb-2">
                Curva de Peso Corporal (kg)
              </span>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={evaluations} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#272733" />
                    <XAxis dataKey="fecha" stroke="#888" fontSize={10} />
                    <YAxis domain={['auto', 'auto']} stroke="#888" fontSize={10} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#18181f', borderColor: '#272733', borderRadius: '0.5rem', color: '#fff' }}
                    />
                    <Line type="monotone" dataKey="peso" stroke="#e50914" strokeWidth={3} dot={{ fill: '#e50914', r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Medidas Históricas */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-gray-300 uppercase px-1">Historial de Medidas</span>
              {evaluations.map((ev) => (
                <div key={ev.id} className="card-dark rounded-xl p-3 text-xs space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-white">{ev.fecha}</span>
                    <span className="font-mono font-bold text-brand-light">{ev.peso} kg</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-[11px] text-gray-400 pt-1 border-t border-dark-700">
                    <div>Cintura: <strong className="text-gray-200">{ev.cintura} cm</strong></div>
                    <div>Cadera: <strong className="text-gray-200">{ev.cadera} cm</strong></div>
                    <div>Brazo: <strong className="text-gray-200">{ev.brazo} cm</strong></div>
                    <div>Grasa: <strong className="text-amber-400">{ev.porcentaje_grasa}%</strong></div>
                  </div>
                </div>
              ))}
            </div>

            {/* Historial de Entrenamientos & Cargas Reales del Alumno */}
            <div className="space-y-2 pt-2">
              <span className="text-xs font-bold text-gray-300 uppercase px-1 flex items-center gap-1.5">
                <Dumbbell className="w-4 h-4 text-brand" />
                Mis Entrenamientos & Cargas Reales
              </span>
              
              {studentSessionLogs.length === 0 ? (
                <div className="card-dark rounded-xl p-4 text-center text-xs text-gray-400 border border-dashed border-dark-700">
                  Aún no has registrado sesiones. Cuando completes tu rutina y pulses "Finalizar y Guardar Sesión", verás aquí tus marcas y sensaciones.
                </div>
              ) : (
                studentSessionLogs.map((sess) => {
                  const exList = normalizeSessionExerciseLogs(sess.session_exercise_logs || []);
                  const sessDate = sess.fecha 
                    ? new Date(sess.fecha).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' })
                    : 'Sesión';

                  const groupedMap = new Map();
                  exList.forEach((ex) => {
                    const name = ex.exercise_name || 'Ejercicio';
                    if (!groupedMap.has(name)) {
                      groupedMap.set(name, []);
                    }
                    groupedMap.get(name).push(ex);
                  });
                  const groupedEntries = Array.from(groupedMap.entries());
                  const completedExercisesCount = groupedEntries.filter(([, setsArr]) =>
                    setsArr.some(s => isExerciseLogCompleted(s))
                  ).length;
                  const { difficulty: sessDiff, cleanComment: sessCleanComment } = parseSessionFeedback(sess);
                  const diffBadge = getDifficultyBadgeConfig(sessDiff);

                  return (
                    <div key={sess.id} className="card-dark rounded-xl p-3.5 text-xs space-y-2.5">
                      <div className="flex justify-between items-center gap-2 border-b border-dark-700/60 pb-1.5 flex-wrap">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          <Flame className="w-3.5 h-3.5 text-amber-400" />
                          {sessDate}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {diffBadge && (
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${diffBadge.badgeClass}`}>
                              <span>{diffBadge.emoji}</span>
                              <span>{diffBadge.label}</span>
                            </span>
                          )}
                          <span className="text-[10px] text-gray-400 font-semibold bg-dark-900 px-2 py-0.5 rounded-full border border-dark-700">
                            {completedExercisesCount === groupedEntries.length
                              ? `${completedExercisesCount} ${completedExercisesCount === 1 ? 'ejercicio' : 'ejercicios'}`
                              : `${completedExercisesCount}/${groupedEntries.length} ejercicios`}
                          </span>
                        </div>
                      </div>

                      {sessCleanComment && (
                        <p className="text-[11px] text-brand-light italic bg-brand-950/20 p-2 rounded-lg border border-brand/20">
                          💬 "{sessCleanComment}"
                        </p>
                      )}

                      <div className="space-y-2 pt-0.5">
                        {groupedEntries.map(([exName, setsArr], i) => {
                          const doneSets = setsArr.filter(s => isExerciseLogCompleted(s));
                          const isNotDone = doneSets.length === 0;

                          return (
                            <div
                              key={i}
                              className={`p-2 rounded-lg border space-y-1 ${
                                isNotDone
                                  ? 'bg-dark-950/60 border-red-900/30 opacity-65'
                                  : 'bg-dark-900/70 border-dark-700/60'
                              }`}
                            >
                              <div className="flex justify-between items-center gap-2 text-[11px]">
                                <span className={`font-bold ${isNotDone ? 'text-gray-400 line-through decoration-red-500/50' : 'text-white'}`}>
                                  {exName}
                                </span>
                                {isNotDone ? (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-400 text-[9px] font-bold uppercase">
                                    <XCircle className="w-2.5 h-2.5" />
                                    No realizado
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-gray-400 font-mono">
                                    {doneSets.length === setsArr.length
                                      ? `${doneSets.length} ${doneSets.length === 1 ? 'serie' : 'series'}`
                                      : `${doneSets.length}/${setsArr.length} series`}
                                  </span>
                                )}
                              </div>
                              {!isNotDone && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {setsArr.map((s, sIndex) => {
                                    const setCompleted = isExerciseLogCompleted(s);
                                    if (!setCompleted) {
                                      return (
                                        <span key={sIndex} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-950/20 border border-red-900/30 text-[10px] text-red-400/80 font-mono">
                                          <strong>S{sIndex + 1}:</strong>
                                          <span>No realizada</span>
                                        </span>
                                      );
                                    }
                                    const hasWeight = s.actual_weight !== null && s.actual_weight !== undefined && s.actual_weight !== '';
                                    const drops = Array.isArray(s.bajadas) ? s.bajadas : [];
                                    return (
                                      <div key={sIndex} className="inline-flex flex-col gap-0.5">
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-dark-950 border border-dark-700 text-[10px] text-gray-300 font-mono">
                                          <strong className="text-gray-400">S{sIndex + 1}:</strong>
                                          <span className="text-white font-bold">{s.actual_reps ?? s.prescribed_reps ?? '-'}r</span>
                                          {hasWeight && (
                                            <>
                                              <span>@</span>
                                              <span className="text-brand-light font-bold">{s.actual_weight}kg</span>
                                            </>
                                          )}
                                        </span>
                                        {drops.map((b, bIdx) => (
                                          <span key={bIdx} className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded bg-orange-950/25 border border-orange-500/30 text-[9px] text-orange-300 font-mono">
                                            <span className="text-orange-400 font-bold">↳ Drop:</span>
                                            <strong className="text-white">{b.reps ?? '-'}r</strong>
                                            {b.peso !== null && b.peso !== undefined && (
                                              <>
                                                <span>@</span>
                                                <strong className="text-orange-300">{b.peso}kg</strong>
                                              </>
                                            )}
                                          </span>
                                        ))}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* VISTA 4: MI PLAN & CUOTAS (TARJETA MI MEMBRESÍA) */}
        {activeSection === 'plan' && (
          <div className="space-y-4">
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-brand" />
              Mi Membresía & Cuota
            </h2>

            {/* TARJETA PRINCIPAL "MI MEMBRESÍA" */}
            <div className="card-dark rounded-2xl p-5 border border-brand/35 space-y-4 relative overflow-hidden shadow-glow-red/10">
              
              {/* Encabezado del plan */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-brand-light">
                    Membresía Asignada
                  </span>
                  <h3 className="text-lg font-black text-white mt-0.5">
                    {studentPlanName}
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {studentPlanDescription}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shrink-0 ${configPago.badgeClass}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${configPago.dotClass}`}></span>
                  {configPago.label}
                </span>
              </div>

              {/* Estado de su cuota con fechas y días */}
              <div className="p-3.5 rounded-xl bg-dark-950 border border-dark-700 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-gray-400">Valor que abonas:</span>
                  {(montoRealPagado || montoMostrar) ? (
                    <span className="font-mono font-black text-white text-base">
                      ${(montoRealPagado || montoMostrar).toLocaleString('es-AR')}{' '}
                      <span className="text-xs text-gray-400 font-sans font-normal ml-1">/ mes</span>
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-gray-400">A convenir</span>
                  )}
                </div>

                {/* Grid 2 Columnas de Fechas */}
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-dark-800 text-xs">
                  <div className="bg-dark-900 p-2.5 rounded-lg border border-dark-700">
                    <span className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Fecha de Inicio</span>
                    <strong className="text-white block">
                      {(currentStudent.fecha_inicio_rutina || currentStudent.creado_el || currentStudent.created_at)
                        ? formatearFechaPago(currentStudent.fecha_inicio_rutina || currentStudent.creado_el || currentStudent.created_at)
                        : 'Sin registrar'}
                    </strong>
                  </div>
                  <div className="bg-dark-900 p-2.5 rounded-lg border border-dark-700">
                    <span className="text-[10px] font-bold uppercase text-gray-400 block mb-0.5">Vencimiento</span>
                    <strong className={`block ${
                      estadoPago === 'al_dia' ? 'text-emerald-400' :
                      estadoPago === 'por_vencer' ? 'text-amber-400' :
                      estadoPago === 'vencido' ? 'text-red-400' : 'text-gray-300'
                    }`}>
                      {currentStudent.fecha_vencimiento ? formatearFechaPago(currentStudent.fecha_vencimiento) : 'Sin definir'}
                    </strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-gray-400">Estado:</span>
                  <strong className="text-white">
                    {currentStudent.fecha_vencimiento ? (
                      estadoPago === 'al_dia' ? (
                        <span className="text-emerald-400">Al día (vence en {diffDias} días)</span>
                      ) : estadoPago === 'por_vencer' ? (
                        <span className="text-amber-400">Por vencer (quedan {diffDias} días)</span>
                      ) : (
                        <span className="text-red-400">Vencida hace {Math.abs(diffDias)} días</span>
                      )
                    ) : (
                      <span className="text-gray-400">Sin fecha asignada</span>
                    )}
                  </strong>
                </div>
              </div>

              {/* BLOQUE CON LOS DATOS DE TRANSFERENCIA DEL ENTRENADOR */}
              <div className="rounded-xl p-4 bg-gradient-to-br from-[#16151c] to-[#0f0e13] border border-white/10 space-y-3">
                <div className="flex items-center justify-between border-b border-white/5 pb-2">
                  <span className="text-[11px] font-bold uppercase text-gray-300 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-brand" />
                    Datos para Transferir
                  </span>
                  <span className="text-[11px] font-extrabold text-white">{bankDetails.banco || 'Mercado Pago'}</span>
                </div>

                <div className="text-xs">
                  <span className="text-[10px] text-gray-400 uppercase font-semibold block">Titular</span>
                  <p className="font-bold text-white text-sm">{bankDetails.titular || 'Esteban Correa'}</p>
                </div>

                {/* Alias */}
                <div className="flex items-center justify-between bg-black/40 p-2.5 rounded-xl border border-white/5">
                  <div className="min-w-0 pr-2">
                    <span className="text-[10px] text-gray-400 font-semibold uppercase block">Alias</span>
                    <span className="font-mono font-black text-emerald-400 text-xs sm:text-sm tracking-wide truncate block">
                      {bankDetails.alias || 'ESTEBAN.TRAINER.MP'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(bankDetails.alias, 'alias')}
                    className="p-1.5 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white transition-all text-xs flex items-center gap-1.5 shrink-0 active:scale-95"
                    title="Copiar Alias"
                  >
                    {copiedKey === 'alias' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span className="font-bold">{copiedKey === 'alias' ? '¡Copiado!' : 'Copiar'}</span>
                  </button>
                </div>

                {/* CBU */}
                <div className="flex items-center justify-between bg-black/40 p-2.5 rounded-xl border border-white/5">
                  <div className="min-w-0 pr-2">
                    <span className="text-[10px] text-gray-400 font-semibold uppercase block">CBU / CVU</span>
                    <span className="font-mono font-semibold text-gray-200 text-xs truncate block">
                      {bankDetails.cbu || '0000003100012345678901'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(bankDetails.cbu, 'cbu')}
                    className="p-1.5 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-gray-200 hover:text-white transition-all text-xs flex items-center gap-1.5 shrink-0 active:scale-95"
                    title="Copiar CBU"
                  >
                    {copiedKey === 'cbu' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span className="font-bold">{copiedKey === 'cbu' ? '¡Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              {/* BOTÓN: AVISAR QUE PAGUÉ / ENVIAR COMPROBANTE */}
              <a
                href={comprobanteWhatsAppUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-950 active:scale-[0.98]"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Avisar que pagué / Enviar comprobante</span>
              </a>

            </div>

            {/* RECIBOS DE PAGO DEL ALUMNO */}
            <div className="space-y-2 pt-1">
              <span className="text-xs font-bold text-gray-300 uppercase px-1 flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-gray-400" />
                Recibos de Pago
              </span>
              {payments.length === 0 ? (
                <div className="p-4 rounded-xl bg-dark-900 border border-dark-700 text-center text-xs text-gray-500">
                  No tienes recibos de pago registrados aún
                </div>
              ) : (
                payments.map(p => (
                  <div key={p.id} className="p-3.5 rounded-xl bg-dark-900 border border-dark-700 flex justify-between items-center text-xs">
                    <div>
                      <p className="font-bold text-white">{p.plan_nombre}</p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {formatearFechaPago(p.fecha_pago || p.created_at)} • Vto: {formatearFechaPago(p.fecha_vencimiento)} • {p.metodo}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-white text-sm">${Number(p.monto).toLocaleString('es-AR')}</p>
                      <span className="text-[10px] font-bold text-emerald-400">Aprobado</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* VISTA 5: MI FICHA DE SALUD */}
        {activeSection === 'salud' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-1">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <HeartPulse className="w-5 h-5 text-red-500" />
                  Mi Ficha de Salud
                </h2>
                <p className="text-xs text-gray-400">
                  Historial de lesiones, dolores articulares y condiciones médicas.
                </p>
              </div>
            </div>

            <MedicalRecordViewOnly
              record={medicalRecord}
              isStudentView={true}
              onOpenEdit={() => {
                setIsMedicalMandatory(false);
                setShowMedicalModal(true);
              }}
            />
          </div>
        )}

      </main>

      {/* FOOTER DEL PORTAL MÓVIL */}
      <footer className="bg-dark-900 border-t border-dark-800 p-5 text-center space-y-3">
        <p className="text-xs tracking-[0.25em] font-extrabold text-gray-300 uppercase select-none">
          DISCIPLINA • CONSTANCIA • RESULTADOS
        </p>
        <p className="text-[10px] text-gray-500">
          Esteban Correa Personal Trainer • Plataforma Móvil
        </p>

        <div className="flex items-center justify-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setIsCoachModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-dark-800 hover:bg-dark-750 text-gray-400 hover:text-white border border-dark-700 text-[11px] font-semibold transition-all active:scale-95 shadow-sm"
          >
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span>Perfil del Coach</span>
          </button>

          {cleanCoachPhone && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-400 hover:text-emerald-300 border border-emerald-800/40 text-[11px] font-semibold transition-all active:scale-95 shadow-sm"
              title="Escribir por WhatsApp al entrenador"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Consultar por WhatsApp</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => setIsAboutModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-dark-800 hover:bg-dark-750 text-gray-400 hover:text-white border border-dark-700 text-[11px] font-semibold transition-all active:scale-95 shadow-sm"
          >
            <Info className="w-3.5 h-3.5 text-brand" />
            <span>Acerca de la app / Soporte</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            title="Cerrar sesión en este dispositivo"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-950/40 hover:bg-red-900/60 text-red-400 hover:text-red-300 border border-red-800/40 text-[11px] font-semibold transition-all active:scale-95 shadow-sm"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar Sesión</span>
          </button>
        </div>
      </footer>

      {/* Modal Técnico con Reproductor de Video y Errores Comunes */}
      <ExerciseTechniqueModal
        exercise={selectedExerciseForModal}
        isOpen={Boolean(selectedExerciseForModal)}
        onClose={() => setSelectedExerciseForModal(null)}
        canEdit={false}
      />

      {/* 1. Modal Bloqueante: Fecha de Inicio de Rutina */}
      {showStartDateModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-dark-900 border border-brand/40 shadow-2xl p-6 text-center space-y-5 animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-2xl bg-brand/15 border border-brand/30 flex items-center justify-center text-brand-light mx-auto">
              <Calendar className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-black text-white">
                ¡Hola {student?.nombre_completo?.split(' ')[0]}!
              </h3>
              <p className="text-xs text-gray-300 leading-relaxed">
                Tienes una nueva rutina asignada por tu coach. ¿Qué día vas a comenzar?
              </p>
            </div>

            <div className="text-left space-y-1.5">
              <label className="text-[11px] font-bold uppercase text-gray-400">
                Fecha de Inicio
              </label>
              <input
                type="date"
                value={chosenStartDate}
                onChange={(e) => setChosenStartDate(e.target.value)}
                className="w-full px-4 py-3 rounded-xl bg-dark-950 border border-dark-700 text-white font-semibold text-sm focus:outline-none focus:border-brand"
              />
            </div>

            <button
              type="button"
              disabled={isSavingStartDate || !chosenStartDate}
              onClick={handleConfirmStartDate}
              className="w-full py-3.5 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white font-black text-xs uppercase tracking-wider transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-glow-red"
            >
              {isSavingStartDate ? 'Guardando...' : 'Confirmar y Comenzar'}
            </button>
          </div>
        </div>
      )}

      {/* 2a. Modal Advertencia: Entrenamiento Incompleto o Sin Ejercicios Marcados */}
      {!isReadOnly && showIncompleteWarningModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-dark-900 border border-amber-500/40 shadow-2xl p-6 text-center space-y-4 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>

            {exerciseCompletionStats.completedSetsAll === 0 ? (
              <>
                <div className="space-y-1.5">
                  <h3 className="text-base font-black text-white">No marcaste ningún ejercicio</h3>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Todavía no marcaste ninguna serie como realizada. Tocá el botón{' '}
                    <span className="font-bold text-emerald-400">"Listo"</span> en las series que completaste antes de finalizar el entrenamiento.
                  </p>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowIncompleteWarningModal(false)}
                    className="w-full py-3 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white font-black text-xs transition-colors shadow-glow-red"
                  >
                    Seguir entrenando
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <h3 className="text-base font-black text-white">¡Te faltan ejercicios por completar!</h3>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    Te faltaron completar{' '}
                    <span className="font-black text-amber-400">
                      {exerciseCompletionStats.incompleteExercisesCount}{' '}
                      {exerciseCompletionStats.incompleteExercisesCount === 1 ? 'ejercicio' : 'ejercicios'}
                    </span>
                    {exerciseCompletionStats.missingSetsCount > 0 && (
                      <span className="text-gray-400">
                        {' '}({exerciseCompletionStats.missingSetsCount}{' '}
                        {exerciseCompletionStats.missingSetsCount === 1 ? 'serie sin marcar' : 'series sin marcar'})
                      </span>
                    )}
                    . ¿Deseás mandarlo igual así?
                  </p>

                  {/* Lista compacta de ejercicios pendientes */}
                  {exerciseCompletionStats.incompleteExercisesList.length > 0 && (
                    <div className="text-left bg-dark-950/80 border border-dark-700/80 rounded-xl p-2.5 space-y-1">
                      <span className="text-[10px] uppercase font-bold text-amber-400 tracking-wider block">
                        Ejercicios incompletos:
                      </span>
                      <ul className="space-y-1 text-[11px] text-gray-300">
                        {exerciseCompletionStats.incompleteExercisesList.slice(0, 5).map((ex, idx) => (
                          <li key={idx} className="flex items-center justify-between gap-2">
                            <span className="truncate">{ex.name}</span>
                            <span className="text-[10px] font-mono text-amber-400 shrink-0">
                              {ex.doneSets}/{ex.totalSets} series
                            </span>
                          </li>
                        ))}
                        {exerciseCompletionStats.incompleteExercisesList.length > 5 && (
                          <li className="text-[10px] text-gray-500 italic">
                            ...y {exerciseCompletionStats.incompleteExercisesList.length - 5} más
                          </li>
                        )}
                      </ul>
                    </div>
                  )}

                  <p className="text-[11px] text-emerald-300/90 bg-emerald-950/30 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
                    Si finalizás igual, se enviarán <strong>únicamente los {exerciseCompletionStats.startedExercisesCount} {exerciseCompletionStats.startedExercisesCount === 1 ? 'ejercicio' : 'ejercicios'} ({exerciseCompletionStats.completedSetsAll} {exerciseCompletionStats.completedSetsAll === 1 ? 'serie' : 'series'})</strong> que marcaste como completados.
                  </p>
                </div>

                {/* Selector de Percepción del Entrenamiento: Suave / Normal / Duro */}
                <div className="text-left space-y-1.5">
                  <label className="block text-[11px] font-semibold text-gray-300">
                    ¿Cómo te pareció el entrenamiento? <span className="text-brand-light">*</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { value: 'suave', label: 'Suave', emoji: '😌', active: 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-sm' },
                      { value: 'normal', label: 'Normal', emoji: '💪', active: 'bg-sky-500/20 border-sky-400 text-sky-300 shadow-sm' },
                      { value: 'duro', label: 'Duro', emoji: '🔥', active: 'bg-red-500/20 border-red-400 text-red-300 shadow-sm' }
                    ].map((opt) => {
                      const isSelected = sessionDifficulty === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateSessionDifficulty(opt.value)}
                          className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
                            isSelected
                              ? opt.active
                              : 'bg-dark-950 border-dark-700 text-gray-400 hover:border-dark-600 hover:text-gray-200'
                          }`}
                        >
                          <span className="text-base leading-none">{opt.emoji}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Campo opcional de comentarios / feedback para el coach */}
                <div className="text-left space-y-1">
                  <label className="block text-[11px] font-semibold text-gray-300">
                    Feedback para tu Coach (opcional):
                  </label>
                  <textarea
                    rows="2"
                    value={sessionComments}
                    onChange={(e) => updateSessionComments(e.target.value)}
                    placeholder="Ej: Falta de tiempo, molestia física o sensaciones del día..."
                    className="w-full bg-dark-950 border border-dark-700 focus:border-amber-500 rounded-xl p-2.5 text-xs text-white placeholder-gray-500 focus:outline-none transition-colors resize-none"
                  />
                </div>

                {!sessionDifficulty && (
                  <p className="text-[10px] text-amber-400/90 font-medium">
                    Elegí Suave, Normal o Duro para enviar tu sesión al entrenador.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isFinishingWorkout}
                    onClick={() => setShowIncompleteWarningModal(false)}
                    className="py-3 px-3 rounded-xl bg-dark-800 hover:bg-dark-750 text-white border border-dark-700 font-bold text-xs transition-colors"
                  >
                    Seguir entrenando
                  </button>
                  <button
                    type="button"
                    disabled={isFinishingWorkout || !sessionDifficulty}
                    onClick={handleConfirmFinishWorkout}
                    className="py-3 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 shadow-lg"
                  >
                    {isFinishingWorkout ? 'Guardando...' : 'Finalizar igual'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 2b. Modal Confirmación: Finalizar Entreno & Guardar Sesión con Feedback (rutina completa) */}
      {!isReadOnly && showFinishConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-dark-900 border border-dark-700 shadow-2xl p-6 text-center space-y-4 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto">
              <Flame className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-white">¿Finalizar y guardar sesión?</h3>
              <p className="text-xs text-gray-400">
                Se registrará tu entrenamiento de {currentDay?.dia || `Día ${selectedDayIndex + 1}`} con los pesos, repeticiones y series ejecutadas.
              </p>
            </div>

            {/* Selector de Percepción del Entrenamiento: Suave / Normal / Duro */}
            <div className="text-left space-y-1.5">
              <label className="block text-[11px] font-semibold text-gray-300">
                ¿Cómo te pareció el entrenamiento? <span className="text-brand-light">*</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: 'suave', label: 'Suave', emoji: '😌', active: 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-sm' },
                  { value: 'normal', label: 'Normal', emoji: '💪', active: 'bg-sky-500/20 border-sky-400 text-sky-300 shadow-sm' },
                  { value: 'duro', label: 'Duro', emoji: '🔥', active: 'bg-red-500/20 border-red-400 text-red-300 shadow-sm' }
                ].map((opt) => {
                  const isSelected = sessionDifficulty === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => updateSessionDifficulty(opt.value)}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
                        isSelected
                          ? opt.active
                          : 'bg-dark-950 border-dark-700 text-gray-400 hover:border-dark-600 hover:text-gray-200'
                      }`}
                    >
                      <span className="text-base leading-none">{opt.emoji}</span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Campo opcional de comentarios / feedback para el coach */}
            <div className="text-left space-y-1">
              <label className="block text-[11px] font-semibold text-gray-300">
                Feedback para tu Coach (opcional):
              </label>
              <textarea
                rows="3"
                value={sessionComments}
                onChange={(e) => updateSessionComments(e.target.value)}
                placeholder="¿Cómo te sentiste? Sensaciones, RPE, molestias o marcas alcanzadas..."
                className="w-full bg-dark-950 border border-dark-700 focus:border-brand rounded-xl p-2.5 text-xs text-white placeholder-gray-500 focus:outline-none transition-colors resize-none"
              />
            </div>

            {!sessionDifficulty && (
              <p className="text-[10px] text-amber-400/90 font-medium">
                Elegí Suave, Normal o Duro para enviar tu sesión al entrenador.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowFinishConfirmModal(false)}
                className="py-3 px-4 rounded-xl bg-dark-800 hover:bg-dark-750 text-gray-300 font-bold text-xs transition-colors"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={isFinishingWorkout || !sessionDifficulty}
                onClick={handleConfirmFinishWorkout}
                className="py-3 px-4 rounded-xl bg-brand hover:bg-brand-dark text-white font-black text-xs transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 shadow-glow-red"
              >
                {isFinishingWorkout ? 'Guardando...' : 'Finalizar y Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tarjeta Social Media Offscreen (1080x1920) para generar imagen PNG con html-to-image */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: '-9999px',
          width: '1080px',
          height: '1920px',
          minWidth: '1080px',
          minHeight: '1920px',
          maxWidth: '1080px',
          maxHeight: '1920px',
          overflow: 'hidden',
          zIndex: -9999,
          pointerEvents: 'none'
        }}
      >
        <WorkoutShareStory
          ref={storyCardRef}
          workoutData={shareWorkoutData || {}}
        />
      </div>

      {/* 3. Modal Celebración & Compartir en Instagram Stories */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-sm sm:max-w-md rounded-2xl bg-dark-900 border border-emerald-500/40 shadow-2xl p-5 sm:p-6 text-center space-y-4 animate-in zoom-in-95 my-auto max-h-[95vh] flex flex-col">
            
            {/* Header del modal */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <h3 className="text-base font-black text-white leading-tight">¡Entrenamiento Completado!</h3>
                  <p className="text-[11px] text-emerald-300 font-medium">Tarjeta lista para Instagram Stories</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white bg-dark-800 transition-colors cursor-pointer"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Vista Previa de la Tarjeta (Canvas 9:16) */}
            <div className="relative flex-1 min-h-[320px] max-h-[50vh] flex items-center justify-center bg-black/40 rounded-xl border border-dark-700/80 overflow-hidden p-2">
              {isGeneratingShareImage ? (
                <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <Loader2 className="w-8 h-8 text-brand animate-spin" />
                  <span className="text-xs font-semibold text-gray-300">
                    Diseñando tarjeta Full HD para Stories...
                  </span>
                </div>
              ) : shareImageData?.dataUrl ? (
                <img
                  src={shareImageData.dataUrl}
                  alt="Resumen del entrenamiento"
                  className="max-h-[48vh] w-auto object-contain rounded-lg shadow-2xl border border-white/10"
                />
              ) : (
                <div className="text-xs text-gray-400 p-4">
                  {shareFeedback || 'No se pudo generar la vista previa de la tarjeta.'}
                </div>
              )}
            </div>

            {/* Feedback Message */}
            {shareFeedback && (
              <div className="text-xs font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 py-2 px-3 rounded-lg">
                {shareFeedback}
              </div>
            )}

            {/* Botones de Acción */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={isGeneratingShareImage || !shareImageData}
                onClick={handleNativeShare}
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-black text-xs uppercase tracking-wider transition-all shadow-glow-red flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer active:scale-[0.98]"
              >
                <Share2 className="w-4 h-4" />
                <span>Compartir en Stories / Redes</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isGeneratingShareImage || !shareImageData}
                  onClick={handleDownloadImage}
                  className="py-2.5 px-3 rounded-xl bg-dark-800 hover:bg-dark-700 border border-dark-700 text-gray-200 font-bold text-xs transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-brand-light" />
                  <span>Descargar PNG</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowShareModal(false)}
                  className="py-2.5 px-3 rounded-xl bg-dark-800 hover:bg-dark-700 border border-dark-700 text-gray-400 hover:text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  Continuar
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Modal: Descargar Rutina en PDF (Multi-semana para Alumno) */}
      {showRoutinePdfModal && routine && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm sm:max-w-md rounded-2xl bg-dark-900 border border-dark-700 shadow-2xl p-5 sm:p-6 space-y-4 animate-in zoom-in-95 text-left">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-brand/15 border border-brand/30 flex items-center justify-center text-brand-light">
                  <FileDown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Descargar Rutina en PDF</h3>
                  <p className="text-xs text-gray-400">Formato A4 optimizado para imprimir</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRoutinePdfModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white bg-dark-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-dark-850 border border-dark-750 text-xs space-y-1">
              <div className="font-bold text-white text-sm">{routine.nombre}</div>
              <div className="text-gray-400">
                Planificación: <span className="text-brand-light font-semibold">{totalWeeks} Semanas</span>
              </div>
            </div>

            <p className="text-xs text-gray-300">
              ¿Cómo deseas descargar tu rutina?
            </p>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={isExportingRoutinePdf}
                onClick={() => handleDownloadRoutinePdf(false)}
                className="w-full p-3.5 rounded-xl bg-dark-800 hover:bg-dark-750 border border-dark-700 text-left transition-all flex items-center justify-between group cursor-pointer disabled:opacity-50"
              >
                <div>
                  <div className="text-xs font-bold text-white group-hover:text-brand-light">
                    Descargar solo Semana {selectedWeek}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    Solo las sesiones de la semana actual
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-500 group-hover:text-white transition-colors" />
              </button>

              <button
                type="button"
                disabled={isExportingRoutinePdf}
                onClick={() => handleDownloadRoutinePdf(true)}
                className="w-full p-3.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-500 hover:to-rose-600 text-white text-left transition-all flex items-center justify-between shadow-glow-red cursor-pointer disabled:opacity-50"
              >
                <div>
                  <div className="text-xs font-black text-white">
                    Descargar Plan Completo ({totalWeeks} semanas)
                  </div>
                  <div className="text-[11px] text-red-100">
                    Todas las semanas en un solo documento A4
                  </div>
                </div>
                <FileDown className="w-4 h-4 text-white" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowRoutinePdfModal(false)}
              className="w-full py-2.5 rounded-xl bg-transparent hover:bg-dark-800 text-gray-400 hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Modal Acerca de la app / Soporte */}
      <AboutModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
      />

      {/* Modal Perfil del Entrenador */}
      <CoachProfileModal
        isOpen={isCoachModalOpen}
        onClose={() => setIsCoachModalOpen(false)}
        coach={coachProfile}
        coachProfile={coachProfile}
        whatsappPhone={cleanCoachPhone}
      />

      {/* Modal Onboarding Ficha Médica */}
      <MedicalRecordModal
        isOpen={showMedicalModal}
        onClose={() => {
          if (!isMedicalMandatory) {
            setShowMedicalModal(false);
          }
        }}
        clientId={activeStudent?.id || student?.id}
        existingRecord={medicalRecord}
        isMandatory={isMedicalMandatory}
        onSaved={(newRec) => {
          setMedicalRecord(newRec);
          setIsMedicalMandatory(false);
          setShowMedicalModal(false);
        }}
      />

      {/* 4. COMPONENTE FLOTANTE DE CRONÓMETRO (FLOATING PILL) */}
      {isTimerActive && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-gray-900/95 backdrop-blur-md text-white border border-gray-700 shadow-2xl px-4 py-2.5 rounded-full flex items-center gap-2.5 z-50 animate-bounce-short max-w-[95vw]">
          <Timer className={`w-5 h-5 shrink-0 ${isTimerPaused ? 'text-amber-400' : 'text-red-500 animate-pulse'}`} />
          <span className={`font-mono text-lg font-bold tabular-nums min-w-[3.2rem] text-center ${isTimerPaused ? 'text-amber-300' : 'text-white'}`}>
            {Math.floor(restTimer / 60)}:{(restTimer % 60).toString().padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={() => adjustRestTimer(-15)}
            className="text-[11px] font-bold px-2 py-1 rounded-md bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white transition-colors active:scale-95"
            title="Restar 15 segundos"
          >
            -15s
          </button>
          <button
            type="button"
            onClick={() => {
              unlockTimerAudio();
              togglePauseRestTimer();
            }}
            className={`p-1.5 rounded-full transition-colors active:scale-95 ${
              isTimerPaused
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-gray-800 hover:bg-gray-700 text-amber-400 hover:text-amber-300'
            }`}
            title={isTimerPaused ? 'Reanudar descanso' : 'Pausar descanso'}
            aria-label={isTimerPaused ? 'Reanudar descanso' : 'Pausar descanso'}
          >
            {isTimerPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => adjustRestTimer(15)}
            className="text-[11px] font-bold px-2 py-1 rounded-md bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white transition-colors active:scale-95"
            title="Sumar 15 segundos"
          >
            +15s
          </button>
          <button
            type="button"
            onClick={stopRestTimer}
            className="ml-1 text-gray-400 hover:text-white transition-colors"
            title="Cerrar temporizador"
            aria-label="Cerrar temporizador"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

    </div>
  );
}
