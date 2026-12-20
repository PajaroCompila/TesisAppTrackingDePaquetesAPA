// Crea las tablas de App Tracking en una base de datos ya existente
// (por ejemplo, Azure SQL Database, donde la base se crea desde el portal).
// Ejecuta en orden los scripts de baseDatos/scripts, excepto 001, que crea la base.
// Usa las mismas variables de entorno que la API (SQL_SERVIDOR, SQL_USUARIO, etc.).
//
//   cd backend
//   node scripts/preparar-base-datos.mjs
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sql from "mssql";

const carpeta = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "baseDatos", "scripts");
const requerida = (nombre) => {
  const valor = process.env[nombre];
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
};

const configuracion = {
  server: requerida("SQL_SERVIDOR"),
  port: Number(process.env.SQL_PUERTO ?? 1433),
  database: requerida("SQL_BASE_DATOS"),
  user: requerida("SQL_USUARIO"),
  password: requerida("SQL_CONTRASENA"),
  options: { encrypt: process.env.SQL_CIFRAR !== "false", trustServerCertificate: false },
  connectionTimeout: 60000,
  requestTimeout: 120000,
  // Una sola conexión, para que las opciones SET valgan para todos los lotes.
  pool: { min: 1, max: 1 },
};

const archivos = readdirSync(carpeta)
  .filter((nombre) => /^\d{3}_.*\.sql$/.test(nombre) && !nombre.startsWith("001_"))
  .sort();

const conexion = await new sql.ConnectionPool(configuracion).connect();
try {
  // Los scripts 013 y 014 crean índices filtrados y columnas calculadas.
  await conexion.request().batch("SET QUOTED_IDENTIFIER ON; SET ANSI_NULLS ON;");
  for (const archivo of archivos) {
    const texto = readFileSync(join(carpeta, archivo), "utf8")
      // La base ya existe y la conexión apunta a ella: se omite el cambio de base.
      .replace(/^\s*USE\s+\w+\s*;?\s*$/gim, "");
    const lotes = texto
      .split(/^\s*GO\s*;?\s*$/gim)
      .map((lote) => lote.trim())
      .filter(Boolean);
    for (const lote of lotes) {
      await conexion.request().batch(lote);
    }
    console.log(`Aplicado ${archivo} (${lotes.length} lotes)`);
  }
  console.log("Base de datos lista.");
} finally {
  await conexion.close();
}
