/* PerfilVetSeccion y EditorSede: PantallasTest.vet_elPerfil*, vet_cerrarSesionVuelveAlIngreso, vet_elPerfilOfreceEntrarComoDueno. */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { enrutador, fijarRuta } from "../../soporte/rutas";
import { fuente, ingresarComoVeterinario, limpiarServicios, prepararServicios, ingresarComo } from "../../soporte/pruebaBase";
import { Escenario } from "../../soporte/fuenteEnMemoria";
import { PerfilVet } from "../../../src/ui/veterinario/PerfilVet";
import ConfiguracionVet from "../../../src/ui/veterinario/ConfiguracionVet";
import { PerfilVetRepo } from "../../../src/data/repositorio/perfilVetRepo";
import { TiposMascota } from "../../../src/model/tiposMascota";
import { Sesion } from "../../../src/data/sesion";
import { Avisos } from "../../../src/ui/common/Avisos";
import { cargarEscenarioVet } from "./escenarioVet";

beforeEach(() => {
  prepararServicios();
  fijarRuta();
  Avisos.reiniciar();
  cargarEscenarioVet(fuente());
});
afterEach(() => {
  limpiarServicios();
  Avisos.reiniciar();
});

describe("PerfilVet", () => {
  it("muestra los datos del veterinario", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    expect(screen.getByText("Dr. Vera")).toBeTruthy();
    expect(screen.getByText("Matrícula MP-100")).toBeTruthy();
    expect(screen.getByText("DNI")).toBeTruthy();
    expect(screen.getByText(/Perros/)).toBeTruthy();
    // La cuenta (contraseña, avisos, sesión, baja y el modo oscuro) está en Configuración
    for (const t of ["Editar perfil profesional", "Configuración"]) expect(screen.getByText(t)).toBeTruthy();
    for (const t of ["Cambiar contraseña", "Cerrar sesión", "Eliminar mi cuenta"]) expect(screen.queryByText(t)).toBeNull();
  });

  it("cada opción de la cuenta abre su diálogo o su cartel", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Editar perfil profesional"));
    expect(screen.getByPlaceholderText("Teléfono de Contacto")).toBeTruthy();
    await fireEvent.press(screen.getByText("Configuración"));
    expect(enrutador.push).toHaveBeenCalledWith("/vet/configuracion");
    await render(<ConfiguracionVet />);
    expect(screen.getByLabelText("Modo oscuro")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cambiar contraseña"));
    expect(screen.getByPlaceholderText("Nueva contraseña")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancelar"));
    await fireEvent.press(screen.getByText("Avisos"));
    expect(screen.getByText("Recordatorios de turnos")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancelar"));
    await fireEvent.press(screen.getByText("Eliminar mi cuenta"));
    expect(Avisos.estado.carteles[0]?.titulo).toBe("¿Eliminar tu cuenta?");
  });

  it("editar el perfil valida lo requerido y guarda", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Editar perfil profesional"));
    await fireEvent.changeText(screen.getByPlaceholderText("Matrícula"), "  ");
    await fireEvent.press(screen.getByText("Guardar"));
    expect(screen.getByText("Requerido")).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("Matrícula"), "MP-200");
    await fireEvent.changeText(screen.getByPlaceholderText("Nombre y Apellido"), "Dra. Vera");
    await fireEvent.press(screen.getByText("Guardar"));
    await act(async () => {});
    expect(PerfilVetRepo.matricula).toBe("MP-200");
    expect(screen.getByText("Matrícula MP-200")).toBeTruthy();
    expect(fuente().llamadas.some((l) => l.startsWith("perfil:"))).toBe(true);
  });

  it("cambiar la contraseña valida y llama al servidor", async () => {
    await ingresarComoVeterinario();
    await render(<ConfiguracionVet />);
    await fireEvent.press(screen.getByText("Cambiar contraseña"));
    await fireEvent.changeText(screen.getByPlaceholderText("Contraseña actual"), "123456");
    await fireEvent.changeText(screen.getByPlaceholderText("Nueva contraseña"), "123");
    await fireEvent.press(screen.getByText("Guardar"));
    expect(Avisos.estado.banner?.mensaje).toBe("La nueva contraseña debe tener al menos 6 caracteres");
    await fireEvent.changeText(screen.getByPlaceholderText("Nueva contraseña"), "nueva123");
    await fireEvent.changeText(screen.getByPlaceholderText("Confirmar nueva contraseña"), "nueva123");
    await fireEvent.press(screen.getByText("Guardar"));
    await waitFor(() => expect(fuente().llamadas).toContain(`password:${PerfilVetRepo.email}`));
    expect(Avisos.estado.banner?.mensaje).toBe("Contraseña actualizada");
  });

  it("guarda las preferencias de notificaciones", async () => {
    await ingresarComoVeterinario();
    await render(<ConfiguracionVet />);
    await fireEvent.press(screen.getByText("Avisos"));
    await fireEvent.press(screen.getByText("Recordatorios de turnos"));
    await fireEvent.press(screen.getByText("Guardar"));
    expect(PerfilVetRepo.preferencia("turnos")).toBe(false);
    expect(PerfilVetRepo.preferencia("solicitudes")).toBe(true);
    expect(Avisos.estado.banner?.mensaje).toBe("Preferencias guardadas");
  });

  it("elegir los animales que atiende exige al menos uno", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Animales que atiendo"));
    expect(screen.getByText("Animales que atendés")).toBeTruthy();
    for (const t of ["Perros", "Gatos", "Aves", "Reptiles", "Peces", "Roedores", "Otros"]) expect(screen.getByText(t)).toBeTruthy();
    for (const t of PerfilVetRepo.tiposAnimales) {
      const nombre = TiposMascota.plural(t);
      await fireEvent.press(screen.getByRole("checkbox", { name: nombre }));
    }
    await fireEvent.press(screen.getByText("Guardar"));
    expect(screen.getByText("Elegí al menos un tipo de animal")).toBeTruthy();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Gatos" }));
    await fireEvent.press(screen.getByText("Guardar"));
    expect([...PerfilVetRepo.tiposAnimales]).toEqual(["Gato"]);
    expect(fuente().llamadas).toContain("veterinario:tipos_animales");
  });

  it("la duración de los turnos se ajusta de a 15 minutos y se guarda", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    const servicios = PerfilVetRepo.serviciosOfrecidos();
    expect(servicios.length).toBeGreaterThan(0);
    const antes = PerfilVetRepo.duracionDe(servicios[0]);
    await fireEvent.press(screen.getByText("Duración de los turnos"));
    await fireEvent.press(screen.getByLabelText(`Más tiempo para ${servicios[0]}`));
    await fireEvent.press(screen.getByText("Guardar"));
    expect(PerfilVetRepo.duracionDe(servicios[0])).toBe(antes + 15);
    expect(fuente().llamadas).toContain("veterinario:duraciones");
  });

  it("sin especialidades la duración avisa que primero hay que elegirlas", async () => {
    await ingresarComoVeterinario();
    PerfilVetRepo.especialidadesSeleccionadas.fill(false);
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Primero elegí tus especialidades y prácticas"));
    expect(Avisos.estado.banner?.mensaje).toBe("Primero elegí tus especialidades y prácticas");
  });

  it("cerrar sesión pide confirmación y vuelve al ingreso", async () => {
    await ingresarComoVeterinario();
    await render(<ConfiguracionVet />);
    await fireEvent.press(screen.getByText("Cerrar sesión"));
    expect(Avisos.estado.carteles[0]?.titulo).toBe("¿Cerrar sesión?");
    Avisos.cerrarCartel(Avisos.estado.carteles[0].id, true);
    await act(async () => {});
    expect(Sesion.activa).toBe(false);
  });

  it("ofrece pasar al modo dueño", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Pasar al modo dueño de mascotas"));
    await act(async () => {});
    expect(Sesion.rol).toBe("DUENO");
    expect(enrutador.replace).toHaveBeenCalledWith("/dueno");
  });
});

