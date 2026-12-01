/* Migrado de app/src/test/.../FuenteEnMemoria.kt. */
import type { ItemCatalogo } from "../../src/data/catalogoMedico";
import type {
  AccesoDto, AccesoHistorialDto, ActividadDto, ArchivoDto, CuentaDuenoCreadaDto, DuenoBuscadoDto, DuenoMascotaDto,
  EstudioTurnoDto, HoraOcupadaDto, InformeDto, InvitacionCoduenoDto, Json, JsonObject, MascotaCreadaDto, MascotaDto, NotificacionDto, NuevaCuentaDuenoDto,
  NuevaMascotaDto, NuevaPrescripcionDto, NuevaSedeDto, NuevoArchivoDto, NuevoEstudioTurnoDto, NuevoInformeDto,
  NuevoRecordatorioDto, NuevoRegistroSaludDto, NuevoTurnoDto, PerfilDto, PrescripcionDto, RecordatorioDto,
  RegistroSaludDto, RutaDto, SedeDto, SolicitudAccesoDto, SolicitudAltaVeterinarioDto, TomaDto, TurnoDto, VeterinarioDto,
  AgendaManejadaDto, BloqueoAfectadoDto, BloqueoDto, MovimientoStockDto, NuevoProductoDto, ProductoDto, ResumenComercioDto, VentaDto, VentaRegistradaDto, VeterinariaParaTurnoDto, UbicacionEncontradaDto, TurnoPorCobrarDto,
  EstadisticasVetDto, InternacionDto, NuevaInternacionDto, NuevoControlInternacionDto, HistoriaCompartidaDto, HistoriaPublicaDto, ClinicaAdminDto, ClinicaDto, ClinicaParaRevisarDto, CuentaMiembroCreadaDto, NuevaClinicaDto, RevisionClinica, TipoHabilitacion,
  EspecialidadParaRevisarDto, EspecialidadVetDto, NuevoCertificadoDto, MiembroClinicaDto, NuevaCuentaMiembroDto, RolClinica,
} from "../../src/data/remoto/dtos";
import { lugaresDe, normalizarPerfil, normalizarVeterinario } from "../../src/data/remoto/dtos";
import { FuenteBase, type ResultadoRegistro } from "../../src/data/remoto/fuenteDatos";
import { CatalogoMedico } from "../../src/data/catalogoMedico";

/** Lo que Kotlin leía con `(valor as? JsonPrimitive)?.content`: null si no es un valor simple; JsonNull da "null". */
function primitivo(valor: Json | undefined): string | null {
  if (valor === undefined) return null;
  if (valor === null) return "null";
  if (typeof valor === "object") return null;
  return String(valor);
}

/** Como [primitivo] pero un "null" de JSON cuenta como ausente. */
function texto(cambios: JsonObject, clave: string): string | null {
  const c = primitivo(cambios[clave]);
  return c === "null" ? null : c;
}

const ordenadas = (cambios: JsonObject) => Object.keys(cambios).sort();

/**
 * Servidor de mentira para las pruebas: guarda todo en listas y anota cada escritura en [llamadas] para poder
 * comprobar qué se le mandó a Supabase sin necesitar red.
 */
export class FuenteEnMemoria extends FuenteBase {
  perfiles: PerfilDto[] = [];
  mascotas: MascotaDto[] = [];
  turnosGuardados: TurnoDto[] = [];
  /** Lo que devuelve tengo_recepcion para el veterinario en sesión. */
  conRecepcion = false;
  accesosGuardados: AccesoDto[] = [];
  notificacionesGuardadas: NotificacionDto[] = [];
  registros: RegistroSaludDto[] = [];
  informes: InformeDto[] = [];
  archivos: ArchivoDto[] = [];
  actividad: ActividadDto[] = [];
  duenosBuscables: DuenoBuscadoDto[] = [];
  ocupados: HoraOcupadaDto[] = [];
  resumen: JsonObject = {};
  haySesionGuardada = false;
  sesionCerrada = false;

  /** Una línea por escritura, por ejemplo `crearMascota:Rex` o `estadoCuenta:<id>=activo`. */
  llamadas: string[] = [];
  subidas: string[] = [];
  borradas: string[] = [];

  constructor(public yo: PerfilDto) {
    super();
  }

  // En Kotlin las listas `turnos`, `accesos` y `notificaciones` compartían nombre con los métodos de la fuente;
  // en TypeScript no se puede: acá son `turnosGuardados`, `accesosGuardados` y `notificacionesGuardadas`.

  private oyentes = new Set<() => void>();

  /** Las pruebas emiten acá para simular que el servidor avisó de un cambio (`avisosDelServidor.tryEmit()`). */
  readonly avisosDelServidor = {
    tryEmit: (): boolean => {
      for (const oyente of [...this.oyentes]) oyente();
      return true;
    },
  };

  override cambios(alCambiar: () => void): () => void {
    this.oyentes.add(alCambiar);
    return () => {
      this.oyentes.delete(alCambiar);
    };
  }

  // ---------- Sesión ----------

  override async restaurarSesion(): Promise<string | null> {
    return this.haySesionGuardada ? this.yo.id : null;
  }

  override async ingresar(_email: string, _password: string): Promise<string> {
    this.haySesionGuardada = true;
    this.sesionCerrada = false;
    return this.yo.id;
  }

  matriculasEnUso = new Set<string>();

  override async matriculaDisponible(matricula: string): Promise<boolean> {
    return !this.matriculasEnUso.has(matricula.toLowerCase());
  }

  /** Los datos con los que se creó la última cuenta (lo que el servidor guarda de la persona y del veterinario). */
  ultimosDatosDeRegistro: JsonObject | null = null;

  override async registrar(email: string, _password: string, datos: JsonObject): Promise<ResultadoRegistro> {
    this.llamadas.push(`registrar:${email}`);
    this.ultimosDatosDeRegistro = datos;
    return { sesionIniciada: true, usuarioId: this.yo.id, correoYaRegistrado: false };
  }

  override async cambiarPassword(email: string, _actual: string, _nueva: string): Promise<void> {
    this.llamadas.push(`password:${email}`);
  }

  override async definirPassword(_nueva: string): Promise<void> {
    this.llamadas.push("definirPassword");
  }

  /** Si tiene valor, abrir el enlace de recuperación falla con ese mensaje (enlace vencido, por ejemplo). */
  errorAlAbrirEnlace: string | null = null;

  override async abrirEnlaceDeRecuperacion(enlace: string): Promise<void> {
    this.llamadas.push(`enlace:${enlace}`);
    if (this.errorAlAbrirEnlace != null) throw new Error(this.errorAlAbrirEnlace);
    // Abrir el enlace deja una sesión abierta, como en el servidor real
    this.haySesionGuardada = true;
  }

  override async completarPrimerIngreso(terminosVersion: string): Promise<void> {
    this.llamadas.push(`primerIngreso:${terminosVersion}`);
  }

  /** Lo último que se le pidió al servidor al crear la cuenta de un dueño. */
  ultimaCuentaPedida: NuevaCuentaDuenoDto | null = null;
  /** Si tiene valor, crear la cuenta falla con ese mensaje (DNI repetido, correo repetido...). */
  errorAlCrearCuenta: string | null = null;

  /** Como el servidor: crea las mascotas nuevas, las deja a nombre del dueño y el veterinario conserva el acceso. */
  override async crearCuentaDueno(datos: NuevaCuentaDuenoDto): Promise<CuentaDuenoCreadaDto> {
    this.llamadas.push(`crearCuentaDueno:${datos.email}`);
    this.ultimaCuentaPedida = datos;
    if (this.errorAlCrearCuenta != null) throw new Error(this.errorAlCrearCuenta);
    const duenoId = "dueno-nuevo";
    const creadas: MascotaCreadaDto[] = datos.mascotas_nuevas.map((m, i) => {
      const id = `nueva-${i}`;
      this.mascotas.push(mascotaDto({ id, dueno_id: duenoId, nombre: m.nombre, tipo: m.tipo, raza: m.raza }));
      this.accesosGuardados.push(accesoDto("acc-" + id, id, Escenario.VET_ID, "activo", "veterinario"));
      return { id, nombre: m.nombre };
    });
    const vinculadas: MascotaCreadaDto[] = datos.mascotas_existentes.map((id) => {
      const i = this.mascotas.findIndex((m) => m.id === id);
      this.mascotas[i] = { ...this.mascotas[i], dueno_id: duenoId };
      if (!this.accesosGuardados.some((a) => a.mascota_id === id)) {
        this.accesosGuardados.push(accesoDto("acc-" + id, id, Escenario.VET_ID, "activo", "veterinario"));
      }
      return { id, nombre: this.mascotas[i].nombre };
    });
    return { usuario_id: duenoId, email: datos.email, password_temporal: "Temp1234ab", mascotas: [...creadas, ...vinculadas] };
  }

  override async cerrarSesion(): Promise<void> {
    this.haySesionGuardada = false;
    this.sesionCerrada = true;
  }

  // ---------- Perfil ----------

  override async miPerfil(): Promise<PerfilDto> {
    return this.yo;
  }

  override async actualizarPerfil(cambios: JsonObject): Promise<void> {
    this.llamadas.push("perfil:" + ordenadas(cambios).join(","));
  }

  override async actualizarVeterinario(cambios: JsonObject): Promise<void> {
    this.llamadas.push("veterinario:" + ordenadas(cambios).join(","));
  }

  // ---------- Lugares de atención ----------

  private cambiarSedes(veterinarioId: string, nuevas: (actuales: SedeDto[]) => SedeDto[]): void {
    const conSedes = (p: PerfilDto): PerfilDto =>
      p.veterinarios ? { ...p, veterinarios: { ...p.veterinarios, sedes: nuevas(lugaresDe(p.veterinarios)) } } : p;
    if (this.yo.id === veterinarioId) this.yo = conSedes(this.yo);
    const i = this.perfiles.findIndex((p) => p.id === veterinarioId);
    if (i >= 0) this.perfiles[i] = conSedes(this.perfiles[i]);
  }

  override async crearSede(sede: NuevaSedeDto): Promise<void> {
    this.llamadas.push(`crearSede:${sede.nombre}`);
    this.cambiarSedes(sede.veterinario_id, (actuales) => {
      // Como en la base: el lugar "de siempre" no es una fila; con una fila real deja de mostrarse (la app lo guarda antes)
      const reales = actuales.filter((s) => s.id.trim() !== "");
      return [
        ...reales,
        {
          id: sede.id ?? `sede-${reales.length + 1}`,
          veterinario_id: sede.veterinario_id,
          nombre: sede.nombre,
          direccion: sede.direccion ?? null,
          dias_atencion: sede.dias_atencion,
          hora_apertura: sede.hora_apertura,
          hora_cierre: sede.hora_cierre,
          precios: sede.precios ?? {},
          activa: true,
          created_at: `2026-01-${String(reales.length + 1).padStart(2, "0")}`,
          latitud: sede.latitud ?? null,
          longitud: sede.longitud ?? null,
          clinica_id: sede.clinica_id ?? null,
        },
      ];
    });
  }

