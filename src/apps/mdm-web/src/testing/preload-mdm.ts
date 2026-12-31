/*
 * SOLO PARA PRUEBAS. `App` carga MDM y el acceso simulado con `React.lazy`: sin esto, la primera prueba de cada archivo que
 * monta `App` transforma e importa MDM entero dentro del tope de su `findBy`, y con la máquina cargada no le alcanza (G-722).
 * Importado al principio del archivo, ese trabajo ocurre antes de que corra ninguna prueba.
 */
import '../access-prototype/AccessPrototypeHost.tsx';
