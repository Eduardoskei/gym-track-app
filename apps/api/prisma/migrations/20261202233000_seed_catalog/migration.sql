CREATE UNIQUE INDEX workout_sessions_one_active_per_user
ON workout_sessions(user_id) WHERE status IN ('active', 'paused');

INSERT INTO muscle_groups (id, name) VALUES
  (gen_random_uuid(), 'Peitoral'), (gen_random_uuid(), 'Costas'),
  (gen_random_uuid(), 'Bíceps'), (gen_random_uuid(), 'Tríceps'),
  (gen_random_uuid(), 'Ombros'), (gen_random_uuid(), 'Quadríceps'),
  (gen_random_uuid(), 'Posteriores de coxa'), (gen_random_uuid(), 'Glúteos'),
  (gen_random_uuid(), 'Panturrilhas'), (gen_random_uuid(), 'Abdômen')
ON CONFLICT (name) DO NOTHING;

WITH catalog(name, muscle, equipment, kind) AS (VALUES
 ('Supino reto','Peitoral','Barra','load'), ('Supino inclinado','Peitoral','Halteres','load'),
 ('Crucifixo','Peitoral','Halteres','load'), ('Puxada frontal','Costas','Polia','load'),
 ('Remada curvada','Costas','Barra','load'), ('Levantamento terra','Costas','Barra','load'),
 ('Rosca direta','Bíceps','Barra','load'), ('Rosca alternada','Bíceps','Halteres','load'),
 ('Tríceps na polia','Tríceps','Polia','load'), ('Tríceps francês','Tríceps','Halteres','load'),
 ('Desenvolvimento','Ombros','Halteres','load'), ('Elevação lateral','Ombros','Halteres','load'),
 ('Agachamento livre','Quadríceps','Barra','load'), ('Leg press','Quadríceps','Máquina','load'),
 ('Cadeira extensora','Quadríceps','Máquina','load'), ('Mesa flexora','Posteriores de coxa','Máquina','load'),
 ('Stiff','Posteriores de coxa','Barra','load'), ('Elevação pélvica','Glúteos','Barra','load'),
 ('Panturrilha em pé','Panturrilhas','Máquina','load'), ('Abdominal','Abdômen','Peso corporal','bodyweight'),
 ('Prancha','Abdômen','Peso corporal','duration'), ('Flexão de braços','Peitoral','Peso corporal','bodyweight')
)
INSERT INTO exercises(id, user_id, name, description, muscle_group_id, equipment, exercise_type, recording_type, archived, created_at)
SELECT gen_random_uuid(), NULL, c.name, '', m.id, c.equipment, 'Composto', c.kind::"RecordingType", false, now()
FROM catalog c JOIN muscle_groups m ON m.name=c.muscle
WHERE NOT EXISTS (SELECT 1 FROM exercises e WHERE e.user_id IS NULL AND e.name=c.name);

INSERT INTO exercise_muscle_groups(exercise_id, muscle_group_id)
SELECT e.id, e.muscle_group_id FROM exercises e
WHERE e.user_id IS NULL AND e.muscle_group_id IS NOT NULL
ON CONFLICT DO NOTHING;
