-- ── 051: Niveles educativos configurables por colegio ──
-- Todos arrancan en true: preserva el comportamiento actual (sin restricción) de
-- cualquier colegio existente. El rector los apaga explícitamente si no aplican.
ALTER TABLE schools ADD COLUMN level_preescolar_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE schools ADD COLUMN level_primaria_enabled   BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE schools ADD COLUMN level_secundaria_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE schools ADD COLUMN level_media_enabled      BOOLEAN NOT NULL DEFAULT true;
