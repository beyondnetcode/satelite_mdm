/*
 * Costuras de prueba de MDM para el arnés de composición del anfitrión: el almacén y el gateway del mock. No se
 * importan en producción.
 */
import './register-mock.ts';
export { MdmTestDataContext, type MdmTestData } from '../infrastructure/MockMdmGatewayProvider.tsx';
export { renderMdm, mdmTestSession, type MdmRenderOptions } from './mdm-harness.tsx';
export { installDialogPolyfill } from './dialog-polyfill.ts';
export { overrideGateway } from './override-gateway.ts';
// Acceso simulado del prototipo «niveles de acceso» (PADR-SSM-005): lo provee el anfitrión solo en modo simulado.
export { MdmAccessOverrideContext, type AccessBlock, type MdmAccessOverride } from '../application/access-override.ts';