  override async actualizarSede(id: string, cambios: JsonObject): Promise<void> {
    this.llamadas.push(`actualizarSede:${id}:` + ordenadas(cambios).join(","));
    const duenos = [...new Set([...this.perfiles, this.yo].map((p) => p.id))];
    for (const vet of duenos) {
      this.cambiarSedes(vet, (actuales) =>
        actuales.map((s) => {
          if (s.id !== id) return s;
          const dias = cambios["dias_atencion"];
          const jsonPrecios = cambios["precios"];
          const precios: Record<string, number> = {};
          if (jsonPrecios != null && typeof jsonPrecios === "object" && !Array.isArray(jsonPrecios)) {
            for (const [nombre, valor] of Object.entries(jsonPrecios)) {
              if (typeof valor === "number" && Number.isFinite(valor) && valor >= 0) precios[nombre] = valor;
            }
          }
          return {
            ...s,
            nombre: texto(cambios, "nombre") ?? s.nombre,
            direccion: "direccion" in cambios ? texto(cambios, "direccion") : s.direccion,
            hora_apertura: texto(cambios, "hora_apertura") ?? s.hora_apertura,
            hora_cierre: texto(cambios, "hora_cierre") ?? s.hora_cierre,
            dias_atencion: Array.isArray(dias) ? dias.map((d) => Number(d)) : s.dias_atencion,
            pausa_desde: "pausa_desde" in cambios ? texto(cambios, "pausa_desde") : s.pausa_desde,
            pausa_hasta: "pausa_hasta" in cambios ? texto(cambios, "pausa_hasta") : s.pausa_hasta,
            servicios: Array.isArray(cambios["servicios"]) ? (cambios["servicios"] as unknown[]).map(String) : "servicios" in cambios ? null : s.servicios,
            precios: "precios" in cambios ? precios : s.precios,
            latitud: "latitud" in cambios ? (cambios["latitud"] as number | null) : s.latitud,
            longitud: "longitud" in cambios ? (cambios["longitud"] as number | null) : s.longitud,
            clinica_id: "clinica_id" in cambios ? (cambios["clinica_id"] as string | null) : s.clinica_id,
          };
        }),
      );
    }
  }

  /** Lo que devuelve estadisticas_veterinario en las pruebas. */
  estadisticas: EstadisticasVetDto | null = null;

  override async estadisticasVeterinario(desde: string, hasta: string): Promise<EstadisticasVetDto> {
    this.llamadas.push(`estadisticas:${desde}:${hasta}`);
    return this.estadisticas ?? super.estadisticasVeterinario(desde, hasta);
  }

  // ---------- Internación (como internacion_y_guarderia.sql, sin los permisos) ----------
  internaciones: InternacionDto[] = [];

  override async internacionesAbiertas(): Promise<InternacionDto[]> {
    return structuredClone(this.internaciones.filter((i) => i.alta_at == null));
  }

  override async internacionesDeMascota(mascotaId: string): Promise<InternacionDto[]> {
    return structuredClone(this.internaciones.filter((i) => i.mascota_id === mascotaId));
  }

  override async internar(d: NuevaInternacionDto): Promise<string> {
    this.llamadas.push(`internar:${d.mascota_id}:${d.tipo}`);
    if (this.internaciones.some((i) => i.mascota_id === d.mascota_id && i.alta_at == null)) {
      throw new Error("La mascota ya está internada o en guardería");
    }
    const id = `int-${this.internaciones.length + 1}`;
    const mascota = this.mascotas.find((m) => m.id === d.mascota_id);
    this.internaciones.push({
      id, mascota_id: d.mascota_id, mascota: mascota?.nombre ?? "", tipo_mascota: mascota?.tipo ?? null, foto_path: null,
      veterinario_id: this.yo.id, veterinario: this.yo.nombre, lugar: null, tipo: d.tipo, motivo: d.motivo, indicaciones: d.indicaciones,
      ingreso_at: "2026-11-28T12:00:00Z", alta_prevista: d.alta_prevista, alta_at: null, nota_alta: null, controles: [],
    });
    return id;
  }

  override async registrarControlInternacion(id: string, c: NuevoControlInternacionDto): Promise<void> {
    this.llamadas.push(`controlInternacion:${id}:${c.estado_general}`);
    const i = this.internaciones.find((x) => x.id === id && x.alta_at == null);
    if (!i) throw new Error("La internación ya terminó o no existe");
    i.controles.unshift({ id: `ctl-${i.controles.length + 1}`, registrado_at: "2026-11-28T13:00:00Z", registrado_por: this.yo.nombre, ...c });
  }

  override async darAltaInternacion(id: string, nota: string | null): Promise<void> {
    this.llamadas.push(`altaInternacion:${id}`);
    const i = this.internaciones.find((x) => x.id === id && x.alta_at == null);
    if (!i) throw new Error("La internación ya terminó o no existe");
    i.alta_at = "2026-11-28T18:00:00Z";
    i.nota_alta = nota;
  }

  // ---------- Historia compartida ----------
  historiasGuardadas: (HistoriaCompartidaDto & { mascota_id: string; contenido: JsonObject; revocada: boolean })[] = [];

  override async compartirHistoria(mascotaId: string, contenido: JsonObject, horas: number): Promise<HistoriaCompartidaDto> {
    this.llamadas.push(`compartirHistoria:${mascotaId}:${horas}`);
    const n = this.historiasGuardadas.length + 1;
    const h = { id: `hc-${n}`, token: String(n).padStart(64, "a"), vence_at: "2026-12-05T12:00:00Z", vistas: 0, created_at: "2026-11-28T12:00:00Z", mascota_id: mascotaId, contenido, revocada: false };
    this.historiasGuardadas.push(h);
    return { id: h.id, token: h.token, vence_at: h.vence_at };
  }

  override async historiasCompartidas(mascotaId: string): Promise<HistoriaCompartidaDto[]> {
    return this.historiasGuardadas.filter((h) => h.mascota_id === mascotaId && !h.revocada)
      .map(({ id, token, vence_at, vistas, created_at }) => ({ id, token, vence_at, vistas, created_at }));
  }

  override async revocarHistoriaCompartida(id: string): Promise<void> {
    this.llamadas.push(`revocarHistoria:${id}`);
    const h = this.historiasGuardadas.find((x) => x.id === id);
    if (h) h.revocada = true;
  }

  override async verHistoriaCompartida(token: string): Promise<HistoriaPublicaDto | null> {
    const h = this.historiasGuardadas.find((x) => x.token === token && !x.revocada);
    return h ? { contenido: h.contenido, vence_at: h.vence_at, creada_at: h.created_at ?? "" } : null;
  }

  /** Lo que "encuentra Google" en las pruebas; null = la búsqueda en el mapa no está configurada. */
  ubicaciones: UbicacionEncontradaDto[] | null = null;

  override async ubicarDireccion(direccion: string): Promise<UbicacionEncontradaDto[] | null> {
    this.llamadas.push(`ubicarDireccion:${direccion}`);
    return this.ubicaciones;
  }

  override async mapaUbicacion(latitud: number, longitud: number): Promise<string | null> {
    this.llamadas.push(`mapaUbicacion:${latitud.toFixed(5)},${longitud.toFixed(5)}`);
    return this.ubicaciones == null ? null : "data:image/png;base64,iVBORw0KGgo=";
  }

  /** Como veterinarias_para_turnos: las aprobadas, con sus datos públicos. */
  override async veterinariasParaTurnos(): Promise<VeterinariaParaTurnoDto[]> {
    return this.clinicas.filter((c) => c.revision === "aprobada")
      .map((c) => ({ id: c.id, nombre: c.nombre, direccion: c.direccion, telefono: c.telefono, logo_path: c.logo_path ?? null }));
  }

  // ---------- Stock y ventas (como stock_y_ventas.sql) ----------

  productosGuardados: (ProductoDto & { clinica_id: string })[] = [];
  movimientosGuardados: (MovimientoStockDto & { producto_id: string })[] = [];
  ventasGuardadas: (VentaDto & { clinica_id: string; vendedor_id: string })[] = [];

  /** Como private.permiso_en: el permiso de la cuenta en esa veterinaria aprobada. */
  private permiso(clinicaId: string, permiso: "ventas" | "stock" | "precios"): boolean {
    if (!this.aprobada(clinicaId)) return false;
    const m = this.miFila(clinicaId);
    if (!m) return false;
    const roles: Record<typeof permiso, RolClinica[]> = {
      ventas: ["titular", "administrador", "recepcion", "veterinario"],
      stock: ["titular", "administrador", "recepcion"],
      precios: ["titular", "administrador"],
    };
    return m.roles.some((r) => roles[permiso].includes(r)) || (permiso === "precios" && !!m.gestiona_comercio && m.roles.includes("recepcion"));
  }

  private exigirPermiso(clinicaId: string, permiso: "ventas" | "stock" | "precios", mensaje: string): void {
    if (!this.permiso(clinicaId, permiso)) throw new Error(mensaje);
  }

  private movimiento(p: ProductoDto & { clinica_id: string }, tipo: MovimientoStockDto["tipo"], cantidad: number, motivo: string | null, ventaNumero: number | null = null): void {
    this.movimientosGuardados.unshift({
      id: `mov-${this.movimientosGuardados.length + 1}`, producto_id: p.id, tipo, cantidad, stock_resultante: Number(p.stock), motivo,
      venta_numero: ventaNumero, quien: this.yo.nombre, created_at: new Date().toISOString(),
    });
  }

  override async productos(clinicaId: string): Promise<ProductoDto[]> {
    if (!this.permiso(clinicaId, "ventas") && !this.permiso(clinicaId, "stock")) throw new Error("No tenés acceso a los productos de esta veterinaria");
    const costo = this.permiso(clinicaId, "precios");
    return this.productosGuardados.filter((p) => p.clinica_id === clinicaId).map((p) => ({ ...p, costo: costo ? p.costo ?? null : null }));
  }

  override async guardarProducto(clinicaId: string, p: NuevoProductoDto): Promise<string> {
    this.llamadas.push(`guardarProducto:${p.nombre}:${p.precio}`);
    this.exigirPermiso(clinicaId, "precios", "No tenés permiso para cambiar productos y precios");
    const repetido = this.productosGuardados.some((x) => x.clinica_id === clinicaId && x.id !== p.id && x.nombre.toLowerCase() === p.nombre.toLowerCase());
    if (repetido) throw new Error("Ya hay un producto con ese nombre o ese código");
    if (p.id) {
      const actual = this.productosGuardados.find((x) => x.id === p.id)!;
      Object.assign(actual, { nombre: p.nombre, categoria: p.categoria, codigo: p.codigo, unidad: p.unidad, precio: p.precio, costo: p.costo, stock_minimo: p.stock_minimo, vencimiento: p.vencimiento, activo: p.activo });
      return p.id;
    }
    const nuevo = {
      id: `prod-${this.productosGuardados.length + 1}`, clinica_id: clinicaId, nombre: p.nombre, categoria: p.categoria, codigo: p.codigo,
      unidad: p.unidad, precio: p.precio, costo: p.costo, stock: p.stock_inicial, stock_minimo: p.stock_minimo, vencimiento: p.vencimiento, activo: p.activo,
    };
    this.productosGuardados.push(nuevo);
    if (p.stock_inicial > 0) this.movimiento(nuevo, "inicial", p.stock_inicial, "Stock inicial");
    return nuevo.id;
  }