describe("PerfilVet: lugares de atención", () => {
  it("muestra un lugar y permite agregar otro", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    expect(PerfilVetRepo.sedes).toHaveLength(1);
    await fireEvent.press(screen.getByText("Agregar otro lugar de atención"));
    expect(screen.getByText("Agregar otra veterinaria")).toBeTruthy();
    await fireEvent.press(screen.getByText("Guardar"));
    expect(screen.getByText("Ingresá el nombre de la veterinaria")).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("Ej: Veterinaria Central"), "Clínica Norte");
    await fireEvent.press(screen.getByText("Guardar"));
    await act(async () => {});
    expect(PerfilVetRepo.sedes.map((s) => s.nombre)).toContain("Clínica Norte");
    expect(fuente().llamadas).toContain("crearSede:Clínica Norte");
    expect(screen.getByText(/\(principal\)/)).toBeTruthy();
  });

  it("el horario de cierre tiene que ser posterior al de apertura", async () => {
    await ingresarComoVeterinario();
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Agregar otro lugar de atención"));
    await fireEvent.press(screen.getByRole("button", { name: "Desde: 09:00 hs" }));
    await fireEvent.press(screen.getAllByRole("button", { name: "20" })[0]);
    await fireEvent.press(screen.getByText("Aceptar"));
    expect(screen.getByText("El horario de cierre tiene que ser posterior al de apertura.")).toBeTruthy();
  });

  it("editar un lugar lo guarda; con dos lugares se puede eliminar", async () => {
    fuente().yo = Escenario.veterinarioEnDosLugares();
    await ingresarComo(Escenario.veterinarioEnDosLugares());
    await render(<PerfilVet />);
    expect(PerfilVetRepo.sedes).toHaveLength(2);
    expect(screen.getByText("Clínica Sur (principal)")).toBeTruthy();

    await fireEvent.press(screen.getByText("Consultorio Centro"));
    expect(screen.getByText("Editar veterinaria")).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("Ej: Veterinaria Central"), "Consultorio Plaza");
    await fireEvent.press(screen.getByText("Guardar"));
    await act(async () => {});
    expect(PerfilVetRepo.sedes[1].nombre).toBe("Consultorio Plaza");

    await fireEvent.press(screen.getByText("Consultorio Plaza"));
    await fireEvent.press(screen.getByText("Eliminar este lugar"));
    expect(Avisos.estado.carteles[0]?.titulo).toBe("¿Eliminar este lugar?");
    Avisos.cerrarCartel(Avisos.estado.carteles[0].id, true);
    await act(async () => {});
    expect(PerfilVetRepo.sedes).toHaveLength(1);
    expect(fuente().llamadas.some((l) => l.startsWith("eliminarSede:"))).toBe(true);
  });

  it("guarda el precio sin volver a validar horarios que no cambiaron", async () => {
    fuente().yo = Escenario.veterinarioEnDosLugares();
    await ingresarComo(Escenario.veterinarioEnDosLugares());
    await render(<PerfilVet />);

    await fireEvent.press(screen.getByText("Consultorio Centro"));
    await fireEvent.changeText(screen.getByLabelText("Precio · Chequeo médico integral"), "12500,50");
    await fireEvent.press(screen.getByText("Guardar"));
    await act(async () => {});

    const llamada = fuente().llamadas.find((item) => item.startsWith("actualizarSede:sede-b:"));
    expect(llamada).toContain("precios");
    expect(llamada).not.toMatch(/dias_atencion|hora_apertura|hora_cierre/);
    expect(fuente().yo.veterinarios?.sedes.find((s) => s.id === "sede-b")?.precios).toEqual({
      "Chequeo médico integral": 12500.5,
    });
  });

  it("un lugar se marca en el mapa con la dirección buscada; cambiar la dirección borra el pin", async () => {
    fuente().yo = Escenario.veterinarioEnDosLugares();
    await ingresarComo(Escenario.veterinarioEnDosLugares());
    await render(<PerfilVet />);
    fuente().ubicaciones = [{ direccion: "Av. Corrientes 1234, C1043 CABA, Argentina", latitud: -34.6037, longitud: -58.3816 }];

    await fireEvent.press(screen.getByText("Consultorio Centro"));
    await fireEvent.changeText(screen.getByPlaceholderText("Calle, número y ciudad"), "Av. Corrientes 1234, CABA");
    expect(screen.getByText("Sin marcar en el mapa")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Marcar en el mapa" }));
    await waitFor(() => expect(screen.getByText("Tocá el mapa donde está la entrada para mover el pin.")).toBeTruthy());
    expect(fuente().llamadas).toContain("ubicarDireccion:Av. Corrientes 1234, CABA");
    expect(fuente().llamadas).toContain("mapaUbicacion:-34.60370,-58.38160");
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar ubicación" }));
    expect(screen.getByText("Marcada en el mapa")).toBeTruthy();

    await fireEvent.press(screen.getByText("Guardar"));
    await act(async () => {});
    expect(PerfilVetRepo.sedes[1].latitud).toBeCloseTo(-34.6037, 6);
    expect(fuente().llamadas.find((l) => l.startsWith("actualizarSede:"))).toContain("latitud");

    // Otra dirección: el pin anterior ya no vale
    await fireEvent.press(screen.getAllByText(/Consultorio Centro/)[0]);
    expect(screen.getByText("Marcada en el mapa")).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText("Calle, número y ciudad"), "Otra calle 55, Rosario");
    expect(screen.getByText("Sin marcar en el mapa")).toBeTruthy();
  });

  it("sin la búsqueda en el mapa configurada avisa y el lugar se guarda igual", async () => {
    fuente().yo = Escenario.veterinarioEnDosLugares();
    await ingresarComo(Escenario.veterinarioEnDosLugares());
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Consultorio Centro"));
    await fireEvent.changeText(screen.getByPlaceholderText("Calle, número y ciudad"), "Av. Corrientes 1234, CABA");
    await fireEvent.press(screen.getByRole("button", { name: "Marcar en el mapa" }));
    await waitFor(() => expect(screen.getByText(/La búsqueda en el mapa todavía no está activada/)).toBeTruthy());
    await fireEvent.press(screen.getByText("Guardar"));
    await act(async () => {});
    expect(PerfilVetRepo.sedes[1].direccion).toBe("Av. Corrientes 1234, CABA");
    expect(PerfilVetRepo.sedes[1].latitud).toBeNull();
  });

  it("no deja eliminar un lugar con turnos pendientes", async () => {
    fuente().turnosGuardados.push({ ...Escenario.turno("t9", "m1", new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10), "10:00:00"), sede_id: "sede-b" });
    await ingresarComo(Escenario.veterinarioEnDosLugares());
    await render(<PerfilVet />);
    await fireEvent.press(screen.getByText("Consultorio Centro"));
    await fireEvent.press(screen.getByText("Eliminar este lugar"));
    expect(Avisos.estado.banner?.mensaje).toMatch(/tiene turnos pendientes/);
    expect(Avisos.estado.carteles).toHaveLength(0);
    expect(PerfilVetRepo.sedes).toHaveLength(2);
  });
});
