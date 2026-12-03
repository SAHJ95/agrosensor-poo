-- ─────────────────────────────────────────────────────────────
--  AgroSensor-POO · Script de base de datos para XAMPP (MySQL/MariaDB)
--  Importar desde phpMyAdmin → pestaña "Importar" → seleccionar este archivo.
--  Equivale a ejecutar `npx prisma db push` con prisma/schema.prisma.
-- ─────────────────────────────────────────────────────────────
CREATE DATABASE IF NOT EXISTS agrosensor
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE agrosensor;

DROP TABLE IF EXISTS alertas;
DROP TABLE IF EXISTS eventos;
DROP TABLE IF EXISTS sensores;

CREATE TABLE sensores (
  id         INT          NOT NULL AUTO_INCREMENT,
  codigo     VARCHAR(40)  NOT NULL,
  tipo       VARCHAR(30)  NOT NULL,
  categoria  VARCHAR(20)  NOT NULL,
  cultivo    VARCHAR(30)  NOT NULL,
  ubicacion  VARCHAR(80)  NULL,
  creado_en  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY sensores_codigo_key (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE eventos (
  id         INT          NOT NULL AUTO_INCREMENT,
  sensor_id  INT          NOT NULL,
  tipo       VARCHAR(30)  NOT NULL,
  valor      DOUBLE       NOT NULL,
  unidad     VARCHAR(15)  NOT NULL,
  cultivo    VARCHAR(30)  NOT NULL,
  estado     VARCHAR(15)  NOT NULL,
  origen     VARCHAR(10)  NOT NULL DEFAULT 'MQTT',
  fecha      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_eventos_sensor_fecha (sensor_id, fecha),
  KEY idx_eventos_fecha (fecha),
  CONSTRAINT eventos_sensor_id_fkey FOREIGN KEY (sensor_id)
    REFERENCES sensores (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE alertas (
  id         INT           NOT NULL AUTO_INCREMENT,
  evento_id  INT           NOT NULL,
  sensor     VARCHAR(40)   NOT NULL,
  tipo       VARCHAR(30)   NOT NULL,
  nivel      VARCHAR(15)   NOT NULL,
  mensaje    VARCHAR(255)  NOT NULL,
  canales    VARCHAR(120)  NOT NULL,
  fecha      DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_alertas_fecha (fecha),
  KEY idx_alertas_nivel (nivel),
  CONSTRAINT alertas_evento_id_fkey FOREIGN KEY (evento_id)
    REFERENCES eventos (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sensores de los nodos ESP32 simulados (3 cultivos piloto)
INSERT INTO sensores (codigo, tipo, categoria, cultivo, ubicacion) VALUES
 ('CAC-TEMP-01',  'temperatura',   'AMBIENTAL', 'cacao',      'Invernadero 1 - San Vicente de Chucurí'),
 ('CAC-HUM-01',   'humedad',       'AMBIENTAL', 'cacao',      'Invernadero 1 - San Vicente de Chucurí'),
 ('CAC-SUELO-01', 'humedad_suelo', 'SUELO',     'cacao',      'Invernadero 1 - Cama A'),
 ('CAC-PH-01',    'ph',            'SUELO',     'cacao',      'Invernadero 1 - Cama A'),
 ('HOR-TEMP-01',  'temperatura',   'AMBIENTAL', 'hortalizas', 'Invernadero 2 - Hortalizas'),
 ('HOR-LUZ-01',   'luminosidad',   'AMBIENTAL', 'hortalizas', 'Invernadero 2 - Hortalizas'),
 ('HOR-CO2-01',   'co2',           'AMBIENTAL', 'hortalizas', 'Invernadero 2 - Hortalizas'),
 ('HOR-CE-01',    'conductividad', 'SUELO',     'hortalizas', 'Invernadero 2 - Cama B'),
 ('VIV-HUM-01',   'humedad',       'AMBIENTAL', 'vivero',     'Vivero - Mesa de germinación'),
 ('VIV-SUELO-01', 'humedad_suelo', 'SUELO',     'vivero',     'Vivero - Bandejas');