  override async registrarIngreso(productoId: string, cantidad: number, motivo: string, vencimiento: string | null): Promise<void> {
    this.llamadas.push(`registrarIngreso:${productoId}:${cantidad}`);
    const p = this.productosGuardados.find((x) => x.id === productoId);
    if (!p || !this.permiso(p.clinica_id, "stock")) throw new Error("No tenés acceso al stock de esta veterinaria");
    if (!(cantidad > 0) || (p.unidad === "unidad" && !Number.isInteger(cantidad))) throw new Error("Escribí una cantidad válida");
    p.stock = Number(p.stock) + cantidad;
    if (vencimiento) p.vencimiento = p.vencimiento && p.vencimiento < vencimiento ? p.vencimiento : vencimiento;
    this.movimiento(p, "ingreso", cantidad, motivo || "Ingreso de mercadería");
  }

  override async ajustarStock(productoId: string, stockNuevo: number, motivo: string): Promise<void> {
    this.llamadas.push(`ajustarStock:${productoId}:${stockNuevo}:${motivo}`);
    const p = this.productosGuardados.find((x) => x.id === productoId);
    if (!p || !this.permiso(p.clinica_id, "precios")) throw new Error("No tenés permiso para ajustar el stock");
    if (motivo.trim().length < 3) throw new Error("Escribí el motivo del ajuste");
    const antes = Number(p.stock);
    p.stock = stockNuevo;
    if (stockNuevo !== antes) this.movimiento(p, "ajuste", stockNuevo - antes, motivo);
  }

  override async registrarSalida(productoId: string, cantidad: number, motivo: string): Promise<void> {
    this.llamadas.push(`registrarSalida:${productoId}:${cantidad}:${motivo}`);
    const p = this.productosGuardados.find((x) => x.id === productoId);
    if (!p || !this.permiso(p.clinica_id, "precios")) throw new Error("No tenés permiso para bajar el stock");
    if (cantidad > Number(p.stock)) throw new Error(`No podés sacar más de lo que hay (hay ${p.stock})`);
    if (motivo.trim().length < 3) throw new Error("Escribí el motivo (rotura, vencido, uso interno...)");
    p.stock = Number(p.stock) - cantidad;
    this.movimiento(p, "ajuste", -cantidad, motivo);
  }

  override async cambiarFotoProducto(productoId: string, ruta: string | null): Promise<void> {
    this.llamadas.push(`cambiarFotoProducto:${productoId}=${ruta}`);
    const p = this.productosGuardados.find((x) => x.id === productoId);
    if (!p || !this.permiso(p.clinica_id, "precios")) throw new Error("No tenés permiso para cambiar los productos");
    p.foto_path = ruta;
  }

