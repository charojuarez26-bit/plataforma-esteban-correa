-- ==============================================================================
-- MIGRACIÓN: METADATOS DE DÍA/RUTINA/SEMANA EN SESSION_LOGS (MODO SOLO LECTURA)
-- ==============================================================================
-- Permite identificar exactamente qué día y semana de qué rutina fue finalizado
-- para bloquear sesiones completadas y cargar su historial real en solo lectura.

ALTER TABLE IF EXISTS session_logs
  ADD COLUMN IF NOT EXISTS routine_id UUID,
  ADD COLUMN IF NOT EXISTS routine_day_id TEXT,
  ADD COLUMN IF NOT EXISTS nombre_dia TEXT,
  ADD COLUMN IF NOT EXISTS week_number INT DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_session_logs_client_week_fecha
  ON session_logs (client_id, week_number, fecha DESC);

COMMENT ON COLUMN session_logs.routine_id IS 'ID de la rutina asociada a la sesión finalizada';
COMMENT ON COLUMN session_logs.routine_day_id IS 'ID del día dentro de la rutina (ej: day-1 o UUID)';
COMMENT ON COLUMN session_logs.nombre_dia IS 'Nombre o etiqueta del día finalizado (ej: Día 1: Pecho)';
COMMENT ON COLUMN session_logs.week_number IS 'Número de semana dentro del ciclo de la rutina (1..N)';