  /** Como resumen_comercio, con las ventas guardadas (todas cuentan como de hoy). */
  override async resumenComercio(clinicaId: string): Promise<ResumenComercioDto> {
    this.exigirPermiso(clinicaId, "stock", "No tenés acceso al resumen de esta veterinaria");
    const ventas = this.ventasGuardadas.filter((v) => v.clinica_id === clinicaId && v.estado === "confirmada");
    const total = ventas.reduce((s, v) => s + Number(v.total), 0);
    const porMedio: Record<string, number> = {};
    for (const v of ventas) porMedio[v.medio_pago] = (porMedio[v.medio_pago] ?? 0) + Number(v.total);
    const vendidos = new Map<string, { cantidad: number; total: number }>();
    for (const v of ventas) for (const i of v.items) {
      const a = vendidos.get(i.descripcion) ?? { cantidad: 0, total: 0 };
      vendidos.set(i.descripcion, { cantidad: a.cantidad + Number(i.cantidad), total: a.total + Number(i.subtotal) });
    }
    const productos = this.productosGuardados.filter((p) => p.clinica_id === clinicaId && p.activo);
    const hoy = new Date();
    const dia = (n: number) => { const d = new Date(hoy); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
    return {
      hoy: { total, cantidad: ventas.length }, ayer: { total: 0, cantidad: 0 }, mes: { total, cantidad: ventas.length },
      semana: [6, 5, 4, 3, 2, 1, 0].map((n) => ({ fecha: dia(n), total: n === 0 ? total : 0, cantidad: n === 0 ? ventas.length : 0 })),
      por_medio: porMedio,
      mas_vendidos: [...vendidos.entries()].map(([nombre, x]) => ({ nombre, ...x })).sort((a, b) => b.total - a.total).slice(0, 5),
      stock: {
        productos: productos.length,
        valor_venta: productos.reduce((s, p) => s + Number(p.stock) * Number(p.precio), 0),
        valor_costo: this.permiso(clinicaId, "precios") ? productos.reduce((s, p) => s + Number(p.stock) * Number(p.costo ?? 0), 0) : null,
      },
    };
  }

  override async movimientos(productoId: string): Promise<MovimientoStockDto[]> {
    return this.movimientosGuardados.filter((m) => m.producto_id === productoId);
  }

  /** Como registrar_venta: el precio lo pone el producto, se rechaza si no hay stock y el número es correlativo. */
  /** Lo que devuelve turnos_por_cobrar en las pruebas. */
  porCobrar: TurnoPorCobrarDto[] = [];

  override async turnosPorCobrar(clinicaId: string): Promise<TurnoPorCobrarDto[]> {
    this.llamadas.push(`turnosPorCobrar:${clinicaId}`);
    return this.porCobrar.map((t) => ({ ...t }));
  }

  override async cobrarTurno(turnoId: string, medioPago: string, precio: number | null): Promise<VentaRegistradaDto> {
    this.llamadas.push(`cobrarTurno:${turnoId}:${medioPago}:${precio ?? "del lugar"}`);
    const t = this.porCobrar.find((x) => x.turno_id === turnoId);
    if (!t) throw new Error("Ese turno ya está cobrado");
    const total = precio ?? Number(t.precio);
    if (!Number.isFinite(total)) throw new Error(`Ese lugar no tiene precio para ${t.servicio}: escribilo para cobrar`);
    this.porCobrar = this.porCobrar.filter((x) => x.turno_id !== turnoId);
    return { id: `venta-${turnoId}`, numero: 101, total };
  }

  override async registrarVenta(clinicaId: string, items: unknown[], medioPago: string, cliente: string | null, nota: string | null): Promise<VentaRegistradaDto> {
    this.llamadas.push(`registrarVenta:${clinicaId}:${medioPago}:${JSON.stringify(items)}`);
    this.exigirPermiso(clinicaId, "ventas", "No tenés permiso para vender en esta veterinaria");
    if (items.length === 0) throw new Error("Agregá al menos un producto");
    const renglones = (items as { producto_id?: string; cantidad: number; descripcion?: string; precio?: number }[]).map((i) => {
      if (i.producto_id) {
        const p = this.productosGuardados.find((x) => x.id === i.producto_id && x.clinica_id === clinicaId);
        if (!p) throw new Error("Uno de los productos ya no existe");
        if (Number(p.stock) < i.cantidad) throw new Error(`No hay stock suficiente de ${p.nombre} (quedan ${p.stock})`);
        return { p, descripcion: p.nombre, cantidad: i.cantidad, precio: Number(p.precio) };
      }
      return { p: null, descripcion: i.descripcion ?? "", cantidad: i.cantidad, precio: i.precio ?? 0 };
    });
    const numero = Math.max(0, ...this.ventasGuardadas.filter((v) => v.clinica_id === clinicaId).map((v) => v.numero)) + 1;
    for (const r of renglones) {
      if (!r.p) continue;
      r.p.stock = Number(r.p.stock) - r.cantidad;
      this.movimiento(r.p, "venta", -r.cantidad, null, numero);
    }
    const total = renglones.reduce((s, r) => s + r.precio * r.cantidad, 0);
    const id = `venta-${this.ventasGuardadas.length + 1}`;
    this.ventasGuardadas.unshift({
      id, clinica_id: clinicaId, vendedor_id: this.yo.id, numero, created_at: new Date().toISOString(), vendedor: this.yo.nombre, es_mia: true,
      cliente, medio_pago: medioPago, total, nota, estado: "confirmada", motivo_anulacion: null,
      items: renglones.map((r) => ({ descripcion: r.descripcion, cantidad: r.cantidad, precio_unitario: r.precio, subtotal: r.precio * r.cantidad, producto_id: r.p?.id ?? null })),
    });
    return { id, numero, total };
  }

  override async anularVenta(ventaId: string, motivo: string): Promise<void> {
    this.llamadas.push(`anularVenta:${ventaId}:${motivo}`);
    const v = this.ventasGuardadas.find((x) => x.id === ventaId);
    if (!v || !this.permiso(v.clinica_id, "precios")) throw new Error("No tenés permiso para anular ventas");
    if (v.estado === "anulada") throw new Error("Esa venta ya está anulada");
    for (const i of v.items) {
      const p = this.productosGuardados.find((x) => x.id === i.producto_id);
      if (!p) continue;
      p.stock = Number(p.stock) + Number(i.cantidad);
      this.movimiento(p, "anulacion", Number(i.cantidad), `Anulación: ${motivo}`, v.numero);
    }
    v.estado = "anulada";
    v.motivo_anulacion = motivo;
  }

  override async ventas(clinicaId: string, _desde: string, _hasta: string): Promise<VentaDto[]> {
    this.exigirPermiso(clinicaId, "ventas", "No tenés acceso a las ventas de esta veterinaria");
    const todas = this.permiso(clinicaId, "stock");
    return this.ventasGuardadas.filter((v) => v.clinica_id === clinicaId && (todas || v.vendedor_id === this.yo.id));
  }

  override async cambiarPermisoComercio(miembroId: string, valor: boolean): Promise<void> {
    this.llamadas.push(`cambiarPermisoComercio:${miembroId}=${valor}`);
    const m = this.miembros.find((x) => x.id === miembroId);
    if (!m || !this.administro(m.clinica_id)) throw new Error("Solo la titularidad o la administración dan este permiso");
    if (!m.roles.includes("recepcion")) throw new Error("Este permiso es para la recepción");
    m.gestiona_comercio = valor;
  }

  // ---------- Catálogo de servicios (como catalogo_de_servicios.sql) ----------

  /** Vacío = la app sigue con la lista de siempre. */
  catalogo: ItemCatalogo[] = [];

  override async catalogoServicios(): Promise<ItemCatalogo[]> {
    return this.catalogo.map((i) => ({ ...i }));
  }

  override async guardarServicioCatalogo(nombre: string, tipo: ItemCatalogo["tipo"], duracionMin: number, activo: boolean): Promise<void> {
    this.llamadas.push(`guardarServicioCatalogo:${nombre}:${tipo}:${duracionMin}:${activo}`);
    if (this.yo.rol !== "admin") throw new Error("Solo un administrador puede cambiar el catálogo");
    const actual = this.catalogo.find((i) => i.nombre.toLowerCase() === nombre.toLowerCase());
    if (actual && actual.tipo !== tipo) throw new Error(`${actual.nombre} ya existe: no se puede cambiar el tipo`);
    if (actual) Object.assign(actual, { duracion_min: duracionMin, activo });
    else this.catalogo.push({ nombre, tipo, duracion_min: duracionMin, activo, orden: 1000 + this.catalogo.length });
  }

  // ---------- Bloqueos de agenda (como bloqueos_de_agenda.sql) ----------

  bloqueosGuardados: BloqueoDto[] = [];

  override async bloqueos(veterinarioIds: string[]): Promise<BloqueoDto[]> {
    return this.bloqueosGuardados.filter((b) => veterinarioIds.includes(b.veterinario_id));
  }

  /** Como crear_bloqueo: guarda el bloqueo y devuelve (y si se pide, cancela) los turnos pendientes que caen adentro. */
  override async crearBloqueo(veterinarioId: string, desde: string, hasta: string, motivo: string, cancelar: boolean): Promise<BloqueoAfectadoDto[]> {
    this.llamadas.push(`crearBloqueo:${veterinarioId}:${desde}:${hasta}:${motivo}:${cancelar}`);
    if (hasta <= desde) throw new Error("El final del bloqueo tiene que ser posterior al comienzo");
    this.bloqueosGuardados.push({ id: `bloq-${this.bloqueosGuardados.length + 1}`, veterinario_id: veterinarioId, desde, hasta, motivo });
    const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
    const clave = (fecha: string, min: number) => `${fecha}T${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00`;
    const afectados: BloqueoAfectadoDto[] = [];
    this.turnosGuardados = this.turnosGuardados.map((t) => {
      if (t.veterinario_id !== veterinarioId || t.estado !== "pendiente") return t;
      const inicio = minutos(t.hora);
      if (!(clave(t.fecha, inicio) < hasta && clave(t.fecha, inicio + t.duracion_min) > desde)) return t;
      const mascota = this.mascotas.find((m) => m.id === t.mascota_id);
      const dueno = [...this.perfiles, this.yo].find((p) => p.id === mascota?.dueno_id);
      afectados.push({
        turno_id: t.id, mascota: mascota?.nombre ?? "", dueno: dueno?.nombre ?? null, telefono: dueno?.telefono ?? null,
        fecha: t.fecha, hora: t.hora, cancelado: cancelar,
      });
      return cancelar ? { ...t, estado: "cancelado" } : t;
    });
    return afectados;
  }

  override async eliminarBloqueo(id: string): Promise<void> {
    this.llamadas.push(`eliminarBloqueo:${id}`);
    this.bloqueosGuardados = this.bloqueosGuardados.filter((b) => b.id !== id);
  }

  override async eliminarSede(id: string): Promise<void> {
    this.llamadas.push(`eliminarSede:${id}`);
    const duenos = [...new Set([...this.perfiles, this.yo].map((p) => p.id))];
    for (const vet of duenos) this.cambiarSedes(vet, (actuales) => actuales.filter((s) => s.id !== id));
  }

  // ---------- Mascotas ----------

  override async misMascotas(): Promise<MascotaDto[]> {
    return this.mascotas.filter((m) => this.esDuena(m.id, this.yo.id) && m.activa);
  }

  // ---------- Co-dueños ----------

  coduenos: { id: string; mascota_id: string; usuario_id: string; invitado_por: string; estado: "pendiente" | "activo" }[] = [];

  private esDuena(mascotaId: string, cuenta: string): boolean {
    return this.mascotas.some((m) => m.id === mascotaId && m.dueno_id === cuenta) ||
      this.coduenos.some((c) => c.mascota_id === mascotaId && c.usuario_id === cuenta && c.estado === "activo");
  }

  override async invitarCodueno(mascotaId: string, dniOCorreo: string): Promise<string> {
    this.llamadas.push(`invitarCodueno:${mascotaId}:${dniOCorreo}`);
    if (!this.esDuena(mascotaId, this.yo.id)) throw new Error("Solo un dueño de la mascota puede invitar a otra persona");
    const dato = dniOCorreo.trim().toLowerCase();
    const invitado = this.perfiles.find((p) => p.email.toLowerCase() === dato || p.perfiles_privados?.dni === dato);
    if (!invitado) throw new Error("No encontramos una cuenta con ese DNI o correo. La otra persona tiene que registrarse primero en PetCare.");
    if (invitado.id === this.yo.id) throw new Error("No podés invitarte a vos mismo");
    if (this.esDuena(mascotaId, invitado.id)) throw new Error(`${invitado.nombre} ya es dueño/a`);
    if (!this.coduenos.some((c) => c.mascota_id === mascotaId && c.usuario_id === invitado.id)) {
      this.coduenos.push({ id: `cod-${this.coduenos.length + 1}`, mascota_id: mascotaId, usuario_id: invitado.id, invitado_por: this.yo.id, estado: "pendiente" });
    }
    return invitado.nombre;
  }

  override async misInvitacionesCodueno(): Promise<InvitacionCoduenoDto[]> {
    return this.coduenos
      .filter((c) => c.usuario_id === this.yo.id && c.estado === "pendiente")
      .map((c) => {
        const m = this.mascotas.find((x) => x.id === c.mascota_id)!;
        const quien = [...this.perfiles, this.yo].find((p) => p.id === c.invitado_por);
        return {
          id: c.id, mascota_id: m.id, mascota_nombre: m.nombre, mascota_tipo: m.tipo, mascota_foto_path: m.foto_path ?? null,
          invitado_por_nombre: quien?.nombre ?? null, created_at: "2026-11-23T12:00:00Z",
        };
      });
  }

  override async responderInvitacionCodueno(invitacionId: string, aceptar: boolean): Promise<void> {
    this.llamadas.push(`responderInvitacion:${invitacionId}=${aceptar}`);
    const c = this.coduenos.find((x) => x.id === invitacionId && x.usuario_id === this.yo.id && x.estado === "pendiente");
    if (!c) throw new Error("La invitación ya no está disponible");
    if (aceptar) c.estado = "activo";
    else this.coduenos = this.coduenos.filter((x) => x !== c);
  }

  override async duenosDeMascota(mascotaId: string): Promise<DuenoMascotaDto[]> {
    if (!this.esDuena(mascotaId, this.yo.id)) return [];
    const todos = [...this.perfiles, this.yo];
    const perfil = (id: string) => todos.find((p) => p.id === id);
    const m = this.mascotas.find((x) => x.id === mascotaId)!;
    const original = perfil(m.dueno_id!);
    return [
      ...(original ? [{ codueno_id: null, usuario_id: original.id, nombre: original.nombre, email: original.email, foto_path: null, estado: "activo", es_original: true }] : []),
      ...this.coduenos.filter((c) => c.mascota_id === mascotaId).map((c) => {
        const p = perfil(c.usuario_id)!;
        return { codueno_id: c.id, usuario_id: p.id, nombre: p.nombre, email: p.email, foto_path: null, estado: c.estado as string, es_original: false };
      }),
    ];
  }

  override async quitarCodueno(coduenoId: string): Promise<void> {
    this.llamadas.push(`quitarCodueno:${coduenoId}`);
    this.coduenos = this.coduenos.filter((c) => c.id !== coduenoId);
  }

  // ---------- Títulos de especialidades (como la migración certificados_de_especialidades.sql) ----------

  especialidadesVet: (EspecialidadVetDto & { veterinario_id: string })[] = [];

  private perfilDe(id: string): PerfilDto | undefined {
    return [...this.perfiles, this.yo].find((p) => p.id === id);
  }

  /** Como el disparador de veterinarios: cada especialidad elegida tiene su fila (sin certificado al principio). */
  private sincronizarEspecialidades(vet: PerfilDto): void {
    for (const e of vet.veterinarios?.especialidades ?? []) {
      if (!CatalogoMedico.pideTitulo(e)) continue;
      if (this.especialidadesVet.some((x) => x.veterinario_id === vet.id && x.especialidad === e)) continue;
      this.especialidadesVet.push({
        id: `esp-${this.especialidadesVet.length + 1}`, veterinario_id: vet.id, especialidad: e, estado: "sin_certificado", archivos: [],
      });
    }
  }

  override async misEspecialidades(): Promise<EspecialidadVetDto[]> {
    this.sincronizarEspecialidades(this.yo);
    const elegidas = this.yo.veterinarios?.especialidades ?? [];
    return this.especialidadesVet.filter((x) => x.veterinario_id === this.yo.id && elegidas.includes(x.especialidad));
  }

  override async cargarCertificadoEspecialidad(d: NuevoCertificadoDto): Promise<void> {
    this.llamadas.push(`cargarCertificadoEspecialidad:${d.especialidad}`);
    if (!this.yo.veterinarios) throw new Error("Solo un veterinario puede cargar certificados");
    if (!CatalogoMedico.pideTitulo(d.especialidad)) throw new Error("Esa especialidad no necesita certificado");
    if (!this.yo.veterinarios.especialidades.includes(d.especialidad)) throw new Error("Primero elegí la especialidad en tu perfil");
    if (d.archivos.length === 0 || d.archivos.some((a) => !a.startsWith(`${this.yo.id}/`))) throw new Error("Los archivos tienen que estar en tu carpeta");
    this.sincronizarEspecialidades(this.yo);
    const fila = this.especialidadesVet.find((x) => x.veterinario_id === this.yo.id && x.especialidad === d.especialidad)!;
    Object.assign(fila, {
      estado: "pendiente", titulo: d.titulo, institucion: d.institucion, anio: d.anio, archivos: d.archivos, motivo: null,
      enviada_at: "2026-11-27T12:00:00Z",
    });
    this.recalcularAprobadas(this.yo.id);
  }

  override async especialidadesParaRevisar(): Promise<EspecialidadParaRevisarDto[]> {
    if (this.yo.rol !== "admin") return [];
    return this.especialidadesVet.filter((x) => x.estado === "pendiente").map((x) => {
      const v = this.perfilDe(x.veterinario_id)!;
      return {
        id: x.id, veterinario_id: v.id, veterinario_nombre: v.nombre, veterinario_email: v.email,
        matricula: v.veterinarios?.matricula ?? "", cuenta_aprobada: this.esVetActivo(v), especialidad: x.especialidad,
        titulo: x.titulo ?? "", institucion: x.institucion ?? "", anio: x.anio ?? 0, archivos: x.archivos,
        enviada_at: x.enviada_at ?? "",
      };
    });
  }

  override async revisarEspecialidad(id: string, aprobar: boolean, motivo: string | null): Promise<void> {
    this.llamadas.push(`revisarEspecialidad:${id}=${aprobar}`);
    if (this.yo.rol !== "admin") throw new Error("Solo un administrador puede revisar especialidades");
    const x = this.especialidadesVet.find((e) => e.id === id && e.estado === "pendiente");
    if (!x) throw new Error("Ese certificado ya no está para revisar");
    if (!aprobar && !motivo?.trim()) throw new Error("Escribí el motivo del rechazo");
    x.estado = aprobar ? "aprobada" : "rechazada";
    x.motivo = aprobar ? null : motivo;
    this.recalcularAprobadas(x.veterinario_id);
  }

  /** Como veterinarios.especialidades_aprobadas (la mantiene la base). */
  private recalcularAprobadas(vetId: string): void {
    const v = this.perfilDe(vetId);
    if (!v?.veterinarios) return;
    v.veterinarios.especialidades_aprobadas = this.especialidadesVet
      .filter((x) => x.veterinario_id === vetId && x.estado === "aprobada").map((x) => x.especialidad);
  }

  /** Para preparar escenarios: deja aprobadas las especialidades de [vet] que piden título. */
  aprobarEspecialidades(vet: PerfilDto): void {
    if (!vet.veterinarios) return;
    vet.veterinarios.especialidades_aprobadas = vet.veterinarios.especialidades.filter((e) => CatalogoMedico.pideTitulo(e));
  }

  // ---------- Veterinarias (como la migración veterinarias.sql) ----------

  clinicas: {
    id: string; nombre: string; direccion: string | null; telefono: string | null; creada_por: string | null;
    revision: RevisionClinica; motivo_revision: string | null; logo_path?: string | null;
    cuit?: string | null; director?: { nombre: string; dni: string; matricula: string } | null; director_id?: string | null;
    habilitacion_comercial_path?: string | null; habilitacion_sanitaria_path?: string | null;
  }[] = [];
  miembros: {
    id: string; clinica_id: string; cuenta_id: string; roles: RolClinica[]; estado: "pendiente" | "activo"; invitado_por: string | null;
    gestiona_comercio?: boolean;
  }[] = [];

  /** Como private.es_vet_activo: rol de veterinario aprobado y cuenta activa. */
  private esVetActivo(p: PerfilDto): boolean {
    const revision = p.veterinarios?.estado_revision ?? (p.rol === "veterinario" ? p.estado : null);
    return revision === "activo" && (p.estado ?? "activo") === "activo";
  }

  private cuentaPorDato(dato: string): PerfilDto | undefined {
    const d = dato.trim().toLowerCase();
    return [...this.perfiles, this.yo].find((p) => p.email.toLowerCase() === d || p.perfiles_privados?.dni === d);
  }

  private miFila(clinicaId: string) {
    return this.miembros.find((m) => m.clinica_id === clinicaId && m.cuenta_id === this.yo.id && m.estado === "activo");
  }

  private aprobada(clinicaId: string): boolean {
    return this.clinicas.find((c) => c.id === clinicaId)?.revision === "aprobada";
  }

  /** Como permiso_en(…, 'equipo'): titular o administración de una veterinaria aprobada. */
  private administro(clinicaId: string): boolean {
    return this.aprobada(clinicaId) && (this.miFila(clinicaId)?.roles.some((r) => r === "titular" || r === "administrador") ?? false);
  }

  /** Arma una veterinaria con sus miembros (para preparar escenarios). */
  agregarClinica(id: string, nombre: string, miembros: [cuenta: string, roles: RolClinica[], estado?: "pendiente" | "activo"][]): void {
    this.clinicas.push({ id, nombre, direccion: null, telefono: null, creada_por: miembros[0]?.[0] ?? null, revision: "aprobada", motivo_revision: null });
    for (const [cuenta, roles, estado] of miembros) {
      this.miembros.push({ id: `mie-${this.miembros.length + 1}`, clinica_id: id, cuenta_id: cuenta, roles, estado: estado ?? "activo", invitado_por: null });
    }
  }

  private validarRoles(clinicaId: string, roles: RolClinica[], cuenta: PerfilDto): void {
    if (roles.length === 0) throw new Error("Elegí al menos un rol");
    if (roles.includes("titular") && !this.miFila(clinicaId)?.roles.includes("titular")) throw new Error("Solo un titular puede sumar otro titular");
    if ((roles.includes("veterinario") || roles.includes("titular")) && !this.esVetActivo(cuenta)) {
      throw new Error("Solo un veterinario con la cuenta aprobada puede atender o ser titular");
    }
  }

  private titulares(clinicaId: string) {
    return this.miembros.filter((x) => x.clinica_id === clinicaId && x.estado === "activo" && x.roles.includes("titular"));
  }

  override async misClinicas(): Promise<ClinicaDto[]> {
    const todos = [...this.perfiles, this.yo];
    return this.miembros.filter((m) => m.cuenta_id === this.yo.id).map((m) => {
      const c = this.clinicas.find((x) => x.id === m.clinica_id)!;
      return {
        id: c.id, nombre: c.nombre, direccion: c.direccion, telefono: c.telefono, miembro_id: m.id, roles: m.roles, estado: m.estado,
        invitado_por_nombre: todos.find((p) => p.id === m.invitado_por)?.nombre ?? null,
        veterinarios: this.miembros.filter((x) => x.clinica_id === c.id && x.estado === "activo" && x.roles.includes("veterinario")).length,
        created_at: "2026-11-25T12:00:00Z", revision: c.revision, motivo_revision: c.motivo_revision, logo_path: c.logo_path ?? null,
        director_nombre: c.director?.nombre ?? null,
        falta_habilitacion_comercial: !c.habilitacion_comercial_path, falta_habilitacion_sanitaria: !c.habilitacion_sanitaria_path,
        gestiona_comercio: !!m.gestiona_comercio,
      };
    });
  }

  override async equipoClinica(clinicaId: string): Promise<MiembroClinicaDto[]> {
    if (!this.miFila(clinicaId)) throw new Error("No sos parte de esta veterinaria");
    const todos = [...this.perfiles, this.yo];
    return this.miembros.filter((m) => m.clinica_id === clinicaId).map((m) => {
      const p = todos.find((x) => x.id === m.cuenta_id)!;
      return {
        miembro_id: m.id, cuenta_id: p.id, nombre: p.nombre, email: p.email, telefono: p.telefono ?? null, foto_path: null,
        roles: m.roles, estado: m.estado, es_yo: p.id === this.yo.id, gestiona_comercio: !!m.gestiona_comercio,
      };
    });
  }

  /** Como agendas_que_manejo: titular, administración o recepción activos ven la agenda de los veterinarios activos. */
  override async agendasQueManejo(): Promise<AgendaManejadaDto[]> {
    const r: AgendaManejadaDto[] = [];
    for (const yo of this.miembros.filter((m) => m.cuenta_id === this.yo.id && m.estado === "activo")) {
      if (!yo.roles.some((x) => x === "titular" || x === "administrador" || x === "recepcion") || !this.aprobada(yo.clinica_id)) continue;
      const c = this.clinicas.find((x) => x.id === yo.clinica_id)!;
      for (const v of this.miembros.filter((m) => m.clinica_id === c.id && m.estado === "activo" && m.roles.includes("veterinario"))) {
        // Un veterinario en revisión todavía no tiene agenda
        const perfil = [...this.perfiles, this.yo].find((p) => p.id === v.cuenta_id);
        if (v.cuenta_id !== this.yo.id && perfil && this.esVetActivo(perfil)) {
          const sedes = (perfil.veterinarios?.sedes ?? []).filter((s) => s.clinica_id === c.id && s.activa !== false).map((s) => s.id);
          r.push({ clinica_id: c.id, clinica_nombre: c.nombre, veterinario_id: v.cuenta_id, sedes, consultorio_propio: v.roles.includes("titular") });
        }
      }
    }
    return r;
  }

  /** Como nueva_clinica: un veterinario aprobado la tiene aprobada (y atiende ahí); cualquier otra cuenta, pendiente. */
  /**
   * Como nueva_clinica: toda veterinaria nueva queda en revisión, con su CUIT y su director técnico. Si el director es un
   * veterinario aprobado (por matrícula o DNI), se lo vincula y se lo invita al equipo.
   */
  override async crearClinica(d: NuevaClinicaDto): Promise<string> {
    this.llamadas.push(`crearClinica:${d.nombre}`);
    if (d.nombre.trim().length < 2) throw new Error("Ingresá el nombre de la veterinaria");
    if (d.direccion.trim().length < 5) throw new Error("Ingresá la dirección de la veterinaria");
    if (!/^[0-9]{11}$/.test(d.cuit)) throw new Error("El CUIT no es válido");
    if (d.director.nombre.trim().length < 3 || !/^[0-9]{7,8}$/.test(d.director.dni) || d.director.matricula.trim().length < 2) {
      throw new Error("Completá el nombre, el DNI y la matrícula del director técnico");
    }
    const vet = this.esVetActivo(this.yo);
    const director = [...this.perfiles, this.yo].find((p) => this.esVetActivo(p) && (
      (p.veterinarios?.matricula ?? "").toLowerCase() === d.director.matricula.toLowerCase() || p.perfiles_privados?.dni === d.director.dni));
    const id = `cli-${this.clinicas.length + 1}`;
    this.clinicas.push({
      id, nombre: d.nombre, direccion: d.direccion, telefono: d.telefono, creada_por: this.yo.id, revision: "pendiente",
      motivo_revision: null, cuit: d.cuit, director: d.director, director_id: director?.id ?? null,
    });
    this.miembros.push({
      id: `mie-${this.miembros.length + 1}`, clinica_id: id, cuenta_id: this.yo.id,
      roles: vet ? ["titular", "veterinario"] : ["titular"], estado: "activo", invitado_por: null,
    });
    if (director && director.id !== this.yo.id) {
      this.miembros.push({
        id: `mie-${this.miembros.length + 1}`, clinica_id: id, cuenta_id: director.id, roles: ["veterinario"], estado: "pendiente",
        invitado_por: this.yo.id,
      });
    }
    return id;
  }

  override async cargarHabilitacionClinica(clinicaId: string, tipo: TipoHabilitacion, ruta: string): Promise<void> {
    this.llamadas.push(`cargarHabilitacionClinica:${clinicaId}:${tipo}`);
    const yo = this.miFila(clinicaId);
    if (!yo || !yo.roles.some((r) => r === "titular" || r === "administrador")) {
      throw new Error("Solo el titular o la administración pueden cargar las habilitaciones");
    }
    if (!ruta.startsWith(`${this.yo.id}/`)) throw new Error("La habilitación tiene que estar en tu carpeta");
    const c = this.clinicas.find((x) => x.id === clinicaId)!;
    if (tipo === "comercial") c.habilitacion_comercial_path = ruta;
    else c.habilitacion_sanitaria_path = ruta;
    if (c.revision === "rechazada") {
      c.revision = "pendiente";
      c.motivo_revision = null;
    }
  }


  override async clinicasParaRevisar(): Promise<ClinicaParaRevisarDto[]> {
    if (this.yo.rol !== "admin") return [];
    const pendientes = new Set(this.clinicas.filter((c) => c.revision === "pendiente").map((c) => c.id));
    return this.datosDeRevision().filter((c) => pendientes.has(c.id));
  }

  private datosDeRevision(): ClinicaParaRevisarDto[] {
    const todos = [...this.perfiles, this.yo];
    return this.clinicas.map((c) => {
      const t = todos.find((p) => p.id === c.creada_por);
      return {
        id: c.id, nombre: c.nombre, direccion: c.direccion, telefono: c.telefono, created_at: "2026-11-26T12:00:00Z",
        titular_id: t?.id ?? null, titular_nombre: t?.nombre ?? null, titular_email: t?.email ?? null,
        cuit: c.cuit ?? null, director_nombre: c.director?.nombre ?? null, director_dni: c.director?.dni ?? null,
        director_matricula: c.director?.matricula ?? null, director_en_petcare: c.director_id != null,
        habilitacion_comercial_path: c.habilitacion_comercial_path ?? null, habilitacion_sanitaria_path: c.habilitacion_sanitaria_path ?? null,
      };
    });
  }

  /** Como clinicas_admin: todas, con el estado y cuánta gente tienen. */
  override async clinicasAdmin(): Promise<ClinicaAdminDto[]> {
    if (this.yo.rol !== "admin") return [];
    const filas = new Map(this.datosDeRevision().map((c) => [c.id, c]));
    return this.clinicas.map((c) => {
      const activos = this.miembros.filter((m) => m.clinica_id === c.id && m.estado === "activo");
      return {
        ...filas.get(c.id)!, revision: c.revision, motivo_revision: c.motivo_revision,
        veterinarios: activos.filter((m) => m.roles.includes("veterinario")).length, equipo: activos.length,
      };
    });
  }

  /** Como cambiar_logo_clinica: titular o administración (aunque esté en revisión), con la imagen en su carpeta. */
  override async cambiarLogoClinica(clinicaId: string, logoPath: string | null): Promise<void> {
    this.llamadas.push(`cambiarLogoClinica:${clinicaId}=${logoPath}`);
    const yo = this.miFila(clinicaId);
    if (!yo || !yo.roles.some((r) => r === "titular" || r === "administrador")) {
      throw new Error("Solo el titular o la administración pueden cambiar el logo");
    }
    if (logoPath != null && !logoPath.startsWith(`${this.yo.id}/`)) throw new Error("El logo tiene que estar en tu carpeta");
    this.clinicas.find((c) => c.id === clinicaId)!.logo_path = logoPath;
  }

  override async revisarClinica(clinicaId: string, aprobar: boolean, motivo: string | null): Promise<void> {
    this.llamadas.push(`revisarClinica:${clinicaId}=${aprobar}`);
    if (this.yo.rol !== "admin") throw new Error("Solo un administrador puede revisar veterinarias");
    const c = this.clinicas.find((x) => x.id === clinicaId);
    if (!c) throw new Error("La veterinaria ya no existe");
    if (!aprobar && !motivo?.trim()) throw new Error("Escribí el motivo del rechazo");
    if (aprobar && (!c.cuit || !c.director || !c.habilitacion_comercial_path || !c.habilitacion_sanitaria_path)) {
      throw new Error("Faltan datos para aprobarla: el CUIT, el director técnico o alguna habilitación");
    }
    c.revision = aprobar ? "aprobada" : "rechazada";
    c.motivo_revision = aprobar ? null : motivo;
  }

  override async invitarAClinica(clinicaId: string, dniOCorreo: string, roles: RolClinica[]): Promise<string> {
    this.llamadas.push(`invitarAClinica:${clinicaId}:${dniOCorreo}:${roles.join(",")}`);
    if (!this.administro(clinicaId)) throw new Error("Solo la titularidad o la administración pueden sumar personas");
    const cuenta = this.cuentaPorDato(dniOCorreo);
    if (!cuenta) throw new Error("No encontramos una cuenta con ese DNI o correo. La otra persona tiene que registrarse primero en PetCare.");
    if (this.miembros.some((m) => m.clinica_id === clinicaId && m.cuenta_id === cuenta.id)) throw new Error("Esa persona ya está en el equipo o tiene una invitación");
    this.validarRoles(clinicaId, roles, cuenta);
    this.miembros.push({ id: `mie-${this.miembros.length + 1}`, clinica_id: clinicaId, cuenta_id: cuenta.id, roles, estado: "pendiente", invitado_por: this.yo.id });
    return cuenta.nombre;
  }

  override async responderInvitacionClinica(miembroId: string, aceptar: boolean): Promise<void> {
    this.llamadas.push(`responderInvitacionClinica:${miembroId}=${aceptar}`);
    const m = this.miembros.find((x) => x.id === miembroId && x.cuenta_id === this.yo.id && x.estado === "pendiente");
    if (!m) throw new Error("La invitación ya no está disponible");
    if (aceptar) m.estado = "activo";
    else this.miembros = this.miembros.filter((x) => x !== m);
  }

  override async quitarDeClinica(miembroId: string): Promise<void> {
    this.llamadas.push(`quitarDeClinica:${miembroId}`);
    const m = this.miembros.find((x) => x.id === miembroId);
    if (!m) throw new Error("Esa persona ya no está en el equipo");
    const propio = m.cuenta_id === this.yo.id;
    if (!propio && !this.administro(m.clinica_id)) throw new Error("Solo la titularidad o la administración pueden sacar personas");
    if (!propio && m.roles.includes("titular") && !this.miFila(m.clinica_id)?.roles.includes("titular")) throw new Error("Solo un titular puede sacar a otro titular");
    if (m.roles.includes("titular") && m.estado === "activo" && this.titulares(m.clinica_id).length === 1) {
      throw new Error("La veterinaria tiene que quedar con al menos un titular");
    }
    this.miembros = this.miembros.filter((x) => x !== m);
  }

  override async cambiarRolesClinica(miembroId: string, roles: RolClinica[]): Promise<void> {
    this.llamadas.push(`cambiarRolesClinica:${miembroId}:${roles.join(",")}`);
    const m = this.miembros.find((x) => x.id === miembroId);
    if (!m || !this.administro(m.clinica_id)) throw new Error("Solo la titularidad o la administración pueden cambiar roles");
    const cuenta = [...this.perfiles, this.yo].find((p) => p.id === m.cuenta_id)!;
    this.validarRoles(m.clinica_id, roles, cuenta);
    if (m.roles.includes("titular") && !roles.includes("titular") && this.titulares(m.clinica_id).length === 1) {
      throw new Error("La veterinaria tiene que quedar con al menos un titular");
    }
    m.roles = roles;
  }

  /** Como crear-cuenta-miembro: la cuenta nueva queda activa en la veterinaria al instante. */
  override async crearCuentaMiembro(datos: NuevaCuentaMiembroDto): Promise<CuentaMiembroCreadaDto> {
    this.llamadas.push(`crearCuentaMiembro:${datos.email}`);
    if (!this.administro(datos.clinica_id)) throw new Error("Solo la titularidad o la administración pueden crear cuentas del equipo.");
    if (datos.roles.some((r) => r === "titular")) throw new Error("Desde acá no se crean titulares.");
    if (this.errorAlCrearCuenta != null) throw new Error(this.errorAlCrearCuenta);
    const esVet = datos.roles.includes("veterinario");
    if (esVet && (!datos.matricula?.trim() || !datos.credencial)) throw new Error("Falta la matrícula o la foto del carnet");
    const id = `miembro-${this.perfiles.length + 1}`;
    this.perfiles.push(esVet
      ? Escenario.veterinario(id, datos.nombre, "pendiente_revision")
      : Escenario.perfil(id, "dueno", datos.nombre, { dni: datos.dni }));
    this.miembros.push({ id: `mie-${this.miembros.length + 1}`, clinica_id: datos.clinica_id, cuenta_id: id, roles: datos.roles, estado: "activo", invitado_por: this.yo.id });
    return { usuario_id: id, email: datos.email, password_temporal: "Temp#1234", en_revision: esVet };
  }

  /** Como la consulta real (MASCOTA_CON_DUENO): cada mascota trae el contacto de su dueño si tiene cuenta. */
  override async mascotasDelVeterinario(): Promise<MascotaDto[]> {
    const todos = [...this.perfiles, this.yo];
    return this.mascotas.filter((m) => m.activa).map((m) => {
      const d = m.dueno_id ? todos.find((p) => p.id === m.dueno_id) : undefined;
      return d && m.dueno == null ? { ...m, dueno: { nombre: d.nombre, email: d.email, telefono: d.telefono ?? null } } : m;
    });
  }

  override async mascotasAdmin(): Promise<MascotaDto[]> {
    return this.mascotas.filter((m) => m.activa);
  }

  override async crearMascota(mascota: NuevaMascotaDto): Promise<void> {
    this.llamadas.push(`crearMascota:${mascota.nombre}`);
    this.mascotas.push(
      mascotaDto({
        id: mascota.id, dueno_id: mascota.dueno_id, nombre: mascota.nombre, tipo: mascota.tipo, raza: mascota.raza,
        nacimiento: mascota.nacimiento, sexo: mascota.sexo, peso_kg: mascota.peso_kg,
        propietario_nombre: mascota.propietario_nombre, propietario_dni: mascota.propietario_dni,
      }),
    );
  }

  override async actualizarMascota(id: string, cambios: JsonObject): Promise<void> {
    this.llamadas.push(`mascota:${id}:` + ordenadas(cambios).join(","));
    const i = this.mascotas.findIndex((m) => m.id === id);
    if (primitivo(cambios["activa"]) === "false" && i >= 0) this.mascotas[i] = { ...this.mascotas[i], activa: false };
    const motivo = primitivo(cambios["motivo_baja"]);
    if (motivo != null && i >= 0) this.mascotas[i] = { ...this.mascotas[i], motivo_baja: motivo };
    const nuevo = primitivo(cambios["estado"]);
    if (nuevo != null && i >= 0) this.mascotas[i] = { ...this.mascotas[i], estado: nuevo };
  }

  // ---------- Turnos ----------

  override async tengoRecepcion(): Promise<boolean> {
    return this.conRecepcion;
  }

  override async turnos(): Promise<TurnoDto[]> {
    return [...this.turnosGuardados];
  }

  override async crearTurno(turno: NuevoTurnoDto): Promise<void> {
    this.llamadas.push(`crearTurno:${turno.fecha} ${turno.hora}`);
    this.turnosGuardados.push({
      id: turno.id, mascota_id: turno.mascota_id, veterinario_id: turno.veterinario_id ?? null, categoria: turno.categoria,
      motivo: turno.motivo ?? null, fecha: turno.fecha, hora: turno.hora, estado: turno.estado ?? "pendiente",
      notas: turno.notas ?? null, duracion_min: 30, sede_id: turno.sede_id ?? null,
    });
    // El servidor le da acceso al veterinario apenas se agenda el turno
    const vet = turno.veterinario_id;
    if (vet != null && !this.accesosGuardados.some((a) => a.mascota_id === turno.mascota_id && a.veterinario_id === vet)) {
      this.accesosGuardados.push(accesoDto(`acc-${this.accesosGuardados.length}`, turno.mascota_id, vet, "activo", "dueno"));
    }
  }

  override async actualizarTurno(id: string, cambios: JsonObject): Promise<void> {
    this.llamadas.push(
      `turno:${id}:` +
        Object.keys(cambios).sort().map((k) => `${k}=${primitivo(cambios[k])}`).join(","),
    );
    const i = this.turnosGuardados.findIndex((t) => t.id === id);
    if (i < 0) return;
    let t = this.turnosGuardados[i];
    const estado = texto(cambios, "estado");
    if (estado != null) t = { ...t, estado };
    const fecha = texto(cambios, "fecha");
    if (fecha != null) t = { ...t, fecha };
    const hora = texto(cambios, "hora");
    if (hora != null) t = { ...t, hora };
    if ("veterinario_id" in cambios) t = { ...t, veterinario_id: texto(cambios, "veterinario_id") };
    if ("sede_id" in cambios) t = { ...t, sede_id: texto(cambios, "sede_id") };
    if ("notas" in cambios) t = { ...t, notas: texto(cambios, "notas") };
    if ("llegada" in cambios) {
      const llegada = texto(cambios, "llegada") as TurnoDto["llegada"];
      t = { ...t, llegada, llegada_at: llegada ? new Date().toISOString() : null };
    }
    this.turnosGuardados[i] = t;
  }

  // ---------- Veterinarios y accesos ----------

  override async catalogoVeterinarios(): Promise<PerfilDto[]> {
    return this.perfiles.filter((p) => p.rol === "veterinario");
  }

  override async accesos(): Promise<AccesoDto[]> {
    return [...this.accesosGuardados];
  }

  override async misSolicitudes(): Promise<SolicitudAccesoDto[]> {
    return this.accesosGuardados
      .filter((a) => a.veterinario_id === this.yo.id && (a.iniciado_por === "veterinario" || a.estado === "pendiente"))
      .map((a) => {
        const m = this.mascotas.find((x) => x.id === a.mascota_id);
        return {
          id: a.id,
          mascota_nombre: m?.nombre ?? "Mascota",
          mascota_tipo: m?.tipo ?? null,
          dueno_nombre: m?.dueno?.nombre ?? m?.propietario_nombre ?? null,
          estado: a.estado,
          iniciado_por: a.iniciado_por,
          created_at: a.created_at ?? null,
        };
      });
  }

  override async compartirMascotas(mascotaIds: string[], veterinarioId: string, venceEl?: string | null): Promise<void> {
    this.llamadas.push(`compartir:${mascotaIds.length}:${veterinarioId}` + (venceEl != null ? `:${venceEl}` : ""));
    for (const id of mascotaIds) {
      const i = this.accesosGuardados.findIndex((a) => a.mascota_id === id && a.veterinario_id === veterinarioId);
      if (i >= 0) this.accesosGuardados[i] = { ...this.accesosGuardados[i], estado: "activo", vence_el: venceEl ?? null };
      else this.accesosGuardados.push(accesoDto(`acc-${this.accesosGuardados.length}`, id, veterinarioId, "activo", "dueno", venceEl ?? null));
    }
  }

  override async fijarVencimientoDeAccesos(veterinarioId: string, venceEl: string | null): Promise<void> {
    this.llamadas.push(`vence:${veterinarioId}=${venceEl}`);
    for (let i = 0; i < this.accesosGuardados.length; i++) {
      if (this.accesosGuardados[i].veterinario_id === veterinarioId && this.accesosGuardados[i].estado === "activo") {
        this.accesosGuardados[i] = { ...this.accesosGuardados[i], vence_el: venceEl };
      }
    }
  }

  historialAccesos: AccesoHistorialDto[] = [];

  override async historialDeAccesos(): Promise<AccesoHistorialDto[]> {
    return [...this.historialAccesos];
  }

  override async actualizarAcceso(id: string, estado: string): Promise<void> {
    this.llamadas.push(`acceso:${id}=${estado}`);
    const i = this.accesosGuardados.findIndex((a) => a.id === id);
    if (i >= 0) this.accesosGuardados[i] = { ...this.accesosGuardados[i], estado };
  }

  override async actualizarAccesosDeVeterinario(veterinarioId: string, estado: string): Promise<void> {
    this.llamadas.push(`accesosDe:${veterinarioId}=${estado}`);
    for (let i = 0; i < this.accesosGuardados.length; i++) {
      if (this.accesosGuardados[i].veterinario_id === veterinarioId) this.accesosGuardados[i] = { ...this.accesosGuardados[i], estado };
    }
  }

  ultimoTurnoPropuesto: JsonObject | null = null;

  override async solicitarAcceso(mascotaId: string, turno?: JsonObject | null): Promise<string> {
    this.llamadas.push(`solicitarAcceso:${mascotaId}`);
    this.ultimoTurnoPropuesto = turno ?? null;
    this.accesosGuardados.push(accesoDto(`acc-${this.accesosGuardados.length}`, mascotaId, this.yo.id, "pendiente", "veterinario"));
    return "pendiente";
  }

  override async buscarDueno(_dato: string): Promise<DuenoBuscadoDto[]> {
    return [...this.duenosBuscables];
  }

  override async horariosOcupados(_veterinarioId: string, _fecha: string): Promise<HoraOcupadaDto[]> {
    return this.ocupados;
  }

  // ---------- Estudios previos de un turno ----------

  estudios: EstudioTurnoDto[] = [];

  override async estudiosDeTurno(turnoId: string): Promise<EstudioTurnoDto[]> {
    return this.estudios.filter((e) => e.turno_id === turnoId);
  }

  override async adjuntarEstudios(estudios: NuevoEstudioTurnoDto[]): Promise<void> {
    this.llamadas.push(`adjuntarEstudios:${estudios.length}`);
    for (const e of estudios) {
      this.estudios.push({
        id: `est-${this.estudios.length}`, turno_id: e.turno_id, storage_path: e.storage_path, nombre: e.nombre,
        extension: e.extension, tipo: e.tipo,
      });
    }
  }

  // ---------- Historia clínica ----------

  override async registrosSalud(): Promise<RegistroSaludDto[]> {
    return [...this.registros];
  }

  ultimoRegistroCreado: NuevoRegistroSaludDto | null = null;

  override async crearRegistroSalud(registro: NuevoRegistroSaludDto): Promise<void> {
    this.llamadas.push(`crearRegistro:${registro.tipo}:${registro.titulo}`);
    this.ultimoRegistroCreado = registro;
  }

  recordatoriosGuardados: RecordatorioDto[] = [];

  override async recordatorios(): Promise<RecordatorioDto[]> {
    return [...this.recordatoriosGuardados];
  }

  override async crearRecordatorio(r: NuevoRecordatorioDto): Promise<void> {
    this.llamadas.push(`crearRecordatorio:${r.titulo}`);
    this.recordatoriosGuardados.push({
      id: r.id, mascota_id: r.mascota_id, creado_por: r.creado_por, titulo: r.titulo, tipo: r.tipo, fecha: r.fecha,
      hora: r.hora ?? null, nota: r.nota ?? null,
    });
  }

  override async actualizarRecordatorio(id: string, cambios: JsonObject): Promise<void> {
    this.llamadas.push(`actualizarRecordatorio:${id}`);
    const i = this.recordatoriosGuardados.findIndex((r) => r.id === id);
    if (i < 0) return;
    const r = this.recordatoriosGuardados[i];
    this.recordatoriosGuardados[i] = {
      ...r,
      titulo: primitivo(cambios["titulo"]) ?? r.titulo,
      fecha: primitivo(cambios["fecha"]) ?? r.fecha,
    };
  }

  override async borrarRecordatorio(id: string): Promise<void> {
    this.llamadas.push(`borrarRecordatorio:${id}`);
    this.recordatoriosGuardados = this.recordatoriosGuardados.filter((r) => r.id !== id);
  }

  override async eliminarRegistroSalud(id: string): Promise<void> {
    this.llamadas.push(`eliminarRegistro:${id}`);
  }

  override async informesDe(mascotaId: string): Promise<InformeDto[]> {
    return this.informes.filter((i) => i.mascota_id === mascotaId);
  }

  override async crearInforme(informe: NuevoInformeDto): Promise<void> {
    this.llamadas.push(`crearInforme:${informe.mascota_id}`);
    this.ultimoInformeCreado = informe;
  }

  override async actualizarInforme(id: string, cambios: JsonObject): Promise<void> {
    this.llamadas.push(`actualizarInforme:${id}`);
    this.ultimosCambiosDeInforme = cambios;
  }

  recetas: PrescripcionDto[] = [];
  ultimosCambiosDeInforme: JsonObject | null = null;
  ultimoInformeCreado: NuevoInformeDto | null = null;

  override async prescripciones(mascotaId?: string | null): Promise<PrescripcionDto[]> {
    return this.recetas.filter((r) => mascotaId == null || r.mascota_id === mascotaId);
  }

  override async crearPrescripcion(p: NuevaPrescripcionDto): Promise<void> {
    this.llamadas.push(`crearPrescripcion:${p.medicamento}`);
    this.recetas.push({
      id: p.id, mascota_id: p.mascota_id, turno_id: p.turno_id ?? null, veterinario_id: p.veterinario_id,
      medicamento: p.medicamento, dosis: p.dosis ?? null, frecuencia_horas: p.frecuencia_horas ?? null,
      duracion_dias: p.duracion_dias ?? null, indicaciones: p.indicaciones ?? null, inicio: p.inicio,
    });
  }

  override async eliminarPrescripcion(id: string): Promise<void> {
    this.llamadas.push(`eliminarPrescripcion:${id}`);
    this.recetas = this.recetas.filter((r) => r.id !== id);
  }

  tomasGuardadas: TomaDto[] = [];

  override async tomas(mascotaId?: string | null): Promise<TomaDto[]> {
    return this.tomasGuardadas.filter((t) => mascotaId == null || t.mascota_id === mascotaId);
  }

  override async registrarToma(prescripcionId: string, programada: string, dadaAt: string | null = null): Promise<void> {
    this.llamadas.push(`registrarToma:${prescripcionId}:${programada}${dadaAt ? `@${dadaAt}` : ""}`);
    const receta = this.recetas.find((r) => r.id === prescripcionId);
    if (!receta) throw new Error("La receta no existe");
    if (this.tomasGuardadas.some((t) => t.prescripcion_id === prescripcionId && t.programada === programada)) return;
    this.tomasGuardadas.push({
      id: `toma-${this.tomasGuardadas.length + 1}`, prescripcion_id: prescripcionId, mascota_id: receta.mascota_id, programada,
      dada_at: dadaAt ?? "2026-11-24T08:05:00+00:00", registrada_por: this.yo.id,
    });
  }

  /** Como empezar_tratamiento: la primera dosis fija el inicio y queda tildada. */
  override async empezarTratamiento(prescripcionId: string, hora: string): Promise<void> {
    this.llamadas.push(`empezarTratamiento:${prescripcionId}:${hora}`);
    const receta = this.recetas.find((r) => r.id === prescripcionId);
    if (!receta) throw new Error("La receta no existe");
    if (receta.frecuencia_horas == null || receta.duracion_dias == null) throw new Error("Esta receta no tiene frecuencia ni duración");
    if (receta.suspendida_at) throw new Error("El veterinario suspendió este tratamiento");
    if (this.tomasGuardadas.filter((t) => t.prescripcion_id === prescripcionId).length > 1) throw new Error("El tratamiento ya está en curso");
    this.tomasGuardadas = this.tomasGuardadas.filter((t) => t.prescripcion_id !== prescripcionId);
    receta.empezo_at = hora;
    this.tomasGuardadas.push({
      id: `toma-${this.tomasGuardadas.length + 1}`, prescripcion_id: prescripcionId, mascota_id: receta.mascota_id, programada: hora,
      dada_at: hora, registrada_por: this.yo.id,
    });
  }

  override async suspenderTratamiento(prescripcionId: string, motivo: string | null): Promise<void> {
    this.llamadas.push(`suspenderTratamiento:${prescripcionId}`);
    const receta = this.recetas.find((r) => r.id === prescripcionId);
    if (!receta) throw new Error("La receta no existe");
    receta.suspendida_at = new Date().toISOString();
    receta.motivo_suspension = motivo;
  }

  override async quitarToma(prescripcionId: string, programada: string): Promise<void> {
    this.llamadas.push(`quitarToma:${prescripcionId}:${programada}`);
    this.tomasGuardadas = this.tomasGuardadas.filter((t) => !(t.prescripcion_id === prescripcionId && t.programada === programada));
  }

  override async guardarAlertas(mascotaId: string, alertas: string): Promise<void> {
    this.llamadas.push(`alertas:${mascotaId}:${alertas}`);
  }

  override async archivosDe(mascotaId: string): Promise<ArchivoDto[]> {
    return this.archivos.filter((a) => a.mascota_id === mascotaId);
  }

  override async crearArchivo(a: NuevoArchivoDto): Promise<void> {
    this.llamadas.push(`crearArchivo:${a.nombre}`);
    this.archivos.push({
      id: a.id, mascota_id: a.mascota_id, nombre: a.nombre, extension: a.extension, storage_path: a.storage_path,
      tamano_bytes: a.tamano_bytes ?? null, subido_por: a.subido_por, turno_id: a.turno_id ?? null,
    });
  }

  override async renombrarArchivo(_id: string, nombre: string): Promise<void> {
    this.llamadas.push(`renombrarArchivo:${nombre}`);
  }

  override async eliminarArchivo(id: string): Promise<void> {
    this.llamadas.push(`eliminarArchivo:${id}`);
  }

  // ---------- Storage ----------

  override async subir(bucket: string, ruta: string, _bytes: Uint8Array, _tipoMime: string): Promise<void> {
    this.subidas.push(`${bucket}/${ruta}`);
  }

  override async borrar(bucket: string, rutas: string[]): Promise<void> {
    this.llamadas.push(`borrar:${bucket}:${rutas.length}`);
    for (const r of rutas) this.borradas.push(`${bucket}/${r}`);
  }

  // ---------- Notificaciones ----------

  override async notificaciones(): Promise<NotificacionDto[]> {
    return [...this.notificacionesGuardadas];
  }

  override async marcarNotificacionesLeidas(): Promise<void> {
    this.llamadas.push("notificacionesLeidas");
  }

  override async borrarNotificaciones(): Promise<void> {
    this.llamadas.push("notificacionesBorradas");
    this.notificacionesGuardadas = [];
  }

  override async borrarNotificacion(id: string): Promise<void> {
    this.llamadas.push(`notificacionBorrada:${id}`);
    this.notificacionesGuardadas = this.notificacionesGuardadas.filter((n) => n.id !== id);
  }

  // ---------- Administrador ----------

  fallaAlCargarAdmin = false;

  override async perfilesAdmin(): Promise<PerfilDto[]> {
    if (this.fallaAlCargarAdmin) throw new Error("sin conexión");
    return this.perfiles.filter((p) => p.rol !== "admin");
  }

  override async actividadAdmin(): Promise<ActividadDto[]> {
    return [...this.actividad];
  }

  override async resumenAdmin(): Promise<JsonObject> {
    return this.resumen;
  }

  override async cambiarEstadoCuenta(id: string, estado: string, motivo: string | null): Promise<void> {
    this.llamadas.push(`estadoCuenta:${id}=${estado}` + (motivo != null ? `:${motivo}` : ""));
    const i = this.perfiles.findIndex((p) => p.id === id);
    if (i < 0) return;
    const p = this.perfiles[i];
    // Como el servidor: en un veterinario el estado de la cuenta y el de la revisión van juntos
    this.perfiles[i] = {
      ...p,
      estado,
      motivo_estado: motivo,
      veterinarios:
        p.veterinarios && p.rol === "veterinario"
          ? { ...p.veterinarios, estado_revision: estado, motivo_revision: motivo }
          : p.veterinarios,
    };
  }

  override async revisarVeterinario(id: string, estado: string, motivo: string | null): Promise<void> {
    this.llamadas.push(`revisionVet:${id}=${estado}` + (motivo != null ? `:${motivo}` : ""));
    const i = this.perfiles.findIndex((p) => p.id === id);
    if (i < 0) return;
    const p = this.perfiles[i];
    this.perfiles[i] = {
      ...p,
      // Si es su rol principal la cuenta sigue la revisión; si es dueño, la cuenta no se toca
      estado: p.rol === "veterinario" ? estado : p.estado,
      motivo_estado: p.rol === "veterinario" ? motivo : p.motivo_estado,
      veterinarios: p.veterinarios ? { ...p.veterinarios, estado_revision: estado, motivo_revision: motivo } : p.veterinarios,
    };
  }

  // ---------- Alta como veterinario sobre una cuenta de dueño ----------

  ultimaSolicitudDeAlta: SolicitudAltaVeterinarioDto | null = null;
  ultimaCredencial: string | null = null;
  get rutasSubidas(): string[] {
    return [...this.subidas];
  }

  override async solicitarAltaVeterinario(datos: SolicitudAltaVeterinarioDto): Promise<void> {
    this.llamadas.push(`altaVeterinario:${datos.matricula}`);
    this.ultimaSolicitudDeAlta = datos;
    const yoId = this.yo.id;
    // Como el servidor: el primer lugar sale de lo "de siempre" y los demás son los extra
    const sedes: SedeDto[] =
      datos.sedesExtra.length === 0
        ? []
        : [
            {
              id: "sede-1", veterinario_id: yoId, nombre: datos.clinica, direccion: datos.direccionClinica,
              dias_atencion: datos.dias, hora_apertura: datos.apertura + ":00", hora_cierre: datos.cierre + ":00",
              activa: true, created_at: "2026-01-01",
            },
            ...datos.sedesExtra.map((e, i) => ({
              id: `sede-${i + 2}`, veterinario_id: yoId, nombre: e.nombre, direccion: e.direccion,
              dias_atencion: [...e.dias].sort((a, b) => a - b), hora_apertura: e.apertura + ":00",
              hora_cierre: e.cierre + ":00", activa: true, created_at: `2026-01-0${i + 2}`,
            })),
          ];
    // Como el servidor: el dueño queda con un rol de veterinario pendiente de revisión
    this.yo = {
      ...this.yo,
      veterinarios: normalizarVeterinario({
        profile_id: yoId, matricula: datos.matricula, clinica: datos.clinica, direccion_clinica: datos.direccionClinica,
        credencial_path: datos.credencialPath, estado_revision: "pendiente_revision", sedes,
      }),
    };
    const i = this.perfiles.findIndex((p) => p.id === yoId);
    if (i >= 0) this.perfiles[i] = this.yo;
  }

  override async guardarCredencial(ruta: string): Promise<void> {
    this.llamadas.push(`credencial:${ruta}`);
    this.ultimaCredencial = ruta;
  }

  // ---------- Baja ----------

  override async rutasArchivosCuenta(): Promise<RutaDto[]> {
    return [
      { bucket: "fotos", ruta: `${this.yo.id}/a.jpg` },
      { bucket: "archivos", ruta: "m/x.pdf" },
    ];
  }

  override async eliminarCuenta(): Promise<void> {
    this.llamadas.push("eliminarCuenta");
  }
}

// ---------- Constructores de DTO con los valores por defecto de Kotlin ----------

/** Una mascota con los valores por defecto del DTO de Kotlin (activa, estado "activa"). */
export function mascotaDto(m: Partial<MascotaDto> & { id: string; nombre: string; tipo: string }): MascotaDto {
  return { activa: true, estado: "activa", ...m };
}

export function turnoDto(t: Partial<TurnoDto> & { id: string; mascota_id: string; categoria: string; fecha: string; hora: string }): TurnoDto {
  return { estado: "pendiente", duracion_min: 30, ...t };
}

export function accesoDto(
  id: string, mascotaId: string, veterinarioId: string, estado: string, iniciadoPor: string, venceEl: string | null = null,
): AccesoDto {
  return { id, mascota_id: mascotaId, veterinario_id: veterinarioId, estado, iniciado_por: iniciadoPor, vence_el: venceEl };
}

/** Datos de ejemplo que arman cada prueba (viven solo en los tests, no en la app). */
const DUENO_ID = "dueno-1";
const VET_ID = "vet-1";
const ADMIN_ID = "admin-1";

export const Escenario = {
  DUENO_ID,
  VET_ID,
  ADMIN_ID,

  perfil(
    id: string, rol: string, nombre: string,
    opciones: { estado?: string; motivo?: string | null; veterinario?: Partial<VeterinarioDto> | null; dni?: string | null } = {},
  ): PerfilDto {
    return normalizarPerfil({
      id, rol, estado: opciones.estado ?? "activo", motivo_estado: opciones.motivo ?? null, nombre, email: `${id}@prueba.test`,
      telefono: "1155550000", direccion: "Calle 123", created_at: "2026-01-10T12:00:00+00:00",
      debe_cambiar_password: false,
      veterinarios: (opciones.veterinario ?? null) as VeterinarioDto | null,
      perfiles_privados: opciones.dni != null ? { dni: opciones.dni } : null,
    });
  },

  dueno(): PerfilDto {
    return Escenario.perfil(Escenario.DUENO_ID, "dueno", "Ana Prueba", { dni: "30111222" });
  },

  veterinario(id: string = VET_ID, nombre: string = "Dr. Vera", estado: string = "activo"): PerfilDto {
    return Escenario.perfil(id, "veterinario", nombre, {
      estado,
      dni: "28999888",
      veterinario: {
        profile_id: id, matricula: "MP-100", clinica: "Clínica Sur", direccion_clinica: "Av. Siempreviva 742",
        dias_atencion: [1, 2, 3, 4, 5], hora_apertura: "09:00:00", hora_cierre: "12:00:00",
        especialidades: ["Chequeo médico integral", "Cardiología"],
        // En el servidor la revisión del rol acompaña al estado de la cuenta
        estado_revision: estado,
      },
    });
  },

  /** El mismo veterinario atendiendo en dos lugares: de lunes a viernes por la mañana y los sábados en otro. */
  veterinarioEnDosLugares(id: string = VET_ID, nombre: string = "Dr. Vera"): PerfilDto {
    const base = Escenario.veterinario(id, nombre);
    return {
      ...base,
      veterinarios: {
        ...(base.veterinarios as VeterinarioDto),
        sedes: [
          {
            id: "sede-a", veterinario_id: id, nombre: "Clínica Sur", direccion: "Av. Siempreviva 742",
            dias_atencion: [1, 2, 3, 4, 5], hora_apertura: "09:00:00", hora_cierre: "12:00:00", activa: true,
            created_at: "2026-01-01",
          },
          {
            id: "sede-b", veterinario_id: id, nombre: "Consultorio Centro", direccion: "San Martín 100",
            dias_atencion: [6], hora_apertura: "10:00:00", hora_cierre: "14:00:00", activa: true,
            created_at: "2026-01-02",
          },
        ],
      },
    };
  },

  /** Un dueño que además es veterinario: la cuenta es de dueño y el rol de veterinario tiene su propia revisión. */
  duenoYVeterinario(revision: string = "activo"): PerfilDto {
    return Escenario.perfil(Escenario.DUENO_ID, "dueno", "Ana Prueba", {
      dni: "30111222",
      veterinario: {
        profile_id: Escenario.DUENO_ID, matricula: "MP-777", clinica: "Clínica Norte", direccion_clinica: "Calle 5",
        dias_atencion: [1, 2, 3, 4, 5], hora_apertura: "09:00:00", hora_cierre: "18:00:00",
        credencial_path: `${Escenario.DUENO_ID}/carnet.jpg`, estado_revision: revision,
      },
    });
  },

  admin(): PerfilDto {
    return Escenario.perfil(Escenario.ADMIN_ID, "admin", "Administración");
  },

  mascota(id: string, nombre: string, dueno: string | null = DUENO_ID, tipo: string = "Perro"): MascotaDto {
    return mascotaDto({
      id, dueno_id: dueno, nombre, tipo, raza: "Mestizo", nacimiento: "2020-03-15", sexo: "macho", peso_kg: 12.0,
    });
  },

  turno(
    id: string, mascotaId: string, fecha: string, hora: string, vet: string | null = VET_ID, estado: string = "pendiente",
  ): TurnoDto {
    return turnoDto({ id, mascota_id: mascotaId, veterinario_id: vet, categoria: "Control", fecha, hora, estado });
  },

  resumen(pares: Record<string, number>): JsonObject {
    return { ...pares };
  },

  entero(json: JsonObject, clave: string): number | null {
    const v = json[clave];
    return typeof v === "number" && Number.isInteger(v) ? v : null;
  },
};
